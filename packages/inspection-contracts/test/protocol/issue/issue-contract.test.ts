import { describe, expect, it } from "vitest";
import {
  DEFAULT_ISSUE_QUERY_LIMIT,
  DEFAULT_ISSUE_TRACE_LIMIT,
  DEFAULT_TIMELINE_QUERY_LIMIT,
  isCreateReviewIssueCaptureResult,
  isCreateReviewIssueResult,
  isCreateReviewIssueParams,
  isEvidenceAvailability,
  isGetIssuesResult,
  isGetIssueTraceResult,
  isGetRecentTimelineResult,
  isIssueEvidenceManifest,
  isIssueRecord,
  isResolveIssueResult,
  MAX_ISSUE_ANNOTATION_LENGTH,
  MAX_ISSUE_EVIDENCE_REFERENCES,
  RPC_METHODS,
  validateIssueRequest,
} from "../../../src/protocol/index.js";

const sessionId = "session:review";
const projectId = "project:checkout";
const componentId = "component:form";
const annotation = { content: "Submit stays idle", severity: "bug" as const, author: "reviewer" };
const selection = {
  selectionId: "selection:1",
  target: { type: "component" as const, componentId },
  selectedAt: 100,
};

function unavailable(reason = "collector-not-registered") {
  return { status: "unavailable" as const, reason };
}

function notRequested() {
  return { status: "not-requested" as const };
}

function captured(kind: "state-snapshot" = "state-snapshot") {
  return {
    status: "captured" as const,
    capturedAt: 101,
    references: [
      {
        kind,
        id: `${kind}:1`,
        projectId,
        sessionId,
        capturedAt: 101,
        componentId,
      },
    ],
    partial: false,
    truncated: false,
    limitations: [],
  };
}

function event(overrides: Record<string, unknown> = {}) {
  return {
    id: "timeline:issue-created",
    type: "issue_created",
    projectId,
    sessionId,
    occurredAt: 110,
    summary: "Review Issue created",
    componentId,
    correlationId: "issue:1",
    evidence: [],
    ...overrides,
  };
}

function evidence(overrides: Record<string, unknown> = {}) {
  return {
    state: unavailable(),
    visual: unavailable("provider-not-registered"),
    screenshot: notRequested(),
    operation: { status: "error", code: "operation-failed", message: "Operation collector failed" },
    browser: notRequested(),
    anomaly: notRequested(),
    diff: notRequested(),
    timeline: {
      status: "captured",
      capturedAt: 110,
      references: [{ id: "timeline:issue-created", type: "issue_created", occurredAt: 110 }],
      partial: false,
      truncated: false,
      limitations: [],
    },
    limitations: [{ code: "visual-unavailable", message: "Visual collector is unavailable" }],
    ...overrides,
  };
}

function issue(overrides: Record<string, unknown> = {}) {
  return {
    id: "issue:1",
    revision: 1,
    scope: { projectId, sessionId },
    type: "manual_review",
    target: selection.target,
    component: {
      id: componentId,
      useSiteId: `dus_${"a".repeat(32)}`,
      displayName: "CheckoutForm",
      metaName: "Checkout form",
      source: { file: "src/CheckoutForm.tsx", line: 12, column: 4 },
    },
    annotation,
    evidence: evidence(),
    resolution: { status: "open" },
    createdAt: 105,
    ...overrides,
  };
}

function summary(overrides: Record<string, unknown> = {}) {
  return {
    id: "issue:1",
    revision: 1,
    scope: { projectId, sessionId },
    type: "manual_review",
    target: selection.target,
    component: { id: componentId, displayName: "CheckoutForm" },
    annotation,
    status: "open",
    evidenceStatus: "partial",
    createdAt: 105,
    ...overrides,
  };
}

