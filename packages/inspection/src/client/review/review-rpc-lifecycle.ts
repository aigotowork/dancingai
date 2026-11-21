import type { DetectVisualAnomaliesParams, DetectVisualAnomaliesResult } from "@dancingai/inspection-contracts/protocol";
import { isRunPageAuditParams, isRunPageAuditResult, type RunPageAuditParams, type RunPageAuditResult } from "@dancingai/inspection-contracts/protocol";
import {
  type AuditRun,
  type DetectReviewAnomaliesParams,
  type DetectReviewAnomaliesResult,
  type EvidenceScope,
  type GetAuditRunParams,
  type GetAuditRunResult,
  type GetReviewContextParams,
  type GetReviewContextResult,
  type IssueCaptureReceipt,
  isDetectReviewAnomaliesParams,
  isDetectReviewAnomaliesResult,
  isGetAuditRunParams,
  isGetAuditRunResult,
  isGetReviewContextParams,
  isGetReviewContextResult,
  isPromoteIssueCaptureResult,
  isPromoteIssueParams,
  isPromoteIssueResult,
  isRunComponentAuditParams,
  isRunComponentAuditResult,
  type PromoteIssueCaptureResult,
  type PromoteIssueParams,
  type PromoteIssueResult,
  type ReviewUnavailableReason,
  RPC_METHODS,
  type RunComponentAuditParams,
  type RunComponentAuditResult,
} from "@dancingai/inspection-contracts/protocol";
import type { ComponentDebugBus } from "../../runtime/core/index.js";
import type { RuntimeWsConnection } from "../../transport/index.js";
import type { ClientRuntimeEvidenceLifecycle } from "../evidence/runtime-evidence-lifecycle.js";
import { createIssueProtocolProjection } from "../issues/issue-protocol-projection.js";
import { projectAuditFinding } from "./audit-finding-projection.js";
import type {
  ClientAuditRunProvider,
  ClientAuditRunProviderResult,
  ClientIssuePromotionProvider,
} from "./providers.js";
import type { ClientRuntimeReviewSessionLifecycle } from "./runtime-review-session-lifecycle.js";

const REVIEW_CAPABILITIES = {
  context: RPC_METHODS.getReviewContext,
  audit: RPC_METHODS.getAuditRun,
  auditTrigger: RPC_METHODS.runComponentAudit,
  pageAuditTrigger: RPC_METHODS.runPageAudit,
  anomaly: RPC_METHODS.detectReviewAnomalies,
  promotion: RPC_METHODS.promoteIssue,
} as const;

/**
 * @aiPurpose Supply Core, session and provider authorities to internal Review RPC composition.
 * @aiUsage Bind providers and explicit readiness through the Client installation.
 */
export interface ClientCanonicalReviewRpcLifecycleOptions {
  readonly bus: Pick<ComponentDebugBus, "getReviewContext" | "registerRuntimeCapability"> & Partial<Pick<ComponentDebugBus, "delegateAnnotation" | "getCapturedAnnotation">>;
  readonly projectId: string;
  readonly sessions: ClientRuntimeReviewSessionLifecycle;
  readonly runtimeEvidence?: Pick<ClientRuntimeEvidenceLifecycle, "detectVisualAnomalies">;
  readonly auditProvider?: ClientAuditRunProvider;
  readonly auditTrigger?: {
    runComponentAudit(
      params: RunComponentAuditParams,
      scope: EvidenceScope,
      signal: AbortSignal,
    ): Promise<RunComponentAuditResult>;
  };
  readonly promotionProvider?: ClientIssuePromotionProvider;
  readonly pageAuditTrigger?: { runPageAudit(params: RunPageAuditParams, scope: EvidenceScope, signal: AbortSignal): Promise<RunPageAuditResult> };
  /** Keeps audit handlers available while independently withdrawing their provider capability. */
  readonly auditEnabled?: boolean;
  /** False until installation-scoped visual evidence has acquired its provider lease. */
  readonly anomalyReady?: boolean;
}

/**
 * @aiPurpose Own Review handlers and capabilities for the current connection epoch.
 * @aiUsage Activate internally, rebind on connection replacement, and dispose with Client.
 */
