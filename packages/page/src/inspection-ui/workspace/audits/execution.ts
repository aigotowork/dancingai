import {
  DEFAULT_AUDIT_FINDING_LIMIT,
  isRunComponentAuditResult,
  RPC_METHODS,
  type RunComponentAuditParams,
} from "@dancingai/inspection-contracts/protocol";
import type { AuditContext, ComponentAuditCommands } from "./contracts.js";
import { getReviewScope, reviewAccess, sameReviewScope } from "./access.js";
import { emptyAuditQuery as emptyReviewQuery } from "./model.js";
import { applicationValidationError, normalizeApplicationFailure } from "../failure.js";

/**
 * @aiPurpose Execute explicit component audits within the application's existing request lifetime.
 * @aiUsage Inject retained-run lookup and readiness refresh; audit execution owns no separate store.
 */
export function createComponentAuditCommands<
  Token,
  S extends import("./contracts.js").AuditWorkspaceState,
>(
  context: AuditContext<Token, S>,
  insights: Pick<import("./contracts.js").AuditCommands, "loadAuditRun" | "refreshReviewReadiness">,
): ComponentAuditCommands {
  async function run(retry: boolean): Promise<void> {
    context.assertActive();
    const state = context.store.getState();
    const scope = getReviewScope(state);
    const componentId = context.getSelectedComponent()?.id;
    if (
      scope === null ||
      componentId === undefined ||
      reviewAccess(state, "execution") !== "ready" ||
      state.reviewInsights.execution.resource.status === "loading"
    )
      return;
    const previous = state.reviewInsights.execution;
    if (
      retry &&
      (!sameReviewScope(previous.scope, scope) || previous.params?.componentId !== componentId)
    )
      return;
    const params: RunComponentAuditParams =
      retry && previous.params !== null
        ? previous.params
        : {
            componentId,
            requestId: `audit_${context.nextId("review")}`,
            explicit: true,
            maxFindings: DEFAULT_AUDIT_FINDING_LIMIT,
          };
    const token = context.freshness.begin("component-audit", {
      sessionId: scope.sessionId,
      componentId,
    });
    // A deliberate run replaces the source that could otherwise authorize promotion.
    context.freshness.invalidate("review-audit");
    context.freshness.invalidate("review-promotion");
    context.store.dispatch({
      type: "review.insight.changed",
      key: "audit",
      query: emptyReviewQuery(),
    });
    context.store.dispatch({
      type: "review.insight.changed",
      key: "promotion",
      query: emptyReviewQuery(),
    });
    const commit = (resource: typeof previous.resource) =>
      context.store.dispatch({
        type: "review.insight.changed",
        key: "execution",
        query: { scope, params, resource },
      });
    const current = () => {
      const latest = context.store.getState();
      return (
        !context.isDisposed() &&
        context.freshness.isCurrent(token, latest) &&
        sameReviewScope(scope, getReviewScope(latest)) &&
        reviewAccess(latest, "execution") === "ready" &&
        latest.reviewInsights.execution.params === params &&
        latest.selectedComponentId === componentId
      );
    };
    commit({ status: "loading" });
    try {
      const result = await context.transport.request({
        method: RPC_METHODS.runComponentAudit,
        sessionId: scope.sessionId,
        params,
      });
      if (!current()) return;
      if (!isRunComponentAuditResult(result, params, scope))
        throw applicationValidationError("Invalid correlated audit execution response");
      commit({ status: "ready", data: result });
      if ((result.status === "completed" || result.status === "existing") && current()) {
        await insights.loadAuditRun(result.run.id);
      } else if (result.status === "unavailable") await insights.refreshReviewReadiness();
    } catch (error) {
      if (current()) {
        const failure = normalizeApplicationFailure(error);
        commit({ status: "error", failure });
        if (failure.code === "METHOD_NOT_FOUND") await insights.refreshReviewReadiness();
      }
    }
  }
  return { runComponentAudit: () => run(false), retryComponentAudit: () => run(true) };
}
