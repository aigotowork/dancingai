import {
  DOCUMENT_ASSOCIATION_MESSAGES,
  type ProveRuntimeDocumentParams,
  RPC_METHODS,
  type RpcRequest,
  type RpcResponse,
  rpcSuccess,
} from "@dancingai/inspection-contracts/protocol";
import type {
  RuntimeRpcHandler,
  RuntimeWsClientOptions,
  RuntimeWsConnection,
} from "@dancingai/inspection/transport";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({
  connections: [] as Array<{
    options: RuntimeWsClientOptions;
    connection: RuntimeWsConnection;
    handlers: Map<string, RuntimeRpcHandler>;
    activeHandlers: Set<string>;
  }>,
  collectors: vi.fn(),
  producer: vi.fn(),
}));
// Observe public seams while keeping the actual Runtime WS state machine and RPC executor.
vi.mock("@dancingai/inspection/transport", async (original) => {
  const actual = await original<typeof import("@dancingai/inspection/transport")>();
  return {
    ...actual,
    connectRuntimeToServer(options: RuntimeWsClientOptions) {
      const connection = actual.connectRuntimeToServer(options);
      const register = connection.registerHandler.bind(connection);
      const handlers = new Map<string, RuntimeRpcHandler>();
      const activeHandlers = new Set<string>();
      vi.spyOn(connection, "registerHandler").mockImplementation((method, handler) => {
        const release = register(method, handler);
        handlers.set(method, handler);
        activeHandlers.add(method);
        return () => {
          activeHandlers.delete(method);
          release();
        };
      });
      captured.connections.push({ options, connection, handlers, activeHandlers });
      return connection;
    },
  };
});
vi.mock("@dancingai/inspection/browser", async (original) => ({
  ...(await original()),
  createBrowserCollectors: captured.collectors,
  createBrowserRealm: () => ({ global: {} }),
}));
vi.mock("@dancingai/inspection/react", async (original) => ({
  ...(await original()),
  installReact19ComponentIdentity: captured.producer,
}));

import {
  type ClientRuntimeAuthenticationOptions,
  type DebugToolsInstance,
  installDebugTools,
} from "../../../src/client/index.js";
import { MemoryWebSocket } from "./runtime-ws-wire-harness.js";