export interface ClientCanonicalReviewRpcLifecycle {
  activate(): unknown;
  setAuditEnabled(enabled: boolean): void;
  setProviderReadiness(readiness: {
    readonly anomaly?: boolean;
    readonly audit?: boolean;
    readonly promotion?: boolean;
  }): void;
  bindConnection(connection: RuntimeWsConnection): void;
  unbindConnection(): unknown;
  dispose(): unknown;
}

interface Binding {
  readonly connection: RuntimeWsConnection;
  readonly epoch: number;
  readonly controller: AbortController;
  readonly unregister: Array<() => void>;
  readonly releases: Map<string, () => void>;
  unsubscribeLifecycle: () => void;
  terminal: boolean;
}

/** Owns the Version 4 review handlers for one installation and current transport epoch. */
export function createClientCanonicalReviewRpcLifecycle(
  options: ClientCanonicalReviewRpcLifecycleOptions,
): ClientCanonicalReviewRpcLifecycle {
  const projection = createIssueProtocolProjection(options.projectId);
  const readiness = {
    anomaly: options.anomalyReady === true && options.runtimeEvidence !== undefined,
    audit: options.auditEnabled !== false && options.auditProvider !== undefined,
    promotion: options.promotionProvider !== undefined,
  };
  let active = false;
  let disposed = false;
  let epoch = 0;
  let auditEnabled = options.auditEnabled !== false;
  let auditProviderReady = options.auditProvider !== undefined;
  let auditEpoch = 0;
  let binding: Binding | undefined;
  const unsubscribeSessions = options.sessions.subscribe(() => {
    if (binding !== undefined && active) syncCapabilities(binding);
  });

  return {
    activate,
    setAuditEnabled,
    setProviderReadiness,
    bindConnection,
    unbindConnection,
    dispose,
  };

  function activate(): unknown {
    if (disposed) throw new Error("Cannot activate disposed canonical Review RPC lifecycle");
    if (active) return undefined;
    active = true;
    try {
      if (binding !== undefined) registerBinding(binding);
      return undefined;
    } catch (error) {
      active = false;
      if (binding !== undefined) cleanup(binding);
      return error;
    }
  }

  function setProviderReadiness(next: {
    readonly anomaly?: boolean;
    readonly audit?: boolean;
    readonly promotion?: boolean;
  }): void {
    if (disposed) return;
    if (next.anomaly !== undefined)
      readiness.anomaly = next.anomaly && options.runtimeEvidence !== undefined;
    if (next.audit !== undefined) {
      auditProviderReady = next.audit && options.auditProvider !== undefined;
      readiness.audit = auditEnabled && auditProviderReady;
    }
    if (next.promotion !== undefined)
      readiness.promotion = next.promotion && options.promotionProvider !== undefined;
    const current = binding;
    if (current !== undefined && active) syncCapabilities(current);
  }

  function setAuditEnabled(enabled: boolean): void {
    if (disposed || auditEnabled === enabled) return;
    auditEnabled = enabled;
    auditEpoch = nextEpoch(auditEpoch);
    readiness.audit = auditEnabled && auditProviderReady;
    const current = binding;
    if (current !== undefined && active) syncCapabilities(current);
  }

  function bindConnection(connection: RuntimeWsConnection): void {
    if (disposed) throw new Error("Cannot bind disposed canonical Review RPC lifecycle");
    if (binding !== undefined) throw new Error("Canonical Review RPC connection is already bound");
    const current: Binding = {
      connection,
      epoch: ++epoch,
      controller: new AbortController(),
      unregister: [],
      releases: new Map(),
      unsubscribeLifecycle: () => undefined,
      terminal: false,
    };
    binding = current;
    try {
      if (connection.sessionId !== undefined) options.sessions.replace(connection.sessionId);
      current.unsubscribeLifecycle = connection.subscribeLifecycle((observation) => {
        if (!isCurrent(current)) return;
        if (observation.state === "ready") {
          options.sessions.replace(observation.sessionId);
          syncCapabilities(current);
          return;
        }
        options.sessions.replace(undefined);
        current.terminal = true;
        current.controller.abort();
        cleanup(current);
      });
      if (active) registerBinding(current);
    } catch (error) {
      const cleanupError = unbindConnection();
      throw cleanupError ?? error;
    }
  }

  function registerBinding(current: Binding): void {
    try {
      current.unregister.push(
        current.connection.registerHandler(RPC_METHODS.getReviewContext, (input) =>
          getReviewContext(current, input),
        ),
      );
      current.unregister.push(
        current.connection.registerHandler(RPC_METHODS.getAuditRun, (input) =>
          getAuditRun(current, input),
        ),
      );
      if (options.auditTrigger !== undefined) {
        current.unregister.push(
          current.connection.registerHandler(RPC_METHODS.runComponentAudit, (input) =>
            runComponentAudit(current, input),
          ),
        );
      }
      if (options.pageAuditTrigger !== undefined) current.unregister.push(
        current.connection.registerHandler(RPC_METHODS.runPageAudit, input => runPageAudit(current, input)),
      );
      current.unregister.push(
        current.connection.registerHandler(RPC_METHODS.detectReviewAnomalies, (input) =>
          detectReviewAnomalies(current, input),
        ),
      );
      current.unregister.push(
        current.connection.registerHandler(RPC_METHODS.promoteIssue, (input) =>
          promoteIssue(current, input),
        ),
      );
      if (options.promotionProvider?.promoteWithReceipt !== undefined) {
        current.unregister.push(
          current.connection.registerHandler(RPC_METHODS.promoteIssueCapture, (input) =>
            promoteIssue(current, input, true),
          ),
        );
      }
      syncCapabilities(current);
    } catch (error) {
      cleanup(current);
      throw error;
    }
  }

  function syncCapabilities(current: Binding): void {
    const session = options.sessions.getSnapshot();
    const desired = new Set<string>();
    if (!session.disposed && session.sessionId !== undefined) {
      // Capability tokens describe registered dispatch. Provider readiness is
      // reflected by the typed unavailable result from the handler itself.
      for (const capability of Object.values(REVIEW_CAPABILITIES)) {
        if (capability === REVIEW_CAPABILITIES.pageAuditTrigger && options.pageAuditTrigger === undefined) continue;
        if (capability === REVIEW_CAPABILITIES.auditTrigger && options.auditTrigger === undefined)
          continue;
        if (
          capability !== REVIEW_CAPABILITIES.audit &&
          capability !== REVIEW_CAPABILITIES.auditTrigger
          && capability !== REVIEW_CAPABILITIES.pageAuditTrigger
        ) {
          desired.add(capability);
        } else if (auditEnabled) {
          desired.add(capability);
        }
      }
    }
    for (const [name, release] of [...current.releases]) {
      if (desired.has(name)) continue;
      current.releases.delete(name);
      release();
    }
    for (const name of desired) {
      if (current.releases.has(name)) continue;
      current.releases.set(name, options.bus.registerRuntimeCapability(name));
    }
  }

  function unbindConnection(): unknown {
    const current = binding;
    if (current === undefined) return undefined;
    binding = undefined;
    epoch += 1;
    current.terminal = true;
    current.controller.abort();
    return cleanup(current);
  }

  function dispose(): unknown {
    if (disposed) return undefined;
    disposed = true;
    active = false;
    unsubscribeSessions();
    return unbindConnection();
  }

  function getReviewContext(current: Binding, input: unknown): GetReviewContextResult {
    assertCurrent(current);
    if (!isGetReviewContextParams(input)) throw new TypeError("Invalid get_review_context params");
    const params: GetReviewContextParams = input;
    const scope = requireScope(current);
    const result = options.bus.getReviewContext(params.issueId);
    const projected = mapReviewContext(result, params, scope);
    assertCurrentScope(current, scope);
    if (!isGetReviewContextResult(projected, params, scope)) {
      throw new TypeError("Invalid get_review_context result");
    }
    return projected;
  }

  async function getAuditRun(current: Binding, input: unknown): Promise<GetAuditRunResult> {
    assertCurrent(current);
    if (!isGetAuditRunParams(input)) throw new TypeError("Invalid get_audit_run params");
    const params: GetAuditRunParams = input;
    const scope = requireScope(current);
    const requestAuditEpoch = auditEpoch;
    const limit = params.limit ?? 50;
    let projected: GetAuditRunResult;
    if (options.auditProvider === undefined || !readiness.audit) {
      projected = unavailable(scope, { runId: params.runId, limit }, "provider-unavailable");
    } else {
      try {
        const result = await options.auditProvider.getAuditRun({
          runId: params.runId,
          limit,
          scope,
          signal: current.controller.signal,
        });
        projected =
          requestAuditEpoch === auditEpoch && readiness.audit
            ? mapAuditRun(result, params, scope, limit)
            : unavailable(scope, { runId: params.runId, limit }, "provider-unavailable");
      } catch {
        projected = unavailable(scope, { runId: params.runId, limit }, "collection-failed");
      }
    }
    assertCurrentScope(current, scope);
    if (!isGetAuditRunResult(projected, params, scope)) {
      throw new TypeError("Invalid get_audit_run result");
    }
    return projected;
  }

  async function runPageAudit(current: Binding, input: unknown): Promise<RunPageAuditResult> {
    assertCurrent(current);
    if (!isRunPageAuditParams(input)) throw new TypeError("Invalid run_page_audit params");
    const scope = requireScope(current), requestAuditEpoch = auditEpoch;
    const absent = (reason: "provider-unavailable" | "collection-failed"): RunPageAuditResult => ({ ...scope, requestId: input.requestId, maxFindings: input.maxFindings ?? 50, status: "unavailable", reason });
    let result: RunPageAuditResult;
    try {
      result = options.pageAuditTrigger && readiness.audit
        ? await options.pageAuditTrigger.runPageAudit(input, scope, current.controller.signal)
        : absent("provider-unavailable");
    } catch { result = absent("collection-failed"); }
    assertCurrentScope(current, scope);
    if (requestAuditEpoch !== auditEpoch || !readiness.audit) result = absent("provider-unavailable");
    if (!isRunPageAuditResult(result, input, scope)) throw new TypeError("Invalid run_page_audit result");
    return result;
  }

  async function runComponentAudit(
    current: Binding,
    input: unknown,
  ): Promise<RunComponentAuditResult> {
    assertCurrent(current);
    if (!isRunComponentAuditParams(input)) {
      throw new TypeError("Invalid run_component_audit params");
    }
    const params: RunComponentAuditParams = input;
    const scope = requireScope(current);
    const requestAuditEpoch = auditEpoch;
    const maxFindings = params.maxFindings ?? 50;
    let projected: RunComponentAuditResult;
    if (options.auditTrigger === undefined || !readiness.audit) {
      projected = {
        ...scope,
        componentId: params.componentId,
        requestId: params.requestId,
        maxFindings,
        status: "unavailable",
        reason: "provider-unavailable",
      };
    } else {
      try {
        const result = await options.auditTrigger.runComponentAudit(
          params,
          scope,
          current.controller.signal,
        );
        projected =
          requestAuditEpoch === auditEpoch && readiness.audit
            ? result
            : {
                ...scope,
                componentId: params.componentId,
                requestId: params.requestId,
                maxFindings,
                status: "unavailable",
                reason: "provider-unavailable",
              };
      } catch {
        projected = {
          ...scope,
          componentId: params.componentId,
          requestId: params.requestId,
          maxFindings,
          status: "unavailable",
          reason: "collection-failed",
        };
      }
    }
    assertCurrentScope(current, scope);
    if (!isRunComponentAuditResult(projected, params, scope)) {
      throw new TypeError("Invalid run_component_audit result");
    }
    return projected;
  }

  async function detectReviewAnomalies(
    current: Binding,
    input: unknown,
  ): Promise<DetectReviewAnomaliesResult> {
    assertCurrent(current);
    if (!isDetectReviewAnomaliesParams(input))
      throw new TypeError("Invalid detect_review_anomalies params");
    const params: DetectReviewAnomaliesParams = input;
    const scope = requireScope(current);
    let projected: DetectReviewAnomaliesResult;
    if (options.runtimeEvidence === undefined || !readiness.anomaly) {
      projected = unavailable(
        scope,
        { componentId: params.componentId, limit: params.limit ?? 50 },
        "provider-unavailable",
      );
    } else {
      try {
        const visualParams: DetectVisualAnomaliesParams = {
          target: { type: "component", componentId: params.componentId },
          maxAnomalies: Math.min(params.limit ?? 50, 32),
        };
        const result = await options.runtimeEvidence.detectVisualAnomalies(
          visualParams,
          scope,
          current.controller.signal,
        );
        projected = mapReviewAnomalies(result, params, scope);
      } catch {
        projected = unavailable(
          scope,
          { componentId: params.componentId, limit: params.limit ?? 50 },
          "collection-failed",
        );
      }
    }
    assertCurrentScope(current, scope);
    if (!isDetectReviewAnomaliesResult(projected, params, scope)) {
      throw new TypeError("Invalid detect_review_anomalies result");
    }
    return projected;
  }

  async function promoteIssue(
    current: Binding,
    input: unknown,
    capture = false,
  ): Promise<PromoteIssueResult | PromoteIssueCaptureResult> {
    assertCurrent(current);
    if (!isPromoteIssueParams(input)) throw new TypeError("Invalid promote_issue params");
    const params: PromoteIssueParams = input;
    const scope = requireScope(current);
    const promotion = { ...params, scope };
    let projected: PromoteIssueResult;
    let receipt: IssueCaptureReceipt | undefined;
    if (options.promotionProvider === undefined || !readiness.promotion) {
      projected = unavailable(scope, { promotion }, "provider-unavailable");
    } else {
      try {
        const provider = options.promotionProvider;
        const promote = capture ? provider.promoteWithReceipt : provider.promote;
        if (promote === undefined) throw new Error("Receipt producer is unavailable");
        const result = await promote.call(provider, {
          promotion,
          signal: current.controller.signal,
        });
        if (result.status === "created" || result.status === "existing") {
          if (
            result.issue.projectId !== scope.projectId ||
            result.issue.sessionId !== scope.sessionId ||
            result.issue.mutation.clientMutationId !== params.requestId
          ) {
            projected = unavailable(scope, { promotion }, "projection-unavailable");
          } else {
            projected = {
              status: result.status,
              issue: projection.mapIssue(result.issue),
              promotion,
            };
            if (capture && result.lifecycle !== undefined)
              receipt = projection.mapCaptureReceipt(result.issue, result.lifecycle);
          }
        } else if (result.status === "not-found") {
          projected = { status: "not-found", ...scope, promotion };
        } else {
          projected = unavailable(
            scope,
            { promotion },
            result.status === "unavailable" && result.reason !== undefined
              ? result.reason
              : "provider-unavailable",
          );
        }
      } catch {
        projected = unavailable(scope, { promotion }, "collection-failed");
      }
    }
    assertCurrentScope(current, scope);
    if (!isPromoteIssueResult(projected, params, scope)) {
      throw new TypeError("Invalid promote_issue result");
    }
    if (capture) {
      const common = (projected.status === 'created' || projected.status === 'existing') ? options.bus.getCapturedAnnotation?.(projected.issue.id) : undefined;
      const captured = { result: projected, ...(receipt === undefined ? {} : { receipt: {...receipt, ...(common ? {annotation: projection.mapAnnotation(common)} : {})} }) };
      if (!isPromoteIssueCaptureResult(captured, params, scope))
        throw new TypeError("Invalid promote_issue_capture result");
      if ((projected.status === "created" || projected.status === "existing") && receipt) options.bus.delegateAnnotation?.(projected.issue.id);
      return captured;
    }
    return projected;
  }

  function requireScope(current: Binding): EvidenceScope {
    assertCurrent(current);
    const session = options.sessions.getSnapshot();
    if (session.disposed || session.sessionId === undefined) {
      throw new Error("Runtime Review session is unavailable");
    }
    return { projectId: options.projectId, sessionId: session.sessionId };
  }

  function assertCurrentScope(current: Binding, expected: EvidenceScope): void {
    assertCurrent(current);
    const session = options.sessions.getSnapshot();
    if (session.disposed || session.sessionId !== expected.sessionId) {
      throw new Error("Review request session was replaced");
    }
  }

  function isCurrent(current: Binding): boolean {
    return !disposed && binding === current && current.epoch === epoch && !current.terminal;
  }

  function assertCurrent(current: Binding): void {
    if (!isCurrent(current)) throw new Error("Review request belongs to an inactive epoch");
  }
}

