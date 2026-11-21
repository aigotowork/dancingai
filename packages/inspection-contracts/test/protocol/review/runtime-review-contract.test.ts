import { describe, expect, it } from "vitest";
import {
  isCreateReviewIssueParams,
  isEvidenceAvailability,
  isGetIssueScreenshotResult,
  isGetReviewIssueCapturePlanParams,
  isGetReviewIssueCapturePlanResult,
  isGetStyleAttributionResult,
  isGetStyleSourcesResult,
  isRpcMethod,
  isRuntimeInfo,
  isSetInteractionControlResult,
  isSetReviewModeResult,
  MAX_ISSUE_SCREENSHOT_BASE64_LENGTH,
  MAX_REVIEW_ISSUE_CAPTURE_PLAN_HISTORY_LIMIT,
  MAX_STYLE_ATTRIBUTION_CSS_VALUE_LENGTH,
  MAX_STYLE_ATTRIBUTION_INPUT_HINTS,
  MAX_STYLE_ATTRIBUTION_SOURCES,
  PROTOCOL_VERSION,
  REVIEW_ISSUE_CAPTURE_PLAN_LOOKBACK_MS,
  REVIEW_ISSUE_CAPTURE_PLAN_POLICY_REVISION,
  RPC_ERROR_CODES,
  RPC_METHODS,
  validateInteractionControlRequest,
  validateIssueRequest,
  validateIssueScreenshotRequest,
  validateOverlayCommandRequest,
  validateReviewCapturePlanRequest,
  validateStyleAttributionRequest,
} from "../../../src/protocol/index.js";

const sessionId = "session:runtime-review";
const projectId = "project:runtime-review";
const componentId = "component:checkout";
const selection = {
  selectionId: "selection:checkout",
  target: { type: "component" as const, componentId },
  selectedAt: 1_000,
};

const laneSemantics = {
  state: "snapshot",
  visual: "snapshot",
  screenshot: "snapshot",
  operation: "recent-terminal-history",
  browser: "causal-history",
  anomaly: "derived-history",
  diff: "derived-history",
  timeline: "causal-history",
} as const;

function capturePlanResult() {
  return {
    status: "available" as const,
    plan: {
      policyRevision: REVIEW_ISSUE_CAPTURE_PLAN_POLICY_REVISION,
      evaluatedAt: 1_001,
      target: { selectionKind: "component" as const, componentId },
      lanes: Object.fromEntries(
        Object.entries(laneSemantics).map(([lane, semantics]) => [
          lane,
          {
            intent: lane === "screenshot" ? "not-requested" : "requested",
            readiness: lane === "screenshot" ? "unknown" : "ready",
            semantics,
          },
        ]),
      ),
      history: {
        mode: "causal-default" as const,
        anchor: "capture-start" as const,
        lookbackMs: REVIEW_ISSUE_CAPTURE_PLAN_LOOKBACK_MS,
        scope: "selected-component" as const,
        limit: 32,
      },
    },
  };
}

function styleAttributionResult() {
  return {
    status: "captured" as const,
    componentId,
    captureId: "style-capture:1",
    capturedAt: 2_000,
    sources: [
      {
        id: "runtime:inline",
        tier: "runtime-declaration" as const,
        kind: "inline" as const,
        label: "inline style",
        componentId,
        elementId: "element:button",
        visualRevision: 4,
        declarations: { color: "red" },
      },
      {
        id: "adapter:tailwind",
        tier: "adapter-attribution" as const,
        label: "Tailwind adapter",
        adapterId: "adapter:tailwind",
        adapterVersion: "1.0.0",
        adapterEpoch: 2,
        componentId,
        useSiteId: `dus_${"a".repeat(32)}`,
        inputHintIds: ["hint:1"],
        declarations: { color: "red" },
      },
      {
        id: "hint:tailwind",
        tier: "generated-hint" as const,
        kind: "tailwind-token" as const,
        label: "text-red-500",
        useSiteId: `dus_${"a".repeat(32)}`,
        hintGeneration: 3,
        hintId: "hint:1",
        source: { file: "src/Checkout.tsx", line: 12, column: 8 },
      },
    ],
    properties: [
      {
        property: "color",
        computedValue: "red",
        state: "corroborated" as const,
        sourceIds: ["runtime:inline", "adapter:tailwind"],
      },
    ],
    unresolved: [
      {
        reason: "no-matching-rule" as const,
        properties: [{ property: "padding", computedValue: "8px" }],
      },
    ],
    partial: false,
    truncated: false,
    limitations: [],
  };
}

function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("Fixture entry is required");
  return value;
}

