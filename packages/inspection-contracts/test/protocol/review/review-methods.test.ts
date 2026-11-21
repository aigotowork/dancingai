import { describe, expect, it } from "vitest";
import {
  type AnomalyEvidence,
  type AuditFinding,
  DEFAULT_AUDIT_FINDING_LIMIT,
  type DetectReviewAnomaliesResult,
  type GetAuditRunResult,
  type GetReviewContextResult,
  type IssueRecord,
  isDetectReviewAnomaliesResult,
  isGetAuditRunResult,
  isGetReviewContextResult,
  isPromoteIssueResult,
  isReviewMethod,
  isRunComponentAuditParams,
  isRunComponentAuditResult,
  isServerListSessionsResult,
  MAX_AUDIT_FINDING_LIMIT,
  PROTOCOL_VERSION,
  type PromoteIssueParams,
  type PromoteIssueResult,
  type ReviewContextProjection,
  RPC_ERROR_CODES,
  RPC_METHODS,
  type RpcRequest,
  type RunComponentAuditSuccess,
  validateReviewRequest,
} from "../../../src/protocol/index.js";

const scope = { projectId: "project:review", sessionId: "session:review" };
const componentId = "component:form";
const issueId = "issue:one";
const runId = "run:one";
const finding = {
  id: "finding:one",
  runId,
  scope,
  category: "accessibility",
  ruleId: "contrast",
  severity: "serious",
  title: "Contrast",
  description: "Low contrast",
  status: "open",
  observedAt: 2,
} satisfies AuditFinding;
const context: ReviewContextProjection = {
  version: 1,
  scope,
  issueId,
  title: "Review",
  sections: [{ key: "summary", title: "Summary", content: "Available" }],
  limitations: [],
  generatedAt: 2,
  truncated: false,
};
const promotion: PromoteIssueParams = {
  requestId: "promotion:one",
  origin: "audit",
  findingId: finding.id,
  runId,
  taxonomy: { domain: "accessibility", source: "audit", tags: ["review"] },
  issueType: "visual_anomaly",
  explicit: true,
  requestedAt: 2,
};
const issue: IssueRecord = {
  id: issueId,
  revision: 1,
  scope,
  type: "visual_anomaly",
  target: { type: "component", componentId },
  component: { id: componentId, useSiteId: `dus_${"a".repeat(32)}`, displayName: "Form" },
  evidence: {
    state: { status: "not-requested" },
    visual: { status: "not-requested" },
    screenshot: { status: "not-requested" },
    operation: { status: "not-requested" },
    browser: { status: "not-requested" },
    anomaly: { status: "not-requested" },
    diff: { status: "not-requested" },
    timeline: { status: "not-requested" },
    limitations: [],
  },
  resolution: { status: "open" },
  createdAt: 3,
};
const anomaly: AnomalyEvidence = {
  id: "anomaly:one",
  scope,
  type: "overflow",
  severity: "warning",
  confidence: "high",
  message: "Overflow",
  target: { type: "component", componentId },
  measurements: [{ name: "overflow", value: 12, unit: "px" }],
  limitations: [],
  observedAt: 2,
};

const auditTrigger = {
  componentId,
  requestId: "audit-request:one",
  explicit: true as const,
};
const auditTriggerIdentity = {
  componentId,
  requestId: auditTrigger.requestId,
};

function auditTriggerResult(): RunComponentAuditSuccess {
  return {
    ...scope,
    status: "completed",
    componentId,
    requestId: auditTrigger.requestId,
    run: {
      id: runId,
      scope,
      status: "completed",
      startedAt: 1,
      finishedAt: 2,
      findingCount: 1,
      truncated: false,
      limitations: [],
    },
    maxFindings: DEFAULT_AUDIT_FINDING_LIMIT,
    truncated: false,
    limitations: [],
  };
}

function auditResult(): Extract<GetAuditRunResult, { findings: unknown }> {
  return {
    ...scope,
    status: "found",
    run: {
      id: runId,
      scope,
      status: "completed",
      startedAt: 1,
      finishedAt: 2,
      findingCount: 1,
      truncated: false,
      limitations: [],
    },
    findings: [finding],
    limit: DEFAULT_AUDIT_FINDING_LIMIT,
    truncated: false,
    limitations: [],
  };
}

