import { RPC_METHODS, type RuntimeSession } from "@dancingai/inspection-contracts/protocol";
import type { BrowserCollectorsOptions } from "@dancingai/inspection/browser";
import type {
  RuntimeWsAuthenticatedState,
  RuntimeWsClientOptions,
  RuntimeWsLifecycleObservation,
} from "@dancingai/inspection/transport";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ connect: vi.fn(), collectors: vi.fn() }));
vi.mock("@dancingai/inspection/transport", async (original) => ({
  ...(await original()),
  connectRuntimeToServer: mocks.connect,
}));
vi.mock("@dancingai/inspection/browser", async (original) => ({
  ...(await original()),
  createBrowserCollectors: mocks.collectors,
  createBrowserRealm: () => ({ global: {} }),
}));

import {
  type ClientRuntimeAuthenticationOptions,
  type DebugToolsInstance,
  installDebugTools,
} from "../../../src/client/index.js";

const NOW = 1_000_000;
const binding = {
  role: "runtime",
  profile: "durable-v1",
  projectId: "trusted-project",
  reviewSessionId: "review-1",
  origin: "https://app.test",
} as const;
let installed: DebugToolsInstance | undefined;
let collectorDisposals: ReturnType<typeof vi.fn>[];
let browser: ReturnType<typeof browserFixture>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  collectorDisposals = [];
  browser = browserFixture();
  vi.stubGlobal("location", { origin: binding.origin });
  vi.stubGlobal("window", browser.window);
  vi.stubGlobal("document", browser.document);
  mocks.collectors.mockImplementation(() => {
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
function ticket(suffix = "first") {
  return {
    binding: { ...binding },
    ticket: `one-use-ticket-${suffix}-0123456789abcdef`,
    issuedAt: NOW,
    expiresAt: NOW + 30_000,
  };
}
function start(acquireTicket: ClientRuntimeAuthenticationOptions["acquireTicket"], extra = {}) {
  installed = installDebugTools({
    appName: "display-app",
    serverUrl: "wss://server.test/runtime",
    authentication: { binding, acquireTicket },
    ...extra,
  });
  return installed;
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
async function flush() {
  for (let index = 0; index < 20; index += 1) await Promise.resolve();
}
function connection(id = "runtime-1") {
  const ready = deferred<RuntimeSession>();
  const handlers = new Map<
    string,
    (params: unknown, context: { signal: AbortSignal }) => unknown
  >();
  const listeners = new Set<(observation: RuntimeWsLifecycleObservation) => void>();
  let sessionId: string | undefined;
  let authenticated: RuntimeWsAuthenticatedState | undefined;
  const result = {
    ready: ready.promise,
    handlers,
    listeners,
    get sessionId() {
      return sessionId;
    },
    get authenticated() {
      return authenticated;
    },
    registerHandler: vi.fn(
      (method: string, handler: (params: unknown, context: { signal: AbortSignal }) => unknown) => {
        handlers.set(method, handler);
        return () => handlers.delete(method);
      },
    ),
    subscribeLifecycle(listener: (observation: RuntimeWsLifecycleObservation) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    sendEvent: vi.fn(),
    dispose: vi.fn(() => {
      sessionId = undefined;
      authenticated = undefined;
      for (const listener of [...listeners]) listener({ state: "disposed" });
      ready.reject(new Error("connection disposed"));
    }),
    accept(
      overrides: Partial<RuntimeSession> = {},
      authority: RuntimeWsAuthenticatedState = {
        binding,
        authenticatedAt: NOW,
        expiresAt: NOW + 60_000,
      },
    ) {
      sessionId = id;
      authenticated = authority;
      for (const listener of [...listeners])
        listener({ state: "ready", sessionId: id, authenticated });
      ready.resolve({
        id,
        appName: "display-app",
        projectId: binding.projectId,
        connectedAt: NOW,
        ...overrides,
      });
    },
    close() {
      sessionId = undefined;
      authenticated = undefined;
      for (const listener of [...listeners]) listener({ state: "closed" });
    },
  };
  void ready.promise.catch(() => undefined);
  return result;
}
function options(index = 0) {
  return mocks.connect.mock.calls[index]?.[0] as RuntimeWsClientOptions;
}
function context() {
  return { signal: new AbortController().signal };
}

// These fixtures exercise Client composition over public transport contracts; Server auth remains separate.
describe("authenticated Client bootstrap", () => {
  it("claims singleton immediately and constructs no producers until trusted bootstrap arrives", async () => {
    const pending = deferred<unknown>();
    const acquire = vi.fn(() => pending.promise);
    const source = {
      subscribe: vi.fn(() => () => {}),
      getSnapshot: vi.fn(() => ({ generation: 0, definitions: [] })),
    };
    const socket = connection();
    mocks.connect.mockReturnValue(socket);
    const instance = start(acquire, { definitionSource: source });
    expect(installDebugTools({ appName: "ignored" })).toBe(instance);
    expect(acquire).not.toHaveBeenCalled();
    await flush();
    expect(acquire).toHaveBeenCalledTimes(1);
    expect(source.subscribe).not.toHaveBeenCalled();
    expect(mocks.connect).not.toHaveBeenCalled();
    expect(mocks.collectors).not.toHaveBeenCalled();
    pending.resolve(ticket());
    await flush();
    expect(source.subscribe).toHaveBeenCalledTimes(1);
    expect(socket.handlers.size).toBe(0);
    expect(mocks.collectors).not.toHaveBeenCalled();
    socket.accept();
    await expect(instance.ready).resolves.toMatchObject({
      id: "runtime-1",
      projectId: "trusted-project",
    });
    expect(socket.handlers.has(RPC_METHODS.proveRuntimeDocument)).toBe(true);
    expect(mocks.collectors).toHaveBeenCalledTimes(1);
    expect(options().authentication?.binding.projectId).toBe("trusted-project");
    expect(options().bus.getRuntimeInfo().appName).toBe("display-app");
  });

  it("accepts bounded future handshake readiness without changing authority timestamps", async () => {
    const socket = connection();
    mocks.connect.mockReturnValue(socket);
    const instance = start(async () => ticket());
    await flush();
    socket.accept({}, {binding, authenticatedAt: NOW + 1000, expiresAt: NOW + 60_000});
    await expect(instance.ready).resolves.toMatchObject({id: "runtime-1"});
    expect(socket.authenticated?.authenticatedAt).toBe(NOW + 1000);
  });

  it("creates immutable original project/runtime evidence and clears it before fresh replacement", async () => {
    const first = connection();
    const second = connection("runtime-2");
    mocks.connect.mockReturnValueOnce(first).mockReturnValueOnce(second);
    const next = deferred<unknown>();
    const acquire = vi
      .fn()
      .mockResolvedValueOnce(ticket())
      .mockImplementationOnce(() => next.promise);
    const instance = start(acquire);
    await flush();
    first.accept();
    await instance.ready;
    const params = {
      clientMutationId: "mutation-1",
      selection: {
        selectionId: "selection-1",
        target: { type: "region", rect: { x: 1, y: 2, width: 5, height: 6 } },
        selectedAt: NOW,
      },
      annotation: { content: "Layout overlaps", severity: "bug" },
    };
    const created = await first.handlers.get(RPC_METHODS.createReviewIssue)?.(params, context());
    expect(created).toMatchObject({
      status: "created",
      issue: { scope: { projectId: "trusted-project", sessionId: "runtime-1" } },
    });
    const retained = first.handlers.get(RPC_METHODS.createReviewIssue);
    const oldSink = (mocks.collectors.mock.calls[0]?.[0] as BrowserCollectorsOptions).timelineSink;
    const pending = instance.reconnect();
    expect(first.handlers.size).toBe(0);
    expect(collectorDisposals[0]).toHaveBeenCalledTimes(1);
    await expect(Promise.resolve().then(() => retained?.(params, context()))).rejects.toThrow();
    oldSink?.emit({ id: "late", type: "interaction", timestamp: NOW, payload: {} });
    expect(options().bus.getRecentTimeline().records).toHaveLength(0);
    next.resolve(ticket("second"));
    await flush();
    expect(options(1).bus).toBe(options().bus);
    expect(options(1).authentication?.ticket.ticket).not.toBe(
      options().authentication?.ticket.ticket,
    );
    second.accept();
    await pending;
    expect(mocks.collectors).toHaveBeenCalledTimes(2);
    oldSink?.emit({ id: "late-after-reconnect", type: "interaction", timestamp: NOW, payload: {} });
    expect(options().bus.getRecentTimeline().records).toHaveLength(0);
    expect(created).toMatchObject({
      issue: { scope: { projectId: "trusted-project", sessionId: "runtime-1" } },
    });
    expect(second.handlers.has(RPC_METHODS.proveRuntimeDocument)).toBe(true);
  });

  it.each([
    ["malformed", () => ({ ticket: "secret" })],
    ["expired", () => ({ ...ticket(), issuedAt: NOW - 30_000, expiresAt: NOW })],
    ["project", () => ({ ...ticket(), binding: { ...binding, projectId: "other" } })],
    ["review", () => ({ ...ticket(), binding: { ...binding, reviewSessionId: "other" } })],
    ["origin", () => ({ ...ticket(), binding: { ...binding, origin: "https://other.test" } })],
  ])("rejects %s bootstrap without local fallback or producers", async (_label, value) => {
    const instance = start(async () => value());
    await expect(instance.ready).rejects.toThrow();
    expect(mocks.connect).not.toHaveBeenCalled();
    expect(mocks.collectors).not.toHaveBeenCalled();
  });

  it("rejects unknown profiles and wrong installed origin before ticket acquisition", () => {
    const acquire = vi.fn();
    expect(() =>
      start(acquire, {
        authentication: { binding: { ...binding, profile: "future" }, acquireTicket: acquire },
      }),
    ).toThrow();
    expect(() =>
      start(acquire, {
        authentication: {
          binding: { ...binding, origin: "https://other.test" },
          acquireTicket: acquire,
        },
      }),
    ).toThrow();
    expect(acquire).not.toHaveBeenCalled();
  });

  it.each(["project", "review", "expiry", "identity", "malformed-time", "future-time"])(
    "disposes a %s readiness mismatch before activating capture",
    async (kind) => {
      const socket = connection();
      mocks.connect.mockReturnValue(socket);
      const instance = start(async () => ticket());
      await flush();
      const authority = {
        binding: { ...binding, ...(kind === "review" ? { reviewSessionId: "other" } : {}) },
        authenticatedAt: kind === "malformed-time" ? Number.NaN : kind === "future-time" ? NOW + 1001 : NOW,
        expiresAt: kind === "expiry" ? NOW : NOW + 60_000,
      };
      socket.accept(
        kind === "project" ? { projectId: "other" } : kind === "identity" ? { id: "other" } : {},
        authority,
      );
      await expect(instance.ready).rejects.toThrow(/mismatch/);
      expect(socket.handlers.size).toBe(0);
      expect(socket.listeners.size).toBe(0);
      expect(mocks.collectors).not.toHaveBeenCalled();
      expect(socket.dispose).toHaveBeenCalled();
    },
  );

  it("disposal rejects pending acquisition promptly and discards a late ticket", async () => {
    const pending = deferred<unknown>();
    let signal: AbortSignal | undefined;
    const instance = start((request) => {
      signal = request.signal;
      return pending.promise;
    });
    const result = instance.ready;
    await flush();
    instance.dispose();
    await expect(result).rejects.toThrow(/cancelled/);
    expect(signal?.aborted).toBe(true);
    pending.resolve(ticket());
    await flush();
    expect(mocks.connect).not.toHaveBeenCalled();
    expect(instance.identityStatus.status).toBe("disposed");
  });

  it("concurrent replacements cancel older attempts without replay or duplicate producers", async () => {
    const first = deferred<unknown>();
    const last = deferred<unknown>();
    const acquire = vi
      .fn()
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => last.promise);
    const socket = connection();
    mocks.connect.mockReturnValue(socket);
    const instance = start(acquire);
    const obsolete = instance.ready;
    await flush();
    const current = instance.reconnect();
    await expect(obsolete).rejects.toThrow(/cancelled/);
    await flush();
    first.resolve(ticket("obsolete"));
    await flush();
    expect(mocks.connect).not.toHaveBeenCalled();
    last.resolve(ticket("current"));
    await flush();
    socket.accept();
    await current;
    expect(mocks.connect).toHaveBeenCalledTimes(1);
    expect(acquire.mock.calls[0]?.[0].signal.aborted).toBe(true);
  });

  it("terminal notification removes collectors and handlers; later ready cannot revive the binding", async () => {
    const socket = connection();
    mocks.connect.mockReturnValue(socket);
    const instance = start(async () => ticket());
    await flush();
    socket.accept();
    await instance.ready;
    const old = socket.handlers.get(RPC_METHODS.proveRuntimeDocument);
    socket.close();
    expect(socket.handlers.size).toBe(0);
    expect(collectorDisposals[0]).toHaveBeenCalledTimes(1);
    socket.accept();
    await flush();
    expect(socket.handlers.size).toBe(0);
    expect(() => old?.({ challengeId: "a".repeat(32), issuedAt: NOW }, context())).toThrow();
  });

  it("rejects a late failed replacement and disposes all old scope owners", async () => {
    const socket = connection();
    mocks.connect.mockReturnValue(socket);
    const next = deferred<unknown>();
    const acquire = vi
      .fn()
      .mockResolvedValueOnce(ticket())
      .mockImplementationOnce(() => next.promise);
    const source = {
      subscribe: vi.fn(() => unsubscribe),
      getSnapshot: vi.fn(() => ({ generation: 0, definitions: [] })),
    };
    const unsubscribe = vi.fn();
    const instance = start(acquire, { definitionSource: source });
    await flush();
    socket.accept();
    await instance.ready;
    const replacing = instance.reconnect();
    await flush();
    next.reject(new Error("broker unavailable"));
    await expect(replacing).rejects.toThrow("ticket acquisition failed");
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(socket.handlers.size).toBe(0);
    expect(mocks.connect).toHaveBeenCalledTimes(1);
    // The reconnectable facade retains only its two persisted-document listeners.
    expect(browser.listenerCount()).toBe(2);
    instance.dispose();
    expect(browser.listenerCount()).toBe(0);
  });

  it("snapshots host binding and rejects origin change during ticket acquisition", async () => {
    const pending = deferred<unknown>();
    const selected = { ...binding };
    const acquire = vi.fn(() => pending.promise);
    const instance = start(acquire, {
      authentication: { binding: selected, acquireTicket: acquire },
    });
    selected.projectId = "mutated" as typeof selected.projectId;
    await flush();
    expect(acquire.mock.calls[0]?.[0].binding.projectId).toBe("trusted-project");
    vi.stubGlobal("location", { origin: "https://other.test" });
    pending.resolve(ticket());
    await expect(instance.ready).rejects.toThrow();
    expect(mocks.connect).not.toHaveBeenCalled();
  });

  it("sanitizes supplier rejection and continues cleanup after an earlier owner throws", async () => {
    const rejected = start(async () => {
      throw new Error("private bearer value");
    });
    await expect(rejected.ready).rejects.toThrow("Client runtime ticket acquisition failed");
    rejected.dispose();
    const socket = connection();
    mocks.connect.mockReturnValue(socket);
    const instance = start(async () => ticket());
    await flush();
    socket.accept();
    await instance.ready;
    vi.spyOn(options().bus, "disposeIssueLifecycle").mockImplementation(() => {
      throw new Error("cleanup failed");
    });
    expect(() => instance.dispose()).toThrow("cleanup failed");
    expect(collectorDisposals[0]).toHaveBeenCalledTimes(1);
    expect(socket.handlers.size).toBe(0);
    expect(socket.dispose).toHaveBeenCalled();
    expect(browser.listenerCount()).toBe(0);
  });
});

function browserFixture() {
  const listeners = new Map<string, Set<unknown>>();
  const window = {
    location: { origin: binding.origin },
    innerWidth: 100,
    innerHeight: 100,
    scrollX: 0,
    scrollY: 0,
    addEventListener(type: string, listener: unknown) {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type: string, listener: unknown) {
      listeners.get(type)?.delete(listener);
    },
    postMessage: vi.fn(),
  };
  const document = { defaultView: window, location: window.location };
  return {
    window,
    document,
    listenerCount: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
  };
}
