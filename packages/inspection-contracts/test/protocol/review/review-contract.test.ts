import { describe, expect, it } from "vitest";
import {
  isDetectReviewAnomaliesResult,
  isGetAuditRunResult,
  isGetReviewContextResult,
  isPromoteIssueParams,
  isReviewSelectionEvent,
  isSetReviewModeResult,
  RPC_EVENTS,
  RPC_METHODS,
  validateOverlayCommandRequest,
} from "../../../src/protocol/index.js";

const sessionId = "session:review";
const projectId = "project:review";
const scope = { projectId, sessionId };

const taxonomy = {
  domain: "accessibility" as const,
  source: "audit" as const,
  severity: "serious" as const,
};

const auditRun = {
  id: "audit:one",
  scope,
  status: "completed" as const,
  startedAt: 1,
  finishedAt: 2,
  findingCount: 1,
  truncated: false,
  limitations: [],
};

const finding = {
  id: "finding:one",
  runId: auditRun.id,
  scope,
  category: "accessibility",
  ruleId: "contrast",
  severity: "serious" as const,
  title: "Contrast",
  description: "Contrast is too low",
  status: "open" as const,
  observedAt: 2,
};

const promotion = {
  requestId: "promotion:one",
  origin: "audit" as const,
  findingId: finding.id,
  runId: auditRun.id,
  taxonomy,
  issueType: "visual_anomaly" as const,
  explicit: true as const,
  requestedAt: 2,
};

describe("Phase 7 Review overlay contracts", () => {
  it("normalizes Review mode and correlates the result", () => {
    expect(
      validateOverlayCommandRequest({
        id: "review:on",
        type: "request",
        method: RPC_METHODS.overlaySetReviewMode,
        sessionId,
        params: { enabled: true },
      }),
    ).toEqual({
      ok: true,
      method: RPC_METHODS.overlaySetReviewMode,
      params: { enabled: true, selectionMode: "component-or-region" },
    });
    expect(
      isSetReviewModeResult(
        { enabled: true, selectionMode: "component-or-region" },
        { enabled: true },
      ),
    ).toBe(true);
    expect(
      isSetReviewModeResult(
        { enabled: false, selectionMode: "component-or-region" },
        { enabled: true },
      ),
    ).toBe(false);
  });

  it("accepts component and bounded region selections without exposing DOM identity", () => {
    expect(
      isReviewSelectionEvent({
        type: "event",
        event: RPC_EVENTS.reviewSelection,
        sessionId,
        payload: {
          selectionId: "selection:component",
          target: { type: "component", componentId: "component:form" },
          selectedAt: 100,
        },
      }),
    ).toBe(true);
    expect(
      isReviewSelectionEvent({
        type: "event",
        event: RPC_EVENTS.reviewSelection,
        sessionId,
        payload: {
          selectionId: "selection:region",
          target: {
            type: "region",
            rect: { x: -10, y: 20, width: 320, height: 180 },
            componentId: "component:form",
          },
          selectedAt: 101,
        },
      }),
    ).toBe(true);
    expect(
      isReviewSelectionEvent({
        type: "event",
        event: RPC_EVENTS.reviewSelection,
        sessionId,
        payload: {
          selectionId: "selection:dom",
          target: { type: "element", elementId: "button:submit" },
          selectedAt: 102,
        },
      }),
    ).toBe(false);
    expect(
      isReviewSelectionEvent({
        type: "event",
        event: RPC_EVENTS.reviewSelection,
        sessionId,
        payload: {
          selectionId: "selection:empty-region",
          target: { type: "region", rect: { x: 0, y: 0, width: 0, height: 20 } },
          selectedAt: 103,
        },
      }),
    ).toBe(false);
  });

  it("rejects missing session scope and accessor-bearing payloads without reading them", () => {
    expect(
      isReviewSelectionEvent({
        type: "event",
        event: RPC_EVENTS.reviewSelection,
        payload: {
          selectionId: "selection:missing-session",
          target: { type: "component", componentId: "component:form" },
          selectedAt: 100,
        },
      }),
    ).toBe(false);

    let reads = 0;
    const payload = {
      selectionId: "selection:hostile",
      target: { type: "component", componentId: "component:form" },
      selectedAt: 100,
    };
    Object.defineProperty(payload, "target", {
      enumerable: true,
      get() {
        reads += 1;
        return { type: "component", componentId: "component:form" };
      },
    });
    expect(
      isReviewSelectionEvent({
        type: "event",
        event: RPC_EVENTS.reviewSelection,
        sessionId,
        payload,
      }),
    ).toBe(false);
    expect(reads).toBe(0);
  });
});

describe("review contract bridge", () => {
  it("accepts empty, found and truncated audit outcomes with correlated scope", () => {
    const base = {
      projectId,
      sessionId,
      run: auditRun,
      limit: 50,
      limitations: [],
    };
    expect(
      isGetAuditRunResult(
        {
          ...base,
          run: { ...auditRun, findingCount: 0 },
          status: "empty",
          findings: [],
          truncated: false,
        },
        { runId: auditRun.id },
        scope,
      ),
    ).toBe(true);
    expect(
      isGetAuditRunResult(
        { ...base, status: "found", findings: [finding], truncated: false },
        { runId: auditRun.id },
        scope,
      ),
    ).toBe(true);
    expect(
      isGetAuditRunResult(
        {
          ...base,
          run: { ...auditRun, findingCount: 50, truncated: true, limitations: ["result limit"] },
          status: "truncated",
          findings: Array.from({ length: 50 }, (_, index) => ({
            ...finding,
            id: `finding:${index}`,
          })),
          limitations: ["result limit"],
          truncated: true,
        },
        { runId: auditRun.id },
        scope,
      ),
    ).toBe(true);
    expect(
      isGetAuditRunResult(
        {
          ...base,
          status: "found",
          findings: [{ ...finding, scope: { ...scope, sessionId: "session:other" } }],
          truncated: false,
        },
        { runId: auditRun.id },
        scope,
      ),
    ).toBe(false);
  });

  it("preserves unavailable anomaly outcomes and rejects fabricated success", () => {
    expect(
      isDetectReviewAnomaliesResult(
        {
          status: "unavailable",
          projectId,
          sessionId,
          componentId: "component:form",
          limit: 50,
          reason: "disposed",
        },
        { componentId: "component:form" },
        scope,
      ),
    ).toBe(true);
    expect(
      isDetectReviewAnomaliesResult(
        {
          status: "found",
          projectId,
          sessionId,
          componentId: "component:form",
          anomalies: [],
          limit: 50,
          truncated: false,
          limitations: [],
        },
        { componentId: "component:form" },
        scope,
      ),
    ).toBe(false);
  });

  it("requires explicit promotion input and correlates review context", () => {
    expect(isPromoteIssueParams(promotion)).toBe(true);
    expect(isPromoteIssueParams({ ...promotion, explicit: false })).toBe(false);
    const context = {
      version: 1 as const,
      scope,
      issueId: "issue:one",
      title: "Review issue",
      sections: [{ key: "summary", title: "Summary", content: "Available" }],
      limitations: [],
      generatedAt: 2,
      truncated: false,
    };
    expect(
      isGetReviewContextResult({ status: "found", context }, { issueId: context.issueId }, scope),
    ).toBe(true);
    expect(
      isGetReviewContextResult(
        { status: "not-found", issueId: context.issueId, projectId, sessionId },
        { issueId: context.issueId },
        scope,
      ),
    ).toBe(true);
  });
});
