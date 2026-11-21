import type {
  ComponentIndexRecord,
  ComponentOperation,
  StateAdapterSnapshot,
} from "@dancingai/inspection-contracts/values";
import { describe, expect, it, vi } from "vitest";
import {
  type AdapterRegistration,
  AdapterRegistry,
  type ComponentAdapter,
  type ComponentAdapterContext,
  mediaElementAdapterRegistration,
  type StateAdapter,
  type StyleAdapter,
} from "../../src/adapters/index.js";

function stateAdapter(id: string, overrides: Partial<StateAdapter> = {}): StateAdapter {
  return {
    id,
    name: id,
    kind: "state",
    detect: () => true,
    getGlobalState: (): StateAdapterSnapshot => ({ adapter: id, value: null, capturedAt: 1 }),
    ...overrides,
  };
}

function stateRegistration(
  id: string,
  load: AdapterRegistration<"state">["load"] = () => stateAdapter(id),
): AdapterRegistration<"state"> {
  return { manifest: { id, name: id, kind: "state" }, load };
}

const component: ComponentIndexRecord = {
  id: "component-1",
  displayName: "Example",
  childrenIds: [],
  flags: {},
  lastSeenAt: 1,
};

function componentContext(
  overrides: Partial<ComponentAdapterContext> = {},
): ComponentAdapterContext {
  return {
    component,
    lifecycle: { revision: 1, state: "mounted" },
    publicApis: [{ id: "component-api", kind: "official-api", handle: {} }],
    ...overrides,
  };
}

