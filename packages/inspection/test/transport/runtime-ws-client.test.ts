import {
  PROTOCOL_VERSION,
  RPC_METHODS,
  type RpcRequest,
  type RpcResponse,
  type RuntimeSession,
  rpcFailure,
  rpcSuccess,
} from "@dancingai/inspection-contracts/protocol";
import { ComponentDebugBus } from "@dancingai/inspection/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type ComponentQueryReadiness,
  connectRuntimeToServer,
  RpcRemoteError,
  RuntimeRpcHandlerFailure,
  type RuntimeWsClientOptions,
  type RuntimeWsLifecycleObservation,
} from "../../src/transport/index.js";
import { MemoryWebSocket } from "./fixtures/memory-websocket.js";

const SESSION: RuntimeSession = {
  id: "session_1",
  projectId: "test-app",
  appName: "test-app",
  route: "/test",
  url: "http://localhost/test",
  connectedAt: 123,
};

afterEach(() => {
  vi.useRealTimers();
});

describe("runtime WebSocket client", () => {
  it("publishes changed local presence only after registration and releases its observation timer", async () => {
    vi.useFakeTimers();
    let route = "/first";
    const { connection, socket } = createConnection({ presence: () => ({ route, capabilities: ["component-index"], componentReadiness: "ready" }) });
    socket.open();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(socket.sent).toHaveLength(1);
    const registration = readSent<RpcRequest>(socket, 0);
    socket.receive(rpcSuccess(registration.id, SESSION));
    await connection.ready;
    expect(readSent<unknown>(socket, 1)).toMatchObject({ type: "event", event: "runtime.presence", sessionId: SESSION.id, payload: { route: "/first" } });
    await vi.advanceTimersByTimeAsync(2_000);expect(socket.sent).toHaveLength(2);
    route = "/second";await vi.advanceTimersByTimeAsync(1_000);
    expect(readSent<unknown>(socket, 2)).toMatchObject({ payload: { route: "/second" } });
    connection.dispose();expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(10_000);expect(socket.sent).toHaveLength(3);
  });

  it("rejects an invalid inbound request timeout before opening a connection", () => {
    expect(() => createConnection({ inboundRequestTimeoutMs: 0 })).toThrow(
      "inboundRequestTimeoutMs must be a positive finite number",
    );
  });

  it("does not retain a presence timer if its first publication closes the connection", async () => {
    vi.useFakeTimers();
    const { connection, socket } = createConnection({ presence: () => ({ capabilities: [], componentReadiness: "unsupported" }) });
    socket.open();
    const registration = readSent<RpcRequest>(socket, 0);
    socket.sendError = new Error("presence send failed");
    socket.receive(rpcSuccess(registration.id, SESSION));
    await connection.ready;
    expect(connection.sessionId).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
    connection.dispose();
  });

  it("requires an explicit project to match Server authority before readiness", async () => {
    const { connection, socket } = createConnection({ expectedProjectId: "logical-project" });
    const ready = expect(connection.ready).rejects.toThrow(/project does not match/);
    socket.open();
    const registration = readSent<RpcRequest>(socket, 0);
    socket.receive(rpcSuccess(registration.id, SESSION));
    await ready;
    expect(connection.sessionId).toBeUndefined();
    expect(socket.closes).toHaveLength(1);
    connection.dispose();
  });

  it("accepts a configured project independent of the application label", async () => {
    const { connection, socket } = createConnection({ expectedProjectId: "logical-project" });
    socket.open();
    const registration = readSent<RpcRequest>(socket, 0);
    socket.receive(rpcSuccess(registration.id, { ...SESSION, projectId: "logical-project" }));
    await expect(connection.ready).resolves.toMatchObject({
      projectId: "logical-project",
      appName: "test-app",
    });
    connection.dispose();
  });

  it("registers metadata, becomes ready, and dispatches runtime info", async () => {
    const { connection, socket } = createConnection({
      registration: { route: "/override", userAgent: "test-agent" },
    });

    socket.open();
    const registration = readSent<RpcRequest>(socket, 0);
    expect(registration).toMatchObject({
      type: "request",
      method: RPC_METHODS.runtimeRegister,
      params: {
        role: "runtime",
        protocolVersion: PROTOCOL_VERSION,
        appName: "test-app",
        route: "/override",
        url: "http://localhost/test",
        userAgent: "test-agent",
      },
    });

    socket.receive(rpcSuccess(registration.id, SESSION));
    await expect(connection.ready).resolves.toEqual(SESSION);
    expect(connection.sessionId).toBe(SESSION.id);

    socket.receive({ id: "forward_1", type: "request", method: RPC_METHODS.getRuntimeInfo });
    await waitForSent(socket, 2);
    expect(readSent<RpcResponse>(socket, 1)).toEqual(
      rpcSuccess("forward_1", {
        protocolVersion: PROTOCOL_VERSION,
        appName: "test-app",
        route: "/test",
        url: "http://localhost/test",
        componentCount: 0,
        capabilities: ["runtime-info", "component-index"],
      }),
    );

    connection.dispose();
    expect(connection.sessionId).toBeUndefined();
    expect(socket.closes).toEqual([{ code: 1000, reason: "runtime disposed" }]);
  });

  it("notifies subscriptions before readiness and replays the stable ready observation", async () => {
    const { connection, socket } = createConnection();
    const beforeReady = vi.fn<(observation: RuntimeWsLifecycleObservation) => void>();
    const unsubscribeBeforeReady = connection.subscribeLifecycle(beforeReady);

    await register(connection, socket);

    expect(beforeReady).toHaveBeenCalledTimes(1);
    expect(beforeReady).toHaveBeenLastCalledWith({ state: "ready", sessionId: SESSION.id });
    expect(Object.isFrozen(beforeReady.mock.calls[0]?.[0])).toBe(true);

    const afterReady = vi.fn<(observation: RuntimeWsLifecycleObservation) => void>();
    const unsubscribeAfterReady = connection.subscribeLifecycle(afterReady);
    expect(afterReady).toHaveBeenCalledTimes(1);
    expect(afterReady).toHaveBeenLastCalledWith({ state: "ready", sessionId: SESSION.id });

    unsubscribeBeforeReady();
    unsubscribeBeforeReady();
    unsubscribeAfterReady();
    connection.dispose();
    expect(beforeReady).toHaveBeenCalledTimes(1);
    expect(afterReady).toHaveBeenCalledTimes(1);
  });

  it("isolates lifecycle listener errors and keeps reentrant delivery ordered", async () => {
    const { connection, socket } = createConnection();
    const calls: string[] = [];
    let unsubscribeRemoved: () => void = () => undefined;

    connection.subscribeLifecycle((observation) => {
      calls.push(`first:${observation.state}`);
      if (observation.state !== "ready") return;
      unsubscribeRemoved();
      connection.subscribeLifecycle((replayed) => {
        calls.push(`late:${replayed.state}`);
      });
      throw new Error("listener failure");
    });
    unsubscribeRemoved = connection.subscribeLifecycle((observation) => {
      calls.push(`removed:${observation.state}`);
    });

    await register(connection, socket);
    connection.dispose();

    expect(calls).toEqual(["first:ready", "late:ready", "first:disposed", "late:disposed"]);
  });

  it("returns structured failures for unknown methods, bad params, and handler errors", async () => {
    const { connection, socket } = createConnection();
    await register(connection, socket);
    connection.registerHandler("custom.failure", () => {
      throw new Error("handler failed");
    });

    socket.receive({ id: "missing", type: "request", method: "missing.method" });
    socket.receive({
      id: "bad_params",
      type: "request",
      method: RPC_METHODS.getComponentSummary,
      params: {},
      sessionId: SESSION.id,
    });
    socket.receive({ id: "failed", type: "request", method: "custom.failure" });
    await waitForSent(socket, 4);

    expect(readSent<RpcResponse>(socket, 1)).toEqual(
      rpcFailure("missing", "METHOD_NOT_FOUND", "Runtime method not found: missing.method"),
    );
    expect(readSent<RpcResponse>(socket, 2)).toEqual(
      rpcFailure("bad_params", "INVALID_PARAMS", "Invalid component summary params"),
    );
    expect(readSent<RpcResponse>(socket, 3)).toEqual(
      rpcFailure("failed", "INTERNAL_ERROR", "Runtime handler failed"),
    );
    connection.dispose();
  });

  it("preserves an explicit validated handler failure across the socket", async () => {
    const { connection, socket } = createConnection();
    await register(connection, socket);
    connection.registerHandler("custom.explicit-failure", () => {
      throw new RuntimeRpcHandlerFailure({
        code: "INTERNAL_ERROR",
        message: "mutation-request-mismatch",
        data: { reason: "mutation-request-mismatch" },
      });
    });

    socket.receive({
      id: "explicit-failure",
      type: "request",
      method: "custom.explicit-failure",
    });
    await waitForSent(socket, 2);
    expect(readSent<RpcResponse>(socket, 1)).toEqual(
      rpcFailure("explicit-failure", "INTERNAL_ERROR", "mutation-request-mismatch", {
        reason: "mutation-request-mismatch",
      }),
    );
    connection.dispose();
  });

  it("bounds a hung handler and expires later inbound requests without starting them", async () => {
    vi.useFakeTimers({ toFake: ["Date", "performance", "setTimeout", "clearTimeout"] });
    const { connection, socket } = createConnection({ inboundRequestTimeoutMs: 25 });
    await register(connection, socket);

    let signal: AbortSignal | undefined;
    connection.registerHandler("custom.hang", (_params, context) => {
      signal = context.signal;
      return new Promise(() => undefined);
    });
    connection.registerHandler("custom.after-hang", () => ({ completed: true }));

    socket.receive({ id: "hung", type: "request", method: "custom.hang" });
    socket.receive({ id: "after", type: "request", method: "custom.after-hang" });
    await vi.advanceTimersByTimeAsync(0);
    expect(signal?.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(25);
    await waitForSent(socket, 3);
    expect(readSent<RpcResponse>(socket, 1)).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({
          code: "REQUEST_TIMEOUT",
          data: { reason: "expired", execution: "unknown" },
        }),
      }),
    );
    expect(readSent<RpcResponse>(socket, 2)).toMatchObject({
      error: { code: "REQUEST_TIMEOUT", data: { execution: "not-started" } },
    });
    expect(signal?.aborted).toBe(true);
    connection.dispose();
  });

  it("rejects missing budgets and handles cancellation outside the execution queue", async () => {
    const { connection, socket } = createConnection();
    await register(connection, socket);
    const dispatch = vi.fn(() => new Promise(() => undefined));
    connection.registerHandler("mutation", dispatch);
    socket.receiveData(JSON.stringify({ id: "missing", type: "request", method: "mutation" }));
    await waitForSent(socket, 2);
    expect(readSent<RpcResponse>(socket, 1)).toMatchObject({
      id: "missing",
      error: { code: "INVALID_MESSAGE", data: { execution: "not-started" } },
    });
    socket.receive({ id: "active", type: "request", method: "mutation" });
    socket.receive({ id: "waiting", type: "request", method: "mutation" });
    await vi.waitFor(() => expect(dispatch).toHaveBeenCalledOnce());
    socket.receive({
      type: "event",
      event: "runtime.cancel_request",
      payload: { requestId: "waiting" },
      sessionId: "foreign",
    });
    await waitForSent(socket, 3);
    expect(readSent<RpcResponse>(socket, 2)).toMatchObject({
      id: "invalid",
      error: { code: "INVALID_MESSAGE" },
    });
    socket.receive({
      type: "event",
      event: "runtime.cancel_request",
      payload: { requestId: "waiting" },
    });
    await waitForSent(socket, 4);
    expect(readSent<RpcResponse>(socket, 3)).toMatchObject({
      id: "waiting",
      error: { data: { reason: "cancelled", execution: "not-started" } },
    });
    expect(dispatch).toHaveBeenCalledOnce();
    connection.dispose();
  });

  it("closes a bounded raw parsing queue and charges delayed parsing against budget", async () => {
    const { connection, socket } = createConnection({ maxInboundQueuedRequests: 1 });
    await register(connection, socket);
    const blob = new Blob();
    let release: ((value: string) => void) | undefined;
    vi.spyOn(blob, "text").mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    socket.receiveData(blob);
    for (let id = 0; id < 3; id++)
      socket.receive({ id: String(id), type: "request", method: "mutation" });
    expect(connection.sessionId).toBeUndefined();
    expect(socket.closes).toHaveLength(1);
    release?.("{}");
    connection.dispose();
  });

  it("aborts active inbound work on terminal cleanup without a late response", async () => {
    const { connection, socket } = createConnection();
    await register(connection, socket);

    let signal: AbortSignal | undefined;
    let resolve: ((value: unknown) => void) | undefined;
    connection.registerHandler("custom.pending", (_params, context) => {
      signal = context.signal;
      return new Promise((finish) => {
        resolve = finish;
      });
    });

    socket.receive({ id: "pending", type: "request", method: "custom.pending" });
    await vi.waitFor(() => expect(signal).toBeDefined());
    connection.dispose();
    expect(signal?.aborted).toBe(true);

    resolve?.({ leaked: true });
    await Promise.resolve();
    await Promise.resolve();
    expect(socket.sent).toHaveLength(1);
  });

  it("rejects registration errors with their remote code and closes the socket", async () => {
    const { connection, socket } = createConnection();
    const lifecycle = vi.fn<(observation: RuntimeWsLifecycleObservation) => void>();
    connection.subscribeLifecycle(lifecycle);
    socket.open();
    const registration = readSent<RpcRequest>(socket, 0);

    socket.receive(rpcFailure(registration.id, "INVALID_PARAMS", "invalid registration"));
    const error = await connection.ready.catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(RpcRemoteError);
    expect(error).toMatchObject({ code: "INVALID_PARAMS", message: "invalid registration" });
    expect(connection.sessionId).toBeUndefined();
    expect(socket.closes).toEqual([{ code: 1011, reason: "runtime connection failed" }]);
    expect(lifecycle).toHaveBeenCalledOnce();
    expect(lifecycle).toHaveBeenLastCalledWith({ state: "closed" });
  });

  it("times out registration and clears pending work before closing", async () => {
    vi.useFakeTimers();
    const { connection, socket } = createConnection({ requestTimeoutMs: 25 });
    socket.open();
    const readyResult = connection.ready.catch((reason: unknown) => reason);

    await vi.advanceTimersByTimeAsync(25);

    await expect(readyResult).resolves.toMatchObject({
      message: `RPC request timed out: ${RPC_METHODS.runtimeRegister}`,
    });
    expect(vi.getTimerCount()).toBe(0);
    expect(socket.closes).toEqual([{ code: 1011, reason: "runtime connection failed" }]);
  });

  it("cleans up close and dispose paths exactly once", async () => {
    const closed = createConnection();
    const closedLifecycle: RuntimeWsLifecycleObservation[] = [];
    closed.connection.subscribeLifecycle((observation) => {
      if (observation.state !== "ready") expect(closed.connection.sessionId).toBeUndefined();
      closedLifecycle.push(observation);
    });
    await register(closed.connection, closed.socket);
    closed.socket.serverClose();
    closed.socket.serverClose();
    const afterCloseLifecycle: RuntimeWsLifecycleObservation[] = [];
    closed.connection.subscribeLifecycle((observation) => {
      afterCloseLifecycle.push(observation);
    });
    expect(afterCloseLifecycle).toEqual([{ state: "closed" }]);
    closed.connection.dispose();
    closed.connection.dispose();
    expect(closed.socket.closes).toEqual([]);
    expect(closedLifecycle).toEqual([
      { state: "ready", sessionId: SESSION.id },
      { state: "closed" },
      { state: "disposed" },
    ]);
    expect(afterCloseLifecycle).toEqual([{ state: "closed" }, { state: "disposed" }]);

    const disposed = createConnection();
    const disposedLifecycle: RuntimeWsLifecycleObservation[] = [];
    disposed.connection.subscribeLifecycle((observation) => {
      disposedLifecycle.push(observation);
    });
    const disposedReady = disposed.connection.ready.catch((reason: unknown) => reason);
    disposed.connection.dispose();
    disposed.connection.dispose();
    await expect(disposedReady).resolves.toMatchObject({ message: "Runtime connection disposed" });
    expect(disposed.socket.closes).toEqual([{ code: 1000, reason: "runtime disposed" }]);
    expect(disposedLifecycle).toEqual([{ state: "disposed" }]);

    const afterDispose = vi.fn<(observation: RuntimeWsLifecycleObservation) => void>();
    disposed.connection.subscribeLifecycle(afterDispose);
    disposed.connection.dispose();
    expect(afterDispose).toHaveBeenCalledOnce();
    expect(afterDispose).toHaveBeenLastCalledWith({ state: "disposed" });
  });

  it("publishes closed once after a ready-state send failure", async () => {
    const { connection, socket } = createConnection();
    const lifecycle: RuntimeWsLifecycleObservation[] = [];
    connection.subscribeLifecycle((observation) => {
      if (observation.state === "closed") expect(connection.sessionId).toBeUndefined();
      lifecycle.push(observation);
    });
    await register(connection, socket);

    socket.sendError = new Error("send failed");
    connection.sendEvent("send_failure");
    socket.serverClose();
    connection.sendEvent("after_close");

    expect(lifecycle).toEqual([{ state: "ready", sessionId: SESSION.id }, { state: "closed" }]);
    expect(socket.closes).toEqual([{ code: 1011, reason: "runtime connection failed" }]);
  });

  it("publishes session-scoped events only while ready and rejects invalid wire input", async () => {
    const { connection, socket } = createConnection();
    connection.sendEvent("before_ready");
    await register(connection, socket);

    connection.sendEvent("component_selected", { componentId: "c_1" });
    expect(readSent(socket, 1)).toEqual({
      type: "event",
      event: "component_selected",
      sessionId: SESSION.id,
      payload: { componentId: "c_1" },
    });

    socket.receive("not-json");
    await waitForSent(socket, 3);
    expect(readSent(socket, 2)).toEqual(
      rpcFailure("invalid", "INVALID_MESSAGE", "Message is not valid JSON"),
    );

    connection.dispose();
    connection.sendEvent("after_dispose");
    expect(socket.sent).toHaveLength(3);
  });

  it("keeps registration immediate and reuses one live readiness port across connections", async () => {
    let state: ComponentQueryReadiness = "starting";
    const read = vi.fn(() => state);
    const readiness = { read };
    const first = createConnection({ componentQueryReadiness: readiness });
    const reserved = vi.fn(() => ({ bypassed: true }));
    first.connection.registerHandler(RPC_METHODS.getPageSnapshot, reserved);

    await register(first.connection, first.socket);
    expect(read).not.toHaveBeenCalled();
    first.connection.sendEvent("identity_status", { status: "starting" });
    expect(read).not.toHaveBeenCalled();
    first.socket.receive({ id: "info", type: "request", method: RPC_METHODS.getRuntimeInfo });
    first.socket.receive({
      id: "starting",
      type: "request",
      method: RPC_METHODS.getPageSnapshot,
      sessionId: SESSION.id,
    });
    await waitForSent(first.socket, 4);
    expect(readSent(first.socket, 1)).toMatchObject({
      type: "event",
      event: "identity_status",
      payload: { status: "starting" },
    });
    expect(readSent<RpcResponse>(first.socket, 2)).toMatchObject({ ok: true });
    expect(readSent<RpcResponse>(first.socket, 3)).toEqual(
      rpcFailure("starting", "COMPONENT_INDEX_NOT_READY", "Component index is starting", {
        capability: "component-index",
        status: "starting",
      }),
    );
    expect(reserved).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledTimes(1);
    first.connection.dispose();
    first.socket.receive({
      id: "after_dispose",
      type: "request",
      method: RPC_METHODS.getPageSnapshot,
      sessionId: SESSION.id,
    });
    expect(read).toHaveBeenCalledTimes(1);

    state = "ready";
    const second = createConnection({ componentQueryReadiness: readiness });
    await register(second.connection, second.socket);
    expect(read).toHaveBeenCalledTimes(1);
    second.socket.receive({
      id: "ready",
      type: "request",
      method: RPC_METHODS.getPageSnapshot,
      sessionId: SESSION.id,
    });
    await waitForSent(second.socket, 2);
    expect(readSent<RpcResponse>(second.socket, 1)).toEqual(
      rpcSuccess("ready", { components: [], capturedAt: 0, truncated: false }),
    );
    expect(read).toHaveBeenCalledTimes(2);
    second.connection.dispose();
  });
});

function createConnection(overrides: Partial<RuntimeWsClientOptions> = {}) {
  const socket = new MemoryWebSocket();
  const bus = new ComponentDebugBus({
    appName: "test-app",
    route: "/test",
    url: "http://localhost/test",
  });
  const connection = connectRuntimeToServer({
    url: "ws://localhost:5188/runtime",
    bus,
    webSocketFactory: () => socket,
    ...overrides,
  });
  return { connection, socket };
}

async function register(
  connection: ReturnType<typeof connectRuntimeToServer>,
  socket: MemoryWebSocket,
): Promise<void> {
  socket.open();
  const registration = readSent<RpcRequest>(socket, 0);
  socket.receive(rpcSuccess(registration.id, SESSION));
  await connection.ready;
}

function readSent<T = unknown>(socket: MemoryWebSocket, index: number): T {
  const message = socket.sent[index];
  if (message === undefined) throw new Error(`Missing sent message at index ${index}`);
  return JSON.parse(message) as T;
}

async function waitForSent(socket: MemoryWebSocket, count: number): Promise<void> {
  await vi.waitFor(() => expect(socket.sent).toHaveLength(count));
}
