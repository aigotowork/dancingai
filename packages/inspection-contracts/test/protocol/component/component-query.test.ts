import { describe, expect, it } from "vitest";
import {
  isComponentIndexNotReadyError,
  isComponentIndexReadinessError,
  isComponentIndexUnavailableError,
  isComponentNotFoundError,
  isComponentSelectedEvent,
  isComponentSelectedEventPayload,
  isComponentSummary,
  isDiveIntoComponentResult,
  isGetComponentSourceResult,
  isGetComponentSummaryResult,
  isGetPageSnapshotParams,
  isGetPageSnapshotResult,
  isHighlightComponentParams,
  isHighlightComponentResult,
  isOverlayCommandMethod,
  isRpcError,
  isSearchComponentsResult,
  isSetInspectModeParams,
  isSetInspectModeResult,
  MAX_COMPONENT_QUERY_LIMIT,
  MAX_COMPONENT_SOURCE_PATH_LENGTH,
  MAX_COMPONENT_TAG_LENGTH,
  MAX_RPC_JSON_VALUES,
  parseRpcMessage,
  RPC_ERROR_CODES,
  RPC_EVENTS,
  RPC_METHODS,
  rpcFailure,
  validateComponentQueryRequest,
  validateOverlayCommandRequest,
} from "../../../src/protocol/index.js";

const useSiteId = `dus_${"a".repeat(32)}`;
const secondUseSiteId = `dus_${"b".repeat(32)}`;

function summary(overrides: Record<string, unknown> = {}) {
  return {
    id: "component_1",
    useSiteId,
    displayName: "CheckoutForm",
    childCount: 1,
    flags: { hasDebugMeta: true, hasState: true },
    lastSeenAt: 1_723_000_000_000,
    ...overrides,
  };
}

describe("component query request contracts", () => {
  it("normalizes default params and preserves the required session scope", () => {
    const parsed = validateComponentQueryRequest({
      id: "request_1",
      type: "request",
      method: RPC_METHODS.getPageSnapshot,
      sessionId: "session_1",
    });

    expect(parsed).toEqual({
      ok: true,
      method: "get_page_snapshot",
      params: { depth: 1, limit: 50 },
    });
    expect(isGetPageSnapshotParams({})).toBe(true);
    expect(isGetPageSnapshotParams(undefined)).toBe(false);
    expect(
      validateComponentQueryRequest({
        id: "request_2",
        type: "request",
        method: RPC_METHODS.searchComponents,
        params: { text: "  form  ", hasState: false, limit: 2 },
        sessionId: "session_1",
      }),
    ).toEqual({
      ok: true,
      method: "search_components",
      params: { text: "form", hasState: false, limit: 2 },
    });
  });

  it("rejects malformed params, scope, and unsupported methods", () => {
    expect(
      validateComponentQueryRequest({
        id: "1",
        type: "request",
        method: RPC_METHODS.getPageSnapshot,
        params: { depth: 0 },
        sessionId: "session_1",
      }).ok,
    ).toBe(false);
    expect(
      validateComponentQueryRequest({
        id: "2",
        type: "request",
        method: RPC_METHODS.diveIntoComponent,
        params: { componentId: "component_1", extra: true },
        sessionId: "session_1",
      }).ok,
    ).toBe(false);
    expect(
      validateComponentQueryRequest({
        id: "3",
        type: "request",
        method: RPC_METHODS.searchComponents,
        params: { text: "   " },
        sessionId: "session_1",
      }).ok,
    ).toBe(false);
    const missingSession = validateComponentQueryRequest({
      id: "4",
      type: "request",
      method: RPC_METHODS.getComponentSummary,
      params: { componentId: "component_1" },
    });
    expect(missingSession.ok).toBe(false);
    if (!missingSession.ok)
      expect(missingSession.error).toMatchObject({ code: RPC_ERROR_CODES.invalidParams });
    const unsupported = validateComponentQueryRequest({
      id: "5",
      type: "request",
      method: "get_global_state",
      params: {},
      sessionId: "session_1",
    });
    expect(unsupported.ok).toBe(false);
    if (!unsupported.ok)
      expect(unsupported.error).toMatchObject({ code: RPC_ERROR_CODES.methodNotFound });
  });

  it("accepts the inclusive query limit endpoints and rejects out-of-range values", () => {
    expect(isGetPageSnapshotParams({ limit: 1 })).toBe(true);
    expect(isGetPageSnapshotParams({ limit: MAX_COMPONENT_QUERY_LIMIT })).toBe(true);
    expect(isGetPageSnapshotParams({ limit: 0 })).toBe(false);
    expect(isGetPageSnapshotParams({ limit: -1 })).toBe(false);
    expect(isGetPageSnapshotParams({ limit: 1.5 })).toBe(false);
    expect(isGetPageSnapshotParams({ limit: MAX_COMPONENT_QUERY_LIMIT + 1 })).toBe(false);
    expect(isGetPageSnapshotParams({ limit: Number.NaN })).toBe(false);
  });
});

