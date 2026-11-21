import { bindingRetentionId, reviewRetentionId } from "../domain/retention-model.js";
import { ServerServiceError } from "../domain/service-failure.js";
import type { ServiceTransaction } from "../storage/repository-ports.js";
import type { ContextAuthority } from "./context.js";
import type { ServiceContext } from "./contracts.js";
import type { AssetService, OperationsOptions } from "./operations-contracts.js";
import { batchLimit, diagnostic } from "./operations-policy.js";
import type { ReviewRetentionProgress, ReviewRetentionService } from "./retention-contracts.js";
import { textId } from "./service-operations.js";

/** Owns terminal eligibility and recoverable batches; the runner owns admission and drain. */
export function createReviewRetention(
  authority: ContextAuthority,
  options: OperationsOptions,
  assets: AssetService,
  shutdown: AbortSignal,
): ReviewRetentionService {
  const policy = options.retention ? { ...options.retention } : undefined;
  if (
    policy &&
    (!Number.isSafeInteger(policy.terminalAgeMs) ||
      policy.terminalAgeMs < 1 ||
      policy.terminalAgeMs > 315360000000 ||
      !Array.isArray(policy.projectIds) ||
      policy.projectIds.length < 1 ||
      policy.projectIds.length > authority.repositories.limits.maxProjects ||
      new Set(policy.projectIds).size !== policy.projectIds.length)
  )
    throw new ServerServiceError("invalid-input", "Invalid retention policy");
  policy?.projectIds.forEach(textId);
  if (policy) policy.projectIds = [...policy.projectIds];
  const check = (operator: ServiceContext, projectId: string) => {
    if (shutdown.aborted) throw new ServerServiceError("cancelled");
    authority.assertOperator(operator);
    textId(projectId);
    const scope = authority.grant(operator).projectId;
    if (scope !== undefined && scope !== projectId) throw new ServerServiceError("not-found");
  };
  const write = <T>(
    operator: ServiceContext,
    projectId: string,
    work: (tx: ServiceTransaction) => Promise<T>,
  ) =>
    authority.repositories.transaction(projectId, async (tx) => {
      check(operator, projectId);
      const result = await work(tx);
      check(operator, projectId);
      return result;
    });
  return {
    async status(operator, { projectId, reviewSessionId }) {
      check(operator, projectId);
      textId(reviewSessionId);
      return authority.repositories.read(projectId, async (tx) => {
        const row = await tx.get("retention", projectId, reviewRetentionId(reviewSessionId));
        const exists = await tx.get("reviews", projectId, reviewSessionId);
        check(operator, projectId);
        return row?.kind === "review" ? row.status : exists ? "retained" : "not-found";
      });
    },
    async run(operator, { projectId, reviewSessionId, limit }) {
      check(operator, projectId);
      if (reviewSessionId !== undefined) textId(reviewSessionId);
      const bound = batchLimit(limit);
      const selected = await write(operator, projectId, async (tx) => {
        if (!(await tx.get("projects", projectId, projectId)))
          throw new ServerServiceError("not-found");
        const rows = await tx.list("retention", projectId);
        const journals = rows.filter((r) => r.kind === "review");
        const previous = reviewSessionId
          ? journals.find((r) => r.reviewSessionId === reviewSessionId)
          : journals
              .filter((r) => r.status === "purging")
              .sort((a, b) => a.updatedAt - b.updatedAt || a.id.localeCompare(b.id))[0];
        if (previous) {
          if (previous.status === "purging")
            await tx.put("retention", { ...previous, updatedAt: authority.clock.now() });
          return { journal: previous, started: false };
        }
        if (!policy || !policy.projectIds.includes(projectId)) return undefined;
        const now = authority.clock.now();
        const candidate = (await tx.list("reviews", projectId))
          .filter(
            (r) =>
              r.status !== "open" &&
              r.terminalAt !== undefined &&
              r.terminalAt <= now - policy.terminalAgeMs &&
              (reviewSessionId === undefined || r.id === reviewSessionId) &&
              !journals.some((j) => j.reviewSessionId === r.id),
          )
          .sort((a, b) => (a.terminalAt ?? 0) - (b.terminalAt ?? 0) || a.id.localeCompare(b.id))[0];
        if (!candidate) return undefined;
        const reservedBindings = (await tx.list("bindings", projectId)).filter(
          (b) => b.reviewSessionId === candidate.id,
        ).length;
        if (
          rows.length +
            journals.reduce((sum, r) => sum + r.reservedBindings, 0) +
            reservedBindings +
            1 >
          authority.repositories.limits.maxRecordsPerProject
        )
          throw new ServerServiceError(
            "limit-exceeded",
            "Insufficient retention identity capacity",
          );
        const journal = {
          id: reviewRetentionId(candidate.id),
          projectId,
          createdAt: now,
          updatedAt: now,
          reservedBindings,
          kind: "review" as const,
          reviewSessionId: candidate.id,
          status: "purging" as const,
        };
        await tx.put("retention", journal);
        check(operator, projectId);
        return { journal, started: true };
      });
      if (!selected) return { projectId, status: "idle", phase: "selection", removed: 0 };
      const id = selected.journal.reviewSessionId;
      const progress = (
        phase: ReviewRetentionProgress["phase"],
        removed = 0,
      ): ReviewRetentionProgress => ({
        projectId,
        reviewSessionId: id,
        status: phase === "done" ? "purged" : "purging",
        phase,
        removed,
      });
      if (selected.journal.status === "purged") return progress("done");
      if (selected.started) {
        authority.invalidate({ projectId, reviewSessionId: id });
        diagnostic(options, {
          operation: "retention",
          outcome: "success",
          projectId,
          recordId: id,
        });
        return progress("assets");
      }
      // The asset service owns grace, inaccessible intent, bounded I/O and revision-checked erase.
      const hasAssets = await authority.repositories.read(projectId, async (tx) =>
        (await tx.list("assets", projectId)).some((a) => a.reviewSessionId === id),
      );
      if (hasAssets) {
        const removed = options.blobStore
          ? await assets.sweep(operator, bound, { projectId, reviewSessionId: id })
          : 0;
        return progress("assets", removed);
      }
      return write(operator, projectId, async (tx) => {
        check(operator, projectId);
        const journal = await tx.get("retention", projectId, reviewRetentionId(id));
        if (journal?.kind !== "review") throw new ServerServiceError("not-found");
        if (journal.status === "purged") return progress("done");
        // Touch only this bounded job so automatic selection gives other pending jobs a turn.
        await tx.put("retention", { ...journal, updatedAt: authority.clock.now() });
        const evidenceRemoved = await tx.purgeReviewEvidence(projectId, id, bound);
        if (evidenceRemoved) return progress("evidence", evidenceRemoved);
        const bindings = (await tx.list("bindings", projectId)).filter(
          (b) => b.reviewSessionId === id,
        );
        const runtimes = new Set(bindings.map((b) => b.id));
        const tickets = (await tx.list("tickets", projectId)).filter(
          (t) =>
            t.reviewSessionId === id ||
            (t.targetSessionId !== undefined && runtimes.has(t.targetSessionId)),
        );
        if (tickets.length) {
          for (const row of tickets.slice(0, bound)) await tx.remove("tickets", projectId, row.id);
          return progress("tickets", Math.min(bound, tickets.length));
        }
        const activities = (await tx.list("activities", projectId)).filter(
          (a) => a.reviewSessionId === id,
        );
        const events = new Set(activities.map((a) => a.id));
        const deliveries = (await tx.list("deliveries", projectId)).filter((d) =>
          events.has(d.eventId),
        );
        if (deliveries.length) {
          const removable = deliveries
            .filter((d) => d.status !== "sending" || (d.leaseUntil ?? 0) <= authority.clock.now())
            .slice(0, bound);
          for (const row of removable) await tx.remove("deliveries", projectId, row.id);
          return progress("deliveries", removable.length);
        }
        if (activities.length) {
          for (const row of activities.slice(0, bound))
            await tx.remove("activities", projectId, row.id);
          return progress("activities", Math.min(bound, activities.length));
        }
        if (bindings.length) {
          for (const binding of bindings.slice(0, bound)) {
            await tx.put("retention", {
              id: bindingRetentionId(binding.id),
              kind: "binding",
              projectId,
              createdAt: authority.clock.now(),
              reviewSessionId: id,
              runtimeSessionId: binding.id,
            });
            await tx.remove("bindings", projectId, binding.id);
          }
          await tx.put("retention", {
            ...journal,
            updatedAt: authority.clock.now(),
            reservedBindings: journal.reservedBindings - Math.min(bound, bindings.length),
          });
          return progress("bindings", Math.min(bound, bindings.length));
        }
        await tx.remove("reviews", projectId, id);
        await tx.put("retention", {
          ...journal,
          status: "purged",
          updatedAt: authority.clock.now(),
        });
        check(operator, projectId);
        return progress("done", 1);
      });
    },
  };
}
