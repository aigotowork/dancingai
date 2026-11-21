import {
  DEFAULT_AUDIT_FINDING_LIMIT,
  type DetectReviewAnomaliesParams,
  type EvidenceScope,
  type GetAuditRunParams,
  isDetectReviewAnomaliesParams,
  isDetectReviewAnomaliesResult,
  isGetAuditRunParams,
  isGetAuditRunResult,
  isPromoteIssueParams,
  isPromoteIssueResult,
  type PromoteIssueParams,
  type ReviewMethod,
  RPC_METHODS,
  type RpcMethodParams,
} from "@dancingai/inspection-contracts/protocol";
import { getReviewScope, reviewAccess, sameReviewScope } from "./access.js";
import type { AuditPromotionSelection, AuditResourceKey, AuditQuery } from "./model.js";
import type {
  AuditContext,
  AuditWorkspaceState,
  AuditCommands,
  AuditHostCommands,
} from "./contracts.js";
import { applicationValidationError, normalizeApplicationFailure } from "../failure.js";
import type { AuditChannel } from "./contracts.js";

interface ReviewRequest<M extends ReviewMethod, R, S extends AuditWorkspaceState> {
  readonly key: AuditResourceKey;
  readonly channel: AuditChannel;
  readonly method: M;
  readonly params: RpcMethodParams<M>;
  readonly validParams: (value: unknown) => value is RpcMethodParams<M>;
  readonly validResult: (
    value: unknown,
    params: RpcMethodParams<M>,
    scope: EvidenceScope,
  ) => value is R;
  readonly commit: (query: AuditQuery<RpcMethodParams<M>, R>) => void;
  readonly subjectCurrent?: (state: S) => boolean;
}

/**
 * @aiPurpose Own canonical Review queries using the application's store and freshness authority.
 * @aiUsage Inject Issue refresh/selection for promotion handoff without exposing the whole application.
 */
export function createAuditDiagnostics<Token, S extends AuditWorkspaceState>(
  context: AuditContext<Token, S>,
  host: AuditHostCommands,
): Omit<AuditCommands, "runComponentAudit" | "retryComponentAudit"> {
  const { refreshReviewReadiness } = host;
  async function request<M extends ReviewMethod, R extends { status: string }>(
    spec: ReviewRequest<M, R, S>,
  ): Promise<R | null> {
    context.assertActive();
    const state = context.store.getState();
    const scope = getReviewScope(state);
    if (scope === null || reviewAccess(state, spec.key) !== "ready") return null;
    if (!spec.validParams(spec.params)) throw applicationValidationError("Invalid review request");
    context.freshness.invalidate(spec.channel);
    const token = context.freshness.begin(spec.channel, { sessionId: scope.sessionId });
    const query = { params: spec.params, scope };
    const isCurrent = () => {
      const current = context.store.getState();
      return (
        !context.isDisposed() &&
        Object.is(current.reviewInsights[spec.key].params, spec.params) &&
        context.freshness.isCurrent(token, current) &&
        reviewAccess(current, spec.key) === "ready" &&
        sameReviewScope(scope, getReviewScope(current)) &&
        (spec.subjectCurrent?.(current) ?? true)
      );
    };
    spec.commit({ ...query, resource: { status: "loading" } });
    try {
      const result = await context.transport.request({
        method: spec.method,
        params: spec.params,
        sessionId: scope.sessionId,
      });
      if (!isCurrent()) return null;
      if (!spec.validResult(result, spec.params, scope))
        throw applicationValidationError("Invalid correlated review response");
      spec.commit({
        ...query,
        resource: { status: result.status === "empty" ? "empty" : "ready", data: result },
      });
      if (result.status === "unavailable") await refreshReviewReadiness();
      return result;
    } catch (error) {
      if (isCurrent()) {
        const failure = normalizeApplicationFailure(error);
        spec.commit({ ...query, resource: { status: "error", failure } });
        if (failure.code === "METHOD_NOT_FOUND") await refreshReviewReadiness();
      }
      return null;
    }
  }

  return {
    refreshReviewReadiness,
    async loadAuditRun(runId) {
      // Manual lookup supersedes pending execution without invoking a new audit.
      context.freshness.invalidate("component-audit");
      if (context.store.getState().reviewInsights.execution.resource.status === "loading") {
        context.store.dispatch({
          type: "review.insight.changed",
          key: "execution",
          query: { scope: null, params: null, resource: { status: "idle" } },
        });
      }
      const componentId = context.store.getState().selectedComponentId;
      const params: GetAuditRunParams = { runId, limit: DEFAULT_AUDIT_FINDING_LIMIT };
      await request({
        key: "audit",
        channel: "review-audit",
        method: RPC_METHODS.getAuditRun,
        params,
        validParams: isGetAuditRunParams,
        validResult: isGetAuditRunResult,
        subjectCurrent: (state) => state.selectedComponentId === componentId,
        commit: (query) =>
          context.store.dispatch({
            type: "review.insight.changed",
            key: "audit",
            query: { ...query, componentId },
          }),
      });
    },
    async detectReviewAnomalies() {
      const componentId = context.store.getState().selectedComponentId;
      if (componentId === null) return;
      const params: DetectReviewAnomaliesParams = {
        componentId,
        limit: DEFAULT_AUDIT_FINDING_LIMIT,
      };
      await request({
        key: "anomalies",
        channel: "review-anomalies",
        method: RPC_METHODS.detectReviewAnomalies,
        params,
        validParams: isDetectReviewAnomaliesParams,
        validResult: isDetectReviewAnomaliesResult,
        subjectCurrent: (state) => state.selectedComponentId === componentId,
        commit: (query) =>
          context.store.dispatch({ type: "review.insight.changed", key: "anomalies", query }),
      });
    },
    async promoteFinding(selection) {
      context.assertActive();
      const state = context.store.getState();
      if (state.reviewInsights.promotion.resource.status === "loading") return;
      const source = promotionSource(state, selection);
      if (source === null) return;
      const sourceQuery =
        selection.origin === "audit" ? state.reviewInsights.audit : state.reviewInsights.anomalies;
      const previous = state.reviewInsights.promotion;
      const reusable =
        previous.params !== null &&
        sameReviewScope(previous.scope, getReviewScope(state)) &&
        previous.params.origin === source.origin &&
        previous.params.findingId === source.findingId &&
        previous.params.runId === source.runId &&
        previous.params.issueType === source.issueType &&
        JSON.stringify(previous.params.taxonomy) === JSON.stringify(source.taxonomy);
      const params: PromoteIssueParams =
        reusable && previous.params !== null
          ? previous.params
          : {
              ...source,
              requestId: context.nextId("promotion"),
              requestedAt: context.now(),
              explicit: true,
            };
      const scope = getReviewScope(state);
      const result = await request({
        key: "promotion",
        channel: "review-promotion",
        method: RPC_METHODS.promoteIssue,
        params,
        validParams: isPromoteIssueParams,
        validResult: isPromoteIssueResult,
        subjectCurrent: (current) =>
          (selection.origin === "audit"
            ? current.reviewInsights.audit
            : current.reviewInsights.anomalies) === sourceQuery &&
          promotionSource(current, selection) !== null,
        commit: (query) =>
          context.store.dispatch({ type: "review.insight.changed", key: "promotion", query }),
      });
      if (result === null || (result.status !== "created" && result.status !== "existing")) return;
      const handoff = context.freshness.begin("review-promotion");
      const promotionQuery = context.store.getState().reviewInsights.promotion;
      await host.refreshIssues();
      if (
        !context.isDisposed() &&
        context.freshness.isCurrent(handoff, context.store.getState()) &&
        context.store.getState().reviewInsights.promotion === promotionQuery &&
        reviewAccess(context.store.getState(), "promotion") === "ready" &&
        sameReviewScope(scope, getReviewScope(context.store.getState())) &&
        (selection.origin === "audit"
          ? context.store.getState().reviewInsights.audit
          : context.store.getState().reviewInsights.anomalies) === sourceQuery &&
        promotionSource(context.store.getState(), selection) !== null
      ) {
        await host.selectIssue(result.issue.id);
      }
    },
  };
}

