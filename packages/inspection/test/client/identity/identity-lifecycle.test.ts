import { ComponentDebugBus } from "@dancingai/inspection/core";
import type {
  HookSourceMapLookup,
  React19ComponentIndexSnapshot,
  ReactGenerationRefreshInput,
  ReactIdentityProducer,
  ReactInspectionResult,
} from "@dancingai/inspection/react";
import type { DebugDefinitionSnapshot, DebugUseSiteDefinition } from "@dancingai/inspection-contracts/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createIdentityLifecycle,
  type DebugDefinitionSource,
} from "../../../src/client/identity/identity-lifecycle.js";

const USE_SITE_ID = `dus_${"a".repeat(32)}`;
const COMPONENT_ID = `component_${"b".repeat(32)}`;
const DEFINITION: DebugUseSiteDefinition = {
  useSiteId: USE_SITE_ID,
  displayName: "CheckoutPage",
  source: { file: "src/CheckoutPage.tsx", line: 4, column: 2 },
};
const RECORD = {
  id: COMPONENT_ID,
  useSiteId: USE_SITE_ID,
  displayName: "CheckoutPage",
  childrenIds: [],
  flags: {},
  lastSeenAt: 1,
};

interface MutableSource extends DebugDefinitionSource {
  publish(snapshot: DebugDefinitionSnapshot): void;
  readonly unsubscribe: ReturnType<typeof vi.fn>;
}

interface ProducerFixture {
  readonly producer: ReactIdentityProducer;
  readonly refresh: ReturnType<typeof vi.fn>;
  readonly replaceDefinitions: ReturnType<typeof vi.fn>;
  readonly unsubscribe: ReturnType<typeof vi.fn>;
  readonly dispose: ReturnType<typeof vi.fn>;
  readonly acquireProviderPorts: ReturnType<typeof vi.fn>;
  readonly releaseProviderPorts: ReturnType<typeof vi.fn>;
  emit(reason?: "commit" | "dom" | "definitions"): void;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Client identity lifecycle", () => {
  it("waits for a scheduled current capture, fences abort and disposal, and never starts an extra refresh", async () => {
    const producer = createProducer();
    const lifecycle = createIdentityLifecycle({source:createSource(snapshot(1)), bus:new ComponentDebugBus({appName:"capture"}), scope:{} as Document, producerFactory:()=>producer.producer});
    const initial = lifecycle.waitForCurrentCapture();
    await vi.advanceTimersByTimeAsync(0);
    await expect(initial).resolves.toBe(true);
    producer.emit();
    let resolved = false;
    const current = lifecycle.waitForCurrentCapture().then(value => { resolved = true; return value; });
    expect(resolved).toBe(false);
    await vi.advanceTimersByTimeAsync(0);
    await expect(current).resolves.toBe(true);
    expect(producer.refresh).toHaveBeenCalledTimes(2);
    producer.emit();
    const abort = new AbortController(), aborted = lifecycle.waitForCurrentCapture(abort.signal);
    abort.abort(); await expect(aborted).resolves.toBe(false);
    const disposed = lifecycle.waitForCurrentCapture();
    lifecycle.beginDispose(); await expect(disposed).resolves.toBe(false); lifecycle.finishDispose();
    expect(producer.refresh).toHaveBeenCalledTimes(2);
  });

  it("subscribes before reading and installs the highest handshake generation", async () => {
    const order: string[] = [];
    let listener: ((snapshot: DebugDefinitionSnapshot) => void) | undefined;
    const source: DebugDefinitionSource = {
      subscribe(next) {
        order.push("subscribe");
        listener = next;
        return vi.fn();
      },
      getSnapshot() {
        order.push("read");
        listener?.(snapshot(2));
        return snapshot(1);
      },
    };
    const fixture = createProducer();
    const factory = vi.fn(() => fixture.producer);
    const bus = new ComponentDebugBus({ appName: "checkout" });

    const lifecycle = createIdentityLifecycle({
      source,
      bus,
      scope: {} as Document,
      now: () => 101,
      producerFactory: factory,
    });

    expect(order).toEqual(["subscribe", "read"]);
    expect(factory).toHaveBeenCalledWith(
      expect.objectContaining({ definitions: expect.objectContaining({ generation: 2 }) }),
    );
    await vi.advanceTimersByTimeAsync(0);
    await expect(lifecycle.identityReady).resolves.toMatchObject({
      status: "committed",
      definitionGeneration: 2,
      indexGeneration: 1,
      componentCount: 0,
      capturedAt: 101,
    });
    expect(lifecycle.readiness.read()).toBe("ready");
    expect(bus.getComponentIndexStatus().generation).toBe(1);

    lifecycle.beginDispose();
    lifecycle.finishDispose();
  });

