import {
  AdapterRegistry,
  antdFormAdapterRegistration,
  mediaElementAdapter,
  mediaElementAdapterRegistration,
} from "@dancingai/inspection/adapters";
import { ComponentDebugBus } from "@dancingai/inspection/core";
import type { ReactProviderPortLease } from "@dancingai/inspection/react";
import { VisualCaptureError } from "@dancingai/inspection/visual";
import { describe, expect, it, vi } from "vitest";
import {
  createClientAdapterContextAuthority,
  createClientAdapterContextLifecycle,
} from "../../../src/client/providers/adapter-context-lifecycle.js";
import { createClientRuntimeProviderLifecycle } from "../../../src/client/providers/runtime-provider-lifecycle.js";
import type { ClientRuntimeRpcLifecycle } from "../../../src/client/providers/runtime-rpc-lifecycle.js";

const COMPONENT_ID = "component_checkout";
const RECORD = {
  id: COMPONENT_ID,
  useSiteId: `dus_${"a".repeat(32)}`,
  displayName: "Checkout",
  childrenIds: [],
  flags: {},
  lastSeenAt: 1,
};

describe("Client runtime provider composition", () => {
  it.each(["abort", "freshness", "failure"])(
    "preserves media execution facts through %s and never dispatches a second candidate",
    async (event) => {
      const bus = createBus();
      const registry = new AdapterRegistry();
      const controller = new AbortController();
      let current = true;
      const play = vi.fn(async () => {
        if (event === "abort") controller.abort();
        if (event === "freshness") current = false;
        if (event === "failure") throw new Error("play receipt unavailable");
      });
      const secondInvoke = vi.fn(() => ({ status: "succeeded" as const, value: null }));
      registry.register(mediaElementAdapterRegistration());
      const second = {
        ...mediaElementAdapter,
        id: "second-media",
        invokeOperation: secondInvoke,
        // The fallback becomes discoverable only after the first command was dispatched.
        getOperations: (context: Parameters<typeof mediaElementAdapter.getOperations>[0]) =>
          play.mock.calls.length === 0 ? [] : mediaElementAdapter.getOperations(context),
      };
      registry.register({ manifest: second, load: () => second });
      const lease = {
        association: {},
        hookState: {
          collect: () => ({
            status: "ok",
            value: { componentId: COMPONENT_ID, hooks: [], capturedAt: 1 },
          }),
        },
        operationDiscovery: {
          discover: () => ({ status: "unsupported", reason: "operation-discovery-unavailable" }),
        },
        invocation: { invoke: vi.fn() },
        publicContext: {
          resolve: (context: { component: typeof RECORD; signal: AbortSignal }) => ({
            status: "ok",
            value: {
              component: context.component,
              lifecycle: { revision: 1, state: "mounted" },
              signal: context.signal,
              publicApis: [
                {
                  id: "media",
                  kind: "ref",
                  handle: { play, pause() {}, paused: true, currentTime: 0 },
                },
              ],
            },
          }),
        },
        release: vi.fn(),
      } as unknown as ReactProviderPortLease;
      const lifecycle = createClientRuntimeProviderLifecycle({
        bus,
        adapterRegistry: registry,
        identity: { acquireProviderPorts: () => lease, isProviderContextCurrent: () => current },
        runtimeRpc: fakeRuntimeRpc(),
        visualCollectorFactory: () => inertVisualCollector(),
      });
      expect(lifecycle.activate()).toBeUndefined();
      const discovery = await bus.getComponentOperations(COMPONENT_ID);
      if (discovery.status !== "found") throw new Error("Expected discovery");
      const operation = discovery.operations.find(({ name }) => name === "play");
      if (operation === undefined) throw new Error("Expected play");
      const result = await bus.invokeComponentOperation({
        componentId: COMPONENT_ID,
        operationId: operation.id,
        discoveryRevision: discovery.revision,
        confirmed: true,
        signal: controller.signal,
      });
      expect(play).toHaveBeenCalledTimes(1);
      expect(secondInvoke).not.toHaveBeenCalled();
      if (event === "failure") {
        expect(result.trace.terminal).toMatchObject({
          status: "error",
          code: "provider-failed",
          message: expect.stringContaining("dispatched; execution result is unknown"),
        });
      } else {
        expect(result.trace.terminal).toEqual({ status: "succeeded", value: null });
      }
      expect(bus.getRecentOperationTraces().traces).toHaveLength(1);
      lifecycle.dispose();
      registry.dispose();
    },
  );

  it("preserves a completed React invocation that fences its own publication", async () => {
    const bus = createBus();
    let providerContextGeneration: number | undefined = 1;
    const operation = {
      id: `${COMPONENT_ID}:react:reset`,
      componentId: COMPONENT_ID,
      name: "reset",
      source: "controlled-props" as const,
      safety: "local-state" as const,
    };
    const invoke = vi.fn(async () => {
      providerContextGeneration = undefined;
      return {
        capability: "component-operation-provider" as const,
        status: "ok" as const,
        value: { value: true },
        producerEpoch: 1,
        mountedRevision: 1,
      };
    });
    const lease = {
      association: {},
      hookState: { collect: vi.fn() },
      operationDiscovery: {
        discover: vi.fn(() => ({
          capability: "component-operation-provider",
          status: "ok",
          value: { operations: [operation], diagnostics: [] },
          producerEpoch: 1,
          mountedRevision: 1,
        })),
      },
      invocation: { invoke },
      publicContext: {
        resolve: vi.fn(() => ({
          capability: "component-operation-provider",
          status: "unsupported",
          reason: "public-api-unavailable",
        })),
      },
      release: vi.fn(),
    } as unknown as ReactProviderPortLease;
    const lifecycle = createClientRuntimeProviderLifecycle({
      bus,
      identity: {
        acquireProviderPorts: () => lease,
        isProviderContextCurrent: (generation) => generation === providerContextGeneration,
      },
      runtimeRpc: fakeRuntimeRpc(),
      visualCollectorFactory: () => inertVisualCollector(),
    });

    expect(lifecycle.activate()).toBeUndefined();
    const discovery = await bus.getComponentOperations(COMPONENT_ID);
    if (discovery.status !== "found") throw new Error("Expected operation discovery");

    await expect(
      bus.invokeComponentOperation({
        componentId: COMPONENT_ID,
        operationId: operation.id,
        discoveryRevision: discovery.revision,
        args: [],
      }),
    ).resolves.toMatchObject({
      status: "succeeded",
      trace: { terminal: { status: "succeeded", value: true } },
    });
    expect(invoke).toHaveBeenCalledTimes(1);

    lifecycle.dispose();
  });

  it("preserves a typed React outcome when invocation fences its own publication", async () => {
    const bus = createBus();
    let providerContextGeneration: number | undefined = 1;
    const operation = {
      id: `${COMPONENT_ID}:react:reset`,
      componentId: COMPONENT_ID,
      name: "reset",
      source: "controlled-props" as const,
      safety: "local-state" as const,
    };
    const invoke = vi.fn(async () => {
      providerContextGeneration = undefined;
      return {
        capability: "component-operation-provider" as const,
        status: "stale" as const,
        reason: "mounted-revision-changed" as const,
      };
    });
    const lease = {
      association: {},
      hookState: { collect: vi.fn() },
      operationDiscovery: {
        discover: vi.fn(() => ({
          capability: "component-operation-provider",
          status: "ok",
          value: { operations: [operation], diagnostics: [] },
          producerEpoch: 1,
          mountedRevision: 1,
        })),
      },
      invocation: { invoke },
      publicContext: {
        resolve: vi.fn(() => ({
          capability: "component-operation-provider",
          status: "unsupported",
          reason: "public-api-unavailable",
        })),
      },
      release: vi.fn(),
    } as unknown as ReactProviderPortLease;
    const lifecycle = createClientRuntimeProviderLifecycle({
      bus,
      identity: {
        acquireProviderPorts: () => lease,
        isProviderContextCurrent: (generation) => generation === providerContextGeneration,
      },
      runtimeRpc: fakeRuntimeRpc(),
      visualCollectorFactory: () => inertVisualCollector(),
    });

    expect(lifecycle.activate()).toBeUndefined();
    const discovery = await bus.getComponentOperations(COMPONENT_ID);
    if (discovery.status !== "found") throw new Error("Expected operation discovery");

    await expect(
      bus.invokeComponentOperation({
        componentId: COMPONENT_ID,
        operationId: operation.id,
        discoveryRevision: discovery.revision,
        args: [],
      }),
    ).resolves.toMatchObject({
      status: "rejected",
      trace: {
        terminal: {
          code: "provider-unsupported",
          message: expect.stringContaining("stale/mounted-revision-changed"),
        },
      },
    });
    expect(invoke).toHaveBeenCalledTimes(1);

    lifecycle.dispose();
  });

  it("blocks invocation before Runtime React while publication is fenced", async () => {
    const bus = createBus();
    const discover = vi.fn();
    const invoke = vi.fn();
    const lease = {
      association: {},
      hookState: { collect: vi.fn() },
      operationDiscovery: { discover },
      invocation: { invoke },
      publicContext: { resolve: vi.fn() },
      release: vi.fn(),
    } as unknown as ReactProviderPortLease;
    const lifecycle = createClientRuntimeProviderLifecycle({
      bus,
      identity: {
        acquireProviderPorts: () => lease,
        isProviderContextCurrent: () => false,
      },
      runtimeRpc: fakeRuntimeRpc(),
      visualCollectorFactory: () => inertVisualCollector(),
    });

    expect(lifecycle.activate()).toBeUndefined();
    await expect(
      bus.invokeComponentOperation({
        componentId: COMPONENT_ID,
        operationId: `${COMPONENT_ID}:react:reset`,
        discoveryRevision: "1:0:0",
        args: [],
      }),
    ).resolves.toMatchObject({
      status: "rejected",
      trace: { terminal: { code: "discovery-failed" } },
    });
    expect(discover).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();

    lifecycle.dispose();
  });

  it("fails closed while React capture publication is fenced, then serves the committed replacement", async () => {
    const bus = createBus();
    let providerContextGeneration: number | undefined;
    const discover = vi.fn(() => ({
      capability: "component-operation-provider",
      status: "ok" as const,
      value: {
        operations: [
          {
            id: `${COMPONENT_ID}:react:refresh`,
            componentId: COMPONENT_ID,
            name: "refresh",
            source: "controlled-props" as const,
            safety: "read" as const,
          },
        ],
        diagnostics: [],
      },
      producerEpoch: 1,
      mountedRevision: 1,
    }));
    const resolve = vi.fn(() => ({
      capability: "component-operation-provider",
      status: "unsupported" as const,
      reason: "public-api-unavailable",
    }));
    const lease = {
      association: {},
      hookState: { collect: vi.fn() },
      operationDiscovery: { discover },
      invocation: { invoke: vi.fn() },
      publicContext: { resolve },
      release: vi.fn(),
    } as unknown as ReactProviderPortLease;
    const lifecycle = createClientRuntimeProviderLifecycle({
      bus,
      identity: {
        acquireProviderPorts: () => lease,
        isProviderContextCurrent: (generation) => generation === providerContextGeneration,
      },
      runtimeRpc: fakeRuntimeRpc(),
      visualCollectorFactory: () => inertVisualCollector(),
    });

    expect(lifecycle.activate()).toBeUndefined();
    await expect(bus.getComponentOperations(COMPONENT_ID)).resolves.toMatchObject({
      status: "error",
      error: { code: "discovery-failed" },
      providerErrors: expect.arrayContaining([
        expect.objectContaining({
          providerId: "component-adapters",
          code: "provider-failed",
          message: expect.stringContaining("publication is pending"),
        }),
        expect.objectContaining({
          providerId: "runtime-react",
          code: "provider-failed",
          message: expect.stringContaining("publication is pending"),
        }),
      ]),
    });
    expect(discover).not.toHaveBeenCalled();
    expect(resolve).not.toHaveBeenCalled();

    bus.replaceComponentIndex({ generation: 2, capturedAt: 2, records: [RECORD] });
    providerContextGeneration = 2;
    await expect(bus.getComponentOperations(COMPONENT_ID)).resolves.toMatchObject({
      status: "found",
      operations: [expect.objectContaining({ name: "refresh" })],
    });
    expect(discover).toHaveBeenCalledTimes(1);
    expect(resolve).toHaveBeenCalledTimes(1);

    lifecycle.dispose();
  });

  it("does not commit an operation collection that crosses a capture replacement", async () => {
    const bus = createBus();
    let providerContextGeneration: number | undefined = 1;
    const pending = deferred<readonly []>();
    const registry = new AdapterRegistry();
    registry.register({
      manifest: { id: "delayed.component", name: "Delayed component", kind: "component" },
      load: () => ({
        id: "delayed.component",
        name: "Delayed component",
        kind: "component" as const,
        match: () => ({ status: "matched" as const, publicApiId: "delayed-api" }),
        getOperations: () => pending.promise,
        invokeOperation: () => ({
          status: "unsupported" as const,
          diagnostic: { code: "OPERATION_UNAVAILABLE" as const, message: "not used" },
        }),
      }),
    });
    const discover = vi.fn(() => ({
      capability: "component-operation-provider",
      status: "unsupported" as const,
      reason: "operation-discovery-unavailable",
    }));
    const lease = {
      association: {},
      hookState: { collect: vi.fn() },
      operationDiscovery: { discover },
      invocation: { invoke: vi.fn() },
      publicContext: {
        resolve: vi.fn((context) => ({
          capability: "component-operation-provider",
          status: "ok" as const,
          value: {
            component: context.component,
            lifecycle: { revision: 1, state: "mounted" as const },
            publicApis: [{ id: "delayed-api", kind: "ref" as const, handle: {} }],
            signal: context.signal,
          },
          producerEpoch: 1,
          mountedRevision: 1,
        })),
      },
      release: vi.fn(),
    } as unknown as ReactProviderPortLease;
    const lifecycle = createClientRuntimeProviderLifecycle({
      bus,
      identity: {
        acquireProviderPorts: () => lease,
        isProviderContextCurrent: (generation) => generation === providerContextGeneration,
      },
      runtimeRpc: fakeRuntimeRpc(),
      adapterRegistry: registry,
      visualCollectorFactory: () => inertVisualCollector(),
    });

    expect(lifecycle.activate()).toBeUndefined();
    const collecting = bus.getComponentOperations(COMPONENT_ID);
    await vi.waitFor(() => expect(lease.publicContext.resolve).toHaveBeenCalledTimes(1));

    providerContextGeneration = 2;
    bus.invalidateAllComponentOperations();
    bus.replaceComponentIndex({ generation: 2, capturedAt: 2, records: [RECORD] });
    expect(bus.getComponentIndexStatus().generation).toBe(2);
    pending.resolve([]);

    await expect(collecting).resolves.toMatchObject({
      status: "error",
      error: { code: "collection-invalidated" },
    });
    lifecycle.dispose();
    registry.dispose();
  });

  it("registers providers before capabilities and removes every feature in reverse", async () => {
    const bus = new ComponentDebugBus({ appName: "checkout" });
    bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [RECORD] });
    const operation = {
      id: `${COMPONENT_ID}:react:refresh`,
      componentId: COMPONENT_ID,
      name: "refresh",
      source: "controlled-props" as const,
      safety: "read" as const,
    };
    const media = {
      paused: true,
      currentTime: 0,
      play: vi.fn(async () => undefined),
      pause: vi.fn(),
    };
    const lease = {
      association: {
        resolveComponentFromElement: vi.fn(),
        withComponentDomRoots: vi.fn(),
      },
      hookState: {
        collect: vi.fn((componentId: string) => ({
          capability: "component-hook-state-provider",
          status: "ok",
          value: {
            componentId,
            hooks: [{ index: 0, name: "count", kind: "useState", value: 2 }],
            capturedAt: 2,
          },
          redactions: [],
          producerEpoch: 1,
          mountedRevision: 1,
        })),
      },
      operationDiscovery: {
        discover: vi.fn(() => ({
          capability: "component-operation-provider",
          status: "ok",
          value: { operations: [operation], diagnostics: [] },
          producerEpoch: 1,
          mountedRevision: 1,
        })),
      },
      invocation: {
        invoke: vi.fn(async () => ({
          capability: "component-operation-provider",
          status: "ok",
          value: { value: true },
          producerEpoch: 1,
          mountedRevision: 1,
        })),
      },
      publicContext: {
        resolve: vi.fn((context) => ({
          capability: "component-operation-provider",
          status: "ok",
          value: {
            component: context.component,
            lifecycle: { revision: 3, state: "mounted" },
            publicApis: [
              {
                id: "web-html-media-element",
                kind: "official-api",
                handle: media,
              },
            ],
            signal: context.signal,
          },
          producerEpoch: 1,
          mountedRevision: 1,
        })),
      },
      release: vi.fn(),
    } as unknown as ReactProviderPortLease;
    const releaseStateRpc = vi.fn();
    const releaseOperationsRpc = vi.fn();
    const releaseVisualRpc = vi.fn();
    const runtimeRpc = {
      activateState: vi.fn(() => releaseStateRpc),
      activateOperations: vi.fn(() => releaseOperationsRpc),
      activateVisual: vi.fn(() => releaseVisualRpc),
      bindConnection: vi.fn(),
      unbindConnection: vi.fn(),
      dispose: vi.fn(),
    } satisfies ClientRuntimeRpcLifecycle;
    const registerState = vi.spyOn(bus, "registerStateCollector");
    const registerOperation = vi.spyOn(bus, "registerOperationProvider");
    const registerVisual = vi.spyOn(bus, "registerVisualProvider");
    const collector = {
      captureComponent: vi.fn(async () => ({
        target: { type: "component" as const, componentId: COMPONENT_ID },
        viewport: { width: 1280, height: 720, deviceScaleFactor: 2 },
        componentBox: {
          id: COMPONENT_ID,
          x: 10,
          y: 20,
          width: 100,
          height: 40,
          visible: true,
        },
        computedStyle: { display: "block" },
        styleSources: [
          {
            type: "inline" as const,
            provenance: "evidenced" as const,
            declarations: { display: "block" },
          },
        ],
        capturedAt: 3,
      })),
      getComponentBox: vi.fn(async () => ({
        id: COMPONENT_ID,
        x: 10,
        y: 20,
        width: 100,
        height: 40,
        visible: true,
      })),
      getComponentComputedStyle: vi.fn(async () => ({ display: "block" })),
      getComponentStyleSources: vi.fn(async () => [
        {
          type: "inline" as const,
          provenance: "evidenced" as const,
          declarations: { display: "block" },
        },
      ]),
    };
    const lifecycle = createClientRuntimeProviderLifecycle({
      bus,
      identity: currentIdentity(lease),
      runtimeRpc,
      now: () => 3,
      visualCollectorFactory: vi.fn(() => collector),
    });

    expect(lifecycle.activate()).toBeUndefined();
    expect(lifecycle.activate()).toBeUndefined();
    expect(registerState.mock.invocationCallOrder[0]).toBeLessThan(
      runtimeRpc.activateState.mock.invocationCallOrder[0] ?? 0,
    );
    expect(registerOperation.mock.invocationCallOrder[0]).toBeLessThan(
      runtimeRpc.activateOperations.mock.invocationCallOrder[0] ?? 0,
    );
    expect(registerVisual.mock.invocationCallOrder[0]).toBeLessThan(
      runtimeRpc.activateVisual.mock.invocationCallOrder[0] ?? 0,
    );
    expect(bus.getRuntimeInfo().capabilities).toEqual(["runtime-info", "component-index"]);
    await expect(bus.getComponentState(COMPONENT_ID)).resolves.toMatchObject({
      status: "found",
      snapshot: { hooks: [{ name: "count", value: 2 }] },
    });

    const discovery = await bus.getComponentOperations(COMPONENT_ID);
    expect(discovery).toMatchObject({ status: "found" });
    if (discovery.status !== "found") throw new Error("Expected operation discovery");
    expect(discovery.operations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: operation.id }),
        expect.objectContaining({ name: "pause", source: "adapter" }),
      ]),
    );
    const invocation = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: operation.id,
      discoveryRevision: discovery.revision,
      args: [],
      confirmed: false,
    });
    expect(invocation).toMatchObject({
      status: "succeeded",
      trace: {
        before: { references: [expect.objectContaining({ kind: "visual-snapshot" })] },
        after: { references: [expect.objectContaining({ kind: "visual-snapshot" })] },
      },
    });

    await expect(bus.getComponentBox(COMPONENT_ID)).resolves.toMatchObject({ status: "found" });
    await expect(
      bus.captureComponentVisualContext(COMPONENT_ID, {
        includeComputedStyle: true,
        includeStyleSources: true,
      }),
    ).resolves.toMatchObject({ status: "found", snapshotId: expect.any(String) });
    await expect(bus.getComponentComputedStyle(COMPONENT_ID)).resolves.toMatchObject({
      status: "found",
    });
    await expect(bus.getComponentStyleSources(COMPONENT_ID)).resolves.toMatchObject({
      status: "found",
    });
    expect(bus.listOperationProviders().map(({ id }) => id)).toEqual([
      "component-adapters",
      "runtime-react",
    ]);
    expect(bus.listOperationEvidenceProviders()).toEqual([{ id: "runtime-visual" }]);

    expect(lifecycle.dispose()).toBeUndefined();
    expect(lifecycle.dispose()).toBeUndefined();
    expect(releaseVisualRpc).toHaveBeenCalledTimes(1);
    expect(releaseOperationsRpc).toHaveBeenCalledTimes(1);
    expect(releaseStateRpc).toHaveBeenCalledTimes(1);
    expect(bus.getVisualProvider()).toBeUndefined();
    expect(bus.listOperationProviders()).toEqual([]);
    expect(bus.listOperationEvidenceProviders()).toEqual([]);
    await expect(bus.getComponentState(COMPONENT_ID)).resolves.toMatchObject({
      status: "unavailable",
    });
  });

  it("maps stale React and Visual outcomes without collecting during activation", async () => {
    const bus = createBus();
    const operation = {
      id: `${COMPONENT_ID}:react:refresh`,
      componentId: COMPONENT_ID,
      name: "refresh",
      source: "controlled-props" as const,
      safety: "read" as const,
    };
    const hookCollect = vi.fn(() => ({
      capability: "component-hook-state-provider",
      status: "stale",
      reason: "producer-invalidated",
      detail: "runtime-source-map-index-mismatch",
    }));
    const discover = vi.fn(() => ({
      capability: "component-operation-provider",
      status: "ok",
      value: { operations: [operation], diagnostics: [] },
      producerEpoch: 1,
      mountedRevision: 1,
    }));
    const invoke = vi.fn(async () => ({
      capability: "component-operation-provider",
      status: "stale",
      reason: "mounted-revision-changed",
    }));
    const captureComponent = vi.fn(async () => {
      throw new VisualCaptureError("association-stale", {
        type: "component",
        componentId: COMPONENT_ID,
      });
    });
    const getComponentBox = vi.fn(captureComponent);
    const runtimeRpc = fakeRuntimeRpc();
    const lifecycle = createClientRuntimeProviderLifecycle({
      bus,
      identity: {
        isProviderContextCurrent: () => true,
        acquireProviderPorts: () =>
          ({
            association: {},
            hookState: { collect: hookCollect },
            operationDiscovery: { discover },
            invocation: { invoke },
            publicContext: {
              resolve: vi.fn(() => ({
                capability: "component-operation-provider",
                status: "unsupported",
                reason: "public-api-unavailable",
              })),
            },
            release: vi.fn(),
          }) as unknown as ReactProviderPortLease,
      },
      runtimeRpc,
      visualCollectorFactory: () => ({
        captureComponent,
        getComponentBox,
        getComponentComputedStyle: vi.fn(captureComponent),
        getComponentStyleSources: vi.fn(captureComponent),
      }),
    });

    expect(lifecycle.activate()).toBeUndefined();
    expect(hookCollect).not.toHaveBeenCalled();
    expect(discover).not.toHaveBeenCalled();
    expect(captureComponent).not.toHaveBeenCalled();

    await expect(bus.getComponentState(COMPONENT_ID)).resolves.toMatchObject({
      status: "error",
      error: {
        code: "collector-failed",
        message: expect.stringContaining(
          "stale/producer-invalidated (runtime-source-map-index-mismatch)",
        ),
      },
    });
    const discovery = await bus.getComponentOperations(COMPONENT_ID);
    if (discovery.status !== "found") throw new Error("Expected operation discovery");
    await expect(
      bus.invokeComponentOperation({
        componentId: COMPONENT_ID,
        operationId: operation.id,
        discoveryRevision: discovery.revision,
        args: [],
      }),
    ).resolves.toMatchObject({
      status: "rejected",
      trace: { terminal: { code: "provider-unsupported" } },
    });
    await expect(bus.getComponentBox(COMPONENT_ID)).resolves.toMatchObject({
      status: "unavailable",
      reason: "target-unavailable",
    });
    lifecycle.dispose();
  });

  it("preserves a concrete Runtime React source-map diagnostic at the public state boundary", async () => {
    const bus = createBus();
    const lease = {
      association: {},
      hookState: {
        collect: vi.fn(() => ({
          capability: "component-hook-state-provider",
          status: "unsupported",
          reason: "source-map-incomplete",
          detail: "map-marked-incomplete",
        })),
      },
      operationDiscovery: { discover: vi.fn() },
      invocation: { invoke: vi.fn() },
      publicContext: { resolve: vi.fn() },
      release: vi.fn(),
    } as unknown as ReactProviderPortLease;
    const lifecycle = createClientRuntimeProviderLifecycle({
      bus,
      identity: currentIdentity(lease),
      runtimeRpc: fakeRuntimeRpc(),
      visualCollectorFactory: () => inertVisualCollector(),
    });

    lifecycle.activate();
    await expect(bus.getComponentState(COMPONENT_ID)).resolves.toMatchObject({
      status: "error",
      error: {
        code: "collector-failed",
        message:
          "React Hook state is unavailable: unsupported/source-map-incomplete (map-marked-incomplete)",
      },
    });
    lifecycle.dispose();
  });

  it("rolls back one failed feature while activating independent providers", async () => {
    const bus = createBus();
    const runtimeRpc = fakeRuntimeRpc({
      activateState: vi.fn(() => {
        throw new Error("state handler collision");
      }),
    });
    const lifecycle = createClientRuntimeProviderLifecycle({
      bus,
      identity: {
        isProviderContextCurrent: () => true,
        acquireProviderPorts: () =>
          ({
            association: {},
            hookState: { collect: vi.fn() },
            operationDiscovery: {
              discover: vi.fn(() => ({
                capability: "component-operation-provider",
                status: "ok",
                value: { operations: [], diagnostics: [] },
                producerEpoch: 1,
                mountedRevision: 1,
              })),
            },
            invocation: { invoke: vi.fn() },
            publicContext: {
              resolve: vi.fn(() => ({
                capability: "component-operation-provider",
                status: "unsupported",
                reason: "public-api-unavailable",
              })),
            },
            release: vi.fn(),
          }) as unknown as ReactProviderPortLease,
      },
      runtimeRpc,
      visualCollectorFactory: () => inertVisualCollector(),
    });

    expect(lifecycle.activate()).toEqual(expect.any(Error));
    await expect(bus.getComponentState(COMPONENT_ID)).resolves.toMatchObject({
      status: "unavailable",
      reason: "collector-not-registered",
    });
    expect(bus.listOperationProviders()).toHaveLength(2);
    expect(bus.getVisualProvider()).toBeDefined();
    expect(runtimeRpc.activateOperations).toHaveBeenCalledTimes(1);
    expect(runtimeRpc.activateVisual).toHaveBeenCalledTimes(1);
    lifecycle.dispose();
  });

  it("copies current versions into fresh component contexts without merging global handles", async () => {
    const bus = createBus();
    const registry = new AdapterRegistry();
    registry.register(antdFormAdapterRegistration());
    const form = {
      getFieldsValue: vi.fn(() => ({ email: "dev@example.test" })),
      submit: vi.fn(),
    };
    const globalStore = { getState: () => ({ count: 1 }) };
    const authority = createClientAdapterContextAuthority();
    const registration = authority.register({
      publicApis: [{ id: "global-store", kind: "zustand-store", handle: globalStore }],
      libraryVersions: { antd: "5.2.0" },
    });
    const adapterContext = createClientAdapterContextLifecycle({ source: authority });
    const resolvedContexts: Array<Parameters<AdapterRegistry["discoverComponentOperations"]>[1]> =
      [];
    const discover = registry.discoverComponentOperations.bind(registry);
    const discoverSpy = vi
      .spyOn(registry, "discoverComponentOperations")
      .mockImplementation((adapterId, context) => {
        resolvedContexts.push(context);
        return discover(adapterId, context);
      });
    const forwardedInvocations: Array<Parameters<AdapterRegistry["invokeComponentOperation"]>[1]> =
      [];
    const invoke = registry.invokeComponentOperation.bind(registry);
    vi.spyOn(registry, "invokeComponentOperation").mockImplementation(
      (adapterId, invocation, context) => {
        forwardedInvocations.push(invocation);
        return invoke(adapterId, invocation, context);
      },
    );
    const lease = {
      association: {},
      hookState: {
        collect: vi.fn(() => ({
          capability: "component-hook-state-provider",
          status: "unsupported",
          reason: "hook-state-unavailable",
        })),
      },
      operationDiscovery: {
        discover: vi.fn(() => ({
          capability: "component-operation-provider",
          status: "ok",
          value: { operations: [], diagnostics: [] },
          producerEpoch: 1,
          mountedRevision: 1,
        })),
      },
      invocation: { invoke: vi.fn() },
      publicContext: {
        resolve: vi.fn((context) => ({
          capability: "component-operation-provider",
          status: "ok",
          value: {
            component: context.component,
            lifecycle: { revision: 3, state: "mounted" },
            publicApis: [{ id: "runtime-opaque-form", kind: "ref", handle: form }],
            signal: context.signal,
          },
          producerEpoch: 1,
          mountedRevision: 1,
        })),
      },
      release: vi.fn(),
    } as unknown as ReactProviderPortLease;
    const lifecycle = createClientRuntimeProviderLifecycle({
      bus,
      identity: currentIdentity(lease),
      runtimeRpc: fakeRuntimeRpc(),
      adapterRegistry: registry,
      adapterContext,
      visualCollectorFactory: () => inertVisualCollector(),
    });

    expect(lifecycle.activate()).toBeUndefined();
    const supported = await bus.getComponentOperations(COMPONENT_ID);
    expect(supported).toMatchObject({
      status: "found",
      operations: expect.arrayContaining([
        expect.objectContaining({ name: "getFieldsValue", source: "adapter" }),
      ]),
    });
    expect(resolvedContexts[0]).toMatchObject({
      publicApis: [{ id: "runtime-opaque-form", handle: form }],
      libraryVersions: { antd: "5.2.0" },
    });
    expect(resolvedContexts[0]?.publicApis).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "global-store" })]),
    );
    expect(resolvedContexts[0]?.libraryVersions).not.toBe(
      adapterContext.getSnapshot().libraryVersions,
    );

    registration.update({
      publicApis: [{ id: "global-store", kind: "zustand-store", handle: globalStore }],
      libraryVersions: { antd: "3.0.0" },
    });
    await expect(bus.getComponentOperations(COMPONENT_ID)).resolves.toMatchObject({
      status: "found",
      operations: [],
    });

    registration.update({
      publicApis: [{ id: "global-store", kind: "zustand-store", handle: globalStore }],
      libraryVersions: { antd: "5.3.0" },
    });
    const rediscovered = await bus.getComponentOperations(COMPONENT_ID);
    if (rediscovered.status !== "found") throw new Error("Expected supported AntD operations");
    const read = rediscovered.operations.find((operation) => operation.name === "getFieldsValue");
    if (read === undefined) throw new Error("Expected AntD getFieldsValue operation");
    await expect(
      bus.invokeComponentOperation({
        componentId: COMPONENT_ID,
        operationId: read.id,
        discoveryRevision: rediscovered.revision,
        args: [],
        confirmed: false,
      }),
    ).resolves.toMatchObject({ status: "succeeded" });
    expect(forwardedInvocations.at(-1)).toMatchObject({
      componentId: COMPONENT_ID,
      operation: read,
      expectedRevision: 3,
      args: [],
    });
    expect(forwardedInvocations.at(-1)).not.toHaveProperty("operationId");
    expect(resolvedContexts.at(-1)).toMatchObject({ libraryVersions: { antd: "5.3.0" } });

    const currentContext = resolvedContexts.at(-1);
    if (currentContext === undefined) throw new Error("Expected current component context");
    const rawSupported = await discover("ecosystem.antd-form", currentContext);
    const pending = deferred<typeof rawSupported>();
    const callsBeforePending = discoverSpy.mock.calls.length;
    discoverSpy.mockImplementationOnce(() => pending.promise);
    bus.invalidateAllComponentOperations();
    const late = bus.getComponentOperations(COMPONENT_ID);
    await vi.waitFor(() => {
      expect(discoverSpy.mock.calls.length).toBeGreaterThan(callsBeforePending);
    });
    registration.update({
      publicApis: [{ id: "global-store", kind: "zustand-store", handle: globalStore }],
      libraryVersions: { antd: "5.4.0" },
    });
    pending.resolve(rawSupported);
    await expect(late).resolves.not.toMatchObject({
      operations: expect.arrayContaining([
        expect.objectContaining({ name: "getFieldsValue", source: "adapter" }),
      ]),
    });
    await expect(bus.getComponentOperations(COMPONENT_ID)).resolves.toMatchObject({
      operations: expect.arrayContaining([
        expect.objectContaining({ name: "getFieldsValue", source: "adapter" }),
      ]),
    });
    expect(resolvedContexts.at(-1)).toMatchObject({ libraryVersions: { antd: "5.4.0" } });

    lifecycle.dispose();
    adapterContext.dispose();
    authority.dispose();
    registry.dispose();
  });

  it("isolates one failed component adapter while preserving sibling operations", async () => {
    const bus = createBus();
    const registry = new AdapterRegistry();
    registry.register({
      manifest: {
        id: "broken.component",
        name: "Broken component adapter",
        kind: "component",
      },
      load: () => {
        throw new Error("adapter load failed");
      },
    });
    registry.register(mediaElementAdapterRegistration());
    const media = {
      paused: true,
      currentTime: 0,
      play: vi.fn(async () => undefined),
      pause: vi.fn(),
    };
    const lifecycle = createClientRuntimeProviderLifecycle({
      bus,
      identity: {
        isProviderContextCurrent: () => true,
        acquireProviderPorts: () =>
          ({
            association: {},
            hookState: {
              collect: vi.fn(() => ({
                capability: "component-hook-state-provider",
                status: "unsupported",
                reason: "hook-state-unavailable",
              })),
            },
            operationDiscovery: {
              discover: vi.fn(() => ({
                capability: "component-operation-provider",
                status: "ok",
                value: { operations: [], diagnostics: [] },
                producerEpoch: 1,
                mountedRevision: 1,
              })),
            },
            invocation: { invoke: vi.fn() },
            publicContext: {
              resolve: vi.fn((context) => ({
                capability: "component-operation-provider",
                status: "ok",
                value: {
                  component: context.component,
                  lifecycle: { revision: 1, state: "mounted" },
                  publicApis: [
                    { id: "web-html-media-element", kind: "official-api", handle: media },
                  ],
                  signal: context.signal,
                },
                producerEpoch: 1,
                mountedRevision: 1,
              })),
            },
            release: vi.fn(),
          }) as unknown as ReactProviderPortLease,
      },
      adapterRegistry: registry,
      runtimeRpc: fakeRuntimeRpc(),
      visualCollectorFactory: () => inertVisualCollector(),
    });

    expect(lifecycle.activate()).toBeUndefined();
    await expect(bus.getComponentOperations(COMPONENT_ID)).resolves.toMatchObject({
      status: "found",
      operations: expect.arrayContaining([
        expect.objectContaining({ name: "pause", source: "adapter" }),
      ]),
    });
    expect(registry.health("broken.component")).toMatchObject([{ status: "failed", failures: 1 }]);
    lifecycle.dispose();
    registry.dispose();
  });
});

