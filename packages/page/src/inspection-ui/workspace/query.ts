import {
  type GetIssuesParams,
  isGetIssuesParams,
  isGetIssuesResult,
  RPC_METHODS,
} from "@dancingai/inspection-contracts/protocol";
import { getReviewScope, sameReviewScope } from "./access.js";
import { ISSUE_PAGE_LIMIT, ISSUE_PAGE_SIZE, type IssueQuery } from "./contracts.js";
import { applicationValidationError, normalizeApplicationFailure } from "./failure.js";
import type { IssueReadContext, IssueWorkspaceState } from "./model.js";

/** Query traversal shares the existing Issue channel, store and trusted publication. */
export function createIssueQueryCommands<Token, S extends IssueWorkspaceState>(
  context: IssueReadContext<Token, S>,
) {
  const load = async (requestKind: "replace" | "append"): Promise<void> => {
    context.assertActive();
    const state = context.store.getState();
    const scope = getReviewScope(state);
    if (!scope) return;
    context.requireRuntimeCapability("review-issues");
    const query = state.issues.queue.query;
    const pages = state.issues.queue.pages;
    const cursor = pages.at(-1)?.nextCursor;
    if (
      requestKind === "append" &&
      (state.issues.list.status === "loading" ||
        !cursor ||
        (context.pageTraversal !== "replace" && pages.length >= ISSUE_PAGE_LIMIT) ||
        !sameReviewScope(state.issues.queue.scope, scope) ||
        (state.issues.list.status === "error" && state.issues.queue.requestKind === "replace"))
    )
      return;
    const params: GetIssuesParams = {
      ...query,
      limit: query.limit ?? ISSUE_PAGE_SIZE,
      ...(requestKind === "append" && cursor ? { cursor } : {}),
    };
    const token = context.freshness.begin("issues", { sessionId: scope.sessionId });
    const current = () => {
      const next = context.store.getState();
      return (
        !context.isDisposed() &&
        context.freshness.isCurrent(token, next) &&
        sameReviewScope(scope, getReviewScope(next)) &&
        next.issues.queue.query === query &&
        next.runtimeInfo.status === "ready" &&
        next.runtimeInfo.data.capabilities.includes("review-issues")
      );
    };
    context.store.dispatch({ type: "issues.loading", requestKind, scope });
    try {
      const result = await context.transport.request({
        method: RPC_METHODS.getIssues,
        params,
        sessionId: scope.sessionId,
      });
      if (!current()) return;
      if (!isGetIssuesResult(result, params, scope.sessionId) || !sameReviewScope(result, scope))
        throw applicationValidationError("Invalid Issue list response scope or query");
      if (
        requestKind === "append" &&
        result.status !== "unavailable" &&
        result.nextCursor === cursor
      )
        throw applicationValidationError("Issue cursor did not advance; refresh the queue");
      context.store.dispatch({
        type: "issues.resolved",
        result,
        replace: context.pageTraversal === "replace",
      });
    } catch (error) {
      if (!current()) return;
      context.store.dispatch({
        type: "issues.failed",
        failure: normalizeApplicationFailure(error),
      });
    }
  };
  return {
    async setIssueQuery(query: IssueQuery): Promise<void> {
      context.assertActive();
      if (!isGetIssuesParams(query) || Object.hasOwn(query, "cursor"))
        throw new RangeError("Invalid Issue filters");
      const normalized = Object.freeze({ ...query, limit: query.limit ?? ISSUE_PAGE_SIZE });
      context.freshness.invalidate("issues");
      context.store.dispatch({ type: "issues.query.changed", query: normalized });
      await load("replace");
    },
    refreshIssues: () => load("replace"),
    loadMoreIssues: () => load("append"),
  };
}
