import { RPC_METHODS } from "@dancingai/inspection-contracts/protocol";
import type { ComponentDebugBus } from "@dancingai/inspection/core";
import { afterEach, describe, expect, it, vi } from "vitest";

const {
  connectRuntimeToServerMock,
  createBrowserOverlayAgentMock,
  installReact19ComponentIdentityMock,
} = vi.hoisted(() => ({
  connectRuntimeToServerMock: vi.fn(),
  createBrowserOverlayAgentMock: vi.fn(),
  installReact19ComponentIdentityMock: vi.fn(),
}));

vi.mock("@dancingai/inspection/transport", () => ({
  connectRuntimeToServer: connectRuntimeToServerMock,
}));

vi.mock("@dancingai/inspection/react", () => ({
  installReact19ComponentIdentity: installReact19ComponentIdentityMock,
  observeInspectionRoots(document: Document, listener: (roots: readonly (Document | ShadowRoot)[]) => void) {
    listener([document]);
    return vi.fn();
  },
}));

vi.mock("@dancingai/inspection/overlay", () => ({
  createBrowserOverlayAgent: createBrowserOverlayAgentMock,
}));

import {
  type ClientStyleHintSource,
  createClientAdapterContextAuthority,
  createClientScreenshotProviderAuthority,
  type DebugDefinitionSource,
  type DebugToolsInstance,
  getActiveDebugTools,
  getDancingaiNamespace,
  installDebugTools,
} from "../../src/client/index.js";

const INSTALLATION_KEY = Symbol.for("@dancingai/client/installation");

function fakeConnection(sessionId: string) {
  const handlers = new Map<string, (params: unknown) => unknown>();
  const unregisters: Array<ReturnType<typeof vi.fn>> = [];
  const lifecycleListeners = new Set<(observation: { state: string }) => void>();
  return {
    ready: Promise.resolve({ id: sessionId }),
    sessionId,
    handlers,
    unregisters,
    subscribeLifecycle: vi.fn((listener: (observation: { state: string }) => void) => {
      lifecycleListeners.add(listener);
      const unregister = vi.fn(() => lifecycleListeners.delete(listener));
      unregisters.push(unregister);
      return unregister;
    }),
    registerHandler: vi.fn((method: string, handler: (params: unknown) => unknown) => {
      handlers.set(method, handler);
      const unregister = vi.fn(() => {
        if (handlers.get(method) === handler) handlers.delete(method);
      });
      unregisters.push(unregister);
      return unregister;
    }),
    sendEvent: vi.fn(),
    dispose: vi.fn(),
  };
}