function createBus(): ComponentDebugBus {
  const bus = new ComponentDebugBus({ appName: "checkout" });
  bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [RECORD] });
  return bus;
}

function currentIdentity(lease: ReactProviderPortLease) {
  return {
    isProviderContextCurrent: () => true,
    acquireProviderPorts: vi.fn(() => lease),
  };
}

function fakeRuntimeRpc(
  overrides: Partial<ClientRuntimeRpcLifecycle> = {},
): ClientRuntimeRpcLifecycle & {
  activateState: ReturnType<typeof vi.fn>;
  activateOperations: ReturnType<typeof vi.fn>;
  activateVisual: ReturnType<typeof vi.fn>;
} {
  return {
    activateState: vi.fn(() => vi.fn()),
    activateOperations: vi.fn(() => vi.fn()),
    activateVisual: vi.fn(() => vi.fn()),
    bindConnection: vi.fn(),
    unbindConnection: vi.fn(),
    dispose: vi.fn(),
    ...overrides,
  } as never;
}

function inertVisualCollector() {
  const box = {
    id: COMPONENT_ID,
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    visible: true,
  };
  return {
    captureComponent: vi.fn(async () => ({
      target: { type: "component" as const, componentId: COMPONENT_ID },
      viewport: { width: 1, height: 1, deviceScaleFactor: 1 },
      componentBox: box,
      capturedAt: 1,
    })),
    getComponentBox: vi.fn(async () => box),
    getComponentComputedStyle: vi.fn(async () => ({})),
    getComponentStyleSources: vi.fn(async () => []),
  };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}