function anomalyResult(): DetectReviewAnomaliesResult {
  return {
    ...scope,
    componentId,
    status: "found",
    anomalies: [anomaly],
    limit: DEFAULT_AUDIT_FINDING_LIMIT,
    truncated: false,
    limitations: [],
  };
}

function request(method: string, params: unknown): RpcRequest {
  return {
    type: "request",
    id: "rpc:one",
    sessionId: scope.sessionId,
    method,
    params,
  } as RpcRequest;
}

const requests = [
  [RPC_METHODS.getReviewContext, { issueId }],
  [RPC_METHODS.runComponentAudit, auditTrigger],
  [RPC_METHODS.getAuditRun, { runId }],
  [RPC_METHODS.detectReviewAnomalies, { componentId }],
  [RPC_METHODS.promoteIssue, promotion],
] as const;

describe("Review method requests", () => {
  it("publishes the five canonical methods on Version 4 and normalizes collection limits", () => {
    expect(PROTOCOL_VERSION).toBe(6);
    for (const [method, params] of requests) {
      expect(isReviewMethod(method)).toBe(true);
      const normalized = validateReviewRequest(request(method, params));
      const hasLimit =
        method === RPC_METHODS.getAuditRun || method === RPC_METHODS.detectReviewAnomalies;
      expect(normalized).toEqual({
        ok: true,
        method,
        params: hasLimit
          ? { ...params, limit: DEFAULT_AUDIT_FINDING_LIMIT }
          : method === RPC_METHODS.runComponentAudit
            ? { ...params, maxFindings: DEFAULT_AUDIT_FINDING_LIMIT }
            : params,
      });
    }
    expect(validateReviewRequest(request(RPC_METHODS.getIssues, {}))).toMatchObject({
      ok: false,
      error: { code: RPC_ERROR_CODES.methodNotFound },
    });
  });

  it("validates the explicit component audit trigger and normalizes its bound", () => {
    expect(isReviewMethod(RPC_METHODS.runComponentAudit)).toBe(true);
    expect(isRunComponentAuditParams(auditTrigger)).toBe(true);
    expect(validateReviewRequest(request(RPC_METHODS.runComponentAudit, auditTrigger))).toEqual({
      ok: true,
      method: RPC_METHODS.runComponentAudit,
      params: { ...auditTrigger, maxFindings: DEFAULT_AUDIT_FINDING_LIMIT },
    });
    for (const patch of [
      { explicit: false },
      { selector: "#form" },
      { requestId: " padded " },
      { componentId: `dus_${"a".repeat(32)}` },
      { componentId: "bad\0id" },
      { requestId: "x".repeat(257) },
      { maxFindings: undefined },
      { maxFindings: 0 },
      { maxFindings: 1.5 },
      { maxFindings: Infinity },
      { maxFindings: MAX_AUDIT_FINDING_LIMIT + 1 },
      { scope },
    ])
      expect(
        validateReviewRequest(request(RPC_METHODS.runComponentAudit, { ...auditTrigger, ...patch }))
          .ok,
      ).toBe(false);
    for (const maxFindings of [1, MAX_AUDIT_FINDING_LIMIT])
      expect(
        validateReviewRequest(
          request(RPC_METHODS.runComponentAudit, { ...auditTrigger, maxFindings }),
        ),
      ).toEqual({
        ok: true,
        method: RPC_METHODS.runComponentAudit,
        params: { ...auditTrigger, maxFindings },
      });
  });

  it("rejects params scope injection and missing or noncanonical envelope sessions for every method", () => {
    for (const [method, params] of requests) {
      for (const field of ["scope", "projectId", "sessionId", "authorization", "privatePolicy"]) {
        expect(validateReviewRequest(request(method, { ...params, [field]: scope })).ok).toBe(
          false,
        );
      }
      for (const sessionId of [undefined, "", " padded ", "x".repeat(257)]) {
        expect(
          validateReviewRequest({ ...request(method, params), sessionId } as RpcRequest).ok,
        ).toBe(false);
      }
      expect(validateReviewRequest(request(method, undefined)).ok).toBe(false);
    }
  });

  it("bounds identifiers, limits and explicit promotion, and rejects sensitive metadata", () => {
    for (const [method, identity] of [
      [RPC_METHODS.getAuditRun, { runId }],
      [RPC_METHODS.detectReviewAnomalies, { componentId }],
    ] as const) {
      for (const limit of [0, -1, 1.5, Infinity, MAX_AUDIT_FINDING_LIMIT + 1, undefined])
        expect(validateReviewRequest(request(method, { ...identity, limit })).ok).toBe(false);
      for (const limit of [1, MAX_AUDIT_FINDING_LIMIT])
        expect(validateReviewRequest(request(method, { ...identity, limit })).ok).toBe(true);
    }
    for (const invalid of ["", " padded ", "x".repeat(257), "bad\0id"])
      expect(
        validateReviewRequest(request(RPC_METHODS.getReviewContext, { issueId: invalid })).ok,
      ).toBe(false);
    for (const patch of [
      { explicit: false },
      { requestedAt: NaN },
      { runId: undefined },
      { findingId: " padded " },
      { taxonomy: { ...promotion.taxonomy, accessToken: "sensitive" } },
    ])
      expect(
        validateReviewRequest(request(RPC_METHODS.promoteIssue, { ...promotion, ...patch })).ok,
      ).toBe(false);
    const { runId: _runId, ...withoutRun } = promotion;
    expect(validateReviewRequest(request(RPC_METHODS.promoteIssue, withoutRun)).ok).toBe(false);
    expect(
      validateReviewRequest(request(RPC_METHODS.promoteIssue, { ...withoutRun, origin: "manual" }))
        .ok,
    ).toBe(true);
    expect(
      validateReviewRequest(request(RPC_METHODS.detectReviewAnomalies, { selector: "#form" })).ok,
    ).toBe(false);
  });
});

