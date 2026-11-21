import { describe, expect, it } from "vitest";
import {
  isComponentStateSnapshot,
  isGetComponentStateParams,
  isGetComponentStateResult,
  isStateMethod,
  MAX_STATE_ADAPTER_ERRORS,
  MAX_STATE_ADAPTER_ID_LENGTH,
  MAX_STATE_ADAPTERS,
  MAX_STATE_ARRAY_LENGTH,
  MAX_STATE_FAILURE_ADAPTER_ID_LENGTH,
  MAX_STATE_FAILURE_MESSAGE_LENGTH,
  MAX_STATE_HOOKS,
  MAX_STATE_OBJECT_KEYS,
  MAX_STATE_SOURCE_PATH_LENGTH,
  MAX_STATE_STRING_LENGTH,
  MAX_STATE_TOTAL_NODES,
  MAX_STATE_VALUE_DEPTH,
  RPC_METHODS,
  validateStateRequest,
} from "../../../src/protocol/index.js";

const componentId = "component:checkout";

function snapshot(overrides: Record<string, unknown> = {}) {
  return {
    componentId,
    hooks: [
      {
        index: 0,
        name: "credentials",
        kind: "useState",
        value: {
          password: { $type: "redacted" },
          status: "ready",
        },
        source: { file: "src/Checkout.tsx", line: 18, column: 8 },
      },
    ],
    relatedGlobalState: [{ adapter: "cart-store", value: { items: 2 }, capturedAt: 101 }],
    capturedAt: 102,
    ...overrides,
  };
}

function foundResult(overrides: Record<string, unknown> = {}) {
  return {
    status: "found",
    componentId,
    snapshot: snapshot(),
    cacheStatus: "miss",
    adapterErrors: [],
    ...overrides,
  };
}

describe("Phase 4 component state request contracts", () => {
  it("publishes one typed method and requires canonical session scope", () => {
    expect(isStateMethod(RPC_METHODS.getComponentState)).toBe(true);
    expect(isStateMethod(RPC_METHODS.getGlobalState)).toBe(false);
    expect(isGetComponentStateParams({ componentId: ` ${componentId} ` })).toBe(true);
    expect(isGetComponentStateParams({ componentId, sessionId: "wrong-session" })).toBe(false);

    expect(
      validateStateRequest({
        id: "state-1",
        type: "request",
        method: RPC_METHODS.getComponentState,
        sessionId: "session-1",
        params: { componentId: ` ${componentId} ` },
      }),
    ).toEqual({
      ok: true,
      method: RPC_METHODS.getComponentState,
      params: { componentId },
    });

    for (const sessionId of [undefined, "", " session-1 ", "session\0one"]) {
      expect(
        validateStateRequest({
          id: "state-invalid-session",
          type: "request",
          method: RPC_METHODS.getComponentState,
          ...(sessionId === undefined ? {} : { sessionId }),
          params: { componentId },
        }),
      ).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
    }
  });

  it("rejects malformed identities, unknown params, and unrelated methods", () => {
    expect(isGetComponentStateParams({ componentId: "dus_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" })).toBe(
      false,
    );
    expect(isGetComponentStateParams({ componentId: "   " })).toBe(false);
    expect(isGetComponentStateParams({ componentId, extra: true })).toBe(false);
    expect(
      validateStateRequest({
        id: "state-wrong-method",
        type: "request",
        method: RPC_METHODS.getGlobalState,
        sessionId: "session-1",
        params: {},
      }),
    ).toMatchObject({ ok: false, error: { code: "METHOD_NOT_FOUND" } });
  });
});

