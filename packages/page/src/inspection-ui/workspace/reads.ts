import {
  type GetIssueScreenshotParams,
  type GetIssueTraceParams,
  isGetIssueScreenshotResult,
  isGetIssueTraceParams,
  isGetIssueTraceResult,
  RPC_METHODS,
} from "@dancingai/inspection-contracts/protocol";
import { getReviewScope, sameReviewScope } from "./access.js";
import { applicationValidationError, normalizeApplicationFailure } from "./failure.js";
import type {
  IssueReadCommands,
  IssueReadContext,
  IssueTraceOpenAttempt,
  IssueWorkspaceState,
} from "./model.js";
import { selectedCanonicalIssue } from "./projection.js";
import { createIssueQueryCommands } from "./query.js";

/**
 * @aiPurpose Compose live Issue queries and evidence reads; mutation requires separate explicit admission.
 * @aiUsage Share the application's context; resolution refreshes through this feature's own query collaborator.
 */
export function createIssueReadCommands<Token, S extends IssueWorkspaceState>(
  context: IssueReadContext<Token, S>,
): IssueReadCommands {
  const traceLimit = context.traceLimit ?? 100;
  if (!isGetIssueTraceParams({ issueId: "validation", limit: traceLimit }))
    throw new RangeError("Invalid Issue trace limit");
  const query = createIssueQueryCommands(context);
  const isCurrent = (token: Token): boolean =>
    !context.isDisposed() && context.freshness.isCurrent(token, context.store.getState());

  const refreshIssueTrace = async (): Promise<void> => {
    context.assertActive();
    const state = context.store.getState();
    if (state.selectedSessionId === null || state.connection.status !== "connected") return;
    const scope = getReviewScope(state);
    if (!scope) return;
    const issueId = state.issues.selectedIssueId;
    if (issueId === null) return;
    context.requireRuntimeCapability("review-issues");
    const token = context.freshness.begin("issue-trace", {
      sessionId: state.selectedSessionId,
      subjectId: issueId,
    });
    const attemptId = context.nextId("attempt");
    const startedAt = context.now();
    const params: GetIssueTraceParams = { issueId, limit: traceLimit };
    context.store.dispatch({ type: "issue.trace.loading" });
    try {
      const result = await context.transport.request({
        method: RPC_METHODS.getIssueTrace,
        params,
        sessionId: state.selectedSessionId,
      });
      if (!isCurrent(token) || !sameReviewScope(scope, getReviewScope(context.store.getState()))) {
        recordTraceAttempt(context, {
          attemptId,
          issueId,
          requestedSessionId: state.selectedSessionId,
          startedAt,
          settledAt: context.now(),
          stage: "request",
          outcome: "stale-result",
          liveSessionIds: liveSessionIds(context),
        });
        return;
      }
      if (
        !isGetIssueTraceResult(result, params, state.selectedSessionId) ||
        !sameReviewScope(result.status === "found" ? result.trace.issue.scope : result, scope)
      ) {
        throw applicationValidationError("Invalid issue trace response");
      }
      const response =
        result.status === "found"
          ? {
              status: "found" as const,
              partial: result.trace.partial,
              truncated: result.trace.truncated,
              eventCount: result.trace.events.length,
            }
          : { status: result.status as "not-found" | "unavailable" };
      recordTraceAttempt(context, {
        attemptId,
        issueId,
        requestedSessionId: state.selectedSessionId,
        startedAt,
        settledAt: context.now(),
        stage: "state-commit",
        outcome: result.status,
        liveSessionIds: liveSessionIds(context),
        response,
      });
      context.store.dispatch({ type: "issue.trace.resolved", result });
    } catch (error) {
      if (!isCurrent(token) || !sameReviewScope(scope, getReviewScope(context.store.getState())))
        return;
      const failure = normalizeApplicationFailure(error);
      const isValidation = failure.code === "INVALID_RESPONSE";
      const attempt: IssueTraceOpenAttempt = {
        attemptId,
        issueId,
        requestedSessionId: state.selectedSessionId,
        startedAt,
        settledAt: context.now(),
        stage: isValidation ? "result-validation" : "request",
        outcome: "rpc-error",
        liveSessionIds: await context.readLiveSessionIds(),
        exception: { name: failure.source, message: failure.message },
      };
      if (!isCurrent(token) || !sameReviewScope(scope, getReviewScope(context.store.getState())))
        return;
      recordTraceAttempt(context, attempt);
      context.store.dispatch({
        type: "issue.trace.failed",
        failure,
      });
    }
  };

  return {
    ...query,
    async selectIssue(issueId) {
      context.assertActive();
      if (issueId !== null && issueId.trim().length === 0) {
        throw new RangeError("Issue ID must be non-empty");
      }
      context.freshness.invalidate("issue-trace");
      context.freshness.invalidate("issue-resolution");
      context.freshness.invalidate("review-context");
      context.store.dispatch({ type: "issue.selection.changed", issueId });
      if (issueId !== null) await refreshIssueTrace();
    },
    refreshIssueTrace,
    async refreshIssueScreenshot(referenceId) {
      context.assertActive();
      const state = context.store.getState();
      if (state.selectedSessionId === null || state.connection.status !== "connected") return;
      const scope = getReviewScope(state);
      if (!scope) return;
      const issueId = state.issues.selectedIssueId;
      if (issueId === null || referenceId.trim().length === 0) return;
      if (state.issues.trace.status !== "ready" || state.issues.trace.data.status !== "found")
        return;
      const canonical = selectedCanonicalIssue(state);
      if (!canonical) return;
      const screenshot = canonical.evidence.screenshot;
      if (
        screenshot.status !== "captured" ||
        !screenshot.references.some((reference) => reference.id === referenceId)
      )
        return;
      const token = context.freshness.begin("issue-trace", {
        sessionId: state.selectedSessionId,
        subjectId: `screenshot:${referenceId}`,
      });
      const params: GetIssueScreenshotParams = { issueId, referenceId };
      context.store.dispatch({ type: "issue.screenshot.loading" });
      try {
        const result = await context.transport.request({
          method: RPC_METHODS.getIssueScreenshot,
          params,
          sessionId: state.selectedSessionId,
        });
        if (!isCurrent(token) || !sameReviewScope(scope, getReviewScope(context.store.getState())))
          return;
        if (
          !isGetIssueScreenshotResult(result, params, state.selectedSessionId) ||
          !sameReviewScope(result, scope)
        ) {
          throw applicationValidationError("Invalid Issue screenshot response");
        }
        context.store.dispatch({ type: "issue.screenshot.resolved", result });
      } catch (error) {
        if (!isCurrent(token) || !sameReviewScope(scope, getReviewScope(context.store.getState())))
          return;
        context.store.dispatch({
          type: "issue.screenshot.failed",
          failure: normalizeApplicationFailure(error),
        });
      }
    },
  };
}
function recordTraceAttempt<Token, S extends IssueWorkspaceState>(
  context: IssueReadContext<Token, S>,
  attempt: IssueTraceOpenAttempt,
): void {
  context.store.dispatch({ type: "issue.trace.attempted", attempt });
  if (attempt.outcome !== "found") {
    globalThis.console?.debug?.("[dancingai] issue trace open attempt", attempt);
  }
}

function liveSessionIds<Token, S extends IssueWorkspaceState>(
  context: IssueReadContext<Token, S>,
): readonly string[] {
  const state = context.store.getState();
  if (state.sessions.status !== "ready" && state.sessions.status !== "empty") return [];
  return state.sessions.data.map((session) => session.id);
}
