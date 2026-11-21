import { describe, expect, it } from "vitest";
import {
  CONNECTION_ROLES,
  createComponentIndexReadinessError,
  isComponentIndexReadinessError,
  isConnectionRole,
  isFoundationMethod,
  isJsonValue,
  isRpcError,
  isRpcEvent,
  isRpcMethod,
  isRpcRequest,
  isRpcResponse,
  isRuntimeInfo,
  isRuntimeRegistration,
  isRuntimeSession,
  isServerListSessionsResult,
  isServerPingResult,
  isSetEventAssociationParams,
  isSetEventAssociationResult,
  MAX_RPC_JSON_DEPTH,
  MAX_RPC_MESSAGE_LENGTH,
  PROTOCOL_VERSION,
  parseRpcMessage,
  RPC_METHODS,
  rpcFailure,
  rpcSuccess,
  validateFoundationRequest,
  validateSetEventAssociationRequest,
} from "../../../src/protocol/index.js";

describe("RPC method and role contracts", () => {
  it("publishes unique stable method names", () => {
    const methods = Object.values(RPC_METHODS);

    expect(new Set(methods).size).toBe(methods.length);
    expect(RPC_METHODS).toMatchObject({
      runtimeRegister: "runtime.register",
      serverListSessions: "server.list_sessions",
      getRuntimeInfo: "get_runtime_info",
      getLayoutRelations: "get_layout_relations",
      createVisualSnapshot: "create_visual_snapshot",
      compareVisualSnapshot: "compare_visual_snapshot",
      getPersistentIssueScopes: "get_persistent_issue_scopes",
      getPersistentIssues: "get_persistent_issues",
      getPersistentIssueTrace: "get_persistent_issue_trace",
    });
    expect(PROTOCOL_VERSION).toBe(6);
    expect(isRpcMethod(RPC_METHODS.getRuntimeInfo)).toBe(true);
    expect(isRpcMethod("unknown.method")).toBe(false);
  });

  it("distinguishes runtime and client connection roles", () => {
    expect(isConnectionRole(CONNECTION_ROLES.runtime)).toBe(true);
    expect(isConnectionRole(CONNECTION_ROLES.client)).toBe(true);
    expect(isConnectionRole("server")).toBe(false);
  });
});

describe("JSON-safe values", () => {
  it("accepts transport-neutral JSON values", () => {
    const shared = { value: true };

    expect(isJsonValue({ array: [null, false, 1, "text"], first: shared, second: shared })).toBe(
      true,
    );
  });

  it("rejects values that cannot round-trip through JSON", () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    const sparse = Array<string>(2);
    sparse[1] = "sparse";

    expect(isJsonValue(undefined)).toBe(false);
    expect(isJsonValue(Number.NaN)).toBe(false);
    expect(isJsonValue(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isJsonValue(1n)).toBe(false);
    expect(isJsonValue(new Date())).toBe(false);
    expect(isJsonValue(sparse)).toBe(false);
    expect(isJsonValue(cyclic)).toBe(false);
  });

  it("rejects nested enumerable accessors without executing them", () => {
    let accessorReads = 0;
    const nested = {};
    Object.defineProperty(nested, "value", {
      enumerable: true,
      get() {
        accessorReads += 1;
        return "hidden";
      },
    });
    const request = {
      id: "accessor-request",
      type: "request",
      method: "server.ping",
      params: { nested },
    };

    expect(isJsonValue(request)).toBe(false);
    expect(parseRpcMessage(request).ok).toBe(false);
    expect(accessorReads).toBe(0);
  });

  it("bounds deeply nested values", () => {
    const root: Record<string, unknown> = {};
    let current = root;
    for (let depth = 0; depth <= MAX_RPC_JSON_DEPTH; depth += 1) {
      const child: Record<string, unknown> = {};
      current.child = child;
      current = child;
    }

    expect(isJsonValue(root)).toBe(false);
  });
});