describe("Review method correlated outcomes", () => {
  it("correlates explicit audit outcomes and preserves Core run identity", () => {
    const completed = auditTriggerResult();
    expect(isRunComponentAuditResult(completed, auditTrigger, scope)).toBe(true);
    for (const status of ["existing", "conflict", "not-found"] as const) {
      const value =
        status === "existing"
          ? { ...completed, status }
          : { ...scope, status, ...auditTriggerIdentity, maxFindings: DEFAULT_AUDIT_FINDING_LIMIT };
      expect(isRunComponentAuditResult(value, auditTrigger, scope)).toBe(true);
    }
    for (const reason of ["ttl", "evicted", "session-replaced"] as const)
      expect(
        isRunComponentAuditResult(
          { ...scope, status: "expired", ...auditTriggerIdentity, maxFindings: 50, reason },
          auditTrigger,
          scope,
        ),
      ).toBe(true);
    expect(
      isRunComponentAuditResult(
        {
          ...scope,
          status: "unavailable",
          ...auditTriggerIdentity,
          maxFindings: 50,
          reason: "capacity",
        },
        auditTrigger,
        scope,
      ),
    ).toBe(true);
    for (const patch of [
      { componentId: "other" },
      { requestId: "other" },
      { maxFindings: 1 },
      { run: { ...completed.run, id: " padded " } },
      { run: { ...completed.run, scope: { ...scope, projectId: "other" } } },
      { run: { ...completed.run, status: "failed" } },
      { status: "truncated", truncated: true },
      { status: "unavailable", reason: "invented" },
    ])
      expect(isRunComponentAuditResult({ ...completed, ...patch }, auditTrigger, scope)).toBe(
        false,
      );
  });

  it("bounds retained audit counts and preserves producer truncation without returning findings", () => {
    const base = auditTriggerResult();
    const boundedParams = { ...auditTrigger, maxFindings: 1 };
    const truncated = {
      ...base,
      maxFindings: 1,
      truncated: true,
      limitations: ["producer-limit", "unmapped-findings"],
      run: { ...base.run, truncated: true, limitations: ["producer-limit"] },
    };
    expect(isRunComponentAuditResult(truncated, boundedParams, scope)).toBe(true);
    expect(
      isRunComponentAuditResult(
        { ...base, run: { ...base.run, findingCount: 0 } },
        auditTrigger,
        scope,
      ),
    ).toBe(true);
    for (const patch of [
      { run: { ...truncated.run, findingCount: 2 } },
      { run: { ...truncated.run, status: "archived" } },
      { run: { ...truncated.run, status: "superseded" } },
      { truncated: false },
      { limitations: [] },
      { limitations: ["lost-producer-reason"] },
      { limitations: ["producer-limit", "producer-limit"] },
      { limitations: ["producer-limit", "x".repeat(257)] },
      { findings: [finding] },
      { explicit: true },
    ])
      expect(isRunComponentAuditResult({ ...truncated, ...patch }, boundedParams, scope)).toBe(
        false,
      );
  });

  it("correlates terminal audit branches without widening existing review availability", () => {
    const identity = {
      ...scope,
      ...auditTriggerIdentity,
      maxFindings: DEFAULT_AUDIT_FINDING_LIMIT,
    };
    const cases = [
      { ...identity, status: "conflict" },
      { ...identity, status: "not-found" },
      ...["ttl", "evicted", "session-replaced"].map((reason) => ({
        ...identity,
        status: "expired",
        reason,
      })),
      ...[
        "provider-unavailable",
        "session-unavailable",
        "disposed",
        "stale-generation",
        "collection-failed",
        "projection-unavailable",
        "capacity",
      ].map((reason) => ({ ...identity, status: "unavailable", reason })),
    ];
    for (const result of cases) {
      expect(isRunComponentAuditResult(result, auditTrigger, scope)).toBe(true);
      expect(
        isRunComponentAuditResult(
          { ...result, run: auditTriggerResult().run },
          auditTrigger,
          scope,
        ),
      ).toBe(false);
      expect(
        isRunComponentAuditResult({ ...result, requestId: "other" }, auditTrigger, scope),
      ).toBe(false);
      expect(
        isRunComponentAuditResult({ ...result, componentId: "other" }, auditTrigger, scope),
      ).toBe(false);
      expect(isRunComponentAuditResult({ ...result, maxFindings: 1 }, auditTrigger, scope)).toBe(
        false,
      );
      expect(
        isRunComponentAuditResult(result, auditTrigger, { ...scope, projectId: "other" }),
      ).toBe(false);
      expect(
        isRunComponentAuditResult(result, auditTrigger, { ...scope, sessionId: "other" }),
      ).toBe(false);
    }
    for (const status of ["expired", "unavailable"])
      expect(
        isRunComponentAuditResult({ ...identity, status, reason: "invented" }, auditTrigger, scope),
      ).toBe(false);
    expect(
      isGetAuditRunResult(
        { ...scope, status: "unavailable", runId, limit: 50, reason: "capacity" },
        { runId },
        scope,
      ),
    ).toBe(false);
  });

  it("rejects hostile trigger params/results and untrusted scope without reading getters", () => {
    let reads = 0;
    const values = [auditTrigger, auditTriggerResult(), scope];
    const guards = [
      (value: unknown) => isRunComponentAuditParams(value),
      (value: unknown) => isRunComponentAuditResult(value, auditTrigger, scope),
      (value: unknown) =>
        isRunComponentAuditResult(auditTriggerResult(), auditTrigger, value as typeof scope),
    ];
    for (const [index, value] of values.entries()) {
      const guard = guards[index];
      if (guard === undefined) throw new Error("Missing guard fixture");
      expect(guard(JSON.parse(JSON.stringify(value)))).toBe(true);
      const hostile = { ...value };
      Object.defineProperty(hostile, "private", {
        enumerable: true,
        get() {
          reads += 1;
          return scope;
        },
      });
      expect(guard(hostile)).toBe(false);
      expect(guard(Object.create(value))).toBe(false);
      const cyclic: Record<string, unknown> = { ...value };
      cyclic.cycle = cyclic;
      expect(guard(cyclic)).toBe(false);
      expect(guard(null)).toBe(false);
    }
    expect(reads).toBe(0);
  });

  it("uses the returned canonical summary ID with the existing lookup contract", () => {
    const trigger = auditTriggerResult();
    const lookupParams = { runId: trigger.run.id };
    expect(isGetAuditRunResult(auditResult(), lookupParams, scope)).toBe(true);
    expect(isGetAuditRunResult(auditResult(), { runId: "other" }, scope)).toBe(false);
    // The trigger request has no expected run ID; authenticity remains a producer fact.
    expect(
      isRunComponentAuditResult(
        { ...trigger, run: { ...trigger.run, id: "run:another" } },
        auditTrigger,
        scope,
      ),
    ).toBe(true);
  });

  it("validates a review response using project scope captured from the Server session list", () => {
    const publication: unknown = {
      sessions: [
        {
          id: scope.sessionId,
          projectId: scope.projectId,
          appName: "display-only",
          connectedAt: 1,
        },
      ],
    };
    expect(isServerListSessionsResult(publication)).toBe(true);
    if (!isServerListSessionsResult(publication)) throw new Error("Invalid Server fixture");
    const session = publication.sessions[0];
    if (session === undefined) throw new Error("Missing Server session fixture");
    const capturedScope = { projectId: session.projectId, sessionId: session.id };
    expect(isGetReviewContextResult({ status: "found", context }, { issueId }, capturedScope)).toBe(
      true,
    );
    expect(
      isGetReviewContextResult(
        {
          status: "found",
          context: { ...context, scope: { ...scope, projectId: "project:forged" } },
        },
        { issueId },
        capturedScope,
      ),
    ).toBe(false);
    expect(
      isGetReviewContextResult(
        {
          status: "found",
          context: { ...context, scope: { ...scope, sessionId: "session:replacement" } },
        },
        { issueId },
        capturedScope,
      ),
    ).toBe(false);
  });
  it("preserves Core empty, found, truncated, missing and unavailable projections", () => {
    const cases: GetReviewContextResult[] = [
      { status: "empty", context: { ...context, sections: [] } },
      { status: "found", context },
      {
        status: "truncated",
        context: { ...context, truncated: true, limitations: ["section-limit"] },
      },
      { status: "not-found", issueId, ...scope },
      { status: "unavailable", issueId, ...scope, reason: "disposed" },
    ];
    for (const value of cases) {
      expect(isGetReviewContextResult(value, { issueId }, scope)).toBe(true);
      expect(isGetReviewContextResult(value, { issueId: "issue:other" }, scope)).toBe(false);
      expect(isGetReviewContextResult(value, { issueId }, { ...scope, projectId: "other" })).toBe(
        false,
      );
      expect(isGetReviewContextResult(value, { issueId }, { ...scope, sessionId: "other" })).toBe(
        false,
      );
    }
    for (const invalid of [
      { status: "empty", context },
      { status: "found", context: { ...context, sections: [] } },
      {
        status: "found",
        context: { ...context, sections: [{ ...context.sections[0], truncated: true }] },
      },
      {
        status: "found",
        context: { ...context, sections: [context.sections[0], context.sections[0]] },
      },
      { status: "truncated", context },
      { status: "found", context: { ...context, source: { token: "secret" } } },
      { status: "unavailable", issueId, ...scope, reason: "invented", context },
    ])
      expect(isGetReviewContextResult(invalid, { issueId }, scope)).toBe(false);
  });

  it("distinguishes retained run absence, empty data, query limits and producer truncation", () => {
    const base = auditResult();
    expect(isGetAuditRunResult(base, { runId }, scope)).toBe(true);
    expect(
      isGetAuditRunResult(
        { ...base, status: "empty", findings: [], run: { ...base.run, findingCount: 0 } },
        { runId },
        scope,
      ),
    ).toBe(true);
    for (const status of ["not-found", "unavailable"] as const) {
      const extra = status === "unavailable" ? { reason: "provider-unavailable" } : {};
      const value = { status, ...scope, runId, limit: DEFAULT_AUDIT_FINDING_LIMIT, ...extra };
      expect(isGetAuditRunResult(value, { runId }, scope)).toBe(true);
      expect(isGetAuditRunResult(value, { runId: "other" }, scope)).toBe(false);
      expect(isGetAuditRunResult(value, { runId, limit: 1 }, scope)).toBe(false);
    }
    const truncated = {
      ...base,
      status: "truncated",
      truncated: true,
      limitations: ["producer-limit"],
      run: { ...base.run, truncated: true, limitations: ["producer-limit"] },
    };
    expect(isGetAuditRunResult(truncated, { runId }, scope)).toBe(true);
    expect(
      isGetAuditRunResult(
        {
          ...base,
          status: "truncated",
          limit: 1,
          truncated: true,
          limitations: ["query-limit"],
          run: { ...base.run, findingCount: 2 },
        },
        { runId, limit: 1 },
        scope,
      ),
    ).toBe(true);
    for (const patch of [
      { status: "fabricated" },
      { status: "found", truncated: true },
      { findings: [] },
      { run: { ...base.run, status: "failed" } },
      { run: { ...base.run, id: "other" } },
      { run: { ...base.run, findingCount: 2 } },
      { run: { ...base.run, scope: { ...scope, projectId: "other" } } },
      { findings: [{ ...finding, metadata: { password: "secret" } }] },
      { findings: [{ ...finding, runId: "other" }] },
      { findings: [finding, finding], run: { ...base.run, findingCount: 2 } },
    ])
      expect(isGetAuditRunResult({ ...base, ...patch }, { runId }, scope)).toBe(false);
    expect(
      isGetAuditRunResult(
        { ...truncated, limitations: ["lost-producer-reason"] },
        { runId },
        scope,
      ),
    ).toBe(false);
  });

  it("keeps failed retained runs fail-closed and requires collection-failed projection", () => {
    const failedRun = {
      ...auditResult(),
      run: {
        ...auditResult().run,
        status: "failed" as const,
        limitations: ["collector-failed"],
      },
    };
    expect(isGetAuditRunResult(failedRun, { runId }, scope)).toBe(false);
    const projected = {
      ...scope,
      status: "unavailable" as const,
      runId,
      limit: DEFAULT_AUDIT_FINDING_LIMIT,
      reason: "collection-failed" as const,
    };
    expect(isGetAuditRunResult(projected, { runId }, scope)).toBe(true);
    expect(
      isGetAuditRunResult({ ...projected, findings: [], run: failedRun.run }, { runId }, scope),
    ).toBe(false);
  });

  it("correlates anomaly component identity and accepts bounded producer truncation", () => {
    const base = anomalyResult();
    expect(isDetectReviewAnomaliesResult(base, { componentId }, scope)).toBe(true);
    expect(
      isDetectReviewAnomaliesResult(
        { ...base, status: "empty", anomalies: [] },
        { componentId },
        scope,
      ),
    ).toBe(true);
    expect(
      isDetectReviewAnomaliesResult(
        { ...base, status: "truncated", truncated: true, limitations: ["producer-limit"] },
        { componentId },
        scope,
      ),
    ).toBe(true);
    expect(
      isDetectReviewAnomaliesResult(
        { status: "unavailable", ...scope, componentId, limit: 50, reason: "collection-failed" },
        { componentId },
        scope,
      ),
    ).toBe(true);
    for (const patch of [
      { status: "invented" },
      { anomalies: [] },
      { componentId: "other" },
      { limit: 1 },
      { status: "truncated", truncated: true, limitations: [] },
      { anomalies: [anomaly, anomaly] },
      { anomalies: [{ ...anomaly, target: { type: "selector", selector: "#form" } }] },
      { anomalies: [{ ...anomaly, target: { type: "component", componentId: "other" } }] },
      { anomalies: [{ ...anomaly, scope: { ...scope, projectId: "other" } }] },
      { anomalies: [{ ...anomaly, measurements: [{ name: "size", value: Infinity }] }] },
    ])
      expect(isDetectReviewAnomaliesResult({ ...base, ...patch }, { componentId }, scope)).toBe(
        false,
      );
  });

  it("requires the complete scoped promotion echo on every outcome and a matching Issue", () => {
    const echo = { ...promotion, scope };
    const cases: PromoteIssueResult[] = [
      { status: "created", issue, promotion: echo },
      { status: "existing", issue, promotion: echo },
      { status: "not-found", ...scope, promotion: echo },
      { status: "unavailable", ...scope, promotion: echo, reason: "provider-unavailable" },
    ];
    for (const value of cases) {
      expect(isPromoteIssueResult(value, promotion, scope)).toBe(true);
      expect(isPromoteIssueResult(value, promotion, { ...scope, projectId: "other" })).toBe(false);
      for (const patch of [
        { requestId: "other" },
        { findingId: "other" },
        { runId: "other" },
        { origin: "manual" },
        { requestedAt: 3 },
        { explicit: false },
        { issueType: "state_anomaly" },
        { taxonomy: { ...promotion.taxonomy, tags: ["different"] } },
        { scope: { ...scope, sessionId: "other" } },
      ])
        expect(
          isPromoteIssueResult({ ...value, promotion: { ...echo, ...patch } }, promotion, scope),
        ).toBe(false);
    }
    const created = cases[0];
    expect(
      isPromoteIssueResult(
        { ...created, issue: { ...issue, type: "state_anomaly" } },
        promotion,
        scope,
      ),
    ).toBe(false);
    expect(
      isPromoteIssueResult(
        { ...created, issue: { ...issue, scope: { ...scope, sessionId: "other" } } },
        promotion,
        scope,
      ),
    ).toBe(false);
    const reorderedEcho = {
      scope,
      ...promotion,
      taxonomy: { tags: ["review"], source: "audit", domain: "accessibility" },
    };
    expect(isPromoteIssueResult({ ...created, promotion: reorderedEcho }, promotion, scope)).toBe(
      true,
    );
  });

  it("rejects cross-scope, oversized, cyclic and accessor-bearing boundary values without getter reads", () => {
    const cases = [
      {
        value: { status: "found", context },
        guard: (value: unknown, trusted = scope) =>
          isGetReviewContextResult(value, { issueId }, trusted),
      },
      {
        value: auditResult(),
        guard: (value: unknown, trusted = scope) => isGetAuditRunResult(value, { runId }, trusted),
      },
      {
        value: anomalyResult(),
        guard: (value: unknown, trusted = scope) =>
          isDetectReviewAnomaliesResult(value, { componentId }, trusted),
      },
      {
        value: { status: "created", issue, promotion: { ...promotion, scope } },
        guard: (value: unknown, trusted = scope) => isPromoteIssueResult(value, promotion, trusted),
      },
    ];
    let reads = 0;
    for (const { value, guard } of cases) {
      expect(guard(JSON.parse(JSON.stringify(value)))).toBe(true);
      expect(guard(value, { ...scope, sessionId: "other" })).toBe(false);
      expect(guard(value, { ...scope, projectId: "other" })).toBe(false);
      expect(guard(value, null as unknown as typeof scope)).toBe(false);
      expect(guard(value, { sessionId: scope.sessionId } as typeof scope)).toBe(false);
      const hostile = { ...value };
      Object.defineProperty(hostile, "status", {
        enumerable: true,
        get() {
          reads += 1;
          return "found";
        },
      });
      expect(guard(hostile)).toBe(false);
      expect(guard({ ...value, privateScope: scope })).toBe(false);
      const cycle = { ...value, extra: {} };
      cycle.extra = cycle;
      expect(guard(cycle)).toBe(false);
    }
    for (const [method, params] of requests) {
      const hostile = { ...params };
      Object.defineProperty(hostile, "privateScope", {
        enumerable: true,
        get() {
          reads += 1;
          return scope;
        },
      });
      expect(validateReviewRequest(request(method, hostile)).ok).toBe(false);
    }
    expect(reads).toBe(0);
    const tooMany = Array.from({ length: MAX_AUDIT_FINDING_LIMIT + 1 }, (_, index) => ({
      ...anomaly,
      id: `anomaly:${index}`,
    }));
    expect(
      isDetectReviewAnomaliesResult(
        { ...anomalyResult(), anomalies: tooMany, limit: MAX_AUDIT_FINDING_LIMIT },
        { componentId, limit: MAX_AUDIT_FINDING_LIMIT },
        scope,
      ),
    ).toBe(false);
    expect(
      isGetReviewContextResult(
        {
          status: "found",
          context: { ...context, sections: [{ key: "x", title: "X", content: "x".repeat(4097) }] },
        },
        { issueId },
        scope,
      ),
    ).toBe(false);
  });
});