describe("Phase 7 session-scoped request contracts", () => {
  const cases = [
    [RPC_METHODS.createReviewIssue, { clientMutationId: "mutation:1", selection, annotation }],
    [RPC_METHODS.getIssues, {}],
    [RPC_METHODS.getIssueTrace, { issueId: "issue:1" }],
    [
      RPC_METHODS.resolveIssue,
      {
        issueId: "issue:1",
        clientMutationId: "mutation:2",
        expectedRevision: 1,
        action: "resolve",
      },
    ],
    [RPC_METHODS.getRecentTimeline, {}],
  ] as const;

  it("uses only envelope session scope and rejects spoofed projectId params", () => {
    for (const [method, params] of cases) {
      expect(
        validateIssueRequest({ id: method, type: "request", method, sessionId, params }).ok,
      ).toBe(true);
      expect(
        validateIssueRequest({
          id: `${method}:spoofed`,
          type: "request",
          method,
          sessionId,
          params: { ...params, projectId },
        }),
      ).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
      expect(
        validateIssueRequest({
          id: `${method}:spoofed-location`,
          type: "request",
          method,
          sessionId,
          params: { ...params, route: "/spoofed", url: "http://attacker.invalid" },
        }),
      ).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
    }
  });

  it("rejects missing, non-canonical, and unrelated scope or methods", () => {
    for (const invalidSessionId of [undefined, "", ` ${sessionId} `, "session\0review"]) {
      expect(
        validateIssueRequest({
          id: "scope",
          type: "request",
          method: RPC_METHODS.getIssues,
          ...(invalidSessionId === undefined ? {} : { sessionId: invalidSessionId }),
          params: {},
        }),
      ).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
    }
    expect(
      validateIssueRequest({
        id: "wrong-method",
        type: "request",
        method: RPC_METHODS.getPageSnapshot,
        sessionId,
        params: {},
      }),
    ).toMatchObject({ ok: false, error: { code: "METHOD_NOT_FOUND" } });
  });

  it("normalizes bounded list and trace limits", () => {
    expect(
      validateIssueRequest({
        id: "issues",
        type: "request",
        method: RPC_METHODS.getIssues,
        sessionId,
        params: {},
      }),
    ).toEqual({
      ok: true,
      method: RPC_METHODS.getIssues,
      params: { limit: DEFAULT_ISSUE_QUERY_LIMIT },
    });
    expect(
      validateIssueRequest({
        id: "trace",
        type: "request",
        method: RPC_METHODS.getIssueTrace,
        sessionId,
        params: { issueId: "issue:1" },
      }),
    ).toEqual({
      ok: true,
      method: RPC_METHODS.getIssueTrace,
      params: { issueId: "issue:1", limit: DEFAULT_ISSUE_TRACE_LIMIT },
    });
    expect(
      validateIssueRequest({
        id: "timeline",
        type: "request",
        method: RPC_METHODS.getRecentTimeline,
        sessionId,
        params: {},
      }),
    ).toEqual({
      ok: true,
      method: RPC_METHODS.getRecentTimeline,
      params: { limit: DEFAULT_TIMELINE_QUERY_LIMIT },
    });
  });
});