function nextEpoch(epoch: number): number {
  return epoch >= Number.MAX_SAFE_INTEGER ? 1 : epoch + 1;
}

function mapReviewContext(
  result: ReturnType<ComponentDebugBus["getReviewContext"]>,
  params: GetReviewContextParams,
  scope: EvidenceScope,
): GetReviewContextResult {
  if (result.status === "empty" || result.status === "found" || result.status === "truncated") {
    if (
      result.context.scope.projectId !== scope.projectId ||
      result.context.scope.sessionId !== scope.sessionId
    ) {
      return unavailable(scope, { issueId: params.issueId }, "session-unavailable");
    }
    return result;
  }
  if (result.status === "not-found")
    return { status: "not-found", ...scope, issueId: params.issueId };
  return unavailable(scope, { issueId: params.issueId }, mapCoreUnavailableReason(result.reason));
}

function mapCoreUnavailableReason(reason: string): ReviewUnavailableReason {
  if (reason === "disposed") return "disposed";
  if (reason === "session-unavailable" || reason === "session-mismatch")
    return "session-unavailable";
  return "projection-unavailable";
}

function mapAuditRun(
  result: ClientAuditRunProviderResult,
  params: GetAuditRunParams,
  scope: EvidenceScope,
  limit: number,
): GetAuditRunResult {
  if (result.status === "not-found")
    return { status: "not-found", ...scope, runId: params.runId, limit };
  if (result.status === "unavailable")
    return unavailable(
      scope,
      { runId: params.runId, limit },
      result.reason ?? "provider-unavailable",
    );
  if (result.run.status !== "completed")
    return unavailable(scope, { runId: params.runId, limit }, "collection-failed");
  const run: AuditRun = { ...result.run, scope };
  const findings = result.findings.map((finding) => projectAuditFinding(finding, scope));
  const truncated =
    result.truncated === true || run.truncated || findings.length < run.findingCount;
  const limitations = [...new Set(result.limitations)];
  if (truncated && limitations.length === 0) limitations.push("audit findings are truncated");
  return {
    status: truncated ? "truncated" : findings.length === 0 ? "empty" : "found",
    ...scope,
    run,
    findings,
    limit,
    truncated,
    limitations,
  };
}

