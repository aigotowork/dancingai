import { bindingRetentionId, reviewRetentionId } from "../../domain/retention-model.js";
import { ServerServiceError } from "../../domain/service-failure.js";
import type { RepositoryState } from "../repository-ports.js";

/** Validate journal relations and remove only bound evidence after committed withdrawal. */
export function validateRetentionState(state: RepositoryState, capacity: number): void {
  const reserved = new Map<string, number>();
  for (const row of state.records.retention) {
    if (
      typeof row.reviewSessionId !== "string" ||
      !row.reviewSessionId ||
      row.reviewSessionId.length > 256
    )
      throw new Error();
    const review = state.records.reviews.find(
      (r) => r.projectId === row.projectId && r.id === row.reviewSessionId,
    );
    if (row.kind === "review") {
      if (
        row.id !== reviewRetentionId(row.reviewSessionId) ||
        "runtimeSessionId" in row ||
        !["purging", "purged"].includes(row.status) ||
        !Number.isSafeInteger(row.updatedAt) ||
        row.updatedAt < row.createdAt ||
        (row.status === "purging" ? !review || review.status === "open" : !!review) ||
        row.reservedBindings !==
          state.records.bindings.filter(
            (b) => b.projectId === row.projectId && b.reviewSessionId === row.reviewSessionId,
          ).length
      )
        throw new Error();
      reserved.set(row.projectId, (reserved.get(row.projectId) ?? 0) + row.reservedBindings);
    } else if (row.kind === "binding") {
      if (
        typeof row.runtimeSessionId !== "string" ||
        !row.runtimeSessionId ||
        row.runtimeSessionId.length > 256 ||
        row.id !== bindingRetentionId(row.runtimeSessionId) ||
        "status" in row ||
        "updatedAt" in row ||
        "reservedBindings" in row ||
        state.records.bindings.some(
          (b) => b.projectId === row.projectId && b.id === row.runtimeSessionId,
        ) ||
        !state.records.retention.some(
          (r) =>
            r.projectId === row.projectId &&
            r.kind === "review" &&
            r.reviewSessionId === row.reviewSessionId,
        )
      )
        throw new Error();
    } else throw new Error();
  }
  for (const [projectId, count] of reserved)
    if (count + state.records.retention.filter((r) => r.projectId === projectId).length > capacity)
      throw new ServerServiceError("limit-exceeded", "Retention identities have reserved capacity");
}

export function purgeReviewEvidence(
  state: RepositoryState,
  projectId: string,
  reviewSessionId: string,
  limit: number,
): number {
  const journal = state.records.retention.find(
    (r) => r.projectId === projectId && r.id === reviewRetentionId(reviewSessionId),
  );
  if (journal?.kind !== "review" || journal.status !== "purging")
    throw new ServerServiceError("forbidden");
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
    throw new ServerServiceError("invalid-input");
  const bindings = new Set(
    state.records.bindings
      .filter((b) => b.projectId === projectId && b.reviewSessionId === reviewSessionId)
      .map((b) => b.id),
  );
  let removed = 0;
  state.evidence.issues = state.evidence.issues.filter((row) => {
    if (removed < limit && row.context.scope.projectId === projectId && bindings.has(row.context.scope.sessionId)) {
      removed++;
      return false;
    }
    return true;
  });
  state.evidence.timeline = state.evidence.timeline.filter((row) => {
    if (removed < limit && row.projectId === projectId && bindings.has(row.sessionId)) {
      removed++;
      return false;
    }
    return true;
  });
  return removed;
}