describe("Phase 7 immutable Issue evidence", () => {
  it("requires every optional evidence slot to preserve Core capture outcomes", () => {
    expect(isIssueRecord(issue())).toBe(true);
    expect(
      isIssueRecord(
        issue({
          component: {
            ...issue().component,
            useSiteId: `dus_${"A".repeat(32)}`,
          },
        }),
      ),
    ).toBe(false);
    const withoutScreenshot = evidence();
    delete (withoutScreenshot as Record<string, unknown>).screenshot;
    expect(isIssueRecord(issue({ evidence: withoutScreenshot }))).toBe(false);
    expect(
      isIssueRecord(issue({ evidence: evidence({ state: { ...captured(), references: [] } }) })),
    ).toBe(false);
  });

  it("projects captured, unavailable, error, and not-requested without collapsing them", () => {
    expect(isEvidenceAvailability(captured())).toBe(true);
    expect(isEvidenceAvailability(unavailable("component-not-found"))).toBe(true);
    expect(
      isEvidenceAvailability({
        status: "error",
        code: "capture-failed",
        message: "State capture failed",
      }),
    ).toBe(true);
    expect(isEvidenceAvailability(notRequested())).toBe(true);
    expect(
      isEvidenceAvailability({
        ...captured(),
        partial: true,
        truncated: true,
        limitations: [
          { code: "state-truncated", message: "State evidence exceeded the capture bound" },
        ],
      }),
    ).toBe(true);
    expect(isEvidenceAvailability({ ...captured(), partial: true, limitations: [] })).toBe(false);
  });

  it("correlates immutable evidence references to project, session, kind, and component", () => {
    const stateReference = {
      kind: "state-snapshot",
      id: "state:1",
      projectId,
      sessionId,
      capturedAt: 101,
      componentId,
    };
    expect(
      isIssueEvidenceManifest(
        evidence({
          state: {
            status: "captured",
            capturedAt: 101,
            references: [stateReference],
            partial: false,
            truncated: false,
            limitations: [],
          },
        }),
        { projectId, sessionId },
        componentId,
      ),
    ).toBe(true);
    expect(
      isIssueEvidenceManifest(
        evidence({
          state: {
            status: "captured",
            capturedAt: 101,
            references: [{ ...stateReference, sessionId: "session:other" }],
            partial: false,
            truncated: false,
            limitations: [],
          },
        }),
        { projectId, sessionId },
        componentId,
      ),
    ).toBe(false);
    expect(
      isIssueEvidenceManifest(
        evidence({
          state: {
            status: "captured",
            capturedAt: 101,
            references: [{ ...stateReference, kind: "visual-snapshot" }],
            partial: false,
            truncated: false,
            limitations: [],
          },
        }),
        { projectId, sessionId },
        componentId,
      ),
    ).toBe(false);
  });

  it("bounds annotation and recent evidence references", () => {
    expect(
      validateIssueRequest({
        id: "long-annotation",
        type: "request",
        method: RPC_METHODS.createReviewIssue,
        sessionId,
        params: {
          clientMutationId: "mutation:1",
          selection,
          annotation: { ...annotation, content: "x".repeat(MAX_ISSUE_ANNOTATION_LENGTH + 1) },
        },
      }).ok,
    ).toBe(false);
    expect(
      isIssueRecord(
        issue({
          evidence: evidence({
            timeline: {
              status: "captured",
              capturedAt: 110,
              references: Array.from({ length: MAX_ISSUE_EVIDENCE_REFERENCES + 1 }, (_, index) => ({
                id: `timeline:${index}`,
                type: "interaction",
                occurredAt: index,
              })),
              partial: true,
              truncated: true,
              limitations: [
                { code: "timeline-truncated", message: "Timeline evidence was truncated" },
              ],
            },
          }),
        }),
      ),
    ).toBe(false);
  });
});