function mapReviewAnomalies(
  result: DetectVisualAnomaliesResult,
  params: DetectReviewAnomaliesParams,
  scope: EvidenceScope,
): DetectReviewAnomaliesResult {
  const limit = params.limit ?? 50;
  const anomalies = result.anomalies
    .filter(
      (anomaly) =>
        anomaly.target.type === "component" && anomaly.target.componentId === params.componentId,
    )
    .map((anomaly) => ({
      id: anomaly.id,
      scope,
      type: anomaly.type,
      severity: anomaly.severity,
      confidence: anomaly.confidence,
      message: anomaly.message,
      target: { type: "component" as const, componentId: params.componentId },
      measurements: anomaly.measurements,
      limitations: anomaly.limitations.map((item) => item.message),
      observedAt: result.capturedAt,
    }));
  const limitations = result.limitations.map((item) => item.message);
  if (anomalies.length !== result.anomalies.length)
    limitations.push("anomaly target identity was unresolved");
  const producerCeiling = Math.min(limit, 32);
  const truncated =
    result.truncated || (limit > producerCeiling && result.anomalies.length >= producerCeiling);
  if (truncated && limitations.length === 0) limitations.push("anomaly findings are truncated");
  return {
    status: truncated ? "truncated" : anomalies.length === 0 ? "empty" : "found",
    ...scope,
    componentId: params.componentId,
    anomalies: anomalies.slice(0, limit),
    limit,
    truncated,
    limitations: [...new Set(limitations)],
  };
}

function unavailable(
  scope: EvidenceScope,
  identity: Record<string, unknown>,
  reason: ReviewUnavailableReason,
): never {
  return { status: "unavailable", ...scope, ...identity, reason } as never;
}

function cleanup(current: Binding): unknown {
  let firstError: unknown;
  try {
    current.unsubscribeLifecycle();
  } catch (error) {
    firstError = error;
  }
  for (const remove of current.unregister.splice(0).reverse()) {
    try {
      remove();
    } catch (error) {
      firstError ??= error;
    }
  }
  for (const release of [...current.releases.values()].reverse()) {
    try {
      release();
    } catch (error) {
      firstError ??= error;
    }
  }
  current.releases.clear();
  return firstError;
}