describe("Runtime Review method catalog and capture plan", () => {
  it("correlates explicit screenshot preview intent and rejects malformed opt-ins", () => {
    for (const includeScreenshot of [true, false])
      expect(isGetReviewIssueCapturePlanParams({ selection, includeScreenshot })).toBe(true);
    for (const includeScreenshot of [undefined, "true", 1, null])
      expect(isGetReviewIssueCapturePlanParams({ selection, includeScreenshot })).toBe(false);
    const result = capturePlanResult();
    expect(isGetReviewIssueCapturePlanResult(result, { selection, includeScreenshot: true })).toBe(
      false,
    );
    result.plan.lanes.screenshot = {
      intent: "requested",
      readiness: "ready",
      semantics: "snapshot",
    };
    expect(isGetReviewIssueCapturePlanResult(result, { selection, includeScreenshot: true })).toBe(
      true,
    );
    expect(isGetReviewIssueCapturePlanResult(result, { selection })).toBe(false);
  });

  it("publishes Version 3 additive methods and validates one correlated plan", () => {
    expect(PROTOCOL_VERSION).toBe(6);
    for (const method of [
      RPC_METHODS.getReviewIssueCapturePlan,
      RPC_METHODS.getIssueScreenshot,
      RPC_METHODS.getStyleAttribution,
      RPC_METHODS.overlaySetInteractionControl,
    ]) {
      expect(isRpcMethod(method)).toBe(true);
    }
    const capabilities = [
      RPC_METHODS.getReviewIssueCapturePlan,
      RPC_METHODS.getIssueScreenshot,
      RPC_METHODS.getStyleAttribution,
      RPC_METHODS.overlaySetInteractionControl,
    ];
    expect(
      isRuntimeInfo({
        protocolVersion: PROTOCOL_VERSION,
        appName: "runtime-review-fixture",
        componentCount: 1,
        capabilities,
      }),
    ).toBe(true);
    expect(
      isRuntimeInfo({
        protocolVersion: PROTOCOL_VERSION,
        appName: "runtime-review-fixture",
        componentCount: 1,
        capabilities: [...capabilities, "x".repeat(257)],
      }),
    ).toBe(false);

    expect(
      validateReviewCapturePlanRequest({
        id: "plan:1",
        type: "request",
        method: RPC_METHODS.getReviewIssueCapturePlan,
        sessionId,
        params: { selection },
      }),
    ).toEqual({
      ok: true,
      method: RPC_METHODS.getReviewIssueCapturePlan,
      params: { selection },
    });
    expect(isGetReviewIssueCapturePlanResult(capturePlanResult(), { selection })).toBe(true);
    expect(
      isGetReviewIssueCapturePlanResult(
        { status: "unavailable", reason: "planner-not-installed" },
        { selection },
      ),
    ).toBe(true);
  });

  it("rejects wrong scope, unknown keys, contradictory lanes and causal drift", () => {
    const wrongScope = validateReviewCapturePlanRequest({
      id: "plan:scope",
      type: "request",
      method: RPC_METHODS.getReviewIssueCapturePlan,
      sessionId,
      params: { selection, projectId },
    });
    expect(wrongScope.ok).toBe(false);
    if (!wrongScope.ok) expect(wrongScope.error.code).toBe(RPC_ERROR_CODES.invalidParams);

    const missingSession = validateReviewCapturePlanRequest({
      id: "plan:no-session",
      type: "request",
      method: RPC_METHODS.getReviewIssueCapturePlan,
      params: { selection },
    });
    expect(missingSession.ok).toBe(false);

    const contradictory = capturePlanResult();
    (contradictory.plan.lanes as Record<string, unknown>).screenshot = {
      intent: "requested",
      readiness: "ready",
      semantics: "snapshot",
      reason: "provider-not-registered",
    };
    expect(isGetReviewIssueCapturePlanResult(contradictory, { selection })).toBe(false);

    const wrongScopePlan = capturePlanResult();
    (wrongScopePlan.plan.history as { scope: string }).scope = "current-page";
    expect(isGetReviewIssueCapturePlanResult(wrongScopePlan, { selection })).toBe(false);

    const oversized = capturePlanResult();
    oversized.plan.history.limit = MAX_REVIEW_ISSUE_CAPTURE_PLAN_HISTORY_LIMIT + 1;
    expect(isGetReviewIssueCapturePlanResult(oversized, { selection })).toBe(false);

    const drifted = capturePlanResult();
    drifted.plan.history.lookbackMs = REVIEW_ISSUE_CAPTURE_PLAN_LOOKBACK_MS - 1;
    expect(isGetReviewIssueCapturePlanResult(drifted, { selection })).toBe(false);
  });
});