afterEach(() => {
  const active = Reflect.get(globalThis, INSTALLATION_KEY) as DebugToolsInstance | undefined;
  active?.dispose();
  Reflect.deleteProperty(globalThis, INSTALLATION_KEY);
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function installedBus(): ComponentDebugBus {
  const options = connectRuntimeToServerMock.mock.calls[0]?.[0] as
    | { bus?: ComponentDebugBus }
    | undefined;
  if (options?.bus === undefined)
    throw new Error("Expected Client-owned Bus in connection options");
  return options.bus;
}

describe("installDebugTools", () => {
  it("publishes the exact singleton and clears only its owned namespace slot", () => {
    const view = { addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as Window;
    vi.stubGlobal("window", view);
    connectRuntimeToServerMock.mockReturnValue(fakeConnection("session-console"));
    expect(getDancingaiNamespace()).toBeUndefined();
    const first = installDebugTools({ appName: "console" });
    const namespace = getDancingaiNamespace(view);
    expect(namespace?.runtime).toBe(first);
    expect(getActiveDebugTools()).toBe(first);
    expect(installDebugTools({ appName: "ignored" })).toBe(first);
    expect(getDancingaiNamespace(null)).toBeUndefined();
    namespace!.feedback = { host: true };
    first.dispose();
    expect(view.dancingai).toBe(namespace);
    expect(namespace?.runtime).toBeUndefined();
    expect(namespace?.feedback).toEqual({ host: true });
    const replacement = installDebugTools({ appName: "new" });
    expect(replacement).not.toBe(first);
    expect(view.dancingai).toBe(namespace);
    expect(namespace?.runtime).toBe(replacement);
    replacement.dispose();
    expect(view.dancingai).toBe(namespace);
  });

  it("removes an empty owned root but preserves preexisting and replaced roots", () => {
    const view = { addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as Window;
    vi.stubGlobal("window", view);
    connectRuntimeToServerMock.mockReturnValue(fakeConnection("session-root"));
    const first = installDebugTools();
    const created = view.dancingai;
    first.dispose();
    expect(view.dancingai).toBeUndefined();
    const foreign = { marker: 1 };
    view.dancingai = foreign;
    const second = installDebugTools();
    expect(view.dancingai).toBe(foreign);
    const replacement = { feedback: "foreign" };
    view.dancingai = replacement;
    second.dispose();
    expect(view.dancingai).toBe(replacement);
    expect(foreign).not.toHaveProperty("runtime");
    expect(created).not.toHaveProperty("runtime");
    const empty = {};
    view.dancingai = empty;
    installDebugTools().dispose();
    expect(view.dancingai).toBe(empty);
    expect(Reflect.ownKeys(empty)).toHaveLength(0);
  });

  it("preserves foreign symbol properties and runtime replacements on disposal", () => {
    const view = { addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as Window;
    vi.stubGlobal("window", view);
    connectRuntimeToServerMock.mockReturnValue(fakeConnection("session-foreign-fields"));
    const instance = installDebugTools();
    const namespace = getDancingaiNamespace()!;
    const foreignKey = Symbol("host");
    Object.defineProperty(namespace, foreignKey, { value: "host", configurable: true });
    Object.defineProperty(namespace, "runtime", { value: "host-runtime", configurable: true });
    instance.dispose();
    expect(view.dancingai).toBe(namespace);
    expect(Object.getOwnPropertyDescriptor(namespace, foreignKey)?.value).toBe("host");
    expect(Object.getOwnPropertyDescriptor(namespace, "runtime")?.value).toBe("host-runtime");
  });

  it("refuses occupied globals without leaving a live installation", () => {
    const view = { dancingai: { runtime: { foreign: true }, feedback: "host" }, addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as Window;
    vi.stubGlobal("window", view);
    const connection = fakeConnection("session-collision");
    connectRuntimeToServerMock.mockReturnValue(connection);
    expect(() => installDebugTools()).toThrow(/runtime is already owned/);
    expect(view.dancingai).toEqual({ runtime: { foreign: true }, feedback: "host" });
    expect(getActiveDebugTools()).toBeUndefined();
    expect(connection.dispose).toHaveBeenCalledTimes(1);
    view.dancingai = "foreign" as never;
    expect(() => installDebugTools()).toThrow(/already owned by another value/);
    expect(view.dancingai).toBe("foreign");
    expect(getActiveDebugTools()).toBeUndefined();
  });

  it("unpublishes even if underlying disposal reports a failure", () => {
    const view = { addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as Window;
    vi.stubGlobal("window", view);
    const connection = fakeConnection("session-disposal-failure");
    connection.dispose.mockImplementation(() => { throw new Error("transport cleanup"); });
    connectRuntimeToServerMock.mockReturnValue(connection);
    const instance = installDebugTools();
    expect(() => instance.dispose()).toThrow("transport cleanup");
    expect(view.dancingai).toBeUndefined();
    expect(getActiveDebugTools()).toBeUndefined();
  });

  it("binds native detail DOM reads to the original installation Document", async () => {
    vi.useFakeTimers();
    const connection = fakeConnection("session-detail-document");
    connectRuntimeToServerMock.mockReturnValue(connection);
    const originalDocument = {title: "detail", readyState: "complete", defaultView: {document: undefined as unknown, addEventListener: vi.fn(), removeEventListener: vi.fn()}, elementFromPoint: vi.fn()};
    originalDocument.defaultView.document = originalDocument;
    vi.stubGlobal("document", originalDocument);
    const producer = createProducerWithAssociation(vi.fn());
    const lease = producer.acquireProviderPorts();
    lease.association.withComponentDomRoots.mockReturnValue({status: "ok", capability: "component-association", value: {visited: 0, truncated: false}});
    producer.acquireProviderPorts.mockReturnValue(lease);
    installReact19ComponentIdentityMock.mockReturnValue(producer);
    const source: DebugDefinitionSource = {subscribe: vi.fn(() => vi.fn()), getSnapshot: () => ({generation: 1, definitions: []})};
    const instance = installDebugTools({definitionSource: source});
    await vi.advanceTimersByTimeAsync(0);
    await expect(instance.identityReady).resolves.toMatchObject({status: "committed"});
    const detail = connection.handlers.get(RPC_METHODS.getComponentExploration);
    await expect(detail?.({kind: "detail", componentId: "component_detail_document"})).resolves.toMatchObject({
      kind: "detail", componentId: "component_detail_document", dom: {status: "found", value: {roots: []}},
    });
    expect(lease.association.withComponentDomRoots).toHaveBeenCalledWith("component_detail_document", expect.any(Function));
    // The original binding cannot silently follow replacement of the global Document.
    vi.stubGlobal("document", {defaultView: null});
    await expect(detail?.({kind: "detail", componentId: "component_detail_document"})).resolves.toMatchObject({dom: {status: "found"}});
    originalDocument.defaultView.document = {};
    await expect(detail?.({kind: "detail", componentId: "component_detail_document"})).rejects.toThrow("Original component Document changed");
    instance.dispose();
  });

  it("creates one bus and connection for repeated installs", async () => {
    const connection = fakeConnection("session-1");
    connectRuntimeToServerMock.mockReturnValue(connection);

    const instance = installDebugTools({
      serverUrl: "ws://127.0.0.1:5177/runtime",
      appName: "checkout",
      route: "/pay",
      url: "http://localhost/pay",
    });
    const duplicate = installDebugTools({
      serverUrl: "ws://127.0.0.1:9999/runtime",
      appName: "ignored",
    });

    expect(duplicate).toBe(instance);
    expect(connectRuntimeToServerMock).toHaveBeenCalledTimes(1);
    const bus = installedBus();
    expect(instance).not.toHaveProperty("bus");
    expect(connectRuntimeToServerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "ws://127.0.0.1:5177/runtime",
        bus,
      }),
    );
    expect(connection.registerHandler).toHaveBeenCalledTimes(22);
    expect(connection.handlers.has(RPC_METHODS.createReviewIssueCapture)).toBe(true);
    expect(connection.handlers.has(RPC_METHODS.promoteIssueCapture)).toBe(false);
    expect(bus.getRuntimeInfo()).toMatchObject({
      appName: "checkout",
      route: "/pay",
      url: "http://localhost/pay",
    });
    await expect(instance.ready).resolves.toEqual({ id: "session-1" });
  });

  it("binds local evidence to explicit project independently of application label", async () => {
    const connection = fakeConnection("session-project");
    connectRuntimeToServerMock.mockReturnValue(connection);
    const instance = installDebugTools({ appName: "Checkout UI", projectId: "logical-project" });
    await instance.ready;
    expect(installedBus().getRuntimeInfo().appName).toBe("Checkout UI");
    expect(connectRuntimeToServerMock).toHaveBeenCalledWith(
      expect.objectContaining({ expectedProjectId: "logical-project" }),
    );
    const proof = connection.handlers.get(RPC_METHODS.proveRuntimeDocument);
    expect(proof).toBeDefined();
    expect(
      proof?.({ challengeId: "0123456789abcdef0123456789abcdef", issuedAt: Date.now() }),
    ).toMatchObject({ projectId: "logical-project", sessionId: "session-project" });
  });

  it("rejects malformed or redundant authenticated project scope before creating a runtime", () => {
    for (const projectId of ["", " project ", "nul\0project", "p".repeat(257)]) {
      expect(() => installDebugTools({ projectId })).toThrow(/projectId/);
    }
    expect(() => installDebugTools({ projectId: "local", authentication: {} as never })).toThrow(
      /local-only/,
    );
    expect(connectRuntimeToServerMock).not.toHaveBeenCalled();
  });

  it("withdraws audit independently while keeping the installation usable", () => {
    const connection = fakeConnection("session-1");
    connectRuntimeToServerMock.mockReturnValue(connection);
    const instance = installDebugTools({ auditEnabled: false });
    const bus = installedBus();

    expect(bus.getRuntimeInfo().capabilities).not.toContain("get_audit_run");
    expect(bus.getRuntimeInfo().capabilities).toEqual(
      expect.arrayContaining(["get_review_context", "review-issues", "timeline"]),
    );
    expect(connection.handlers.has("get_audit_run")).toBe(true);
    instance.setAuditEnabled(true);
    expect(bus.getRuntimeInfo().capabilities).toContain("get_audit_run");
    instance.setAuditEnabled(false);
    expect(bus.getRuntimeInfo().capabilities).not.toContain("get_audit_run");
    expect(instance.openReviewPageHost).toBeTypeOf("function");
  });

  it("reconnects by disposing the old connection before opening the next", async () => {
    const firstConnection = fakeConnection("session-1");
    const secondConnection = fakeConnection("session-2");
    connectRuntimeToServerMock
      .mockReturnValueOnce(firstConnection)
      .mockReturnValueOnce(secondConnection);
    const instance = installDebugTools({ appName: "checkout" });

    const ready = instance.reconnect();

    expect(firstConnection.dispose).toHaveBeenCalledTimes(1);
    expect(connectRuntimeToServerMock).toHaveBeenCalledTimes(2);
    expect(firstConnection.dispose.mock.invocationCallOrder[0]).toBeLessThan(
      connectRuntimeToServerMock.mock.invocationCallOrder[1] ?? 0,
    );
    expect(firstConnection.handlers.size).toBe(0);
    expect(secondConnection.registerHandler).toHaveBeenCalledTimes(22);
    expect(secondConnection.handlers.has(RPC_METHODS.createReviewIssueCapture)).toBe(true);
    expect(secondConnection.handlers.has(RPC_METHODS.promoteIssueCapture)).toBe(false);
    expect(instance.ready).toBe(secondConnection.ready);
    await expect(ready).resolves.toEqual({ id: "session-2" });
  });

  it("keeps one visual freshness binding across reconnect and replaces it only after disposal", () => {
    const browser = createVisualFreshnessEnvironment();
    vi.stubGlobal("document", browser.document);
    const firstConnection = fakeConnection("session-1");
    const secondConnection = fakeConnection("session-2");
    const thirdConnection = fakeConnection("session-3");
    connectRuntimeToServerMock
      .mockReturnValueOnce(firstConnection)
      .mockReturnValueOnce(secondConnection)
      .mockReturnValueOnce(thirdConnection);

    const first = installDebugTools({ appName: "checkout" });
    expect(browser.documentAdd).not.toHaveBeenCalled();
    expect(browser.windowAdd).toHaveBeenCalledTimes(5);
    expect(browser.mutationObservers).toHaveLength(1);
    expect(browser.resizeObservers).toHaveLength(1);

    first.reconnect();
    expect(browser.documentAdd).not.toHaveBeenCalled();
    expect(browser.windowAdd).toHaveBeenCalledTimes(5);
    expect(browser.documentRemove).not.toHaveBeenCalled();
    expect(browser.windowRemove).not.toHaveBeenCalled();

    first.dispose();
    first.dispose();
    expect(browser.documentRemove).not.toHaveBeenCalled();
    expect(browser.windowRemove).toHaveBeenCalledTimes(5);
    expect(browser.mutationObservers[0]?.disconnect).toHaveBeenCalledTimes(1);
    expect(browser.resizeObservers[0]?.disconnect).toHaveBeenCalledTimes(1);

    const replacement = installDebugTools({ appName: "checkout" });
    expect(replacement).not.toBe(first);
    expect(browser.documentAdd).not.toHaveBeenCalled();
    expect(browser.windowAdd).toHaveBeenCalledTimes(10);
    replacement.dispose();
  });

  it("rolls back visual freshness listeners after failed connection startup", () => {
    const browser = createVisualFreshnessEnvironment();
    vi.stubGlobal("document", browser.document);
    connectRuntimeToServerMock.mockImplementationOnce(() => {
      throw new Error("socket construction failed");
    });

    expect(() => installDebugTools({ appName: "checkout" })).toThrow("socket construction failed");
    expect(browser.documentAdd).not.toHaveBeenCalled();
    expect(browser.windowAdd).toHaveBeenCalledTimes(5);
    expect(browser.documentRemove).not.toHaveBeenCalled();
    expect(browser.windowRemove).toHaveBeenCalledTimes(5);
    expect(browser.mutationObservers[0]?.disconnect).toHaveBeenCalledTimes(1);
    expect(browser.resizeObservers[0]?.disconnect).toHaveBeenCalledTimes(1);
    expect(Reflect.get(globalThis, INSTALLATION_KEY)).toBeUndefined();
  });

  it("reuses one live identity gate and definition subscription across reconnect", async () => {
    const firstConnection = fakeConnection("session-1");
    const secondConnection = fakeConnection("session-2");
    connectRuntimeToServerMock
      .mockReturnValueOnce(firstConnection)
      .mockReturnValueOnce(secondConnection);
    const unsubscribe = vi.fn();
    const definitionSource: DebugDefinitionSource = {
      subscribe: vi.fn(() => unsubscribe),
      getSnapshot: vi.fn(() => ({ generation: 0, definitions: [] })),
    };
    const instance = installDebugTools({ appName: "checkout", definitionSource });
    const firstOptions = connectRuntimeToServerMock.mock.calls[0]?.[0];

    instance.reconnect();

    const secondOptions = connectRuntimeToServerMock.mock.calls[1]?.[0];
    expect(firstOptions.componentQueryReadiness).toBe(secondOptions.componentQueryReadiness);
    expect(definitionSource.subscribe).toHaveBeenCalledTimes(1);
    await expect(instance.identityReady).resolves.toMatchObject({ status: "failed" });
    expect(instance.identityStatus.status).toBe("failed");

    instance.dispose();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("keeps one dynamic adapter context subscription across reconnect and releases it once", () => {
    const firstConnection = fakeConnection("session-1");
    const secondConnection = fakeConnection("session-2");
    connectRuntimeToServerMock
      .mockReturnValueOnce(firstConnection)
      .mockReturnValueOnce(secondConnection);
    const definitionSource: DebugDefinitionSource = {
      subscribe: vi.fn(() => vi.fn()),
      getSnapshot: vi.fn(() => ({ generation: 0, definitions: [] })),
    };
    const authority = createClientAdapterContextAuthority();
    const unsubscribe = vi.fn();
    const source = {
      getSnapshot: vi.fn(() => authority.getSnapshot()),
      subscribe: vi.fn((listener) => {
        const release = authority.subscribe(listener);
        return () => {
          unsubscribe();
          release();
        };
      }),
    };
    const first = installDebugTools({
      appName: "checkout",
      definitionSource,
      adapterContextSource: source,
    });
    const duplicate = installDebugTools({
      appName: "ignored",
      definitionSource,
      adapterContextSource: createClientAdapterContextAuthority(),
    });

    expect(duplicate).toBe(first);
    expect(source.subscribe).toHaveBeenCalledTimes(1);
    first.reconnect();
    expect(source.subscribe).toHaveBeenCalledTimes(1);

    first.dispose();
    first.dispose();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    authority.dispose();
  });

  it("rebinds all active Phase 4-6 handlers across reconnect without a second producer", async () => {
    vi.useFakeTimers();
    const firstConnection = fakeConnection("session-1");
    const secondConnection = fakeConnection("session-2");
    connectRuntimeToServerMock
      .mockReturnValueOnce(firstConnection)
      .mockReturnValueOnce(secondConnection);
    const producer = createProducerWithAssociation(vi.fn());
    installReact19ComponentIdentityMock.mockReturnValue(producer);
    vi.stubGlobal("document", {
      title: "checkout",
      readyState: "complete",
      defaultView: null,
      elementFromPoint: vi.fn(),
    });
    const source: DebugDefinitionSource = {
      subscribe: vi.fn(() => vi.fn()),
      getSnapshot: vi.fn(() => ({ generation: 1, definitions: [] })),
    };
    const instance = installDebugTools({ definitionSource: source });
    await vi.advanceTimersByTimeAsync(0);
    await instance.identityReady;
    expect(firstConnection.handlers.size).toBe(38);
    expect(firstConnection.handlers.has(RPC_METHODS.createReviewIssueCapture)).toBe(true);
    expect(firstConnection.handlers.has(RPC_METHODS.promoteIssueCapture)).toBe(true);

    instance.reconnect();

    expect(firstConnection.handlers.size).toBe(0);
    expect(secondConnection.handlers.size).toBe(38);
    expect(new Set(secondConnection.handlers.keys())).toEqual(
      new Set(firstConnection.registerHandler.mock.calls.map(([method]) => method)),
    );
    expect(producer.acquireProviderPorts).toHaveBeenCalledTimes(1);
    expect(installedBus().getRuntimeInfo().capabilities).toEqual(
      expect.arrayContaining(["hook-state", "component-operations", "visual-context"]),
    );
  });

  it("rolls back identity startup when synchronous connection construction throws", () => {
    vi.useFakeTimers();
    vi.stubGlobal("document", {});
    const sourceUnsubscribe = vi.fn();
    const styleUnsubscribe = vi.fn();
    const invalidationUnsubscribe = vi.fn();
    const producerDispose = vi.fn();
    installReact19ComponentIdentityMock.mockReturnValue({
      indexer: undefined,
      replaceDefinitions: vi.fn(),
      refresh: vi.fn(() => ({
        capability: "component-indexing",
        status: "unavailable",
        reason: "fiber-not-found",
      })),
      subscribeInvalidation: vi.fn(() => invalidationUnsubscribe),
      dispose: producerDispose,
    });
    connectRuntimeToServerMock.mockImplementationOnce(() => {
      throw new Error("socket construction failed");
    });
    const definitionSource: DebugDefinitionSource = {
      subscribe: vi.fn(() => sourceUnsubscribe),
      getSnapshot: vi.fn(() => ({ generation: 0, definitions: [] })),
    };
    const styleHintSource: ClientStyleHintSource = {
      subscribe: vi.fn(() => styleUnsubscribe),
      getSnapshot: vi.fn(() => ({
        generation: 0,
        hintsByUseSite: {},
        diagnosticsByModule: {},
      })),
      getStyleSourceHints: vi.fn(() => []),
      getDiagnostics: vi.fn(() => []),
    };

    expect(() => installDebugTools({ definitionSource, styleHintSource })).toThrow(
      "socket construction failed",
    );
    expect(sourceUnsubscribe).toHaveBeenCalledTimes(1);
    expect(invalidationUnsubscribe).toHaveBeenCalledTimes(1);
    expect(producerDispose).toHaveBeenCalledTimes(1);
    expect(styleUnsubscribe).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(Reflect.get(globalThis, INSTALLATION_KEY)).toBeUndefined();
  });

  it("disposes once, rejects reconnect, and releases the singleton", () => {
    const firstConnection = fakeConnection("session-1");
    const secondConnection = fakeConnection("session-2");
    connectRuntimeToServerMock
      .mockReturnValueOnce(firstConnection)
      .mockReturnValueOnce(secondConnection);
    const first = installDebugTools({ appName: "checkout" });

    first.dispose();
    first.dispose();

    expect(firstConnection.dispose).toHaveBeenCalledTimes(1);
    expect(() => first.reconnect()).toThrow("Cannot reconnect disposed debug tools");
    const second = installDebugTools({ appName: "checkout" });
    expect(second).not.toBe(first);
    expect(connectRuntimeToServerMock).toHaveBeenCalledTimes(2);
  });

  it("releases the singleton when dependency cleanup throws", () => {
    const failedConnection = fakeConnection("session-1");
    failedConnection.dispose.mockImplementationOnce(() => {
      throw new Error("cleanup failed");
    });
    const nextConnection = fakeConnection("session-2");
    connectRuntimeToServerMock
      .mockReturnValueOnce(failedConnection)
      .mockReturnValueOnce(nextConnection);
    const first = installDebugTools({ appName: "checkout" });

    expect(() => first.dispose()).toThrow("cleanup failed");

    const second = installDebugTools({ appName: "checkout" });
    expect(second).not.toBe(first);
    expect(connectRuntimeToServerMock).toHaveBeenCalledTimes(2);
  });

  it("uses the documented default server and rejects non-WebSocket URLs", () => {
    const connection = fakeConnection("session-1");
    connectRuntimeToServerMock.mockReturnValue(connection);

    installDebugTools({ appName: "checkout" });

    expect(connectRuntimeToServerMock).toHaveBeenCalledWith(
      expect.objectContaining({ url: "ws://localhost:5177/runtime" }),
    );
    Reflect.get(globalThis, INSTALLATION_KEY)?.dispose();
    expect(() => installDebugTools({ serverUrl: "http://localhost:5177/runtime" })).toThrow(
      "serverUrl must use the ws: or wss: protocol",
    );
    expect(connectRuntimeToServerMock).toHaveBeenCalledTimes(1);
  });

  it("normalizes the optional Hook lookup once and forwards it without eager reads", () => {
    vi.useFakeTimers();
    const connection = fakeConnection("session-1");
    connectRuntimeToServerMock.mockReturnValue(connection);
    const producer = createProducerWithAssociation(vi.fn());
    installReact19ComponentIdentityMock.mockReturnValue(producer);
    vi.stubGlobal("document", {
      title: "checkout",
      readyState: "complete",
      defaultView: null,
      elementFromPoint: vi.fn(),
    });
    const source: DebugDefinitionSource = {
      subscribe: vi.fn(() => vi.fn()),
      getSnapshot: vi.fn(() => ({ generation: 1, definitions: [] })),
    };
    const provider = {
      marker: "bound",
      get: vi.fn(function (this: { marker: string }) {
        return this.marker;
      }),
    };

    installDebugTools({ definitionSource: source, hookSourceMapLookup: provider as never });

    const producerOptions = installReact19ComponentIdentityMock.mock.calls[0]?.[0];
    expect(provider.get).not.toHaveBeenCalled();
    expect(producerOptions.hookSourceMapLookup).not.toBe(provider.get);
    expect(producerOptions.hookSourceMapLookup({})).toBe("bound");
    expect(provider.get).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid or orphaned Hook lookup configuration", () => {
    const lookup = vi.fn();
    expect(() => installDebugTools({ hookSourceMapLookup: lookup })).toThrow(
      "hookSourceMapLookup requires definitionSource",
    );
    expect(() =>
      installDebugTools({
        definitionSource: {
          subscribe: vi.fn(() => vi.fn()),
          getSnapshot: vi.fn(() => ({ generation: 1, definitions: [] })),
        },
        hookSourceMapLookup: { get: 1 } as never,
      }),
    ).toThrow("hookSourceMapLookup provider get must be callable");
    expect(connectRuntimeToServerMock).not.toHaveBeenCalled();
  });

  it("rejects Phase 8 sources without component identity", () => {
    const styleHintSource: ClientStyleHintSource = {
      subscribe: vi.fn(() => vi.fn()),
      getSnapshot: vi.fn(() => ({
        generation: 0,
        hintsByUseSite: {},
        diagnosticsByModule: {},
      })),
      getStyleSourceHints: vi.fn(() => []),
      getDiagnostics: vi.fn(() => []),
    };
    expect(() => installDebugTools({ styleHintSource })).toThrow(
      "styleHintSource requires definitionSource",
    );
    expect(() =>
      installDebugTools({ screenshotProviderSource: createClientScreenshotProviderAuthority() }),
    ).toThrow("screenshotProviderSource requires definitionSource");
    expect(() => installDebugTools({ adapterContext: { publicApis: [] } })).toThrow(
      "adapterContext requires definitionSource",
    );
    expect(() =>
      installDebugTools({ adapterContextSource: createClientAdapterContextAuthority() }),
    ).toThrow("adapterContextSource requires definitionSource");
    expect(() =>
      installDebugTools({
        definitionSource: {
          subscribe: vi.fn(() => vi.fn()),
          getSnapshot: vi.fn(() => ({ generation: 0, definitions: [] })),
        },
        adapterContext: {},
        adapterContextSource: createClientAdapterContextAuthority(),
      }),
    ).toThrow("adapterContext and adapterContextSource are mutually exclusive");
    expect(connectRuntimeToServerMock).not.toHaveBeenCalled();
  });

  it("advertises inspect after identity commit while creating the overlay lazily", async () => {
    vi.useFakeTimers();
    const connection = fakeConnection("session-1");
    connectRuntimeToServerMock.mockReturnValue(connection);
    const release = vi.fn();
    const producer = createProducerWithAssociation(release);
    installReact19ComponentIdentityMock.mockReturnValue(producer);
    vi.stubGlobal("document", {
      title: "checkout",
      readyState: "complete",
      defaultView: null,
      elementFromPoint: vi.fn(),
    });
    const overlay = fakeOverlay();
    createBrowserOverlayAgentMock.mockImplementationOnce(() => overlay);

    const source: DebugDefinitionSource = {
      subscribe: vi.fn(() => vi.fn()),
      getSnapshot: vi.fn(() => ({ generation: 1, definitions: [] })),
    };
    const instance = installDebugTools({ definitionSource: source });
    const bus = installedBus();
    const setInspectMode = connection.handlers.get("overlay.set_inspect_mode");
    const highlight = connection.handlers.get("overlay.highlight_component");
    expect(setInspectMode).toBeDefined();
    expect(highlight).toBeDefined();
    expect(producer.acquireProviderPorts).not.toHaveBeenCalled();
    expect(createBrowserOverlayAgentMock).not.toHaveBeenCalled();
    expect(bus.getRuntimeInfo().capabilities).not.toContain("overlay-inspect");

    await vi.advanceTimersByTimeAsync(0);
    await expect(instance.identityReady).resolves.toMatchObject({ status: "committed" });
    expect(producer.acquireProviderPorts).toHaveBeenCalledTimes(1);
    expect(bus.getRuntimeInfo().capabilities).toContain("overlay-inspect");
    expect(bus.getRuntimeInfo().capabilities).toEqual(
      expect.arrayContaining(["hook-state", "component-operations", "visual-context"]),
    );
    expect(connection.handlers.size).toBe(38);
    expect(createBrowserOverlayAgentMock).not.toHaveBeenCalled();

    await expect(setInspectMode?.({ enabled: false })).resolves.toEqual({ enabled: false });
    await expect(setInspectMode?.({ enabled: true })).resolves.toEqual({ enabled: true });
    expect(producer.acquireProviderPorts).toHaveBeenCalledTimes(1);
    expect(createBrowserOverlayAgentMock).toHaveBeenCalledTimes(1);
    expect(overlay.enableInspectMode).toHaveBeenCalledTimes(1);
    await expect(setInspectMode?.({ enabled: true })).resolves.toEqual({ enabled: true });
    expect(overlay.enableInspectMode).toHaveBeenCalledTimes(2);
    await expect(highlight?.({ componentId: "dus_invalid" })).rejects.toThrow(
      "Invalid component highlight params",
    );
    instance.dispose();
    expect(bus.getRuntimeInfo().capabilities).not.toContain("overlay-inspect");
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("orders terminal cleanup from handlers through overlay and lease to transport and producer", async () => {
    const connection = fakeConnection("session-1");
    connectRuntimeToServerMock.mockReturnValue(connection);
    const release = vi.fn();
    const producer = createProducerWithAssociation(release);
    installReact19ComponentIdentityMock.mockReturnValue(producer);
    vi.stubGlobal("document", {
      title: "checkout",
      readyState: "complete",
      defaultView: null,
      elementFromPoint: vi.fn(),
    });
    const overlay = fakeOverlay();
    createBrowserOverlayAgentMock.mockImplementationOnce(() => overlay);
    const source: DebugDefinitionSource = {
      subscribe: vi.fn(() => vi.fn()),
      getSnapshot: vi.fn(() => ({ generation: 1, definitions: [] })),
    };
    const instance = installDebugTools({ definitionSource: source });
    await instance.identityReady;
    await expect(
      connection.handlers.get("overlay.set_inspect_mode")?.({ enabled: true }),
    ).resolves.toEqual({ enabled: true });

    instance.dispose();

    const unregisterOrder = Math.max(
      ...connection.unregisters.map((unregister) => unregister.mock.invocationCallOrder[0] ?? 0),
    );
    expect(unregisterOrder).toBeLessThan(overlay.reset.mock.invocationCallOrder[0] ?? 0);
    expect(overlay.reset.mock.invocationCallOrder[0]).toBeLessThan(
      overlay.dispose.mock.invocationCallOrder[0] ?? 0,
    );
    expect(overlay.dispose.mock.invocationCallOrder[0]).toBeLessThan(
      release.mock.invocationCallOrder[0] ?? 0,
    );
    expect(release.mock.invocationCallOrder[0]).toBeLessThan(
      connection.dispose.mock.invocationCallOrder[0] ?? 0,
    );
    expect(connection.dispose.mock.invocationCallOrder[0]).toBeLessThan(
      producer.dispose.mock.invocationCallOrder[0] ?? 0,
    );
  });
});

function createProducerWithAssociation(release: ReturnType<typeof vi.fn>) {
  return {
    indexer: undefined,
    hookDriver: undefined,
    operationDriver: undefined,
    acquireProviderPorts: vi.fn(() => ({
      association: {
        resolveComponentFromElement: vi.fn(),
        withComponentDomRoots: vi.fn(),
      },
      release,
    })),
    replaceDefinitions: vi.fn(),
    refresh: vi.fn((input: { generation: number; definitionGeneration: number }) => ({
      capability: "component-indexing",
      status: "ok",
      value: {
        generation: input.generation,
        definitionGeneration: input.definitionGeneration,
        records: [],
        capturedAt: 1,
      },
    })),
    subscribeInvalidation: vi.fn(() => vi.fn()),
    dispose: vi.fn(),
  };
}

function fakeOverlay() {
  const state = { lifecycle: "active", mode: { kind: "idle", pointerPolicy: "pass-through" } };
  return {
    getState: vi.fn(() => state),
    enableInspectMode: vi.fn(() => {
      state.mode = { kind: "inspect", pointerPolicy: "block" };
    }),
    disableInspectMode: vi.fn(() => {
      state.mode = { kind: "idle", pointerPolicy: "pass-through" };
    }),
    disableReviewMode: vi.fn(() => {
      state.mode = { kind: "idle", pointerPolicy: "pass-through" };
    }),
    enableReviewMode: vi.fn(() => {
      state.mode = { kind: "review", pointerPolicy: "block" };
    }),
    startRegionSelect: vi.fn(),
    reset: vi.fn(() => {
      state.mode = { kind: "idle", pointerPolicy: "pass-through" };
    }),
    highlightComponent: vi.fn(async () => undefined),
    clear: vi.fn(),
    dispose: vi.fn(() => {
      state.lifecycle = "disposed";
    }),
  };
}

function createVisualFreshnessEnvironment() {
  const documentListeners = new Map<string, EventListenerOrEventListenerObject>();
  const windowListeners = new Map<string, EventListenerOrEventListenerObject>();
  const documentAdd = vi.fn((type: string, listener: EventListenerOrEventListenerObject) => {
    documentListeners.set(type, listener);
  });
  const documentRemove = vi.fn((type: string, listener: EventListenerOrEventListenerObject) => {
    if (documentListeners.get(type) === listener) documentListeners.delete(type);
  });
  const windowAdd = vi.fn((type: string, listener: EventListenerOrEventListenerObject) => {
    windowListeners.set(type, listener);
  });
  const windowRemove = vi.fn((type: string, listener: EventListenerOrEventListenerObject) => {
    if (windowListeners.get(type) === listener) windowListeners.delete(type);
  });
  const mutationObservers: Array<{
    observe: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];
  const resizeObservers: Array<{
    observe: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];

  class FakeMutationObserver {
    readonly observe = vi.fn();
    readonly disconnect = vi.fn();

    constructor(_callback: MutationCallback) {
      mutationObservers.push(this);
    }
  }

  class FakeResizeObserver {
    readonly observe = vi.fn();
    readonly disconnect = vi.fn();

    constructor(_callback: ResizeObserverCallback) {
      resizeObservers.push(this);
    }
  }

  const window = {
    addEventListener: windowAdd,
    removeEventListener: windowRemove,
    MutationObserver: FakeMutationObserver,
    ResizeObserver: FakeResizeObserver,
  } as unknown as Window;
  const document = {
    title: "checkout",
    documentElement: {},
    defaultView: window,
    addEventListener: documentAdd,
    removeEventListener: documentRemove,
  } as unknown as Document;

  return {
    document,
    documentAdd,
    documentRemove,
    windowAdd,
    windowRemove,
    mutationObservers,
    resizeObservers,
  };
}
