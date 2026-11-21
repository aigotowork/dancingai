import {
  type AuditEvidenceResult,
  type AuditRequest,
  type AuditRunner,
  auditFindingLimit,
  normalizeAuditResult,
  runAudit as runAuditCore,
  unavailableAudit,
} from "../../audit/index.js";
import type {
  DetectVisualAnomaliesParams,
  DetectVisualAnomaliesResult,
  EvidenceScope,
  RunComponentAuditParams,
  RunComponentAuditResult,
} from "@dancingai/inspection-contracts/protocol";
import { DEFAULT_AUDIT_FINDING_LIMIT } from "@dancingai/inspection-contracts/protocol";
import type { ComponentDebugBus, RuntimeIssue } from "../../runtime/core/index.js";
import type { ReactProviderPortLease } from "../../runtime/react/index.js";
import type { IssuePromotionRequest, ReviewScope } from "@dancingai/inspection-contracts/values";
import type { ClientRuntimeEvidenceLifecycle } from "../evidence/runtime-evidence-lifecycle.js";
import { mapAuditFindings } from "./audit-retained-projection.js";
import type {
  ClientAuditRunProvider,
  ClientAuditRunProviderResult,
  ClientIssuePromotionProvider,
  ClientIssuePromotionProviderResult,
} from "./providers.js";
import type { ClientRuntimeReviewSessionLifecycle } from "./runtime-review-session-lifecycle.js";

export interface RetainedSourceIdentityPort {
  acquireProviderPorts(): ReactProviderPortLease | undefined;
  isProviderContextCurrent(registryGeneration?: number): boolean;
}

/**
 * @aiPurpose Supply Client-owned identity, sessions and Core retention for request-time evidence.
 * @aiUsage Compose internally with a synchronous raw audit runner or the default Audit Core runner.
 */
export interface ClientRetainedSourceLifecycleOptions {
  readonly bus: Pick<
    ComponentDebugBus,
    | "beginSourceCapture"
    | "retainAuditRun"
    | "getAuditRun"
    | "retainVisualAnomalies"
    | "promoteIssue"
  >;
  readonly identity: RetainedSourceIdentityPort;
  readonly sessions: ClientRuntimeReviewSessionLifecycle;
  readonly runtimeEvidence?: Pick<ClientRuntimeEvidenceLifecycle, "detectVisualAnomalies">;
  readonly projectId: string;
  readonly document?: Document;
  readonly now?: () => number;
  /** Synchronous raw audit producer; Audit Core validates its output before retention. */
  readonly auditRunner?: AuditRunner;
}

/** Installation lifetime bound: admitted IDs are never forgotten before disposal. */
export const MAX_COMPONENT_AUDIT_REQUESTS = 256;

type AuditTerminal =
  | { readonly runId: string }
  | { readonly unknown: true }
  | Exclude<RunComponentAuditResult, { status: "completed" | "existing" }>;

/**
 * @aiPurpose Pair validated audit facts with an optional Core-assigned retained run identity.
 * @aiUsage Read audit status before lookup; absent confidence represents absent producer evidence.
 */
export interface RetainedAuditCollection {
  readonly audit: AuditEvidenceResult;
  readonly runId?: string;
}

/**
 * @aiPurpose Own request-time audit/anomaly retention and source-backed lookup and promotion.
 * @aiUsage Route current-session requests through this installation-owned lifecycle and dispose it on teardown.
 */
export interface ClientRetainedSourceLifecycle {
  readonly auditProvider: ClientAuditRunProvider;
  readonly promotionProvider: ClientIssuePromotionProvider;
  runComponentAudit(
    _params: RunComponentAuditParams,
    scope: EvidenceScope,
    signal: AbortSignal,
  ): Promise<RunComponentAuditResult>;
  detectVisualAnomalies(
    params: DetectVisualAnomaliesParams,
    scope: EvidenceScope,
    signal: AbortSignal,
  ): Promise<DetectVisualAnomaliesResult>;
  dispose(): void;
}

/**
 * @aiPurpose Compose validated audit and anomaly evidence with Core retention authority.
 * @aiUsage Create internally once per installation; keep capture freshness and disposal under Client ownership.
 */