function promotionSource(
  state: AuditWorkspaceState,
  selection: AuditPromotionSelection,
): Omit<PromoteIssueParams, "requestId" | "requestedAt" | "explicit"> | null {
  if (reviewAccess(state, selection.origin === "audit" ? "audit" : "anomalies") !== "ready")
    return null;
  const query =
    selection.origin === "audit" ? state.reviewInsights.audit : state.reviewInsights.anomalies;
  if (!sameReviewScope(query.scope, getReviewScope(state))) return null;
  if (query.resource.status !== "ready" && query.resource.status !== "empty") return null;
  const result = query.resource.data;
  if (result.status === "unavailable" || result.status === "not-found") return null;
  if (selection.origin === "audit" && "findings" in result) {
    if (query.componentId !== undefined && query.componentId !== state.selectedComponentId)
      return null;
    if (result.run.status !== "completed") return null;
    const finding = result.findings.find((item) => item.id === selection.findingId);
    if (finding === undefined) return null;
    if (finding.status !== "open" && finding.status !== "unreviewed") return null;
    const promotion = state.reviewInsights.promotion;
    if (
      promotion.params?.findingId === finding.id &&
      promotion.params.runId === result.run.id &&
      promotion.resource.status === "ready" &&
      (promotion.resource.data.status === "not-found" ||
        (promotion.resource.data.status === "unavailable" &&
          (promotion.resource.data.reason === "stale-generation" ||
            promotion.resource.data.reason === "session-unavailable")))
    )
      return null;
    return {
      origin: "audit",
      findingId: finding.id,
      runId: result.run.id,
      issueType: selection.issueType,
      taxonomy: finding.taxonomy ?? {
        domain: selection.domain,
        source: "audit_promotion",
        category: finding.category,
      },
    };
  }
  if (
    selection.origin === "visual-anomaly" &&
    "anomalies" in result &&
    result.componentId === state.selectedComponentId
  ) {
    const finding = result.anomalies.find((item) => item.id === selection.findingId);
    if (finding === undefined) return null;
    return {
      origin: "visual-anomaly",
      findingId: finding.id,
      issueType: selection.issueType,
      taxonomy: { domain: selection.domain, source: "visual-anomaly", category: finding.type },
    };
  }
  return null;
}