describe("RPC envelope validation", () => {
  it("accepts request, success, failure, and event envelopes", () => {
    const request = { id: "1", type: "request", method: "server.ping", params: null };
    const event = { type: "event", event: "runtime.updated", payload: { count: 1 } };

    expect(parseRpcMessage(JSON.stringify(request))).toEqual({ ok: true, message: request });
    expect(parseRpcMessage(rpcSuccess("1", { pong: true })).ok).toBe(true);
    expect(parseRpcMessage(rpcFailure("1", "METHOD_NOT_FOUND", "missing")).ok).toBe(true);
    expect(parseRpcMessage(event).ok).toBe(true);
    expect(isRpcRequest(request)).toBe(true);
    expect(isRpcResponse(rpcSuccess("1"))).toBe(true);
    expect(isRpcEvent(event)).toBe(true);
  });

  it("keeps unknown methods syntactically valid for METHOD_NOT_FOUND responses", () => {
    expect(
      parseRpcMessage({ id: "1", type: "request", method: "extension.future_method" }).ok,
    ).toBe(true);
  });

  it("rejects malformed JSON, primitives, and oversized text", () => {
    const throwingProxy = new Proxy(
      {},
      {
        getPrototypeOf() {
          throw new Error("untrusted proxy");
        },
      },
    );

    expect(parseRpcMessage("not-json")).toEqual({
      ok: false,
      error: { code: "INVALID_MESSAGE", message: "Message is not valid JSON" },
    });
    expect(parseRpcMessage(null).ok).toBe(false);
    expect(parseRpcMessage("[]").ok).toBe(false);
    expect(parseRpcMessage(throwingProxy).ok).toBe(false);
    // Reference-image envelopes have a separate parse allowance; malformed ordinary
    // text is still rejected before it can enter any domain handler.
    expect(parseRpcMessage(" ".repeat(MAX_RPC_MESSAGE_LENGTH + 1))).toMatchObject({
      ok: false, error: { code: "INVALID_MESSAGE" },
    });
    const ordinary = JSON.stringify({ type: "request", id: "1", method: "server.ping" });
    expect(parseRpcMessage(ordinary + " ".repeat(MAX_RPC_MESSAGE_LENGTH))).toEqual({
      ok: false,
      error: { code: "INVALID_MESSAGE", message: "Message metadata exceeds the original JSON budget" },
    });
  });

  it("rejects incomplete or non-JSON-safe envelopes", () => {
    expect(parseRpcMessage({ type: "request", id: "1" }).ok).toBe(false);
    expect(parseRpcMessage({ type: "request", id: " ", method: "server.ping" }).ok).toBe(false);
    expect(
      parseRpcMessage({
        type: "request",
        id: "1",
        method: "server.ping",
        sessionId: "",
      }).ok,
    ).toBe(false);
    expect(
      parseRpcMessage({ type: "request", id: "1", method: "server.ping", params: 1n }).ok,
    ).toBe(false);
  });

  it("enforces mutually exclusive success and failure shapes", () => {
    expect(
      parseRpcMessage({
        type: "response",
        id: "1",
        ok: true,
        result: null,
        error: { code: "INTERNAL_ERROR", message: "unexpected" },
      }).ok,
    ).toBe(false);
    expect(
      parseRpcMessage({
        type: "response",
        id: "1",
        ok: false,
        result: null,
        error: { code: "INTERNAL_ERROR", message: "failed" },
      }).ok,
    ).toBe(false);
    expect(parseRpcMessage({ type: "response", id: "1", ok: false }).ok).toBe(false);
  });

  it("accepts only declared error codes and JSON-safe error data", () => {
    expect(
      isRpcError({ code: "INVALID_PARAMS", message: "bad input", data: { field: "id" } }),
    ).toBe(true);
    expect(isRpcError({ code: "CUSTOM", message: "bad input" })).toBe(false);
    expect(isRpcError({ code: "INVALID_PARAMS", message: "bad input", data: undefined })).toBe(
      false,
    );
  });
});

