import {
  type GetReviewContextParams,
  isGetReviewContextParams,
  isGetReviewContextResult,
  RPC_METHODS,
} from "@dancingai/inspection-contracts/protocol";
import { getReviewScope, sameReviewScope } from "./access.js";
import { applicationValidationError, normalizeApplicationFailure } from "./failure.js";
import type { IssueContextQuery, IssueReadContext, IssueWorkspaceState } from "./model.js";

export function issueContextAccess(state: IssueWorkspaceState) {
  if (state.connection.status !== "connected") return "disconnected";
  if (state.selectedSessionId === null) return "requires-session";
  if (state.runtimeInfo.status === "loading" || state.runtimeInfo.status === "idle")
    return "pending";
  if (!getReviewScope(state) || state.runtimeInfo.status !== "ready") return "unavailable";
  return state.runtimeInfo.data.capabilities.includes(RPC_METHODS.getReviewContext)
    ? "ready"
    : "unavailable";
}

/** Original saved-context request sequence; a host supplies readiness refresh without admitting collection. */
export async function readIssueContext<Token, S extends IssueWorkspaceState>(
  context: IssueReadContext<Token, S>,
  refreshReadiness: () => Promise<void>,
): Promise<void> {
  const issueId = context.store.getState().issues.selectedIssueId;
  if (issueId === null) return;
  const params: GetReviewContextParams = { issueId };
  context.assertActive();
  const scope = getReviewScope(context.store.getState());
  if (scope === null || issueContextAccess(context.store.getState()) !== "ready") return;
  if (!isGetReviewContextParams(params)) throw applicationValidationError("Invalid review request");
  context.freshness.invalidate("review-context");
  const token = context.freshness.begin("review-context", { sessionId: scope.sessionId });
  const query = { params, scope };
  const current = () => {
    const state = context.store.getState();
    return (
      !context.isDisposed() &&
      state.reviewInsights.context.params === params &&
      context.freshness.isCurrent(token, state) &&
      issueContextAccess(state) === "ready" &&
      sameReviewScope(scope, getReviewScope(state)) &&
      state.issues.selectedIssueId === issueId
    );
  };
  const commit = (value: IssueContextQuery) =>
    context.store.dispatch({ type: "review.insight.changed", key: "context", query: value });
  commit({ ...query, resource: { status: "loading" } });
  try {
    const result = await context.transport.request({
      method: RPC_METHODS.getReviewContext,
      params,
      sessionId: scope.sessionId,
    });
    if (!current()) return;
    if (!isGetReviewContextResult(result, params, scope))
      throw applicationValidationError("Invalid correlated review response");
    commit({
      ...query,
      resource: { status: result.status === "empty" ? "empty" : "ready", data: result },
    });
    if (result.status === "unavailable") await refreshReadiness();
  } catch (error) {
    if (!current()) return;
    const failure = normalizeApplicationFailure(error);
    commit({ ...query, resource: { status: "error", failure } });
    if (failure.code === "METHOD_NOT_FOUND") await refreshReadiness();
  }
}