describe("component summary and result contracts", () => {
  it("enforces exact summary keys, identity namespaces, and bounded nested facts", () => {
    expect(
      isComponentSummary(
        summary({
          meta: { name: "form", tags: ["checkout", "critical"] },
          source: { file: "src/components/CheckoutForm.tsx", line: 12, column: 4 },
        }),
      ),
    ).toBe(true);
    expect(isComponentSummary(summary({ childrenIds: [] }))).toBe(false);
    expect(isComponentSummary(summary({ generation: 1 }))).toBe(false);
    expect(isComponentSummary(summary({ useSiteId: `dus_${"A".repeat(32)}` }))).toBe(false);
    expect(isComponentSummary(summary({ id: useSiteId }))).toBe(false);
    expect(isComponentSummary(summary({ id: secondUseSiteId }))).toBe(false);
    expect(isComponentSummary(summary({ id: " component_1 " }))).toBe(false);
    expect(isComponentSummary(summary({ displayName: " CheckoutForm " }))).toBe(false);
    expect(isComponentSummary(summary({ meta: { name: " form " } }))).toBe(false);
    expect(isComponentSummary(summary({ meta: { role: " role " } }))).toBe(false);
    expect(isComponentSummary(summary({ meta: { domain: " domain " } }))).toBe(false);
    expect(isComponentSummary(summary({ meta: { tags: [" checkout "] } }))).toBe(false);
    expect(isComponentSummary(summary({ meta: { tags: ["same", "same"] } }))).toBe(false);
    expect(
      isComponentSummary(
        summary({
          meta: { tags: ["x".repeat(MAX_COMPONENT_TAG_LENGTH + 1)] },
        }),
      ),
    ).toBe(false);
    expect(isComponentSummary(summary({ childCount: MAX_RPC_JSON_VALUES + 1 }))).toBe(false);
    expect(isComponentSummary(summary({ flags: { hasState: undefined } }))).toBe(false);
    expect(
      isComponentSummary(
        summary({
          source: {
            file: "/absolute/file.tsx",
            line: 1,
          },
        }),
      ),
    ).toBe(false);
    expect(
      isComponentSummary(
        summary({
          source: {
            file: " src/Card.tsx ",
            line: 1,
          },
        }),
      ),
    ).toBe(false);
  });

  it("requires shared use-site definition facts to agree but permits repeated instances", () => {
    const first = summary({ id: "component_1" });
    const second = summary({ id: "component_2", childCount: 0, flags: { hasState: false } });
    const page = { components: [first, second], capturedAt: 1, truncated: false };
    expect(isGetPageSnapshotResult(page, { limit: 2 })).toBe(true);
    expect(
      isGetPageSnapshotResult(
        {
          ...page,
          components: [first, { ...second, displayName: "Other" }],
        },
        { limit: 2 },
      ),
    ).toBe(false);
    expect(
      isGetPageSnapshotResult(
        {
          ...page,
          components: [first, { ...second, useSiteId: secondUseSiteId }],
        },
        { limit: 2 },
      ),
    ).toBe(true);
  });

  it("correlates result IDs and validates list truncation", () => {
    const first = summary({ id: "component_1" });
    const second = summary({ id: "component_2" });
    expect(
      isGetPageSnapshotResult(
        { components: [first, second], capturedAt: 1, truncated: true },
        { limit: 2 },
      ),
    ).toBe(true);
    expect(
      isGetPageSnapshotResult(
        { components: [first], capturedAt: 1, truncated: true },
        { limit: 2 },
      ),
    ).toBe(false);
    expect(
      isGetPageSnapshotResult(
        { components: [first, first], capturedAt: 1, truncated: false },
        { limit: 2 },
      ),
    ).toBe(false);
    expect(
      isGetPageSnapshotResult(
        { components: [first], capturedAt: 1, truncated: false, extra: true },
        { limit: 2 },
      ),
    ).toBe(false);
  });

  it("round-trips all five result shapes through the generic envelope", () => {
    const first = summary({ id: "component_1" });
    const second = summary({ id: "component_2", childCount: 0 });
    const cases = [
      {
        method: RPC_METHODS.getPageSnapshot,
        params: { depth: 1 as const, limit: 2 },
        result: { components: [first, second], capturedAt: 1, truncated: true },
      },
      {
        method: RPC_METHODS.diveIntoComponent,
        params: { componentId: "component_1", limit: 2 },
        result: { componentId: "component_1", children: [second], truncated: false },
      },
      {
        method: RPC_METHODS.searchComponents,
        params: { text: "form", limit: 2 },
        result: { components: [first], truncated: false },
      },
      {
        method: RPC_METHODS.getComponentSummary,
        params: { componentId: "component_1" },
        result: { component: first },
      },
      {
        method: RPC_METHODS.getComponentSource,
        params: { componentId: "component_1" },
        result: { componentId: "component_1", source: null },
      },
    ] as const;

    for (const item of cases) {
      const parsed = parseRpcMessage(
        JSON.stringify({
          id: item.method,
          type: "response",
          ok: true,
          result: item.result,
        }),
      );
      expect(parsed.ok).toBe(true);
      if (!parsed.ok || parsed.message.type !== "response" || !parsed.message.ok) continue;
      switch (item.method) {
        case RPC_METHODS.getPageSnapshot:
          expect(isGetPageSnapshotResult(parsed.message.result, item.params)).toBe(true);
          break;
        case RPC_METHODS.diveIntoComponent:
          expect(isDiveIntoComponentResult(parsed.message.result, item.params)).toBe(true);
          break;
        case RPC_METHODS.searchComponents:
          expect(isSearchComponentsResult(parsed.message.result, item.params)).toBe(true);
          break;
        case RPC_METHODS.getComponentSummary:
          expect(isGetComponentSummaryResult(parsed.message.result, item.params)).toBe(true);
          break;
        case RPC_METHODS.getComponentSource:
          expect(isGetComponentSourceResult(parsed.message.result, item.params)).toBe(true);
          break;
      }
    }
  });

  it("keeps known source absence distinct from an unknown component", () => {
    expect(
      isGetComponentSourceResult(
        { componentId: "component_1", source: null },
        { componentId: " component_1 " },
      ),
    ).toBe(true);
    expect(
      isGetComponentSourceResult(
        { componentId: "component_2", source: null },
        { componentId: "component_1" },
      ),
    ).toBe(false);
    expect(
      isGetComponentSourceResult(
        {
          componentId: "component_1",
          source: {
            file: "src/components/Card.tsx",
            line: 1,
            column: 0,
          },
        },
        { componentId: "component_1" },
      ),
    ).toBe(true);
    expect(
      isGetComponentSourceResult(
        {
          componentId: "component_1",
          source: {
            file: "src\\components\\Card.tsx",
            line: 1,
          },
        },
        { componentId: "component_1" },
      ),
    ).toBe(false);
    expect(
      isGetComponentSourceResult(
        {
          componentId: "component_1",
          source: {
            file: `src/${"x".repeat(MAX_COMPONENT_SOURCE_PATH_LENGTH)}.tsx`,
            line: 1,
          },
        },
        { componentId: "component_1" },
      ),
    ).toBe(false);
  });
});