describe("Phase 7 Issue result correlation", () => {
  const createParams = { clientMutationId: "mutation:1", selection, annotation };

  it("correlates idempotent create and rejects wrong-session records", () => {
    expect(
      isCreateReviewIssueResult({ status: "created", issue: issue() }, createParams, sessionId),
    ).toBe(true);
    expect(
      isCreateReviewIssueResult({ status: "existing", issue: issue() }, createParams, sessionId),
    ).toBe(true);
    expect(
      isCreateReviewIssueResult(
        { status: "created", issue: issue({ scope: { projectId, sessionId: "session:other" } }) },
        createParams,
        sessionId,
      ),
    ).toBe(false);
  });

  it("validates bounded list pagination and result scope", () => {
    expect(
      isGetIssuesResult(
        {
          status: "truncated",
          projectId,
          sessionId,
          limit: 1,
          issues: [summary()],
          nextCursor: "cursor:2",
          truncated: true,
        },
        { limit: 1 },
        sessionId,
      ),
    ).toBe(true);
    expect(
      isGetIssuesResult(
        {
          status: "found",
          projectId,
          sessionId: "session:other",
          limit: 1,
          issues: [summary()],
          truncated: false,
        },
        { limit: 1 },
        sessionId,
      ),
    ).toBe(false);
  });

  it("correlates trace identity, reference details, and chronological ordering", () => {
    const params = { issueId: "issue:1", limit: 2 };
    expect(
      isGetIssueTraceResult(
        {
          status: "found",
          trace: {
            issue: issue(),
            events: [event()],
            partial: false,
            truncated: false,
            limitations: [],
          },
        },
        params,
        sessionId,
      ),
    ).toBe(true);
    expect(
      isGetIssueTraceResult(
        {
          status: "found",
          trace: {
            issue: issue(),
            events: [event({ occurredAt: 120 }), event({ id: "timeline:older", occurredAt: 100 })],
            partial: false,
            truncated: false,
            limitations: [],
          },
        },
        params,
        sessionId,
      ),
    ).toBe(false);
  });

  it("enforces optimistic resolution transitions", () => {
    const params = {
      issueId: "issue:1",
      clientMutationId: "mutation:resolve",
      expectedRevision: 1,
      action: "resolve" as const,
    };
    const resolved = issue({
      revision: 2,
      resolution: { status: "resolved", resolvedAt: 120, resolvedBy: "reviewer" },
    });
    expect(isResolveIssueResult({ status: "updated", issue: resolved }, params, sessionId)).toBe(
      true,
    );
    expect(
      isResolveIssueResult(
        {
          status: "conflict",
          reason: "stale-resolution",
          issueId: "issue:1",
          currentRevision: 2,
          projectId,
          sessionId,
        },
        params,
        sessionId,
      ),
    ).toBe(true);
    expect(
      isResolveIssueResult(
        {
          status: "conflict",
          reason: "stale-resolution",
          issueId: "issue:1",
          currentRevision: 1,
          projectId,
          sessionId,
        },
        params,
        sessionId,
      ),
    ).toBe(false);

    const alreadyResolved = issue({
      revision: 1,
      resolution: { status: "resolved", resolvedAt: 120 },
    });
    expect(
      isResolveIssueResult(
        { status: "unchanged", reason: "already-resolved", issue: alreadyResolved },
        params,
        sessionId,
      ),
    ).toBe(true);
    expect(
      isResolveIssueResult(
        {
          status: "unavailable",
          code: "disposed",
          message: "Issue service is disposed",
          issueId: "issue:1",
          projectId,
          sessionId,
        },
        params,
        sessionId,
      ),
    ).toBe(true);
  });

  it("keeps component-not-found and disposed outcomes distinct from successful records", () => {
    expect(
      isCreateReviewIssueResult(
        { status: "not-found", componentId, projectId, sessionId },
        createParams,
        sessionId,
      ),
    ).toBe(true);
    expect(
      isGetIssueTraceResult(
        {
          status: "unavailable",
          code: "disposed",
          message: "Issue trace is disposed",
          issueId: "issue:1",
          projectId,
          sessionId,
        },
        { issueId: "issue:1", limit: 2 },
        sessionId,
      ),
    ).toBe(true);
    expect(
      isGetRecentTimelineResult(
        {
          status: "unavailable",
          code: "disposed",
          message: "Timeline is disposed",
          projectId,
          sessionId,
        },
        { limit: 2 },
        sessionId,
      ),
    ).toBe(true);
  });

  it("validates recent timeline filters, newest-first ordering, and session isolation", () => {
    const params = { componentId, types: ["interaction" as const], before: 200, limit: 2 };
    expect(
      isGetRecentTimelineResult(
        {
          status: "found",
          projectId,
          sessionId,
          limit: 2,
          events: [
            event({ id: "timeline:2", type: "interaction", occurredAt: 150 }),
            event({ id: "timeline:1", type: "interaction", occurredAt: 120 }),
          ],
          partial: false,
          truncated: false,
          limitations: [],
        },
        params,
        sessionId,
      ),
    ).toBe(true);
    expect(
      isGetRecentTimelineResult(
        {
          status: "found",
          projectId,
          sessionId: "session:other",
          limit: 2,
          events: [],
          partial: false,
          truncated: false,
          limitations: [],
        },
        params,
        sessionId,
      ),
    ).toBe(false);
  });

  it("rejects accessor-bearing evidence without executing it", () => {
    let reads = 0;
    const hostile = evidence();
    Object.defineProperty(hostile, "state", {
      enumerable: true,
      get() {
        reads += 1;
        return unavailable();
      },
    });
    expect(() => isIssueRecord(issue({ evidence: hostile }))).not.toThrow();
    expect(isIssueRecord(issue({ evidence: hostile }))).toBe(false);
    expect(reads).toBe(0);
  });
});

