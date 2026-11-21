import type { AssetDescriptor, AssetRecord } from "../domain/operations-model.js";
import { reviewRetentionId } from "../domain/retention-model.js";
import { ServerServiceError } from "../domain/service-failure.js";
import type { ServiceTransaction } from "../storage/repository-ports.js";
import type { ContextAuthority } from "./context.js";
import type { IssueLocator, ServiceContext } from "./contracts.js";
import type { AssetService, OperationsOptions } from "./operations-contracts.js";
import { batchLimit, diagnostic, operationSignal, operationsPolicy } from "./operations-policy.js";
import { digestBytes, screenshotBytes } from "./screenshot-bytes.js";
import {
  activity,
  mutation,
  priorMutation,
  review,
  textId,
  transaction,
} from "./service-operations.js";

const descriptor = ({ key: _key, ...value }: AssetRecord): AssetDescriptor => value;
/** Owns staged bytes and their attachment; every network operation is outside the repository callback. */
export function createAssetService(
  authority: ContextAuthority,
  options: OperationsOptions,
  shutdown: AbortSignal,
): AssetService {
  const policy = operationsPolicy(options);
  const store = () => {
    if (!options.blobStore)
      throw new ServerServiceError("unavailable", "Assets are not configured");
    return options.blobStore;
  };
  const signal = (context: ServiceContext) =>
    operationSignal(authority, context, policy.ioTimeoutMs, shutdown);
  const scope = (context: ServiceContext, locator: IssueLocator) => {
    const grant = authority.grant(context);
    if (
      (grant.targetSessionId && grant.targetSessionId !== locator.runtimeSessionId) ||
      (grant.reviewSessionId && grant.reviewSessionId !== locator.reviewSessionId)
    )
      throw new ServerServiceError("not-found");
  };
  const ready = async (tx: ServiceTransaction, context: ServiceContext, id: string) => {
    const asset = await tx.get("assets", authority.project(context), textId(id));
    if (!asset || asset.status !== "ready") throw new ServerServiceError("not-found");
    scope(context, asset);
    await review(tx, asset.projectId, asset.reviewSessionId, authority.clock.now());
    return asset;
  };
  const selector = (locator: IssueLocator & { referenceId: string }) => ({
    reviewSessionId: locator.reviewSessionId,
    runtimeSessionId: locator.runtimeSessionId,
    issueId: locator.issueId,
    referenceId: locator.referenceId,
  });
  const prove = async (
    tx: ServiceTransaction,
    context: ServiceContext,
    locator: IssueLocator,
    referenceId: string,
    capturedAt?: number,
    writable = true,
  ) => {
    const projectId = authority.project(context);
    scope(context, locator);
    await review(tx, projectId, locator.reviewSessionId, authority.clock.now(), writable);
    const binding = await tx.get("bindings", projectId, locator.runtimeSessionId);
    if (binding?.reviewSessionId !== locator.reviewSessionId)
      throw new ServerServiceError("not-found");
    const issue = (await tx.evidence(projectId))
      .records()
      .issues.find(
        (i) => i.scope.sessionId === locator.runtimeSessionId && i.id === locator.issueId,
      );
    if (
      !issue ||
      issue.evidence.screenshot.status !== "captured" ||
      !issue.evidence.screenshot.references.some(
        (r) =>
          r.id === referenceId &&
          r.kind === "screenshot" &&
          r.projectId === projectId &&
          r.sessionId === locator.runtimeSessionId &&
          (capturedAt === undefined || r.capturedAt === capturedAt),
      )
    )
      throw new ServerServiceError("not-found");
  };
  const erase = async (context: ServiceContext, asset: AssetRecord, operator = false) => {
    await store().delete(asset.key, signal(context));
    await authority.repositories.transaction(asset.projectId, async (tx) => {
      if (operator) authority.assertOperator(context);
      else await authority.authorize(context, tx, "issue:write");
      const current = await tx.get("assets", asset.projectId, asset.id);
      if (current?.status === "deleting" && current.revision === asset.revision)
        await tx.remove("assets", asset.projectId, asset.id);
    });
  };
  const api: AssetService = {
    verify: (context, locator, writable = false) =>
      transaction(
        authority,
        context,
        writable ? "issue:write" : "history:read",
        (tx) => prove(tx, context, locator, locator.referenceId, undefined, writable),
        false,
      ),
    async persist(context, locator, source) {
      const input = selector(locator);
      const existing = await transaction(authority, context, "issue:write", async (tx) => {
        await prove(tx, context, input, input.referenceId);
        const prior = await priorMutation<AssetDescriptor>(
          authority,
          tx,
          context,
          "asset-persist",
          JSON.stringify(input),
          locator.mutationId,
          input,
        );
        if (prior) {
          await ready(tx, context, prior.id);
          return prior;
        }
        const found = (await tx.list("assets", authority.project(context))).find(
          (a) =>
            a.status === "ready" &&
            a.runtimeSessionId === input.runtimeSessionId &&
            a.issueId === input.issueId &&
            a.referenceId === input.referenceId,
        );
        return found
          ? mutation(
              authority,
              tx,
              context,
              "asset-persist",
              JSON.stringify(input),
              locator.mutationId,
              input,
              async () => descriptor(found),
            )
          : undefined;
      });
      if (existing) return { status: "stored", asset: existing };
      const screenshot = await source();
      if (screenshot.status !== "found")
        return {
          status: "unavailable",
          reason:
            screenshot.status === "unavailable" && screenshot.reason === "session-unavailable"
              ? "session-unavailable"
              : "artifact-unavailable",
        };
      if (screenshot.referenceId !== input.referenceId) throw new ServerServiceError("not-found");
      const asset = await api.store(context, input, screenshot, locator.mutationId);
      return { status: "stored", asset };
    },
    async store(context, locator, screenshot, mutationId) {
      const blob = store();
      const { bytes, metadata } = screenshotBytes(screenshot);
      const input = {
        reviewSessionId: locator.reviewSessionId,
        runtimeSessionId: locator.runtimeSessionId,
        issueId: locator.issueId,
        referenceId: screenshot.referenceId,
        capturedAt: screenshot.capturedAt,
        width: screenshot.width,
        height: screenshot.height,
      };
      if (
        screenshot.projectId !== authority.project(context) ||
        screenshot.sessionId !== locator.runtimeSessionId ||
        screenshot.issueId !== locator.issueId
      )
        throw new ServerServiceError("not-found");
      const asset = await transaction(authority, context, "issue:write", async (tx) => {
        await prove(tx, context, locator, input.referenceId, input.capturedAt);
        const projectId = authority.project(context);
        const previous = (await tx.list("assets", projectId)).find(
          (a) =>
            a.runtimeSessionId === input.runtimeSessionId &&
            a.issueId === input.issueId &&
            a.referenceId === input.referenceId,
        );
        if (previous) {
          if (
            previous.status !== "ready" ||
            previous.sha256 !== metadata.sha256 ||
            previous.capturedAt !== input.capturedAt ||
            previous.width !== input.width ||
            previous.height !== input.height ||
            previous.mimeType !== metadata.mimeType
          )
            throw new ServerServiceError("conflict");
          if (mutationId)
            await mutation(
              authority,
              tx,
              context,
              "asset-persist",
              JSON.stringify(selector(input)),
              mutationId,
              selector(input),
              async () => descriptor(previous),
            );
          return previous;
        }
        const id = authority.crypto.id();
        const createdAt = authority.clock.now();
        const asset: AssetRecord = {
          id,
          projectId,
          createdAt,
          updatedAt: createdAt,
          revision: 1,
          status: "staging",
          key: `assets/${authority.crypto.digest(projectId)}/${authority.crypto.digest(id)}`,
          ...input,
          ...metadata,
        };
        await tx.put("assets", asset);
        return asset;
      });
      if (asset.status === "ready") return descriptor(asset);
      const ioSignal = signal(context);
      try {
        await blob.put(asset.key, bytes, metadata, ioSignal);
        const head = await blob.head(asset.key, ioSignal);
        if (
          !head ||
          head.sha256 !== metadata.sha256 ||
          head.byteLength !== metadata.byteLength ||
          head.mimeType !== metadata.mimeType
        )
          throw new ServerServiceError("unavailable");
      } catch {
        diagnostic(options, {
          operation: "asset",
          outcome: "failure",
          projectId: asset.projectId,
          recordId: asset.id,
          requestId: context.requestId,
        });
        throw new ServerServiceError("unavailable", "Asset upload is incomplete");
      }
      return transaction(authority, context, "issue:write", async (tx) => {
        await prove(tx, context, input, input.referenceId, input.capturedAt);
        const current = await tx.get("assets", asset.projectId, asset.id);
        if (!current || current.status !== "staging" || current.revision !== asset.revision)
          throw new ServerServiceError("conflict");
        const finalize = async () => {
          const complete: AssetRecord = {
            ...asset,
            status: "ready",
            revision: asset.revision + 1,
            updatedAt: authority.clock.now(),
          };
          await tx.put("assets", complete);
          await activity(tx, authority, context, "asset-ready", asset.reviewSessionId);
          return descriptor(complete);
        };
        return mutationId
          ? mutation(
              authority,
              tx,
              context,
              "asset-persist",
              JSON.stringify(selector(input)),
              mutationId,
              selector(input),
              finalize,
            )
          : finalize();
      });
    },
    get: (context, id) =>
      transaction(
        authority,
        context,
        "history:read",
        async (tx) => descriptor(await ready(tx, context, id)),
        false,
      ),
    find: (context, locator) =>
      transaction(
        authority,
        context,
        "history:read",
        async (tx) => {
          await prove(tx, context, locator, locator.referenceId, undefined, false);
          const asset = (await tx.list("assets", authority.project(context))).find(
            (a) =>
              a.status === "ready" &&
              a.reviewSessionId === locator.reviewSessionId &&
              a.runtimeSessionId === locator.runtimeSessionId &&
              a.issueId === locator.issueId &&
              a.referenceId === locator.referenceId,
          );
          return asset ? descriptor(asset) : undefined;
        },
        false,
      ),
    async read(context, id) {
      const asset = await transaction(
        authority,
        context,
        "history:read",
        (tx) => ready(tx, context, id),
        false,
      );
      let bytes: Uint8Array | undefined;
      try {
        bytes = await store().read(asset.key, asset.byteLength, signal(context));
      } catch {
        throw new ServerServiceError("unavailable", "Asset bytes are unavailable");
      }
      if (!bytes || bytes.length !== asset.byteLength || digestBytes(bytes) !== asset.sha256)
        throw new ServerServiceError("unavailable", "Asset bytes are unavailable");
      const current = await transaction(
        authority,
        context,
        "history:read",
        (tx) => ready(tx, context, id),
        false,
      );
      if (current.revision !== asset.revision) throw new ServerServiceError("not-found");
      return { asset: descriptor(current), bytes };
    },
    async remove(context, id, mutationId, locator) {
      const asset = await transaction(authority, context, "issue:write", async (tx) => {
        const mark = async () => {
          const prior = await tx.get("assets", authority.project(context), textId(id));
          if (!prior || prior.status === "staging") throw new ServerServiceError("not-found");
          scope(context, prior);
          if (locator && JSON.stringify(selector(prior)) !== JSON.stringify(selector(locator)))
            throw new ServerServiceError("not-found");
          if (prior.status === "deleting") return prior;
          const next: AssetRecord = {
            ...prior,
            status: "deleting",
            revision: prior.revision + 1,
            updatedAt: authority.clock.now(),
          };
          await tx.put("assets", next);
          await activity(tx, authority, context, "asset-removed", next.reviewSessionId);
          return next;
        };
        return mutationId
          ? mutation(
              authority,
              tx,
              context,
              "asset-remove",
              id,
              mutationId,
              { assetId: id, ...(locator ? selector(locator) : {}) },
              mark,
            )
          : mark();
      });
      await transaction(
        authority,
        context,
        "issue:write",
        (tx) => review(tx, asset.projectId, asset.reviewSessionId, authority.clock.now()),
        false,
      );
      try {
        await erase(context, asset);
      } catch {
        diagnostic(options, {
          operation: "asset-sweep",
          outcome: "failure",
          projectId: asset.projectId,
          recordId: asset.id,
        });
      }
    },
    async sweep(operator, limit, selectedReview) {
      authority.assertOperator(operator);
      const operatorProject = authority.grant(operator).projectId;
      if (operatorProject !== undefined && selectedReview?.projectId !== operatorProject)
        throw new ServerServiceError("not-found");
      const bound = batchLimit(limit);
      const selected = await authority.repositories.transaction(undefined, async (tx) => {
        const assets: AssetRecord[] = [];
        for (const projectId of await tx.projectIds()) {
          if (selectedReview && selectedReview.projectId !== projectId) continue;
          const journal = selectedReview
            ? await tx.get(
                "retention",
                projectId,
                reviewRetentionId(selectedReview.reviewSessionId),
              )
            : undefined;
          const purging = journal?.kind === "review" && journal.status === "purging";
          if (selectedReview && !purging) continue;
          for (const asset of await tx.list("assets", projectId)) {
            if (selectedReview && asset.reviewSessionId !== selectedReview.reviewSessionId)
              continue;
            if (assets.length === bound) break;
            if (
              (asset.status === "ready" && !purging) ||
              (asset.status === "staging" &&
                asset.updatedAt + policy.stagingGraceMs > authority.clock.now())
            )
              continue;
            const next: AssetRecord =
              asset.status === "deleting"
                ? asset
                : {
                    ...asset,
                    status: "deleting",
                    revision: asset.revision + 1,
                    updatedAt: authority.clock.now(),
                  };
            await tx.put("assets", next);
            assets.push(next);
          }
          if (assets.length === bound) break;
        }
        authority.assertOperator(operator);
        return assets;
      });
      let removed = 0;
      for (const asset of selected) {
        try {
          await erase(operator, asset, true);
          removed++;
        } catch {
          diagnostic(options, {
            operation: "asset-sweep",
            outcome: "failure",
            projectId: asset.projectId,
            recordId: asset.id,
          });
        }
      }
      return removed;
    },
  };
  return api;
}
