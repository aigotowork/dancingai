import { isDeepStrictEqual } from "node:util";
import { ServerServiceError } from "../domain/service-failure.js";
import type { ContextAuthority } from "./context.js";
import type { ServerServiceFoundation } from "./contracts.js";
import { issueHistory } from "./issue-history.js";
import { activity, mutation, review, transaction } from "./service-operations.js";

/** Canonical retention boundary; runtime collection/proof remains the live producer owner's job. */
export function createIssueService(authority: ContextAuthority): ServerServiceFoundation["issues"] {
  return {
    retain: (context, locator, bundle, mutationId) =>
      transaction(authority, context, "issue:write", async (tx) => {
        await review(
          tx,
          authority.project(context),
          locator.reviewSessionId,
          authority.clock.now(),
        );
        return mutation(
          authority,
          tx,
          context,
          "issue-retain",
          JSON.stringify(locator),
          mutationId,
          bundle,
          async () => {
            const projectId = authority.project(context);
            await review(tx, projectId, locator.reviewSessionId, authority.clock.now(), true);
            const binding = await tx.get("bindings", projectId, locator.runtimeSessionId);
            if (!binding || binding.reviewSessionId !== locator.reviewSessionId)
              throw new ServerServiceError("not-found");
            if (
              bundle.issue.scope.projectId !== projectId ||
              bundle.issue.scope.sessionId !== binding.id ||
              bundle.events.some(
                (event) => event.projectId !== projectId || event.sessionId !== binding.id,
              )
            )
              throw new ServerServiceError("not-found");
            const lifecycle = bundle.events.filter(
              (event) =>
                event.type === "issue_created" &&
                event.correlationId === bundle.issue.id &&
                event.occurredAt === bundle.issue.createdAt &&
                event.componentId === bundle.issue.component?.id,
            );
            if (lifecycle.length !== 1)
              throw new ServerServiceError(
                "invalid-input",
                "Canonical Issue lifecycle proof required",
              );
            if (
              bundle.issue.evidence.timeline.status === "captured" &&
              bundle.issue.evidence.timeline.references.some(
                (reference) => reference.id === lifecycle[0]?.id,
              )
            )
              throw new ServerServiceError(
                "invalid-input",
                "Lifecycle cannot replace first-capture evidence",
              );
            const evidence = await tx.evidence(projectId);
            const previous = evidence
              .records()
              .issues.find(
                (issue) => issue.id === bundle.issue.id && issue.scope.sessionId === binding.id,
              );
            if (previous && !isDeepStrictEqual(previous, bundle.issue))
              throw new ServerServiceError("conflict", "Issue identity changed");
            const result = await evidence.issues.create(
              bundle.issue.scope,
              bundle.issue,
              bundle.events,
              bundle.screenshots ?? [],
              [],
              bundle.annotation,
            );
            if (result.status !== "created" && result.status !== "existing")
              throw new ServerServiceError("unavailable");
            if (!previous)
              await activity(tx, authority, context, "issue-retained", locator.reviewSessionId);
            return result.issue;
          },
        );
      }),
    listHistory: (context, reviewId, options = {}) =>
      transaction(
        authority,
        context,
        "history:read",
        async (tx) => {
          const projectId = authority.project(context);
          await review(tx, projectId, reviewId, authority.clock.now());
          return issueHistory(tx, "issues", projectId, reviewId, options, authority.clock.now());
        },
        false,
      ),
    traceHistory: (context, locator) =>
      transaction(
        authority,
        context,
        "history:read",
        async (tx) => {
          const projectId = authority.project(context);
          await review(tx, projectId, locator.reviewSessionId, authority.clock.now());
          const binding = await tx.get("bindings", projectId, locator.runtimeSessionId);
          if (!binding || binding.reviewSessionId !== locator.reviewSessionId)
            throw new ServerServiceError("not-found");
          if (tx.traceIssue) {
            const result = await tx.traceIssue(
              { projectId, sessionId: binding.id },
              {
                issueId: locator.issueId,
                ...(locator.limit === undefined ? {} : { limit: locator.limit }),
              },
            );
            if (result.status === "not-found") throw new ServerServiceError("not-found");
            return result;
          }
          const evidence = await tx.evidence(projectId);
          if (
            !evidence
              .records()
              .issues.some(
                (issue) => issue.scope.sessionId === binding.id && issue.id === locator.issueId,
              )
          )
            throw new ServerServiceError("not-found");
          return evidence.issues.trace(
            { projectId, sessionId: binding.id },
            {
              issueId: locator.issueId,
              ...(locator.limit === undefined ? {} : { limit: locator.limit }),
            },
          );
        },
        false,
      ),
    recentHistory: (context, reviewId, options = {}) =>
      transaction(
        authority,
        context,
        "history:read",
        async (tx) => {
          const projectId = authority.project(context);
          await review(tx, projectId, reviewId, authority.clock.now());
          return issueHistory(tx, "timeline", projectId, reviewId, options, authority.clock.now());
        },
        false,
      ),
  };
}