describe("runtime handshake and session contracts", () => {
  const registration = {
    role: CONNECTION_ROLES.runtime,
    protocolVersion: PROTOCOL_VERSION,
    appName: "checkout",
    route: "/cart",
    url: "http://localhost:5173/cart",
    userAgent: "test-runtime",
  };

  it("validates versioned runtime registration without server-issued fields", () => {
    expect(isRuntimeRegistration(registration)).toBe(true);
    expect(isRuntimeRegistration({ ...registration, role: "client" })).toBe(false);
    expect(isRuntimeRegistration({ ...registration, protocolVersion: 2 })).toBe(false);
    expect(isRuntimeRegistration({ ...registration, protocolVersion: 3 })).toBe(false);
    expect(isRuntimeRegistration({ ...registration, protocolVersion: PROTOCOL_VERSION + 1 })).toBe(
      false,
    );
    expect(isRuntimeRegistration({ ...registration, id: "client-chosen" })).toBe(false);
    expect(isRuntimeRegistration({ ...registration, projectId: "client-chosen" })).toBe(false);
    expect(isRuntimeRegistration({ appName: "legacy" })).toBe(false);
  });

  it("validates public runtime sessions", () => {
    const session = {
      id: "session_1",
      projectId: "project:checkout",
      appName: registration.appName,
      route: registration.route,
      url: registration.url,
      connectedAt: 1_723_000_000_000,
    };

    expect(isRuntimeSession(session)).toBe(true);
    expect(isRuntimeSession({ ...session, connectedAt: -1 })).toBe(false);
    expect(isRuntimeSession({ ...session, userAgent: registration.userAgent })).toBe(false);
    const { projectId: _projectId, ...withoutProject } = session;
    expect(isRuntimeSession(withoutProject)).toBe(false);
    for (const projectId of [undefined, "", " padded ", "x".repeat(257), "bad\0project"])
      expect(isRuntimeSession({ ...session, projectId })).toBe(false);
    for (const id of [" padded ", "bad\0session"])
      expect(isRuntimeSession({ ...session, id })).toBe(false);

    let reads = 0;
    const hostile = { ...session };
    Object.defineProperty(hostile, "projectId", {
      enumerable: true,
      get() {
        reads += 1;
        return "project:forged";
      },
    });
    expect(isRuntimeSession(hostile)).toBe(false);
    expect(reads).toBe(0);
  });

  it("validates runtime information payloads", () => {
    expect(
      isRuntimeInfo({
        protocolVersion: PROTOCOL_VERSION,
        appName: registration.appName,
        componentCount: 3,
        capabilities: [RPC_METHODS.getRuntimeInfo, RPC_METHODS.getPageSnapshot],
      }),
    ).toBe(true);
    expect(
      isRuntimeInfo({
        protocolVersion: PROTOCOL_VERSION,
        appName: registration.appName,
        componentCount: 1.5,
        capabilities: [],
      }),
    ).toBe(false);
  });
});

describe("foundation method contracts", () => {
  const registration = {
    role: CONNECTION_ROLES.runtime,
    protocolVersion: PROTOCOL_VERSION,
    appName: "checkout",
  } as const;
  const session = {
    id: "session_1",
    projectId: "project:checkout",
    appName: "checkout",
    connectedAt: 1_723_000_000_000,
  } as const;

  it("guards ping and session-list results", () => {
    expect(isServerPingResult({ pong: true, timestamp: 1 })).toBe(true);
    expect(isServerPingResult({ pong: true, timestamp: 1.5 })).toBe(false);
    expect(isServerPingResult({ pong: true, timestamp: 1, extra: true })).toBe(false);
    expect(isServerListSessionsResult({ sessions: [session] })).toBe(true);
    expect(
      isServerListSessionsResult({ sessions: [session, { ...session, id: "session_2" }] }),
    ).toBe(true);
    expect(isServerListSessionsResult({ sessions: [session, { ...session }] })).toBe(false);
    expect(
      isServerListSessionsResult({
        sessions: [session, { ...session, projectId: "project:forged" }],
      }),
    ).toBe(false);
    expect(isServerListSessionsResult({ sessions: [{ ...session, connectedAt: -1 }] })).toBe(false);
    expect(isServerListSessionsResult({ sessions: [], extra: true })).toBe(false);
  });

  it("validates foundation requests with exact session and params rules", () => {
    expect(isFoundationMethod(RPC_METHODS.serverPing)).toBe(true);
    expect(isFoundationMethod(RPC_METHODS.serverListSessions)).toBe(true);
    expect(isFoundationMethod(RPC_METHODS.runtimeRegister)).toBe(true);
    expect(isFoundationMethod(RPC_METHODS.getRuntimeInfo)).toBe(true);
    expect(isFoundationMethod("get_page_snapshot")).toBe(false);

    expect(
      validateFoundationRequest({ id: "ping", type: "request", method: RPC_METHODS.serverPing }),
    ).toEqual({ ok: true, method: RPC_METHODS.serverPing, params: undefined });
    expect(
      validateFoundationRequest({
        id: "list",
        type: "request",
        method: RPC_METHODS.serverListSessions,
        params: null,
      }),
    ).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
    expect(
      validateFoundationRequest({
        id: "register",
        type: "request",
        method: RPC_METHODS.runtimeRegister,
        params: registration,
      }),
    ).toEqual({ ok: true, method: RPC_METHODS.runtimeRegister, params: registration });
    expect(
      validateFoundationRequest({
        id: "register-session",
        type: "request",
        method: RPC_METHODS.runtimeRegister,
        sessionId: "session_1",
        params: registration,
      }),
    ).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
    expect(
      validateFoundationRequest({
        id: "info",
        type: "request",
        method: RPC_METHODS.getRuntimeInfo,
        sessionId: "session_1",
      }),
    ).toEqual({
      ok: true,
      method: RPC_METHODS.getRuntimeInfo,
      params: undefined,
      sessionId: "session_1",
    });
    expect(
      validateFoundationRequest({
        id: "info-spaces",
        type: "request",
        method: RPC_METHODS.getRuntimeInfo,
        sessionId: " session_1 ",
      }),
    ).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
  });

  it("builds the canonical readiness errors for every collector state", () => {
    for (const status of ["starting", "unsupported", "failed"] as const) {
      const error = createComponentIndexReadinessError(status);
      expect(isComponentIndexReadinessError(error)).toBe(true);
      expect(error.data).toEqual({ capability: "component-index", status });
      expect(rpcFailure(`readiness-${status}`, error.code, error.message, error.data)).toEqual({
        id: `readiness-${status}`,
        type: "response",
        ok: false,
        error,
      });
    }
  });
});