const NOW = 1_000_000;
const ORIGIN = "https://app.test";
const COMPONENT = {
  id: "component_checkout",
  useSiteId: `dus_${"a".repeat(32)}`,
  displayName: "Checkout",
  childrenIds: [],
  flags: {},
  lastSeenAt: NOW,
};
const binding = {
  role: "runtime",
  profile: "durable-v1",
  projectId: "trusted-project",
  reviewSessionId: "review-1",
  origin: ORIGIN,
} as const;
let installed: DebugToolsInstance | undefined;
let browser: ReturnType<typeof browserFixture>;
let sockets: MemoryWebSocket[];
let collectorDisposals: ReturnType<typeof vi.fn>[];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  sockets = [];
  collectorDisposals = [];
  captured.connections.length = 0;
  browser = browserFixture();
  vi.stubGlobal("window", browser.window);
  vi.stubGlobal("document", browser.document);
  vi.stubGlobal("location", browser.window.location);
  vi.stubGlobal(
    "WebSocket",
    class extends MemoryWebSocket {
      constructor() {
        super();
        sockets.push(this);
      }
    },
  );
  captured.collectors.mockImplementation(() => {
    const dispose = vi.fn();
    collectorDisposals.push(dispose);
    return { install: vi.fn(), dispose };
  });
});
afterEach(() => {
  installed?.dispose();
  installed = undefined;
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("persisted Client document composition over real Runtime WS", () => {
  it.each(["close-before-show", "close-after-show"])(
    "%s restores once with fresh proof and retained Core, registry and producers",
    async (order) => {
      const producer = {
        acquireProviderPorts: vi.fn(() => undefined),
        replaceDefinitions: vi.fn(),
        refresh: vi.fn((input: { generation: number; definitionGeneration: number }) => ({
          capability: "component-indexing",
          status: "ok",
          value: { ...input, records: [COMPONENT], capturedAt: NOW },
        })),
        subscribeInvalidation: vi.fn(() => vi.fn()),
        dispose: vi.fn(),
      };
      captured.producer.mockReturnValue(producer);
      const unsubscribe = vi.fn();
      const source = {
        getSnapshot: vi.fn(() => ({ generation: 1, definitions: [] })),
        subscribe: vi.fn(() => unsubscribe),
      };
      const instance = start(undefined, { definitionSource: source });
      await vi.advanceTimersByTimeAsync(0);
      await expect(instance.identityReady).resolves.toMatchObject({ status: "committed" });
      await register(0, "session-1");
      const bus = current(0).options.bus;
      const identityReady = instance.identityReady;
      const listeners = browser.listenerCount();
      const handlerCount = current(0).activeHandlers.size;
      const oldChallenge = challenge("a");
      const oldReceipt = observe(oldChallenge);
      expect(await proof(0, oldChallenge)).toMatchObject({
        status: "matched",
        sessionId: "session-1",
      });
      const saved = handler(0, RPC_METHODS.proveRuntimeDocument);
      const pendingObservation = challenge("b");
      observe(pendingObservation);

      browser.lifecycle("pagehide", true);
      expect(current(0).connection.sessionId).toBeUndefined();
      expect(current(0).activeHandlers.size).toBe(0);
      expect(sockets[0]?.readyState).toBe(3);
      expect(() => saved(pendingObservation, context())).toThrow(/inactive epoch/);
      expect(observe(challenge("c"))).toBeUndefined();
      if (order === "close-before-show") sockets[0]?.close();
      browser.lifecycle("pageshow", true);
      if (order === "close-after-show") sockets[0]?.close();
      expect(sockets).toHaveLength(2);
      await register(1, "session-2");
      expect(await proof(1, pendingObservation)).toMatchObject({ status: "not-found" });
      expect(() => saved(pendingObservation, context())).toThrow(/inactive epoch/);
      const fresh = challenge("d");
      const receipt = observe(fresh);
      expect(receipt).toMatchObject({ generation: expect.any(Number) });
      expect(receipt?.generation).toBeGreaterThan(oldReceipt?.generation ?? -1);
      expect(receipt?.token).not.toBe(oldReceipt?.token);
      expect(await proof(1, fresh)).toMatchObject({ status: "matched", sessionId: "session-2" });
      expect(await proof(1, fresh)).toMatchObject({ status: "not-found" });
      expect(current(1).options.bus).toBe(bus);
      expect(bus.getComponentSummary(COMPONENT.id)).toMatchObject({
        status: "found",
        component: { id: COMPONENT.id },
      });
      expect(instance.identityReady).toBe(identityReady);
      expect(installDebugTools({ appName: "ignored" })).toBe(instance);
      expect(current(1).activeHandlers.size).toBe(handlerCount);
      expect(browser.listenerCount()).toBe(listeners);
      expect(captured.producer).toHaveBeenCalledTimes(1);
      expect(source.subscribe).toHaveBeenCalledTimes(1);
      expect(captured.collectors).toHaveBeenCalledTimes(1);
      expect(collectorDisposals[0]).not.toHaveBeenCalled();

      browser.lifecycle("pageshow", true);
      expect(sockets).toHaveLength(2);
      browser.lifecycle("pagehide", true);
      browser.lifecycle("pagehide", true);
      browser.lifecycle("pageshow", true);
      await register(2, "session-3");
      const third = challenge("e");
      observe(third);
      expect(await proof(2, third)).toMatchObject({ status: "matched", sessionId: "session-3" });
      expect(browser.listenerCount()).toBe(listeners);
      expect(current(2).activeHandlers.size).toBe(handlerCount);
      instance.dispose();
      expect(browser.listenerCount()).toBe(0);
      expect(unsubscribe).toHaveBeenCalledTimes(1);
      expect(producer.dispose).toHaveBeenCalledTimes(1);
      expect(collectorDisposals[0]).toHaveBeenCalledTimes(1);
    },
  );

  it("aborts an old pending mutation and never commits or sends its late result after restoration", async () => {
    const instance = start();
    await register(0, "session-1");
    const bus = current(0).options.bus;
    bus.replaceComponentIndex({ generation: 1, capturedAt: NOW, records: [COMPONENT] });
    const state = deferred<{ componentId: string; hooks: []; capturedAt: number }>();
    const collect = vi.fn(() => state.promise);
    bus.registerStateCollector(collect);
    const params = {
      clientMutationId: "pending-mutation",
      selection: {
        selectionId: "selection-1",
        target: { type: "component", componentId: COMPONENT.id },
        selectedAt: NOW,
      },
      annotation: { content: "pending review", severity: "bug" },
    };
    const old = handler(0, RPC_METHODS.createReviewIssue);
    sockets[0]?.receive({
      type: "request",
      id: "mutation",
      method: RPC_METHODS.createReviewIssue,
      params,
    });
    await flush();
    expect(collect).toHaveBeenCalledTimes(1);
    browser.lifecycle("pagehide", true);
    browser.lifecycle("pageshow", true);
    await register(1, "session-2");
    const sent = sockets[0]?.sent.length;
    state.resolve({ componentId: COMPONENT.id, hooks: [], capturedAt: NOW });
    await flush();
    expect(sockets[0]?.sent).toHaveLength(sent ?? 0);
    expect(bus.getIssues({ limit: 10 }).issues).toEqual([]);
    await expect(old(params, context())).rejects.toThrow(/inactive connection/);
    expect(collect).toHaveBeenCalledTimes(1);
    expect(instance.ready).toBe(current(1).connection.ready);
  });

  it("orders explicit reconnect around suspension and ignores obsolete registration and close events", async () => {
    const instance = start();
    await register(0, "session-1");
    const obsolete = instance.reconnect();
    sockets[1]?.open();
    const registration = request(1, 0);
    browser.lifecycle("pagehide", true);
    await expect(obsolete).rejects.toThrow();
    await expect(instance.reconnect()).rejects.toThrow(/suspended/);
    expect(sockets).toHaveLength(2);
    browser.lifecycle("pageshow", true);
    const automatic = instance.ready;
    const manual = instance.reconnect();
    await expect(automatic).rejects.toThrow();
    await register(3, "session-4");
    await manual;
    sockets[1]?.receive(rpcSuccess(registration.id, session("obsolete")));
    sockets[1]?.close();
    sockets[2]?.close();
    await flush();
    expect(sockets).toHaveLength(4);
    expect(current(1).connection.sessionId).toBeUndefined();
    expect(current(3).connection.sessionId).toBe("session-4");
    expect(current(1).activeHandlers.size).toBe(0);
  });

  it("preserves focus/hidden-only behavior and non-persisted navigation, and disposal prevents resurrection", async () => {
    const instance = start();
    await register(0, "session-1");
    const observed = challenge("a");
    observe(observed);
    for (const event of ["focus", "blur", "visibilitychange"]) browser.dispatch(event, {});
    expect(await proof(0, observed)).toMatchObject({ status: "matched" });
    browser.lifecycle("pagehide", false);
    browser.lifecycle("pageshow", false);
    expect(sockets).toHaveLength(1);
    browser.lifecycle("pagehide", true);
    instance.dispose();
    browser.lifecycle("pageshow", true);
    expect(sockets).toHaveLength(1);
    expect(browser.listenerCount()).toBe(0);
    expect(() => instance.reconnect()).toThrow(/disposed/);
  });

  it("does not retry a failed automatic replacement", async () => {
    const instance = start();
    await register(0, "session-1");
    browser.lifecycle("pagehide", true);
    browser.lifecycle("pageshow", true);
    sockets[1]?.close();
    await expect(instance.ready).rejects.toThrow();
    browser.lifecycle("pageshow", true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sockets).toHaveLength(2);
  });

  it("publishes synchronous restoration failure through ready and permits a later explicit reconnect", async () => {
    const instance = start();
    await register(0, "session-1");
    const socketFactory = globalThis.WebSocket;
    browser.lifecycle("pagehide", true);
    vi.stubGlobal(
      "WebSocket",
      class {
        constructor() {
          throw new Error("socket construction failed");
        }
      },
    );
    browser.lifecycle("pageshow", true);
    await expect(instance.ready).rejects.toThrow("socket construction failed");
    browser.lifecycle("pageshow", true);
    expect(sockets).toHaveLength(1);
    vi.stubGlobal("WebSocket", socketFactory);
    const ready = instance.reconnect();
    await register(1, "session-2");
    await ready;
  });

  it("authenticates restoration with a fresh ticket, preserving scope and withdrawing old collectors", async () => {
    const acquire = vi.fn(async () => ticket(`attempt-${sockets.length}`));
    const instance = start(acquire);
    await flush();
    await register(0, "runtime-1", true);
    const bus = current(0).options.bus;
    browser.lifecycle("pagehide", true);
    expect(collectorDisposals[0]).toHaveBeenCalledTimes(1);
    await expect(instance.reconnect()).rejects.toThrow(/suspended/);
    expect(acquire).toHaveBeenCalledTimes(1);
    browser.lifecycle("pageshow", true);
    await flush();
    await register(1, "runtime-2", true);
    await instance.ready;
    expect(acquire).toHaveBeenCalledTimes(2);
    expect(request(0, 0).params).not.toEqual(request(1, 0).params);
    expect(current(1).options.bus).toBe(bus);
    expect(captured.collectors).toHaveBeenCalledTimes(2);
    const fresh = challenge("a");
    observe(fresh);
    expect(await proof(1, fresh)).toMatchObject({
      status: "matched",
      projectId: "trusted-project",
      sessionId: "runtime-2",
    });
  });

  it("cancels pending authenticated acquisition across hide and disposal without consuming late tickets", async () => {
    const pending = deferred<unknown>();
    const acquire = vi
      .fn()
      .mockImplementationOnce(() => pending.promise)
      .mockResolvedValue(ticket("current"));
    const instance = start(acquire);
    const initial = instance.ready;
    await flush();
    browser.lifecycle("pagehide", true);
    await expect(initial).rejects.toThrow(/cancelled/);
    expect(acquire.mock.calls[0]?.[0].signal.aborted).toBe(true);
    browser.lifecycle("pageshow", true);
    await flush();
    await register(0, "runtime-current", true);
    pending.resolve(ticket("obsolete"));
    await flush();
    expect(sockets).toHaveLength(1);
    expect(request(0, 0).params).toMatchObject({ ticket: ticket("current").ticket });
    browser.lifecycle("pagehide", true);
    instance.dispose();
    browser.lifecycle("pageshow", true);
    expect(acquire).toHaveBeenCalledTimes(2);
    expect(browser.listenerCount()).toBe(0);
  });

  it("cancels a pending authenticated replacement without disposing retained identity or accepting its late ticket", async () => {
    const pending = deferred<unknown>();
    const acquire = vi
      .fn()
      .mockResolvedValueOnce(ticket("initial"))
      .mockImplementationOnce(() => pending.promise)
      .mockResolvedValueOnce(ticket("restored"))
      .mockRejectedValueOnce(new Error("broker unavailable"));
    const source = {
      getSnapshot: vi.fn(() => ({ generation: 0, definitions: [] })),
      subscribe: vi.fn(() => vi.fn()),
    };
    const instance = start(acquire, { definitionSource: source });
    await flush();
    await register(0, "runtime-1", true);
    const bus = current(0).options.bus;
    const pendingReady = instance.reconnect();
    await flush();
    browser.lifecycle("pagehide", true);
    await expect(pendingReady).rejects.toThrow(/cancelled/);
    browser.lifecycle("pageshow", true);
    await flush();
    await register(1, "runtime-2", true);
    pending.resolve(ticket("obsolete"));
    await flush();
    expect(sockets).toHaveLength(2);
    expect(current(1).options.bus).toBe(bus);
    expect(source.subscribe).toHaveBeenCalledTimes(1);
    expect(request(1, 0).params).toMatchObject({ ticket: ticket("restored").ticket });
    browser.lifecycle("pagehide", true);
    browser.lifecycle("pageshow", true);
    await expect(instance.ready).rejects.toThrow("ticket acquisition failed");
    expect(sockets).toHaveLength(2);
    expect(current(1).connection.sessionId).toBeUndefined();
    browser.lifecycle("pageshow", true);
    expect(acquire).toHaveBeenCalledTimes(4);
  });
});

function start(acquireTicket?: ClientRuntimeAuthenticationOptions["acquireTicket"], extra = {}) {
  installed = installDebugTools({
    appName: "checkout",
    serverUrl: "wss://server.test/runtime",
    ...extra,
    ...(acquireTicket === undefined ? {} : { authentication: { binding, acquireTicket } }),
  });
  return installed;
}
function current(index: number) {
  const entry = captured.connections[index];
  if (entry === undefined) throw new Error(`Missing connection ${index}`);
  return entry;
}
function request(index: number, frame: number): RpcRequest {
  return JSON.parse(sockets[index]?.sent[frame] ?? "null") as RpcRequest;
}
function session(id: string, authenticated = false) {
  return {
    id,
    projectId: authenticated ? binding.projectId : "checkout",
    appName: "checkout",
    connectedAt: NOW,
  };
}
async function register(index: number, id: string, authenticated = false) {
  const socket = sockets[index];
  if (socket === undefined) throw new Error(`Missing socket ${index}`);
  socket.open();
  if (authenticated) {
    expect(request(index, 0).method).toBe(RPC_METHODS.authenticate);
    socket.receive(
      rpcSuccess(request(index, 0).id, {
        binding,
        authenticatedAt: NOW,
        expiresAt: NOW + 60_000,
        methods: [RPC_METHODS.registerAuthenticatedRuntime],
      }),
    );
    await flush();
  }
  const registration = request(index, authenticated ? 1 : 0);
  expect(registration.method).toBe(
    authenticated ? RPC_METHODS.registerAuthenticatedRuntime : RPC_METHODS.runtimeRegister,
  );
  socket.receive(
    rpcSuccess(
      registration.id,
      authenticated ? { binding, session: session(id, true) } : session(id),
    ),
  );
  await installed?.ready;
  await flush();
}
function challenge(hex: string): ProveRuntimeDocumentParams {
  return { challengeId: hex.repeat(32), issuedAt: NOW };
}
function observe(
  params: ProveRuntimeDocumentParams,
): { generation: number; token: string } | undefined {
  const count = browser.postMessage.mock.calls.length;
  browser.dispatch("message", {
    source: browser.window,
    origin: ORIGIN,
    data: { type: DOCUMENT_ASSOCIATION_MESSAGES.challenge, version: 1, ...params },
  });
  if (browser.postMessage.mock.calls.length === count) return undefined;
  return browser.postMessage.mock.lastCall?.[0]?.receipt;
}
async function proof(index: number, params: ProveRuntimeDocumentParams) {
  const socket = sockets[index];
  const id = `proof-${socket?.sent.length}`;
  socket?.receive({ type: "request", id, method: RPC_METHODS.proveRuntimeDocument, params });
  await flush();
  const response = JSON.parse(socket?.sent.at(-1) ?? "null") as RpcResponse;
  expect(response).toMatchObject({ id, ok: true });
  if (!response.ok) throw new Error("Proof RPC failed");
  return response.result;
}
function context() {
  return { signal: new AbortController().signal };
}
function handler(index: number, method: string) {
  const saved = current(index).handlers.get(method);
  if (saved === undefined) throw new Error(`Missing handler ${method}`);
  return saved;
}
function ticket(suffix: string) {
  return {
    binding,
    ticket: `one-use-${suffix}-0123456789abcdef0123456789abcdef`,
    issuedAt: NOW,
    expiresAt: NOW + 30_000,
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}
async function flush() {
  for (let index = 0; index < 40; index += 1) await Promise.resolve();
}
function browserFixture() {
  const listeners = new Map<string, Set<(event: never) => void>>();
  const window = {
    location: { origin: ORIGIN },
    innerWidth: 100,
    innerHeight: 100,
    scrollX: 0,
    scrollY: 0,
    addEventListener(type: string, listener: (event: never) => void) {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type: string, listener: (event: never) => void) {
      listeners.get(type)?.delete(listener);
    },
    postMessage: vi.fn(),
  };
  const document = {
    defaultView: window,
    location: window.location,
    readyState: "complete",
    documentElement: null,
  };
  function dispatch(type: string, event: unknown) {
    for (const listener of [...(listeners.get(type) ?? [])]) listener(event as never);
  }
  return {
    window,
    document,
    postMessage: window.postMessage,
    dispatch,
    lifecycle: (type: string, persisted: boolean) => dispatch(type, { persisted }),
    listenerCount: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
  };
}