describe("Issue producer receipt", () => {
  const params = { clientMutationId: "mutation:receipt", selection, annotation };
  function capture() {
    const evidenceEvent = event({
      id: "before",
      type: "interaction",
      occurredAt: 102,
      correlationId: "prior",
    });
    const record = issue({
      evidence: evidence({
        timeline: {
          status: "captured",
          capturedAt: 104,
          references: [{ id: "before", type: "interaction", occurredAt: 102 }],
          partial: false,
          truncated: false,
          limitations: [],
        },
      }),
    });
    return {
      result: { status: "created", issue: record },
      receipt: {
        clientMutationId: params.clientMutationId,
        events: [evidenceEvent],
        lifecycle: event({ occurredAt: 105 }),
      },
    };
  }
  it("keeps the existing consumer response strict and accepts only the exact producer facts", () => {
    const value = capture();
    expect(isCreateReviewIssueCaptureResult(value, params, { projectId, sessionId })).toBe(true);
    expect(
      isCreateReviewIssueResult({ ...value.result, receipt: value.receipt }, params, sessionId),
    ).toBe(false);
  });
  it.each([
    "missing-event",
    "missing-lifecycle",
    "duplicate-event",
    "cross-scope",
    "mutation",
    "lifecycle-identity",
    "lifecycle-time",
    "self-reference",
    "extra-field",
  ])("rejects %s", (fault) => {
    const value = capture();
    if (fault === "missing-event") value.receipt.events = [];
    if (fault === "missing-lifecycle") Object.assign(value.receipt, { lifecycle: undefined });
    if (fault === "duplicate-event") value.receipt.events.push(...value.receipt.events);
    if (fault === "cross-scope") value.receipt.lifecycle.projectId = "foreign";
    if (fault === "mutation") value.receipt.clientMutationId = "foreign";
    if (fault === "lifecycle-identity") value.receipt.lifecycle.correlationId = "foreign";
    if (fault === "lifecycle-time") value.receipt.lifecycle.occurredAt = 106;
    if (fault === "self-reference") value.receipt.lifecycle.id = "before";
    if (fault === "extra-field") Object.assign(value.receipt, { bytes: "unexpected" });
    expect(isCreateReviewIssueCaptureResult(value, params, { projectId, sessionId })).toBe(false);
  });
});


describe("explicit page Review", () => {
  it("accepts a bounded page anchor, rejects component/geometry smuggling and correlates the original anchor", () => {
    const params = {clientMutationId: "page-review", selection: {selectionId: "page-selection", selectedAt: 100,
      target: {type: "page" as const, anchor: "https://example.test/orders"}}, annotation};
    expect(isCreateReviewIssueParams(params)).toBe(true);
    for (const target of [ {...params.selection.target, componentId}, {...params.selection.target, rect: {x:0,y:0,width:1,height:1}},
      {type:"page",anchor:""}, {type:"page",anchor:"x".repeat(513)}]) {
      expect(isCreateReviewIssueParams({...params,selection:{...params.selection,target}})).toBe(false);
    }
    const {component: _component, ...record} = issue();
    const saved = {status:"created",issue:{...record,target:params.selection.target}};
    expect(isCreateReviewIssueResult(saved,params,sessionId)).toBe(true);
    expect(isCreateReviewIssueResult(saved,{...params,selection:{...params.selection,target:{type:"page",anchor:"https://other.test"}}},sessionId)).toBe(false);
  });
});