describe("component index errors", () => {
  const starting = {
    code: RPC_ERROR_CODES.componentIndexNotReady,
    message: "Component index is starting",
    data: { capability: "component-index", status: "starting" },
  } as const;
  const unavailable = {
    code: RPC_ERROR_CODES.componentIndexUnavailable,
    message: "Component index is unavailable",
    data: { capability: "component-index", status: "failed", reason: "provider-failed" },
  } as const;

  it("round-trips fixed readiness errors and keeps private diagnostics out", () => {
    expect(isComponentIndexNotReadyError(starting)).toBe(true);
    expect(isComponentIndexUnavailableError(unavailable)).toBe(true);
    expect(isComponentIndexReadinessError(starting)).toBe(true);
    expect(isRpcError(starting)).toBe(true);
    expect(
      parseRpcMessage(rpcFailure("1", starting.code, starting.message, starting.data)).ok,
    ).toBe(true);
    expect(
      parseRpcMessage(rpcFailure("2", unavailable.code, unavailable.message, unavailable.data)).ok,
    ).toBe(true);
    expect(
      isComponentIndexNotReadyError({ ...starting, data: { ...starting.data, reason: "secret" } }),
    ).toBe(false);
    expect(
      isComponentIndexUnavailableError({
        ...unavailable,
        data: { ...unavailable.data, stage: "startup" },
      }),
    ).toBe(false);
    expect(
      isComponentIndexUnavailableError({
        ...unavailable,
        data: { ...unavailable.data, reason: "UPPER_CASE" },
      }),
    ).toBe(false);
    expect(() =>
      rpcFailure("3", starting.code, "private diagnostic", {
        capability: "component-index",
        status: "starting",
      }),
    ).toThrow();
  });

  it("validates not-found data without converting it into an empty result", () => {
    const error = {
      code: RPC_ERROR_CODES.componentNotFound,
      message: "Component not found",
      data: { method: "dive_into_component", componentId: "component_1" },
    };
    expect(isComponentNotFoundError(error)).toBe(true);
    expect(isRpcError(error)).toBe(true);
    expect(
      isComponentNotFoundError({
        ...error,
        data: { method: "get_page_snapshot", componentId: "component_1" },
      }),
    ).toBe(false);
    expect(
      isRpcError({
        ...error,
        data: {
          method: "dive_into_component",
          componentId: "dus_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        },
      }),
    ).toBe(false);
  });
});

describe("Phase 3 overlay command and event contracts", () => {
  it("publishes additive inspect and highlight names with exact bounded shapes", () => {
    expect(RPC_METHODS.overlaySetInspectMode).toBe("overlay.set_inspect_mode");
    expect(RPC_METHODS.overlayHighlightComponent).toBe("overlay.highlight_component");
    expect(RPC_EVENTS.componentSelected).toBe("component_selected");
    expect(isOverlayCommandMethod(RPC_METHODS.overlaySetInspectMode)).toBe(true);
    expect(isOverlayCommandMethod(RPC_METHODS.overlayHighlightComponent)).toBe(true);
    expect(isSetInspectModeParams({ enabled: true })).toBe(true);
    expect(isSetInspectModeParams({ enabled: false, extra: true })).toBe(false);
    expect(isSetInspectModeParams({ enabled: undefined })).toBe(false);
    expect(isSetInspectModeParams({ enabled: "true" })).toBe(false);
    expect(isHighlightComponentParams({ componentId: " component_1 " })).toBe(true);
    expect(
      isHighlightComponentParams({ componentId: "dus_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }),
    ).toBe(false);
    expect(isHighlightComponentParams({ componentId: "component_1", sessionId: "session_1" })).toBe(
      false,
    );
  });

  it("requires a bounded session envelope and normalizes only command input", () => {
    expect(
      validateOverlayCommandRequest({
        id: "inspect_1",
        type: "request",
        method: RPC_METHODS.overlaySetInspectMode,
        params: { enabled: true },
        sessionId: "session_1",
      }),
    ).toEqual({
      ok: true,
      method: "overlay.set_inspect_mode",
      params: { enabled: true },
    });
    expect(
      validateOverlayCommandRequest({
        id: "highlight_1",
        type: "request",
        method: RPC_METHODS.overlayHighlightComponent,
        params: { componentId: " component_1 " },
        sessionId: "session_1",
      }),
    ).toEqual({
      ok: true,
      method: "overlay.highlight_component",
      params: { componentId: "component_1" },
    });
    const missingSession = validateOverlayCommandRequest({
      id: "inspect_2",
      type: "request",
      method: RPC_METHODS.overlaySetInspectMode,
      params: { enabled: false },
    });
    expect(missingSession.ok).toBe(false);
    if (!missingSession.ok) {
      expect(missingSession.error.code).toBe(RPC_ERROR_CODES.invalidParams);
    }
    const wrongMethod = validateOverlayCommandRequest({
      id: "inspect_3",
      type: "request",
      method: RPC_METHODS.getRuntimeInfo,
      params: {},
      sessionId: "session_1",
    });
    expect(wrongMethod.ok).toBe(false);
    if (!wrongMethod.ok) expect(wrongMethod.error.code).toBe(RPC_ERROR_CODES.methodNotFound);
  });

  it("correlates results and rejects non-canonical provider values", () => {
    expect(isSetInspectModeResult({ enabled: true }, { enabled: true })).toBe(true);
    expect(isSetInspectModeResult({ enabled: false }, { enabled: true })).toBe(false);
    expect(
      isHighlightComponentResult({ componentId: "component_1" }, { componentId: " component_1 " }),
    ).toBe(true);
    expect(
      isHighlightComponentResult({ componentId: " component_1 " }, { componentId: "component_1" }),
    ).toBe(false);
    expect(
      isHighlightComponentResult({ componentId: "component_2" }, { componentId: "component_1" }),
    ).toBe(false);
    expect(
      isHighlightComponentResult(
        { componentId: "component_1", extra: true },
        { componentId: "component_1" },
      ),
    ).toBe(false);
  });

  it("requires session-scoped canonical component-selected events without browser evidence", () => {
    const event = {
      type: "event",
      event: RPC_EVENTS.componentSelected,
      sessionId: "session_1",
      payload: { componentId: "component_1" },
    };
    expect(isComponentSelectedEventPayload(event.payload)).toBe(true);
    expect(isComponentSelectedEvent(event)).toBe(true);
    expect(parseRpcMessage(JSON.stringify(event))).toMatchObject({ ok: true, message: event });
    expect(isComponentSelectedEvent({ ...event, payload: { componentId: " component_1 " } })).toBe(
      false,
    );
    expect(
      isComponentSelectedEvent({ ...event, payload: { componentId: "component_1", box: {} } }),
    ).toBe(false);
    expect(isComponentSelectedEvent({ ...event, sessionId: undefined })).toBe(false);
    expect(isComponentSelectedEvent({ ...event, sessionId: "" })).toBe(false);
    expect(isComponentSelectedEvent({ ...event, event: "overlay.component_selected" })).toBe(false);
  });
});