describe("Phase 4 component state outcomes", () => {
  const params = { componentId };

  it("preserves found, not-found, unavailable, and error outcomes", () => {
    expect(isGetComponentStateResult(foundResult(), params)).toBe(true);
    expect(isGetComponentStateResult({ status: "not-found", componentId }, params)).toBe(true);
    expect(
      isGetComponentStateResult(
        { status: "unavailable", componentId, reason: "collector-not-registered" },
        params,
      ),
    ).toBe(true);
    expect(
      isGetComponentStateResult(
        {
          status: "error",
          componentId,
          error: {
            code: "collection-invalidated",
            message: "Component state collection was invalidated before commit",
          },
        },
        params,
      ),
    ).toBe(true);
  });

  it("correlates component identity and enforces exact status-specific shapes", () => {
    expect(isGetComponentStateResult(foundResult({ componentId: "component:other" }), params)).toBe(
      false,
    );
    expect(
      isGetComponentStateResult(
        foundResult({ snapshot: snapshot({ componentId: "component:other" }) }),
        params,
      ),
    ).toBe(false);
    expect(isGetComponentStateResult({ ...foundResult(), extra: true }, params)).toBe(false);
    expect(
      isGetComponentStateResult({ ...foundResult(), sessionId: "session-other" }, params),
    ).toBe(false);
    expect(
      isGetComponentStateResult({ status: "not-found", componentId, snapshot: null }, params),
    ).toBe(false);
    expect(
      isGetComponentStateResult(
        { status: "unavailable", componentId, reason: "provider-failed" },
        params,
      ),
    ).toBe(false);
    expect(
      isGetComponentStateResult(
        {
          status: "error",
          componentId,
          error: { code: "unknown", message: "failed" },
        },
        params,
      ),
    ).toBe(false);
  });

  it("keeps bounded adapter failures explicit", () => {
    const adapterErrors = Array.from({ length: MAX_STATE_ADAPTER_ERRORS }, (_, index) => ({
      adapterId: `adapter-${index}`,
      code: "collector-failed" as const,
      message: "Adapter collection failed",
    }));
    expect(isGetComponentStateResult(foundResult({ adapterErrors }), params)).toBe(true);
    expect(
      isGetComponentStateResult(
        foundResult({ adapterErrors: [...adapterErrors, adapterErrors[0]] }),
        params,
      ),
    ).toBe(false);
    expect(
      isGetComponentStateResult(
        foundResult({ adapterErrors: [{ ...adapterErrors[0], extra: true }] }),
        params,
      ),
    ).toBe(false);
    expect(
      isGetComponentStateResult(
        foundResult({
          adapterErrors: [
            {
              adapterId: "x".repeat(MAX_STATE_FAILURE_ADAPTER_ID_LENGTH + 1),
              code: "invalid-snapshot",
              message: "Invalid adapter snapshot",
            },
          ],
        }),
        params,
      ),
    ).toBe(false);
    expect(
      isGetComponentStateResult(
        foundResult({
          adapterErrors: [
            {
              adapterId: "adapter",
              code: "invalid-snapshot",
              message: "x".repeat(MAX_STATE_FAILURE_MESSAGE_LENGTH + 1),
            },
          ],
        }),
        params,
      ),
    ).toBe(false);
  });
});