describe("Runtime Review Screenshot contracts", () => {
  it("adds an exact opt-in and preserves four Issue evidence outcomes", () => {
    const params = {
      clientMutationId: "mutation:screenshot",
      selection,
      annotation: { content: "Button is misaligned", severity: "bug" as const },
      includeScreenshot: true,
    };
    expect(isCreateReviewIssueParams(params)).toBe(true);
    expect(isCreateReviewIssueParams({ ...params, includeScreenshot: "true" })).toBe(false);
    expect(isCreateReviewIssueParams({ ...params, screenshot: true })).toBe(false);
    expect(
      validateIssueRequest({
        id: "issue:screenshot",
        type: "request",
        method: RPC_METHODS.createReviewIssue,
        sessionId,
        params,
      }),
    ).toEqual({ ok: true, method: RPC_METHODS.createReviewIssue, params });

    expect(
      [
        {
          status: "captured",
          capturedAt: 1,
          references: [],
          partial: false,
          truncated: false,
          limitations: [],
        },
        { status: "unavailable", reason: "provider-not-registered" },
        { status: "error", code: "capture-failed", message: "Capture failed" },
        { status: "not-requested" },
      ].every((outcome) => isEvidenceAvailability(outcome)),
    ).toBe(true);
  });

  it("validates one bounded correlated artifact and rejects truncation-shaped values", () => {
    const params = { issueId: "issue:1", referenceId: "screenshot:1" };
    expect(
      validateIssueScreenshotRequest({
        id: "screenshot:get",
        type: "request",
        method: RPC_METHODS.getIssueScreenshot,
        sessionId,
        params,
      }),
    ).toEqual({ ok: true, method: RPC_METHODS.getIssueScreenshot, params });

    const found = {
      status: "found" as const,
      ...params,
      projectId,
      sessionId,
      mimeType: "image/png" as const,
      width: 1,
      height: 1,
      base64: "AA==",
      capturedAt: 2_000,
    };
    expect(isGetIssueScreenshotResult(found, params, sessionId)).toBe(true);
    expect(
      isGetIssueScreenshotResult({ ...found, referenceId: "screenshot:2" }, params, sessionId),
    ).toBe(false);
    expect(
      isGetIssueScreenshotResult({ ...found, sessionId: "session:other" }, params, sessionId),
    ).toBe(false);
    expect(
      isGetIssueScreenshotResult({ ...found, mimeType: "image/svg+xml" }, params, sessionId),
    ).toBe(false);
    expect(
      isGetIssueScreenshotResult({ ...found, width: 4_096, height: 4_096 }, params, sessionId),
    ).toBe(false);
    expect(
      isGetIssueScreenshotResult(
        { ...found, base64: "A".repeat(MAX_ISSUE_SCREENSHOT_BASE64_LENGTH + 4) },
        params,
        sessionId,
      ),
    ).toBe(false);
    expect(
      isGetIssueScreenshotResult(
        { status: "unavailable", reason: "session-unavailable", ...params, projectId, sessionId },
        params,
        sessionId,
      ),
    ).toBe(true);
  });
});

describe("Runtime Review grouped style attribution", () => {
  const params = { componentId, properties: ["color", "padding"], maxSources: 3 };

  it("normalizes exact requests and accepts stable multi-source attribution", () => {
    expect(
      validateStyleAttributionRequest({
        id: "style:1",
        type: "request",
        method: RPC_METHODS.getStyleAttribution,
        sessionId,
        params: { ...params, componentId: ` ${componentId} ` },
      }),
    ).toEqual({ ok: true, method: RPC_METHODS.getStyleAttribution, params });
    expect(isGetStyleAttributionResult(styleAttributionResult(), params)).toBe(true);
    expect(
      isGetStyleAttributionResult(
        { status: "unavailable", componentId, reason: "evidence-stale" },
        params,
      ),
    ).toBe(true);

    const wrongScope = validateStyleAttributionRequest({
      id: "style:scope",
      type: "request",
      method: RPC_METHODS.getStyleAttribution,
      sessionId,
      params: { ...params, projectId },
    });
    expect(wrongScope.ok).toBe(false);
    expect(
      validateStyleAttributionRequest({
        id: "style:oversized",
        type: "request",
        method: RPC_METHODS.getStyleAttribution,
        sessionId,
        params: { componentId, maxSources: MAX_STYLE_ATTRIBUTION_SOURCES + 1 },
      }).ok,
    ).toBe(false);
  });

  it("rejects broken source identity, grouping, order and truncation correlations", () => {
    const wrongComponent = styleAttributionResult();
    required(wrongComponent.sources[0]).componentId = "component:other";
    expect(isGetStyleAttributionResult(wrongComponent, params)).toBe(false);

    const wrongOrder = styleAttributionResult();
    wrongOrder.sources.reverse();
    expect(isGetStyleAttributionResult(wrongOrder, params)).toBe(false);

    const missingSource = styleAttributionResult();
    required(missingSource.properties[0]).sourceIds = ["runtime:inline", "source:missing"];
    expect(isGetStyleAttributionResult(missingSource, params)).toBe(false);

    const duplicatedProperty = styleAttributionResult();
    required(required(duplicatedProperty.unresolved[0]).properties[0]).property = "color";
    expect(isGetStyleAttributionResult(duplicatedProperty, params)).toBe(false);

    const unreportedTruncation = styleAttributionResult();
    unreportedTruncation.partial = true;
    unreportedTruncation.truncated = true;
    expect(isGetStyleAttributionResult(unreportedTruncation, params)).toBe(false);

    const oversizedValue = styleAttributionResult();
    required(oversizedValue.properties[0]).computedValue = "x".repeat(
      MAX_STYLE_ATTRIBUTION_CSS_VALUE_LENGTH + 1,
    );
    expect(isGetStyleAttributionResult(oversizedValue, params)).toBe(false);

    const oversizedHints = styleAttributionResult();
    required(oversizedHints.sources[1]).inputHintIds = Array.from(
      { length: MAX_STYLE_ATTRIBUTION_INPUT_HINTS + 1 },
      (_, index) => `hint:${index}`,
    );
    expect(isGetStyleAttributionResult(oversizedHints, params)).toBe(false);
  });

  it("keeps the legacy style-source union exact and separate", () => {
    const legacy = {
      componentId,
      styleSources: [
        {
          type: "stylesheet",
          provenance: "evidenced",
          selector: ".checkout",
          declarations: { color: "red" },
        },
        {
          type: "unknown",
          provenance: "unresolved",
          reason: "no-matching-rule",
          declarations: { padding: "8px" },
        },
      ],
      capturedAt: 1,
    };
    expect(
      isGetStyleSourcesResult(legacy, {
        componentId,
        properties: ["color", "padding"],
        maxSources: 2,
      }),
    ).toBe(true);
    expect(isGetStyleSourcesResult({ ...legacy, sources: [] }, { componentId })).toBe(false);
  });
});