describe("client event association contract", () => {
  const setParams = { action: "set", sessionId: "session_1" } as const;
  const clearParams = { action: "clear" } as const;

  it("validates exact set and clear requests without envelope session routing", () => {
    expect(isSetEventAssociationParams(setParams)).toBe(true);
    expect(isSetEventAssociationParams(clearParams)).toBe(true);
    expect(isSetEventAssociationParams({ action: "set", sessionId: " session_1 " })).toBe(false);
    expect(isSetEventAssociationParams({ action: "clear", sessionId: "session_1" })).toBe(false);
    expect(
      validateSetEventAssociationRequest({
        id: "associate",
        type: "request",
        method: RPC_METHODS.serverSetEventAssociation,
        params: setParams,
      }),
    ).toEqual({ ok: true, method: RPC_METHODS.serverSetEventAssociation, params: setParams });
    expect(
      validateSetEventAssociationRequest({
        id: "misrouted",
        type: "request",
        method: RPC_METHODS.serverSetEventAssociation,
        sessionId: "session_1",
        params: setParams,
      }),
    ).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
  });

  it("correlates association results to the requested transition", () => {
    expect(
      isSetEventAssociationResult(
        { association: { status: "associated", sessionId: "session_1" } },
        setParams,
      ),
    ).toBe(true);
    expect(
      isSetEventAssociationResult(
        { association: { status: "associated", sessionId: "session_2" } },
        setParams,
      ),
    ).toBe(false);
    expect(isSetEventAssociationResult({ association: { status: "cleared" } }, clearParams)).toBe(
      true,
    );
    expect(
      isSetEventAssociationResult(
        { association: { status: "cleared", sessionId: "session_1" } },
        clearParams,
      ),
    ).toBe(false);
  });
});

describe("RPC response builders", () => {
  it("omits absent optional values", () => {
    expect(rpcSuccess("1")).toEqual({ id: "1", type: "response", ok: true });
    expect(rpcFailure("1", "INTERNAL_ERROR", "failed")).toEqual({
      id: "1",
      type: "response",
      ok: false,
      error: { code: "INTERNAL_ERROR", message: "failed" },
    });
  });

  it("refuses invalid outgoing wire values", () => {
    expect(() => rpcSuccess("1", { value: undefined })).toThrow("JSON-safe");
    expect(() => rpcSuccess(" ", null)).toThrow("Response id");
    expect(() => rpcFailure("1", "INTERNAL_ERROR", "", null)).toThrow("non-empty");
    expect(() => rpcFailure("1", "INTERNAL_ERROR", "failed", 1n as never)).toThrow("JSON-safe");
  });
});