export function createClientRetainedSourceLifecycle(
  options: ClientRetainedSourceLifecycleOptions,
): ClientRetainedSourceLifecycle {
  const now = options.now ?? Date.now;
  const document = options.document;
  const auditRunner = options.auditRunner ?? runAuditCore;
  const inFlightTriggers = new Map<
    string,
    { fingerprint: string; promise: Promise<RunComponentAuditResult> }
  >();
  const terminalTriggers = new Map<
    string,
    {
      fingerprint: string;
      result: AuditTerminal;
    }
  >();
  let disposed = false;

  const lifecycle: ClientRetainedSourceLifecycle = {
    auditProvider: { getAuditRun },
    promotionProvider: { promote, promoteWithReceipt: promote },
    runComponentAudit,
    detectVisualAnomalies,
    dispose,
  };
  return lifecycle;

  async function runComponentAudit(
    params: RunComponentAuditParams,
    scope: EvidenceScope,
    signal: AbortSignal,
  ): Promise<RunComponentAuditResult> {
    const maxFindings = params.maxFindings ?? DEFAULT_AUDIT_FINDING_LIMIT;
    const identity = {
      ...scope,
      componentId: params.componentId,
      requestId: params.requestId,
      maxFindings,
    };
    if (disposed) return { ...identity, status: "unavailable", reason: "disposed" };
    if (signal.aborted) return { ...identity, status: "unavailable", reason: "stale-generation" };
    const session = options.sessions.getSnapshot();
    if (
      session.disposed ||
      session.sessionId !== scope.sessionId ||
      scope.projectId !== options.projectId
    )
      return { ...identity, status: "unavailable", reason: "session-unavailable" };
    const fingerprint = JSON.stringify({ ...identity });
    const terminal = terminalTriggers.get(params.requestId);
    if (terminal !== undefined) {
      if (terminal.fingerprint !== fingerprint) return { ...identity, status: "conflict" };
      if ("unknown" in terminal.result) throw new Error("Original audit outcome is unknown");
      if (!("runId" in terminal.result)) return { ...terminal.result };
      const retained = options.bus.getAuditRun({
        scope,
        runId: terminal.result.runId,
        limit: maxFindings,
      });
      if (retained.status === "not-found" || retained.status === "expired") {
        terminal.result = { ...identity, ...retained };
        return { ...terminal.result };
      }
      if (retained.status === "unavailable")
        return {
          ...identity,
          status: "unavailable",
          reason: mapTriggerSourceReason(retained.reason),
        };
      if (retained.run.status !== "completed")
        return { ...identity, status: "unavailable", reason: "collection-failed" };
      return {
        ...identity,
        status: "existing",
        run: retained.run,
        truncated: retained.truncated,
        limitations: [...retained.limitations],
      };
    }
    const active = inFlightTriggers.get(params.requestId);
    if (active !== undefined) {
      if (active.fingerprint !== fingerprint) return { ...identity, status: "conflict" };
      await active.promise;
      return runComponentAudit(params, scope, signal);
    }
    if (terminalTriggers.size + inFlightTriggers.size >= MAX_COMPONENT_AUDIT_REQUESTS)
      return { ...identity, status: "unavailable", reason: "capacity" };
    // Reserve before invoking even a synchronous/reentrant producer.
    const promise = Promise.resolve().then(() => collectComponentAudit(scope, signal, identity));
    inFlightTriggers.set(params.requestId, { fingerprint, promise });
    try {
      const result = await promise;
      if (!disposed)
        terminalTriggers.set(params.requestId, {
          fingerprint,
          result: "run" in result ? { runId: result.run.id } : { ...result },
        });
      if (disposed) return { ...identity, status: "unavailable", reason: "disposed" };
      if (signal.aborted || options.sessions.getSnapshot().epoch !== session.epoch)
        return { ...identity, status: "unavailable", reason: "stale-generation" };
      return result;
    } catch (error) {
      if (!disposed)
        terminalTriggers.set(params.requestId, { fingerprint, result: { unknown: true } });
      throw error;
    } finally {
      inFlightTriggers.delete(params.requestId);
    }
  }

  async function collectComponentAudit(
    scope: EvidenceScope,
    signal: AbortSignal,
    identity: {
      projectId: string;
      sessionId: string;
      componentId: string;
      requestId: string;
      maxFindings: number;
    },
  ): Promise<RunComponentAuditResult> {
    if (disposed) return { ...identity, status: "unavailable", reason: "disposed" };
    if (signal.aborted) return { ...identity, status: "unavailable", reason: "stale-generation" };
    const capture = options.bus.beginSourceCapture(scope as ReviewScope);
    if (capture.status !== "ready")
      return { ...identity, status: "unavailable", reason: mapTriggerSourceReason(capture.reason) };
    if (!isFresh(scope, capture.capture.registryGeneration))
      return { ...identity, status: "unavailable", reason: "stale-generation" };
    const startedAt = now();
    const audit = collectAudit({ maxFindings: identity.maxFindings, signal });
    if (disposed) return { ...identity, status: "unavailable", reason: "disposed" };
    if (signal.aborted || !isFresh(scope, capture.capture.registryGeneration))
      return { ...identity, status: "unavailable", reason: "stale-generation" };
    if (audit.status === "unavailable")
      return { ...identity, status: "unavailable", reason: "collection-failed" };
    const mappedFindings = mapAuditFindings(audit, options.identity, document, startedAt);
    const findings = mappedFindings.filter(
      (finding) =>
        finding.target?.type === "component" && finding.target.componentId === identity.componentId,
    );
    // A component-triggered audit cannot claim a successful empty run when the
    // collector produced findings but Runtime React could not prove any target
    // belongs to the requested mounted component.
    if (audit.findings.length > 0 && findings.length === 0) {
      return { ...identity, status: "unavailable", reason: "projection-unavailable" };
    }
    const limitations =
      findings.length < mappedFindings.length
        ? [...audit.limitations, "component-association-incomplete"]
        : [...audit.limitations];
    const finishedAt = now();
    if (signal.aborted || !isFresh(scope, capture.capture.registryGeneration))
      return { ...identity, status: "unavailable", reason: "stale-generation" };
    const retained = options.bus.retainAuditRun({
      capture: capture.capture,
      run: {
        status: "completed",
        startedAt,
        finishedAt,
        truncated: audit.truncated,
        limitations,
      },
      findings,
    });
    if (retained.status === "unavailable")
      return {
        ...identity,
        status: "unavailable",
        reason: mapTriggerSourceReason(retained.reason),
      };
    if (retained.status === "not-found" || retained.status === "expired") {
      return { ...identity, ...retained };
    }
    return {
      ...identity,
      status: "completed",
      run: retained.run,
      truncated: retained.truncated,
      limitations: [...retained.limitations],
    };
  }

  async function detectVisualAnomalies(
    params: DetectVisualAnomaliesParams,
    scope: EvidenceScope,
    signal: AbortSignal,
  ): Promise<DetectVisualAnomaliesResult> {
    if (options.runtimeEvidence === undefined) {
      throw new Error("Runtime visual evidence is unavailable");
    }
    const capture = options.bus.beginSourceCapture(scope as ReviewScope);
    if (capture.status !== "ready")
      throw new Error(`Source capture unavailable: ${capture.reason}`);
    const result = await options.runtimeEvidence.detectVisualAnomalies(params, scope, signal);
    if (!isFresh(scope, capture.capture.registryGeneration) || signal.aborted) {
      throw new Error("Visual anomaly result is stale");
    }
    const drafts = result.anomalies
      .map((anomaly) => {
        if (anomaly.target.type !== "component" || anomaly.target.componentId === undefined)
          return undefined;
        const componentId = anomaly.target.componentId;
        return {
          type: anomaly.type,
          severity: anomaly.severity,
          confidence: anomaly.confidence,
          message: anomaly.message,
          target: { type: "component" as const, componentId },
          measurements: anomaly.measurements.map(({ name, value, unit }) => ({
            name,
            value,
            ...(unit === undefined ? {} : { unit }),
          })),
          limitations: anomaly.limitations.map((item) => item.message),
          observedAt: result.capturedAt,
        };
      })
      .filter((draft): draft is NonNullable<typeof draft> => draft !== undefined);
    const retained = options.bus.retainVisualAnomalies({
      capture: capture.capture,
      anomalies: drafts,
      truncated: result.truncated,
      limitations: result.limitations.map((item) => item.message),
    });
    if (retained.status === "unavailable")
      throw new Error(`Anomaly retention unavailable: ${retained.reason}`);
    const retainedIds = retained.anomalies.map((anomaly) => anomaly.id);
    let retainedIndex = 0;
    return {
      ...result,
      anomalies: result.anomalies.map((anomaly) =>
        anomaly.target.type !== "component" || anomaly.target.componentId === undefined
          ? anomaly
          : { ...anomaly, id: retainedIds[retainedIndex++] ?? anomaly.id },
      ),
    };
  }

  function getAuditRun(
    request: Parameters<ClientAuditRunProvider["getAuditRun"]>[0],
  ): ClientAuditRunProviderResult {
    if (disposed) return { status: "unavailable", reason: "disposed" };
    const result = options.bus.getAuditRun({
      scope: request.scope as ReviewScope,
      runId: request.runId,
      limit: request.limit,
    });
    if (result.status === "not-found" || result.status === "expired")
      return { status: "not-found" };
    if (result.status === "unavailable")
      return { status: "unavailable", reason: mapSourceReason(result.reason) };
    if (result.run.status !== "completed")
      return { status: "unavailable", reason: "collection-failed" };
    return {
      status: "ok",
      run: result.run,
      findings: result.findings,
      limitations: [...result.limitations],
      truncated: result.truncated,
    };
  }

  async function promote(
    request: Parameters<ClientIssuePromotionProvider["promote"]>[0],
  ): Promise<ClientIssuePromotionProviderResult> {
    if (disposed || request.signal.aborted) return { status: "unavailable", reason: "disposed" };
    const { runId, ...input } = request.promotion;
    const promotion: IssuePromotionRequest = {
      ...input,
      ...(runId === undefined ? {} : { runId }),
    };
    const result = await options.bus.promoteIssue(promotion);
    if (result.status === "created" || result.status === "existing")
      return {
        status: result.status,
        issue: result.issue as RuntimeIssue,
        lifecycle: result.lifecycle,
      };
    if (result.status === "not-found" || result.status === "expired")
      return { status: "not-found" };
    return { status: "unavailable", reason: "provider-unavailable" };
  }

  function isFresh(scope: EvidenceScope, registryGeneration: number): boolean {
    const session = options.sessions.getSnapshot();
    return (
      !disposed &&
      !session.disposed &&
      session.sessionId === scope.sessionId &&
      options.identity.isProviderContextCurrent(registryGeneration)
    );
  }

  function collectAudit(request: AuditRequest): AuditEvidenceResult {
    if (disposed) return unavailableAudit("audit-adapter-disposed");
    if (request.signal?.aborted) return unavailableAudit("request-aborted");
    if (document === undefined) return unavailableAudit("document-unavailable");
    try {
      const maximum = auditFindingLimit(request.maxFindings);
      const raw = auditRunner(document, { maxFindings: maximum });
      if (request.signal?.aborted) return unavailableAudit("request-aborted");
      return normalizeAuditResult(raw, maximum);
    } catch {
      return unavailableAudit("audit-runner-failed");
    }
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    inFlightTriggers.clear();
    terminalTriggers.clear();
  }
}

function mapTriggerSourceReason(reason: string) {
  return reason === "capacity" ? "capacity" : mapSourceReason(reason);
}

function mapSourceReason(
  reason: string,
):
  | "provider-unavailable"
  | "session-unavailable"
  | "disposed"
  | "stale-generation"
  | "collection-failed"
  | "projection-unavailable" {
  if (reason === "disposed") return "disposed";
  if (reason === "session-unavailable" || reason === "scope-mismatch") return "session-unavailable";
  if (reason === "capture-invalidated") return "stale-generation";
  return "provider-unavailable";
}