describe("Runtime Review interaction control", () => {
  it("keeps acquisition and release outcomes distinct and lease-correlated", () => {
    const acquire = { action: "acquire" as const, clientMutationId: "control:1" };
    expect(
      validateInteractionControlRequest({
        id: "control:acquire",
        type: "request",
        method: RPC_METHODS.overlaySetInteractionControl,
        sessionId,
        params: acquire,
      }),
    ).toEqual({ ok: true, method: RPC_METHODS.overlaySetInteractionControl, params: acquire });
    expect(isSetInteractionControlResult({ status: "acquired", leaseId: "lease:1" }, acquire)).toBe(
      true,
    );
    expect(isSetInteractionControlResult({ status: "controlled-elsewhere" }, acquire)).toBe(true);
    expect(isSetInteractionControlResult({ status: "released", leaseId: "lease:1" }, acquire)).toBe(
      false,
    );

    const release = { action: "release" as const, leaseId: "lease:1" };
    expect(isSetInteractionControlResult({ status: "released", leaseId: "lease:1" }, release)).toBe(
      true,
    );
    expect(
      isSetInteractionControlResult({ status: "lease-lost", leaseId: "lease:2" }, release),
    ).toBe(false);
  });

  it("correlates lease-aware Overlay commands while preserving legacy calls", () => {
    expect(
      validateOverlayCommandRequest({
        id: "review:lease",
        type: "request",
        method: RPC_METHODS.overlaySetReviewMode,
        sessionId,
        params: { enabled: true, interactionLeaseId: "lease:1" },
      }),
    ).toEqual({
      ok: true,
      method: RPC_METHODS.overlaySetReviewMode,
      params: {
        enabled: true,
        selectionMode: "component-or-region",
        interactionLeaseId: "lease:1",
      },
    });
    expect(
      isSetReviewModeResult(
        {
          enabled: true,
          selectionMode: "component-or-region",
          interactionLeaseId: "lease:1",
        },
        { enabled: true, interactionLeaseId: "lease:1" },
      ),
    ).toBe(true);
    expect(
      isSetReviewModeResult(
        { enabled: true, selectionMode: "component-or-region", interactionLeaseId: "lease:2" },
        { enabled: true, interactionLeaseId: "lease:1" },
      ),
    ).toBe(false);
    expect(
      isSetReviewModeResult(
        { enabled: true, selectionMode: "component-or-region" },
        { enabled: true },
      ),
    ).toBe(true);
  });

  it("rejects accessor-bearing params without executing them", () => {
    let reads = 0;
    const params = { action: "acquire", clientMutationId: "control:hostile" };
    Object.defineProperty(params, "clientMutationId", {
      enumerable: true,
      get() {
        reads += 1;
        return "control:hostile";
      },
    });
    expect(
      validateInteractionControlRequest({
        id: "control:hostile",
        type: "request",
        method: RPC_METHODS.overlaySetInteractionControl,
        sessionId,
        params,
      }).ok,
    ).toBe(false);
    expect(reads).toBe(0);
  });
});