function deferred<T>() {
  let resolve: (value: T | PromiseLike<T>) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("AdapterRegistry", () => {
  it.each(["abort", "dispose"])(
    "preserves a real media receipt after %s during play",
    async (event) => {
      const registry = new AdapterRegistry();
      const controller = new AbortController();
      const play = vi.fn(async () => {
        event === "abort" ? controller.abort() : registry.dispose();
      });
      registry.register(mediaElementAdapterRegistration());
      const context = componentContext({
        signal: controller.signal,
        publicApis: [
          { id: "media", kind: "ref", handle: { play, pause() {}, paused: true, currentTime: 0 } },
        ],
      });
      const discovery = await registry.discoverComponentOperations(
        "reference.web-html-media-element",
        context,
      );
      if (!discovery.ok || discovery.value.status !== "supported")
        throw new Error("Expected media discovery");
      const operation = discovery.value.operations.find(({ name }) => name === "play");
      if (operation === undefined) throw new Error("Expected play operation");
      const result = await registry.invokeComponentOperation(
        "reference.web-html-media-element",
        { componentId: component.id, operation, expectedRevision: 1 },
        context,
      );
      expect(result).toEqual({ ok: true, value: { status: "succeeded", value: null } });
      expect(play).toHaveBeenCalledTimes(1);
      registry.dispose();
    },
  );

  it("marks dispatched timeout as unknown and ignores late success without invoking twice", async () => {
    vi.useFakeTimers();
    try {
      const registry = new AdapterRegistry({ timeouts: { executeMs: 10 } });
      const gate = deferred<void>();
      const play = vi.fn(() => gate.promise);
      registry.register(mediaElementAdapterRegistration());
      const context = componentContext({
        publicApis: [
          { id: "media", kind: "ref", handle: { play, pause() {}, paused: true, currentTime: 0 } },
        ],
      });
      const discovery = await registry.discoverComponentOperations(
        "reference.web-html-media-element",
        context,
      );
      if (!discovery.ok || discovery.value.status !== "supported")
        throw new Error("Expected discovery");
      const operation = discovery.value.operations.find(({ name }) => name === "play");
      if (operation === undefined) throw new Error("Expected play");
      const pending = registry.invokeComponentOperation(
        "reference.web-html-media-element",
        { componentId: component.id, operation, expectedRevision: 1 },
        context,
      );
      await vi.advanceTimersByTimeAsync(10);
      const result = await pending;
      expect(result).toMatchObject({
        ok: false,
        error: { code: "ADAPTER_TIMED_OUT", execution: "unknown" },
      });
      gate.resolve();
      await Promise.resolve();
      expect(play).toHaveBeenCalledTimes(1);
      expect(result).toMatchObject({ ok: false, error: { execution: "unknown" } });
      expect(vi.getTimerCount()).toBe(0);
      registry.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("lists registrations without loading them and shares one lazy load", async () => {
    const registry = new AdapterRegistry();
    let loads = 0;
    registry.register(
      stateRegistration("store", async () => {
        loads += 1;
        await Promise.resolve();
        return stateAdapter("store");
      }),
    );

    expect(registry.list()).toEqual([{ id: "store", name: "store", kind: "state" }]);
    expect(loads).toBe(0);

    const [first, second] = await Promise.all([
      registry.getGlobalState("store"),
      registry.getGlobalState("store"),
    ]);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(loads).toBe(1);
  });

  it("isolates loading and detection failures while preserving healthy results", async () => {
    const registry = new AdapterRegistry();
    registry.register(
      stateRegistration("load-failure", () => {
        throw new Error("module unavailable");
      }),
    );
    registry.register(
      stateRegistration("detect-failure", () =>
        stateAdapter("detect-failure", {
          detect: () => {
            throw new Error("broken detection");
          },
        }),
      ),
    );
    registry.register(stateRegistration("healthy"));

    const results = await registry.discover({ kind: "state", context: {} });

    expect(results.map(({ status }) => status)).toEqual(["failed", "failed", "matched"]);
    expect(results[0]).toMatchObject({
      error: { stage: "load", code: "ADAPTER_LOAD_FAILED", message: "module unavailable" },
    });
    expect(results[1]).toMatchObject({
      error: {
        stage: "detect",
        code: "ADAPTER_DETECTION_FAILED",
        message: "broken detection",
      },
    });
  });

  it("isolates adapter execution failures and remains usable", async () => {
    const registry = new AdapterRegistry();
    let calls = 0;
    registry.register(
      stateRegistration("store", () =>
        stateAdapter("store", {
          getGlobalState: () => {
            calls += 1;
            return calls === 1
              ? Promise.reject(new Error("snapshot failed"))
              : { adapter: "store", value: { recovered: true }, capturedAt: 1 };
          },
        }),
      ),
    );

    const failure = await registry.getGlobalState("store");
    const recovery = await registry.getGlobalState("store");

    expect(failure).toMatchObject({
      ok: false,
      error: {
        stage: "execute",
        code: "ADAPTER_EXECUTION_FAILED",
        message: "snapshot failed",
      },
    });
    expect(recovery).toEqual({
      ok: true,
      value: { adapter: "store", value: { recovered: true }, capturedAt: 1 },
    });
  });

  it("rejects non-boolean discovery results from untyped adapters", async () => {
    const registry = new AdapterRegistry();
    registry.register(
      stateRegistration("invalid-detection", () =>
        stateAdapter("invalid-detection", {
          detect: (() => "yes") as unknown as StateAdapter["detect"],
        }),
      ),
    );

    await expect(registry.discover({ kind: "state", context: {} })).resolves.toMatchObject([
      {
        status: "failed",
        error: {
          code: "ADAPTER_DETECTION_FAILED",
          message: "adapter detection must return a boolean",
        },
      },
    ]);
  });

  it("rejects malformed loaded adapters without exposing them", async () => {
    const registry = new AdapterRegistry();
    let loads = 0;
    registry.register(
      stateRegistration("store", () => {
        loads += 1;
        return { ...stateAdapter("other"), name: "store" } as StateAdapter;
      }),
    );

    const first = await registry.getGlobalState("store");
    const second = await registry.getGlobalState("store");

    expect(first).toMatchObject({
      ok: false,
      error: { stage: "load", code: "INVALID_ADAPTER" },
    });
    expect(second).toEqual(first);
    expect(loads).toBe(1);
  });

  it("uses the kind-specific discovery method for component and style adapters", async () => {
    const registry = new AdapterRegistry();
    const componentAdapter: ComponentAdapter = {
      id: "component-library",
      name: "component-library",
      kind: "component",
      match: (context) =>
        context.component.displayName === "Example"
          ? { status: "matched", publicApiId: "component-api" }
          : {
              status: "unsupported",
              diagnostic: {
                code: "COMPONENT_NOT_SUPPORTED",
                message: "component is not supported",
              },
            },
      getOperations: () => [],
      invokeOperation: () => ({ status: "succeeded", value: null }),
    };
    const styleAdapter: StyleAdapter = {
      id: "style-system",
      name: "style-system",
      kind: "style",
      detect: () => false,
      resolveStyleSources: () => [],
    };
    registry.register({ manifest: componentAdapter, load: () => componentAdapter });
    registry.register({ manifest: styleAdapter, load: () => styleAdapter });

    await expect(
      registry.discover({ kind: "component", context: componentContext() }),
    ).resolves.toMatchObject([{ status: "matched" }]);
    await expect(registry.discover({ kind: "style", context: {} })).resolves.toMatchObject([
      { status: "not-matched" },
    ]);
  });

  it("validates registrations and reports lookup mistakes as results", async () => {
    const registry = new AdapterRegistry();
    registry.register(stateRegistration("store"));

    expect(() => registry.register(stateRegistration("store"))).toThrow(
      "adapter id is already registered",
    );
    await expect(registry.getGlobalState("missing")).resolves.toMatchObject({
      ok: false,
      error: { stage: "lookup", code: "ADAPTER_NOT_FOUND" },
    });
    await expect(registry.resolveStyleSources("store", {} as Element)).resolves.toMatchObject({
      ok: false,
      error: { stage: "lookup", code: "ADAPTER_KIND_MISMATCH" },
    });
  });

  it("discovers and invokes a reference adapter through only its official public API", async () => {
    let playing = false;
    let playCalls = 0;
    let pauseCalls = 0;
    const media = {
      get paused() {
        return !playing;
      },
      currentTime: 0,
      play: async () => {
        playCalls += 1;
        playing = true;
      },
      pause: () => {
        pauseCalls += 1;
        playing = false;
      },
    };
    const registry = new AdapterRegistry();
    registry.register(mediaElementAdapterRegistration());
    const context = componentContext({
      publicApis: [
        {
          id: `${component.id}:runtime-ref`,
          kind: "ref",
          handle: media,
        },
      ],
    });

    const discovered = await registry.discoverComponentOperations(
      "reference.web-html-media-element",
      context,
    );
    expect(discovered).toMatchObject({
      ok: true,
      value: {
        adapterId: "reference.web-html-media-element",
        componentId: component.id,
        revision: 1,
      },
    });
    if (!discovered.ok || discovered.value.status === "unsupported")
      throw new Error("expected operations");
    const play = discovered.value.operations.find((candidate) => candidate.name === "play");
    if (!play) throw new Error("expected play operation");

    const result = await registry.invokeComponentOperation(
      "reference.web-html-media-element",
      {
        componentId: component.id,
        operation: play,
        expectedRevision: discovered.value.revision,
      },
      context,
    );
    expect(result).toEqual({ ok: true, value: { status: "succeeded", value: null } });
    expect(playCalls).toBe(1);
    expect(pauseCalls).toBe(0);
  });

  it("returns unsupported diagnostics for absent public APIs and stale lifecycles", async () => {
    const registry = new AdapterRegistry();
    registry.register(mediaElementAdapterRegistration());

    const absent = await registry.discover({
      kind: "component",
      context: componentContext({ publicApis: [] }),
    });
    expect(absent).toMatchObject([
      {
        status: "unsupported",
        diagnostic: {
          code: "PUBLIC_API_UNAVAILABLE",
        },
      },
    ]);

    let playCalls = 0;
    const media = {
      paused: true,
      currentTime: 0,
      play: async () => {
        playCalls += 1;
      },
      pause: () => undefined,
    };
    const context = componentContext({
      publicApis: [{ id: `${component.id}:runtime-ref`, kind: "ref", handle: media }],
    });
    const stale = await registry.invokeComponentOperation(
      "reference.web-html-media-element",
      {
        componentId: component.id,
        operation: {
          id: `${component.id}:adapter:web-html-media-element:play`,
          componentId: component.id,
          name: "play",
          source: "adapter",
          safety: "network-read",
          description: "Start media playback through HTMLMediaElement.play().",
        },
        expectedRevision: 0,
      },
      context,
    );
    expect(stale).toEqual({
      ok: true,
      value: {
        status: "unsupported",
        diagnostic: {
          code: "COMPONENT_CONTEXT_STALE",
          message: "component public API revision is stale",
        },
      },
    });
    expect(playCalls).toBe(0);

    const unmounted = await registry.discoverComponentOperations(
      "reference.web-html-media-element",
      componentContext({
        lifecycle: { revision: 2, state: "unmounted" },
        publicApis: [],
      }),
    );
    expect(unmounted).toEqual({
      ok: true,
      value: {
        status: "unsupported",
        diagnostic: {
          code: "COMPONENT_UNMOUNTED",
          message: "component is no longer mounted",
        },
      },
    });
  });

  it("fails closed when media handles are semantically incompatible or ambiguous", async () => {
    const media = {
      paused: true,
      currentTime: 0,
      play: async () => undefined,
      pause: () => undefined,
    };
    const registry = new AdapterRegistry();
    registry.register(mediaElementAdapterRegistration());

    await expect(
      registry.discoverComponentOperations(
        "reference.web-html-media-element",
        componentContext({
          publicApis: [{ id: "runtime-class", kind: "class-instance", handle: media }],
        }),
      ),
    ).resolves.toMatchObject({
      ok: true,
      value: { status: "unsupported", diagnostic: { code: "PUBLIC_API_INCOMPATIBLE" } },
    });

    await expect(
      registry.discoverComponentOperations(
        "reference.web-html-media-element",
        componentContext({
          publicApis: [
            { id: "runtime-ref-a", kind: "ref", handle: media },
            { id: "runtime-ref-b", kind: "official-api", handle: media },
          ],
        }),
      ),
    ).resolves.toMatchObject({
      ok: true,
      value: { status: "unsupported", diagnostic: { code: "PUBLIC_API_AMBIGUOUS" } },
    });
  });

  it("records a failing matching adapter while a healthy component sibling remains usable", async () => {
    let pauseCalls = 0;
    const media = {
      paused: false,
      currentTime: 0,
      play: async () => undefined,
      pause: () => {
        pauseCalls += 1;
      },
    };
    const broken: ComponentAdapter = {
      id: "broken.component",
      name: "broken.component",
      kind: "component",
      match: (context) => ({ status: "matched", publicApiId: context.publicApis[0]?.id ?? "" }),
      getOperations: () => {
        throw new Error("broken component discovery");
      },
      invokeOperation: () => ({ status: "succeeded", value: null }),
    };
    const registry = new AdapterRegistry();
    registry.register({ manifest: broken, load: () => broken });
    registry.register(mediaElementAdapterRegistration());
    const context = componentContext({
      publicApis: [{ id: `${component.id}:runtime-ref`, kind: "ref", handle: media }],
    });

    const [failed, healthy] = await Promise.all([
      registry.discoverComponentOperations("broken.component", context),
      registry.discoverComponentOperations("reference.web-html-media-element", context),
    ]);
    expect(failed).toMatchObject({
      ok: false,
      error: { code: "ADAPTER_DETECTION_FAILED", message: "broken component discovery" },
    });
    expect(healthy).toMatchObject({ ok: true, value: { status: "supported" } });
    if (!healthy.ok || healthy.value.status !== "supported") {
      throw new Error("expected healthy media operations");
    }
    const pause = healthy.value.operations.find((operation) => operation.name === "pause");
    if (!pause) throw new Error("expected pause operation");
    await expect(
      registry.invokeComponentOperation(
        "reference.web-html-media-element",
        {
          componentId: component.id,
          operation: pause,
          expectedRevision: healthy.value.revision,
        },
        context,
      ),
    ).resolves.toEqual({ ok: true, value: { status: "succeeded", value: null } });
    expect(pauseCalls).toBe(1);
    expect(registry.health("broken.component")).toMatchObject([{ status: "failed", failures: 1 }]);
    expect(registry.health("reference.web-html-media-element")).toMatchObject([
      { status: "healthy", failures: 0 },
    ]);
  });

  it("does not invoke an operation that discovery did not expose", async () => {
    const registry = new AdapterRegistry();
    let calls = 0;
    const adapter: ComponentAdapter = {
      id: "limited-component",
      name: "limited-component",
      kind: "component",
      match: () => ({ status: "matched", publicApiId: "component-api" }),
      getOperations: (context) => [
        {
          id: `${context.component.id}:only`,
          componentId: context.component.id,
          name: "only",
          source: "adapter",
          safety: "read",
        },
      ],
      invokeOperation: () => {
        calls += 1;
        return { status: "succeeded", value: null };
      },
    };
    registry.register({ manifest: adapter, load: () => adapter });
    const result = await registry.invokeComponentOperation(
      "limited-component",
      {
        componentId: component.id,
        operation: {
          id: `${component.id}:hidden`,
          componentId: component.id,
          name: "hidden",
          source: "adapter",
          safety: "read",
        },
        expectedRevision: 1,
      },
      componentContext(),
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        status: "unsupported",
        diagnostic: { code: "OPERATION_UNAVAILABLE" },
      },
    });
    expect(calls).toBe(0);
  });

  it("rejects descriptor drift before adapter invocation", async () => {
    const authorized: ComponentOperation = {
      id: `${component.id}:submit`,
      componentId: component.id,
      name: "submit",
      source: "adapter",
      safety: "read",
      description: "Read the current submission state.",
      parameters: [{ name: "scope", type: "string", required: false }],
      sourceLocation: { file: "Form.tsx", line: 12, column: 4 },
    };
    const changed: ComponentOperation = {
      ...authorized,
      safety: "mutation",
      parameters: [{ name: "payload", type: "object", required: true }],
      sourceLocation: { file: "Form.tsx", line: 30, column: 2 },
    };
    let operationReads = 0;
    let invocations = 0;
    const adapter: ComponentAdapter = {
      id: "descriptor-drift",
      name: "descriptor-drift",
      kind: "component",
      match: () => ({ status: "matched", publicApiId: "component-api" }),
      getOperations: () => [operationReads++ === 0 ? authorized : changed],
      invokeOperation: () => {
        invocations += 1;
        return { status: "succeeded", value: null };
      },
    };
    const registry = new AdapterRegistry();
    registry.register({ manifest: adapter, load: () => adapter });

    const discovered = await registry.discoverComponentOperations(
      "descriptor-drift",
      componentContext(),
    );
    if (!discovered.ok || discovered.value.status !== "supported") {
      throw new Error("expected descriptor discovery");
    }
    const operation = discovered.value.operations[0];
    if (!operation) throw new Error("expected authorized operation");

    await expect(
      registry.invokeComponentOperation(
        "descriptor-drift",
        { componentId: component.id, operation, expectedRevision: 1 },
        componentContext(),
      ),
    ).resolves.toMatchObject({
      ok: true,
      value: { status: "unsupported", diagnostic: { code: "OPERATION_CHANGED" } },
    });
    expect(invocations).toBe(0);
  });

  it("rejects arbitrary JavaScript arguments before adapter code runs", async () => {
    const registry = new AdapterRegistry();
    let calls = 0;
    const adapter: ComponentAdapter = {
      id: "argument-guard",
      name: "argument-guard",
      kind: "component",
      match: () => ({ status: "matched", publicApiId: "component-api" }),
      getOperations: (context) => [
        {
          id: `${context.component.id}:run`,
          componentId: context.component.id,
          name: "run",
          source: "adapter",
          safety: "read",
        },
      ],
      invokeOperation: () => {
        calls += 1;
        return { status: "succeeded", value: null };
      },
    };
    registry.register({ manifest: adapter, load: () => adapter });
    const result = await registry.invokeComponentOperation(
      "argument-guard",
      {
        componentId: component.id,
        operation: {
          id: `${component.id}:run`,
          componentId: component.id,
          name: "run",
          source: "adapter",
          safety: "read",
        },
        expectedRevision: 1,
        args: [(() => undefined) as unknown as never],
      },
      componentContext(),
    );
    expect(result).toMatchObject({
      ok: false,
      error: { code: "ADAPTER_INVALID_CONTEXT", stage: "execute" },
    });
    expect(calls).toBe(0);
  });

  it("maps an aborted request to an isolated result without loading the adapter", async () => {
    const controller = new AbortController();
    controller.abort();
    let loads = 0;
    const adapter: ComponentAdapter = {
      id: "aborted-component",
      name: "aborted-component",
      kind: "component",
      match: () => ({ status: "matched", publicApiId: "component-api" }),
      getOperations: () => [],
      invokeOperation: () => ({ status: "succeeded", value: null }),
    };
    const registry = new AdapterRegistry();
    registry.register({
      manifest: adapter,
      load: () => {
        loads += 1;
        return adapter;
      },
    });
    const result = await registry.discover({
      kind: "component",
      context: componentContext({ signal: controller.signal }),
    });
    expect(result).toMatchObject([
      {
        status: "failed",
        error: { code: "ADAPTER_ABORTED", stage: "detect" },
      },
    ]);
    expect(loads).toBe(0);
  });

  it("makes disposal terminal while a lazy load is pending", async () => {
    const loadStarted = deferred<void>();
    const loaded = deferred<StateAdapter>();
    const registry = new AdapterRegistry();
    registry.register(
      stateRegistration("pending-load", () => {
        loadStarted.resolve();
        return loaded.promise;
      }),
    );

    const result = registry.getGlobalState("pending-load");
    await loadStarted.promise;
    registry.dispose();
    loaded.resolve(stateAdapter("pending-load"));

    await expect(result).resolves.toMatchObject({
      ok: false,
      error: { code: "ADAPTER_DISPOSED" },
    });
    expect(registry.health("pending-load")).toMatchObject([
      { status: "disposed", calls: 0, successes: 0, failures: 0 },
    ]);
  });

  it("prevents pending execution from publishing after disposal", async () => {
    const executionStarted = deferred<void>();
    const releaseExecution = deferred<void>();
    const registry = new AdapterRegistry();
    registry.register(
      stateRegistration("pending-execution", () =>
        stateAdapter("pending-execution", {
          getGlobalState: async () => {
            executionStarted.resolve();
            await releaseExecution.promise;
            return {
              adapter: "pending-execution",
              value: { late: true },
              capturedAt: 1,
            };
          },
        }),
      ),
    );

    const result = registry.getGlobalState("pending-execution");
    await executionStarted.promise;
    registry.dispose();
    releaseExecution.resolve();

    await expect(result).resolves.toMatchObject({
      ok: false,
      error: { code: "ADAPTER_DISPOSED" },
    });
    expect(registry.health("pending-execution")).toMatchObject([
      { status: "disposed", calls: 0, successes: 0, failures: 0 },
    ]);
  });
});