describe("Phase 4 bounded Shared state values", () => {
  it("accepts named/source-linked redaction previews and rejects malformed fields", () => {
    expect(isComponentStateSnapshot(snapshot(), componentId)).toBe(true);
    expect(
      isComponentStateSnapshot(
        snapshot({
          hooks: [
            {
              index: 0,
              name: " loading ",
              kind: "useState",
              value: false,
            },
          ],
        }),
        componentId,
      ),
    ).toBe(false);
    expect(
      isComponentStateSnapshot(
        snapshot({ hooks: [{ index: 0, kind: "useEffect", value: null }] }),
        componentId,
      ),
    ).toBe(false);
    expect(
      isComponentStateSnapshot(
        snapshot({ hooks: [{ index: 0, value: null, privateSetter: "setValue" }] }),
        componentId,
      ),
    ).toBe(false);
    expect(
      isComponentStateSnapshot(
        snapshot({
          hooks: [
            { index: 0, value: null },
            { index: 0, value: true },
          ],
        }),
        componentId,
      ),
    ).toBe(false);
  });

  it("enforces Hook, adapter, string, and source limits", () => {
    expect(
      isComponentStateSnapshot(
        snapshot({
          hooks: Array.from({ length: MAX_STATE_HOOKS }, (_, index) => ({ index, value: null })),
          relatedGlobalState: [],
        }),
        componentId,
      ),
    ).toBe(true);
    expect(
      isComponentStateSnapshot(
        snapshot({
          hooks: Array.from({ length: MAX_STATE_HOOKS + 1 }, (_, index) => ({
            index,
            value: null,
          })),
          relatedGlobalState: [],
        }),
        componentId,
      ),
    ).toBe(false);
    expect(
      isComponentStateSnapshot(
        snapshot({
          hooks: [],
          relatedGlobalState: Array.from({ length: MAX_STATE_ADAPTERS }, (_, index) => ({
            adapter: `adapter-${index}`,
            value: null,
            capturedAt: 1,
          })),
        }),
        componentId,
      ),
    ).toBe(true);
    expect(
      isComponentStateSnapshot(
        snapshot({
          hooks: [],
          relatedGlobalState: [
            {
              adapter: "x".repeat(MAX_STATE_ADAPTER_ID_LENGTH + 1),
              value: null,
              capturedAt: 1,
            },
          ],
        }),
        componentId,
      ),
    ).toBe(false);
    expect(
      isComponentStateSnapshot(
        snapshot({
          hooks: [],
          relatedGlobalState: Array.from({ length: MAX_STATE_ADAPTERS + 1 }, (_, index) => ({
            adapter: `adapter-${index}`,
            value: null,
            capturedAt: 1,
          })),
        }),
        componentId,
      ),
    ).toBe(false);
    expect(
      isComponentStateSnapshot(
        snapshot({ hooks: [{ index: 0, value: "x".repeat(MAX_STATE_STRING_LENGTH + 1) }] }),
        componentId,
      ),
    ).toBe(false);
    expect(
      isComponentStateSnapshot(
        snapshot({ hooks: [{ index: 0, value: "x".repeat(MAX_STATE_STRING_LENGTH) }] }),
        componentId,
      ),
    ).toBe(true);
    expect(
      isComponentStateSnapshot(
        snapshot({
          hooks: [
            {
              index: 0,
              value: null,
              source: { file: "x".repeat(MAX_STATE_SOURCE_PATH_LENGTH), line: 1 },
            },
          ],
        }),
        componentId,
      ),
    ).toBe(true);
    expect(
      isComponentStateSnapshot(
        snapshot({
          hooks: [
            {
              index: 0,
              value: null,
              source: {
                file: `src/${"x".repeat(MAX_STATE_SOURCE_PATH_LENGTH)}.tsx`,
                line: 1,
              },
            },
          ],
        }),
        componentId,
      ),
    ).toBe(false);
  });

  it("enforces recursive collection, depth, and aggregate node limits", () => {
    expect(
      isComponentStateSnapshot(
        snapshot({
          hooks: [
            {
              index: 0,
              value: Array.from({ length: MAX_STATE_ARRAY_LENGTH + 1 }, () => null),
            },
          ],
        }),
        componentId,
      ),
    ).toBe(false);

    const oversizedObject = Object.fromEntries(
      Array.from({ length: MAX_STATE_OBJECT_KEYS + 1 }, (_, index) => [`key-${index}`, null]),
    );
    expect(
      isComponentStateSnapshot(
        snapshot({ hooks: [{ index: 0, value: oversizedObject }] }),
        componentId,
      ),
    ).toBe(false);

    const boundaryNodes = Array.from({ length: 10 }, (_, index) => ({
      index,
      value: Array.from({ length: 49 }, () => null),
    }));
    expect(
      isComponentStateSnapshot(
        snapshot({ hooks: boundaryNodes, relatedGlobalState: [] }),
        componentId,
      ),
    ).toBe(true);

    let nested: unknown = "leaf";
    for (let depth = 0; depth < MAX_STATE_VALUE_DEPTH; depth += 1) nested = [nested];
    expect(
      isComponentStateSnapshot(snapshot({ hooks: [{ index: 0, value: nested }] }), componentId),
    ).toBe(true);
    nested = [nested];
    expect(
      isComponentStateSnapshot(snapshot({ hooks: [{ index: 0, value: nested }] }), componentId),
    ).toBe(false);

    expect(
      isComponentStateSnapshot(
        snapshot({
          hooks: Array.from({ length: MAX_STATE_HOOKS }, (_, index) => ({
            index,
            value: Array.from(
              { length: Math.ceil(MAX_STATE_TOTAL_NODES / MAX_STATE_HOOKS) },
              () => null,
            ),
          })),
          relatedGlobalState: [],
        }),
        componentId,
      ),
    ).toBe(false);
  });

  it("rejects hostile, cyclic, accessor-bearing, and non-JSON values without throwing", () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    let getterReads = 0;
    const accessorValue = {};
    Object.defineProperty(accessorValue, "secret", {
      enumerable: true,
      get() {
        getterReads += 1;
        return "do-not-read";
      },
    });

    for (const value of [cyclic, accessorValue, () => undefined, 1n, Number.NaN, new Date()]) {
      expect(() =>
        isComponentStateSnapshot(snapshot({ hooks: [{ index: 0, value }] }), componentId),
      ).not.toThrow();
      expect(
        isComponentStateSnapshot(snapshot({ hooks: [{ index: 0, value }] }), componentId),
      ).toBe(false);
    }
    expect(getterReads).toBe(0);
  });
});