  it("bounds invalidation storms to one active refresh and one latest-generation follow-up", async () => {
    const source = createSource(snapshot(1));
    const first = deferred<ReactInspectionResult<React19ComponentIndexSnapshot>>();
    const fixture = createProducer((input, call) =>
      call === 1 ? first.promise : okResult(input, 202),
    );
    const bus = new ComponentDebugBus({ appName: "checkout" });
    const lifecycle = createIdentityLifecycle({
      source,
      bus,
      scope: {} as Document,
      producerFactory: () => fixture.producer,
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(fixture.refresh).toHaveBeenCalledTimes(1);

    fixture.emit("commit");
    fixture.emit("commit");
    source.publish(snapshot(2));
    expect(fixture.replaceDefinitions).toHaveBeenCalledWith(
      expect.objectContaining({ generation: 2 }),
    );
    expect(fixture.refresh).toHaveBeenCalledTimes(1);

    const firstInput = fixture.refresh.mock.calls[0]?.[0] as ReactGenerationRefreshInput;
    first.resolve(okResult(firstInput, 201));
    await vi.advanceTimersByTimeAsync(0);

    expect(fixture.refresh).toHaveBeenCalledTimes(2);
    expect(fixture.refresh.mock.calls[1]?.[0]).toMatchObject({
      definitionGeneration: 2,
      generation: 2,
    });
    expect(fixture.replaceDefinitions.mock.invocationCallOrder[0]).toBeLessThan(
      fixture.refresh.mock.invocationCallOrder[1] ?? 0,
    );
    await expect(lifecycle.identityReady).resolves.toMatchObject({
      status: "committed",
      definitionGeneration: 2,
      indexGeneration: 2,
    });
    expect(bus.getComponentIndexStatus().generation).toBe(2);

    lifecycle.beginDispose();
    lifecycle.finishDispose();
  });

  it("fences operation providers until the replacement capture commits to Core", async () => {
    const source = createSource(snapshot(1));
    const replacement = deferred<ReactInspectionResult<React19ComponentIndexSnapshot>>();
    const fixture = createProducer((input, call) =>
      call === 1 ? okResult(input, 101, [RECORD]) : replacement.promise,
    );
    const bus = new ComponentDebugBus({ appName: "checkout" });
    const invalidateOperations = vi.spyOn(bus, "invalidateAllComponentOperations");
    const lifecycle = createIdentityLifecycle({
      source,
      bus,
      scope: {} as Document,
      producerFactory: () => fixture.producer,
    });

    await vi.advanceTimersByTimeAsync(0);
    await lifecycle.identityReady;
    expect(lifecycle.isProviderContextCurrent(1)).toBe(true);
    expect(bus.getComponentIndexStatus()).toMatchObject({ generation: 1, componentCount: 1 });

    fixture.emit("commit");
    expect(lifecycle.isProviderContextCurrent(1)).toBe(false);
    expect(invalidateOperations).toHaveBeenCalledTimes(1);
    expect(bus.getComponentIndexStatus()).toMatchObject({ generation: 1, componentCount: 1 });

    await vi.advanceTimersByTimeAsync(0);
    const input = fixture.refresh.mock.calls[1]?.[0] as ReactGenerationRefreshInput;
    replacement.resolve(okResult(input, 102, [RECORD]));
    await vi.advanceTimersByTimeAsync(0);

    expect(bus.getComponentIndexStatus()).toMatchObject({ generation: 2, componentCount: 1 });
    expect(lifecycle.isProviderContextCurrent(2)).toBe(true);
    expect(lifecycle.isProviderContextCurrent(1)).toBe(false);

    lifecycle.beginDispose();
    lifecycle.finishDispose();
  });

  it("keeps a committed index ready when later definitions regress or conflict", async () => {
    const source = createSource(snapshot(1));
    const fixture = createProducer();
    const bus = new ComponentDebugBus({ appName: "checkout" });
    const lifecycle = createIdentityLifecycle({
      source,
      bus,
      scope: {} as Document,
      producerFactory: () => fixture.producer,
    });

    await vi.advanceTimersByTimeAsync(0);
    await lifecycle.identityReady;
    source.publish(snapshot(0));
    expect(lifecycle.identityStatus).toMatchObject({
      status: "ready",
      lastRefreshDiagnostic: { stage: "definitions", code: "generation-regressed" },
    });

    source.publish({
      generation: 1,
      definitions: [{ ...DEFINITION, displayName: "ConflictingPage" }],
    });
    expect(lifecycle.identityStatus).toMatchObject({
      status: "ready",
      lastRefreshDiagnostic: { stage: "definitions", code: "generation-conflict" },
    });
    expect(fixture.replaceDefinitions).not.toHaveBeenCalled();
    expect(bus.getComponentIndexStatus().generation).toBe(1);

    lifecycle.beginDispose();
    lifecycle.finishDispose();
  });

  it("settles unsupported startup without making the readiness gate look empty", async () => {
    const source = createSource(snapshot(1));
    const fixture = createProducer(() => ({
      capability: "component-indexing",
      status: "unsupported",
      reason: "unsupported-react-version",
    }));
    const lifecycle = createIdentityLifecycle({
      source,
      bus: new ComponentDebugBus({ appName: "checkout" }),
      scope: {} as Document,
      producerFactory: () => fixture.producer,
    });
    lifecycle.acquireProviderPorts();

    await vi.advanceTimersByTimeAsync(0);
    await expect(lifecycle.identityReady).resolves.toMatchObject({
      status: "unsupported",
      diagnostic: { stage: "runtime-react", code: "unsupported-react-version" },
    });
    expect(lifecycle.identityStatus.status).toBe("unsupported");
    expect(lifecycle.readiness.read()).toBe("unsupported");
    expect(source.unsubscribe).toHaveBeenCalledTimes(1);
    expect(fixture.unsubscribe).toHaveBeenCalledTimes(1);
    expect(fixture.releaseProviderPorts).toHaveBeenCalledTimes(1);
    expect(fixture.dispose).toHaveBeenCalledTimes(1);

    fixture.emit("commit");
    source.publish(snapshot(2));
    await vi.advanceTimersByTimeAsync(0);
    expect(fixture.refresh).toHaveBeenCalledTimes(1);
    expect(fixture.replaceDefinitions).not.toHaveBeenCalled();

    lifecycle.beginDispose();
    lifecycle.finishDispose();
  });

  it("stops failed startup work and ignores later source or commit signals", async () => {
    const source = createSource(snapshot(1));
    const fixture = createProducer(() => ({
      capability: "component-indexing",
      status: "error",
      reason: "driver-failure",
    }));
    const lifecycle = createIdentityLifecycle({
      source,
      bus: new ComponentDebugBus({ appName: "checkout" }),
      scope: {} as Document,
      producerFactory: () => fixture.producer,
    });

    await vi.advanceTimersByTimeAsync(0);
    await expect(lifecycle.identityReady).resolves.toMatchObject({
      status: "failed",
      diagnostic: { stage: "runtime-react", code: "driver-failure" },
    });
    expect(source.unsubscribe).toHaveBeenCalledTimes(1);
    expect(fixture.unsubscribe).toHaveBeenCalledTimes(1);
    expect(fixture.dispose).toHaveBeenCalledTimes(1);

    fixture.emit("commit");
    source.publish(snapshot(2));
    await vi.advanceTimersByTimeAsync(0);
    expect(fixture.refresh).toHaveBeenCalledTimes(1);
    expect(fixture.replaceDefinitions).not.toHaveBeenCalled();

    lifecycle.beginDispose();
    lifecycle.finishDispose();
  });

  it("keeps the producer active during application loading and captures once startup completes", async () => {
    const application = deferred<void>();
    let started = false;
    const fixture = createProducer((input) => started ? okResult(input, 101) : {
      capability: "component-indexing",
      status: "unavailable",
      reason: "fiber-not-found",
    });
    const lifecycle = createIdentityLifecycle({
      source: createSource(snapshot(1)),
      bus: new ComponentDebugBus({ appName: "checkout" }),
      scope: {} as Document,
      applicationReady: application.promise,
      producerFactory: () => fixture.producer,
    });

    await vi.advanceTimersByTimeAsync(10_001);
    expect(lifecycle.identityStatus.status).toBe("starting");
    expect(fixture.refresh).toHaveBeenCalledTimes(1);
    started = true;
    application.resolve();
    await vi.advanceTimersByTimeAsync(0);
    await expect(lifecycle.identityReady).resolves.toMatchObject({ status: "committed" });
    expect(fixture.refresh).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
    lifecycle.beginDispose();
    lifecycle.finishDispose();
  });

  it("keeps the original ten-second scheduling deadline after application startup", async () => {
    const application = deferred<void>();
    vi.stubGlobal("requestAnimationFrame", vi.fn(() => 9));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const fixture = createProducer();
    const lifecycle = createIdentityLifecycle({
      source: createSource(snapshot(1)),
      bus: new ComponentDebugBus({ appName: "checkout" }),
      scope: {} as Document,
      applicationReady: application.promise,
      producerFactory: () => fixture.producer,
    });

    await vi.advanceTimersByTimeAsync(10_001);
    expect(lifecycle.identityStatus.status).toBe("starting");
    application.resolve();
    await vi.advanceTimersByTimeAsync(9_999);
    expect(lifecycle.identityStatus.status).toBe("starting");
    await vi.advanceTimersByTimeAsync(1);
    await expect(lifecycle.identityReady).resolves.toMatchObject({
      status: "failed",
      diagnostic: { stage: "scheduling", code: "initial-timeout" },
    });
    expect(fixture.refresh).not.toHaveBeenCalled();
    lifecycle.beginDispose();
    lifecycle.finishDispose();
  });

  it("fails rejected application startup without exposing host errors", async () => {
    const lifecycle = createIdentityLifecycle({
      source: createSource(snapshot(1)),
      bus: new ComponentDebugBus({ appName: "checkout" }),
      scope: {} as Document,
      applicationReady: Promise.reject(new Error("private host details")),
      producerFactory: () => createProducer().producer,
    });
    await vi.advanceTimersByTimeAsync(0);
    await expect(lifecycle.identityReady).resolves.toEqual({
      status: "failed",
      diagnostic: { stage: "scheduling", code: "application-startup-failed" },
    });
    expect(vi.getTimerCount()).toBe(0);
    lifecycle.beginDispose();
    lifecycle.finishDispose();
  });

  it("ignores application startup completion after disposal", async () => {
    const application = deferred<void>();
    const fixture = createProducer();
    const lifecycle = createIdentityLifecycle({
      source: createSource(snapshot(1)),
      bus: new ComponentDebugBus({ appName: "checkout" }),
      scope: {} as Document,
      applicationReady: application.promise,
      producerFactory: () => fixture.producer,
    });
    lifecycle.beginDispose();
    lifecycle.finishDispose();
    application.resolve();
    await vi.advanceTimersByTimeAsync(10_001);
    expect(lifecycle.identityStatus.status).toBe("disposed");
    expect(fixture.refresh).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("starts the initial scheduling deadline after the loading document becomes ready", async () => {
    vi.stubGlobal("Document", EventTarget);
    const scope = Object.assign(new EventTarget(), {
      nodeType: 9,
      readyState: "loading",
    }) as unknown as Document;
    let delayedFrame: ((timestamp: number) => void) | undefined;
    vi.stubGlobal("requestAnimationFrame", (callback: (timestamp: number) => void) => {
      delayedFrame = callback;
      return 9;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const fixture = createProducer();
    const lifecycle = createIdentityLifecycle({
      source: createSource(snapshot(1)),
      bus: new ComponentDebugBus({ appName: "checkout" }),
      scope,
      producerFactory: () => fixture.producer,
    });

    await vi.advanceTimersByTimeAsync(10_001);
    expect(lifecycle.identityStatus.status).toBe("starting");
    expect(fixture.refresh).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);

    scope.dispatchEvent(new Event("DOMContentLoaded"));
    await vi.advanceTimersByTimeAsync(9_999);
    expect(lifecycle.identityStatus.status).toBe("starting");
    delayedFrame?.(0);
    await vi.advanceTimersByTimeAsync(0);
    await expect(lifecycle.identityReady).resolves.toMatchObject({ status: "committed" });
    expect(fixture.refresh).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);

    lifecycle.beginDispose();
    lifecycle.finishDispose();
  });

  it("removes the pending DOM-ready listener when disposed without arming a deadline", async () => {
    vi.stubGlobal("Document", EventTarget);
    const scope = Object.assign(new EventTarget(), {
      nodeType: 9,
      readyState: "loading",
    }) as unknown as Document;
    const removeListener = vi.spyOn(scope, "removeEventListener");
    const fixture = createProducer();
    const lifecycle = createIdentityLifecycle({
      source: createSource(snapshot(1)),
      bus: new ComponentDebugBus({ appName: "checkout" }),
      scope,
      producerFactory: () => fixture.producer,
    });

    lifecycle.beginDispose();
    lifecycle.finishDispose();
    scope.dispatchEvent(new Event("DOMContentLoaded"));
    await vi.advanceTimersByTimeAsync(10_001);
    await expect(lifecycle.identityReady).resolves.toMatchObject({
      status: "failed",
      diagnostic: { stage: "scheduling", code: "disposed" },
    });
    expect(removeListener).toHaveBeenCalledTimes(1);
    expect(fixture.refresh).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not arm a DOM-ready deadline after an earlier commit already settled identity", async () => {
    vi.stubGlobal("Document", EventTarget);
    const scope = Object.assign(new EventTarget(), {
      nodeType: 9,
      readyState: "loading",
    }) as unknown as Document;
    const fixture = createProducer();
    const lifecycle = createIdentityLifecycle({
      source: createSource(snapshot(1)),
      bus: new ComponentDebugBus({ appName: "checkout" }),
      scope,
      producerFactory: () => fixture.producer,
    });

    fixture.emit("commit");
    await vi.advanceTimersByTimeAsync(0);
    await expect(lifecycle.identityReady).resolves.toMatchObject({ status: "committed" });
    scope.dispatchEvent(new Event("DOMContentLoaded"));
    await vi.advanceTimersByTimeAsync(0);
    expect(lifecycle.identityStatus.status).toBe("ready");
    expect(fixture.refresh).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);

    lifecycle.beginDispose();
    lifecycle.finishDispose();
  });

  it("stops timeout-terminal work and suppresses a delayed queued frame", async () => {
    let delayedFrame: ((timestamp: number) => void) | undefined;
    vi.stubGlobal("requestAnimationFrame", (callback: (timestamp: number) => void) => {
      delayedFrame = callback;
      return 9;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const source = createSource(snapshot(1));
    const fixture = createProducer();
    const bus = new ComponentDebugBus({ appName: "checkout" });
    const lifecycle = createIdentityLifecycle({
      source,
      bus,
      scope: {} as Document,
      producerFactory: () => fixture.producer,
    });

    expect(fixture.refresh).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(lifecycle.identityReady).resolves.toMatchObject({
      status: "failed",
      diagnostic: { stage: "scheduling", code: "initial-timeout" },
    });
    expect(source.unsubscribe).toHaveBeenCalledTimes(1);
    expect(fixture.unsubscribe).toHaveBeenCalledTimes(1);
    expect(fixture.dispose).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);

    delayedFrame?.(0);
    fixture.emit("commit");
    source.publish(snapshot(2));
    await vi.advanceTimersByTimeAsync(0);
    expect(fixture.refresh).not.toHaveBeenCalled();
    expect(fixture.replaceDefinitions).not.toHaveBeenCalled();

    lifecycle.beginDispose();
    lifecycle.finishDispose();
  });

  it("disposes sources and producer once, commits a newer empty generation, and ignores late work", async () => {
    const source = createSource(snapshot(1));
    const pending = deferred<ReactInspectionResult<React19ComponentIndexSnapshot>>();
    const fixture = createProducer(() => pending.promise);
    const bus = new ComponentDebugBus({ appName: "checkout" });
    const lifecycle = createIdentityLifecycle({
      source,
      bus,
      scope: {} as Document,
      now: () => 303,
      producerFactory: () => fixture.producer,
    });

    await vi.advanceTimersByTimeAsync(0);
    const input = fixture.refresh.mock.calls[0]?.[0] as ReactGenerationRefreshInput;
    expect(fixture.refresh).toHaveBeenCalledTimes(1);
    lifecycle.beginDispose();
    expect(lifecycle.finishDispose()).toBeUndefined();
    expect(lifecycle.finishDispose()).toBeUndefined();

    expect(source.unsubscribe).toHaveBeenCalledTimes(1);
    expect(fixture.unsubscribe).toHaveBeenCalledTimes(1);
    expect(fixture.dispose).toHaveBeenCalledTimes(1);
    expect(lifecycle.identityStatus).toEqual({ status: "disposed" });
    expect(bus.getComponentIndexStatus().generation).toBe(2);
    expect(bus.getComponentIndexStatus().componentCount).toBe(0);

    pending.resolve(okResult(input, 304));
    await Promise.resolve();
    expect(bus.getComponentIndexStatus().generation).toBe(2);
    expect(bus.getComponentIndexStatus().componentCount).toBe(0);
  });

  it("forwards one Hook lookup and owns one cached provider lease", async () => {
    const source = createSource(snapshot(1));
    const fixture = createProducer();
    const lookup = vi.fn() as HookSourceMapLookup;
    const factory = vi.fn(() => fixture.producer);
    const lifecycle = createIdentityLifecycle({
      source,
      bus: new ComponentDebugBus({ appName: "checkout" }),
      scope: {} as Document,
      hookSourceMapLookup: lookup,
      producerFactory: factory,
    });

    await vi.advanceTimersByTimeAsync(0);
    await lifecycle.identityReady;
    expect(factory).toHaveBeenCalledWith(expect.objectContaining({ hookSourceMapLookup: lookup }));
    expect(lookup).not.toHaveBeenCalled();

    const first = lifecycle.acquireProviderPorts();
    const second = lifecycle.acquireProviderPorts();
    expect(first).toBe(second);
    expect(fixture.acquireProviderPorts).toHaveBeenCalledTimes(1);

    lifecycle.beginDispose();
    lifecycle.finishDispose();
    lifecycle.finishDispose();
    expect(fixture.releaseProviderPorts).toHaveBeenCalledTimes(1);
  });
});

function snapshot(generation: number): DebugDefinitionSnapshot {
  return { generation, definitions: [DEFINITION] };
}

function createSource(initial: DebugDefinitionSnapshot): MutableSource {
  let current = initial;
  const listeners = new Set<(snapshot: DebugDefinitionSnapshot) => void>();
  const unsubscribe = vi.fn();
  return {
    getSnapshot: vi.fn(() => current),
    subscribe: vi.fn((listener) => {
      listeners.add(listener);
      return () => {
        unsubscribe();
        listeners.delete(listener);
      };
    }),
    publish(next) {
      current = next;
      for (const listener of [...listeners]) listener(next);
    },
    unsubscribe,
  };
}

function createProducer(
  implementation: (
    input: ReactGenerationRefreshInput,
    call: number,
  ) =>
    | ReactInspectionResult<React19ComponentIndexSnapshot>
    | Promise<ReactInspectionResult<React19ComponentIndexSnapshot>> = (input) =>
    okResult(input, 101),
): ProducerFixture {
  const listeners = new Set<(reason: "commit" | "dom" | "definitions") => void>();
  let call = 0;
  const refresh = vi.fn((input: ReactGenerationRefreshInput) => {
    call += 1;
    return implementation(input, call);
  });
  const replaceDefinitions = vi.fn();
  const unsubscribe = vi.fn();
  const dispose = vi.fn();
  const releaseProviderPorts = vi.fn();
  const acquireProviderPorts = vi.fn(() => ({
    association: undefined,
    hookState: undefined,
    operationDiscovery: undefined,
    invocation: undefined,
    publicContext: undefined,
    release: releaseProviderPorts,
  }));
  const producer = {
    indexer: undefined as never,
    replaceDefinitions,
    refresh,
    subscribeInvalidation(listener: (reason: "commit" | "dom" | "definitions") => void) {
      listeners.add(listener);
      return () => {
        unsubscribe();
        listeners.delete(listener);
      };
    },
    acquireProviderPorts,
    dispose,
  } as unknown as ReactIdentityProducer;
  return {
    producer,
    refresh,
    replaceDefinitions,
    unsubscribe,
    dispose,
    acquireProviderPorts,
    releaseProviderPorts,
    emit(reason = "commit") {
      for (const listener of [...listeners]) listener(reason);
    },
  };
}

function okResult(
  input: ReactGenerationRefreshInput,
  capturedAt: number,
  records: React19ComponentIndexSnapshot["records"] = [],
): ReactInspectionResult<React19ComponentIndexSnapshot> {
  return {
    capability: "component-indexing",
    status: "ok",
    value: {
      generation: input.generation,
      definitionGeneration: input.definitionGeneration,
      records,
      capturedAt,
    },
  };
}

function deferred<T>(): {
  readonly promise: Promise<T>;
  resolve(value: T): void;
} {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}
