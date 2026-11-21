import {
  isCaptureVisualContextResult,
  isGetComponentBoxResult,
  isGetComponentOperationsResult,
  isGetComponentStateResult,
  isGetComputedStyleResult,
  isGetRecentOperationTracesResult,
  isGetStyleSourcesResult,
  isInvokeComponentOperationResult,
  RPC_METHODS,
  type RpcResponse,
  rpcFailure,
} from "@dancingai/inspection-contracts/protocol";
import { ComponentDebugBus } from "@dancingai/inspection/core";
import { describe, expect, it, vi } from "vitest";
import { createClientRuntimeRpcLifecycle } from "../../../src/client/providers/runtime-rpc-lifecycle.js";
import { createRuntimeWsWireHarness } from "../connection/runtime-ws-wire-harness.js";

const COMPONENT_ID = "component_checkout";
const RECORD = {
  id: COMPONENT_ID,
  useSiteId: `dus_${"a".repeat(32)}`,
  displayName: "Checkout",
  childrenIds: [],
  flags: {},
  lastSeenAt: 1,
};

describe("Client Phase 4-6 RPC composition", () => {
  it("activates state only after provider composition and rebinds the handler", async () => {
    const bus = createBus();
    bus.registerStateCollector((componentId) => ({
      componentId,
      hooks: [{ index: 0, name: "count", kind: "useState", value: 2 }],
      capturedAt: 2,
    }));
    const first = fakeConnection();
    const second = fakeConnection();
    const lifecycle = createClientRuntimeRpcLifecycle(bus);
    lifecycle.bindConnection(first);
    expect(first.handlers.size).toBe(0);
    expect(bus.getRuntimeInfo().capabilities).not.toContain("hook-state");

    const deactivate = lifecycle.activateState();
    expect(bus.getRuntimeInfo().capabilities).toContain("hook-state");
    const params = { componentId: ` ${COMPONENT_ID} ` };
    const result = await first.handlers.get(RPC_METHODS.getComponentState)?.(params);
    expect(isGetComponentStateResult(result, params)).toBe(true);
    expect(result).toMatchObject({ status: "found", componentId: COMPONENT_ID });

    lifecycle.unbindConnection();
    expect(first.handlers.size).toBe(0);
    lifecycle.bindConnection(second);
    expect(second.handlers.has(RPC_METHODS.getComponentState)).toBe(true);

    deactivate();
    deactivate();
    expect(second.handlers.size).toBe(0);
    expect(bus.getRuntimeInfo().capabilities).not.toContain("hook-state");
    lifecycle.dispose();
  });

  it("releases terminal handlers, capabilities, and lifecycle subscriptions before rebinding", () => {
    const bus = createBus();
    bus.registerStateCollector((componentId) => ({ componentId, hooks: [], capturedAt: 2 }));
    const first = fakeConnection();
    const second = fakeConnection();
    const lifecycle = createClientRuntimeRpcLifecycle(bus);

    lifecycle.bindConnection(first);
    lifecycle.activateState();
    expect(first.handlers.has(RPC_METHODS.getComponentState)).toBe(true);
    expect(bus.getRuntimeInfo().capabilities).toContain("hook-state");

    first.emitLifecycle({ state: "closed" });
    first.emitLifecycle({ state: "disposed" });
    expect(first.handlers.size).toBe(0);
    expect(first.lifecycleUnsubscribes[0]).toHaveBeenCalledTimes(1);
    expect(bus.getRuntimeInfo().capabilities).not.toContain("hook-state");

    lifecycle.bindConnection(second);
    expect(second.handlers.has(RPC_METHODS.getComponentState)).toBe(true);
    expect(bus.getRuntimeInfo().capabilities).toContain("hook-state");

    second.emitLifecycle({ state: "disposed" });
    expect(second.handlers.size).toBe(0);
    expect(second.lifecycleUnsubscribes[0]).toHaveBeenCalledTimes(1);
    expect(bus.getRuntimeInfo().capabilities).not.toContain("hook-state");
    lifecycle.dispose();
  });

  it("releases a synchronously replayed closed binding before accepting a replacement", () => {
    const bus = createBus();
    bus.registerStateCollector((componentId) => ({ componentId, hooks: [], capturedAt: 2 }));
    const closed = fakeConnection({ state: "closed" });
    const replacement = fakeConnection();
    const lifecycle = createClientRuntimeRpcLifecycle(bus);

    lifecycle.activateState();
    lifecycle.bindConnection(closed);

    expect(closed.handlers.size).toBe(0);
    expect(closed.lifecycleUnsubscribes[0]).toHaveBeenCalledTimes(1);
    expect(bus.getRuntimeInfo().capabilities).not.toContain("hook-state");

    lifecycle.bindConnection(replacement);
    expect(replacement.handlers.has(RPC_METHODS.getComponentState)).toBe(true);
    expect(bus.getRuntimeInfo().capabilities).toContain("hook-state");

    lifecycle.dispose();
  });

  it("maps operation discovery, invocation, evidence, and recent traces", async () => {
    const bus = createBus();
    bus.registerOperationProvider({
      id: "react",
      getOperations: ({ component }) => [
        {
          id: `operation:${component.id}:refresh`,
          componentId: component.id,
          name: "refresh",
          source: "controlled-props",
          safety: "local-state",
          parameters: [],
        },
      ],
      invoke: () => ({ status: "succeeded", value: true }),
    });
    const connection = fakeConnection();
    const lifecycle = createClientRuntimeRpcLifecycle(bus);
    lifecycle.bindConnection(connection);
    lifecycle.activateOperations();

    const discoveryParams = { componentId: COMPONENT_ID };
    const discovery = await connection.handlers.get(RPC_METHODS.getComponentOperations)?.(
      discoveryParams,
    );
    expect(isGetComponentOperationsResult(discovery, discoveryParams)).toBe(true);
    expect(discovery).toMatchObject({ status: "found", truncated: false });
    const found = discovery as {
      revision: string;
      operations: Array<{ id: string }>;
    };
    const operationId = found.operations[0]?.id;
    expect(operationId).toBeDefined();

    const invokeParams = {
      componentId: COMPONENT_ID,
      operationId: operationId ?? "missing",
      discoveryRevision: found.revision,
      args: [],
      confirmed: false,
      initiator: "ai" as const,
    };
    const invocation = await connection.handlers.get(RPC_METHODS.invokeComponentOperation)?.(
      invokeParams,
    );
    expect(isInvokeComponentOperationResult(invocation, invokeParams)).toBe(true);
    expect(invocation).toMatchObject({
      status: "succeeded",
      value: true,
      trace: {
        before: { state: { status: "missing" }, visual: { status: "missing" } },
        after: { state: { status: "missing" }, visual: { status: "missing" } },
      },
    });

    const recentParams = { componentId: COMPONENT_ID, limit: 5 };
    const recent = connection.handlers.get(RPC_METHODS.getRecentOperationTraces)?.(recentParams);
    expect(isGetRecentOperationTracesResult(recent, recentParams)).toBe(true);
    expect(recent).toMatchObject({ status: "found", limit: 5, truncated: false });

    lifecycle.dispose();
    expect(bus.getRuntimeInfo().capabilities).not.toContain("component-operations");
  });

  it("projects every explicit Core operation-discovery outcome and rejects unknown output", async () => {
    const bus = createBus();
    const getOperations = vi.spyOn(bus, "getComponentOperations");
    getOperations
      .mockResolvedValueOnce({ status: "not-found", componentId: "component_missing" })
      .mockResolvedValueOnce({
        status: "unavailable",
        componentId: "component_unavailable",
        reason: "provider-not-registered",
      })
      .mockResolvedValueOnce({
        status: "error",
        componentId: "component_error",
        error: { code: "discovery-failed", message: "Operation discovery failed" },
        providerErrors: [
          { providerId: "react", code: "provider-failed", message: "React provider failed" },
        ],
      })
      .mockResolvedValueOnce({
        status: "future-result",
        componentId: "component_unknown",
      } as never);
    const connection = fakeConnection();
    const lifecycle = createClientRuntimeRpcLifecycle(bus);
    lifecycle.bindConnection(connection);
    lifecycle.activateOperations();
    const handler = connection.handlers.get(RPC_METHODS.getComponentOperations);

    await expect(handler?.({ componentId: " component_missing " })).resolves.toEqual({
      status: "not-found",
      componentId: "component_missing",
    });
    await expect(handler?.({ componentId: "component_unavailable" })).resolves.toEqual({
      status: "unavailable",
      componentId: "component_unavailable",
      reason: "provider-not-registered",
    });
    await expect(handler?.({ componentId: "component_error" })).resolves.toEqual({
      status: "error",
      componentId: "component_error",
      error: { code: "discovery-failed", message: "Operation discovery failed" },
      providerErrors: [
        { providerId: "react", code: "provider-failed", message: "React provider failed" },
      ],
    });
    await expect(handler?.({ componentId: "component_unknown" })).rejects.toThrow(
      "Invalid result for get_component_operations",
    );
    expect(getOperations).toHaveBeenNthCalledWith(1, "component_missing");
    lifecycle.dispose();
  });

  it("waits for the committed runtime publication before discovering operations", async () => {
    const bus = createBus();
    const getOperations = vi.spyOn(bus, "getComponentOperations");
    let releaseProvider: (() => void) | undefined;
    let resolveReadiness!: () => void;
    const readiness = new Promise<void>((resolve) => {
      resolveReadiness = resolve;
    });
    void readiness.then(() => {
      releaseProvider = bus.registerOperationProvider({
        id: "react",
        getOperations: ({ component }) => [
          {
            id: `${component.id}:refresh`,
            componentId: component.id,
            name: "refresh",
            source: "controlled-props",
            safety: "read",
            parameters: [],
          },
        ],
        invoke: () => ({ status: "succeeded", value: true }),
      });
    });
    const connection = fakeConnection();
    const lifecycle = createClientRuntimeRpcLifecycle(bus, undefined, readiness);
    lifecycle.bindConnection(connection);
    lifecycle.activateOperations();

    const request = connection.handlers.get(RPC_METHODS.getComponentOperations)?.({
      componentId: COMPONENT_ID,
    });
    expect(getOperations).not.toHaveBeenCalled();
    resolveReadiness();
    const result = await request;

    expect(result).toMatchObject({ status: "found", componentId: COMPONENT_ID });
    expect(getOperations).toHaveBeenCalledTimes(1);
    releaseProvider?.();
    lifecycle.dispose();
  });

  it("waits for current capture once and refuses a withdrawn read without invoking", async () => {
    const bus = createBus(), connection = fakeConnection();
    const read = vi.spyOn(bus, "getComponentOperations");
    let finish!: (ready: boolean) => void;
    const waitForCurrentCapture = vi.fn(() => new Promise<boolean>(resolve => {finish = resolve;}));
    const lifecycle = createClientRuntimeRpcLifecycle(bus, undefined, undefined, {waitForCurrentCapture});
    lifecycle.bindConnection(connection); lifecycle.activateOperations();
    const handler = connection.handlers.get(RPC_METHODS.getComponentOperations)!;
    const abort = new AbortController();
    const pending = handler({componentId: COMPONENT_ID}, {signal: abort.signal});
    await Promise.resolve(); expect(read).not.toHaveBeenCalled();
    finish(true); await pending; expect(read).toHaveBeenCalledTimes(1);
    const withdrawn = handler({componentId: COMPONENT_ID}, {signal: abort.signal});
    await Promise.resolve(); abort.abort(); finish(true);
    await expect(withdrawn).rejects.toThrow(/unavailable/);
    expect(read).toHaveBeenCalledTimes(1); expect(waitForCurrentCapture).toHaveBeenCalledTimes(2);
    lifecycle.dispose();
  });

  it("delivers typed operation-discovery outcomes across Runtime WS", async () => {
    const bus = createBus();
    vi.spyOn(bus, "getComponentOperations")
      .mockResolvedValueOnce({ status: "not-found", componentId: "component_missing" })
      .mockResolvedValueOnce({
        status: "unavailable",
        componentId: "component_unavailable",
        reason: "provider-not-registered",
      })
      .mockResolvedValueOnce({
        status: "error",
        componentId: "component_error",
        error: { code: "collection-invalidated", message: "Component index changed" },
        providerErrors: [
          { providerId: "react", code: "aborted", message: "Collection was aborted" },
        ],
      })
      .mockResolvedValueOnce({
        status: "error",
        componentId: "component_malformed",
        error: { code: "discovery-failed", message: " trailing whitespace " },
        providerErrors: [],
      } as never);
    const wire = createRuntimeWsWireHarness(bus, "session-operations");
    const lifecycle = createClientRuntimeRpcLifecycle(bus);
    lifecycle.activateOperations();
    lifecycle.bindConnection(wire.connection);
    await wire.register();

    for (const [id, componentId] of [
      ["not-found", "component_missing"],
      ["unavailable", "component_unavailable"],
      ["error", "component_error"],
      ["malformed", "component_malformed"],
    ] as const) {
      wire.receive({
        id,
        type: "request",
        method: RPC_METHODS.getComponentOperations,
        params: { componentId },
        sessionId: "session-operations",
      });
    }
    await wire.waitForSent(5);

    expect(wire.read<RpcResponse>(1)).toEqual({
      id: "not-found",
      type: "response",
      ok: true,
      result: { status: "not-found", componentId: "component_missing" },
    });
    expect(wire.read<RpcResponse>(2)).toEqual({
      id: "unavailable",
      type: "response",
      ok: true,
      result: {
        status: "unavailable",
        componentId: "component_unavailable",
        reason: "provider-not-registered",
      },
    });
    expect(wire.read<RpcResponse>(3)).toEqual({
      id: "error",
      type: "response",
      ok: true,
      result: {
        status: "error",
        componentId: "component_error",
        error: { code: "collection-invalidated", message: "Component index changed" },
        providerErrors: [
          { providerId: "react", code: "aborted", message: "Collection was aborted" },
        ],
      },
    });
    expect(wire.read<RpcResponse>(4)).toEqual(
      rpcFailure("malformed", "INTERNAL_ERROR", "Runtime handler failed"),
    );

    lifecycle.dispose();
    wire.connection.dispose();
  });

  it("projects an unconfirmed mutation rejection without executing the provider", async () => {
    let calls = 0;
    const bus = createBus();
    bus.registerOperationProvider({
      id: "react",
      getOperations: ({ component }) => [
        {
          id: `${component.id}:ui:submit`,
          componentId: component.id,
          name: "submit",
          source: "ui",
          safety: "mutation",
        },
      ],
      invoke: () => {
        calls += 1;
        return { status: "succeeded", value: true };
      },
    });
    const connection = fakeConnection();
    const lifecycle = createClientRuntimeRpcLifecycle(bus);
    lifecycle.bindConnection(connection);
    lifecycle.activateOperations();

    const discoveryParams = { componentId: COMPONENT_ID };
    const discovery = await connection.handlers.get(RPC_METHODS.getComponentOperations)?.(
      discoveryParams,
    );
    expect(isGetComponentOperationsResult(discovery, discoveryParams)).toBe(true);
    if (!isGetComponentOperationsResult(discovery, discoveryParams)) {
      throw new Error("invalid discovery");
    }
    const operationId = discovery.operations[0]?.id;
    expect(operationId).toBeDefined();

    const invokeParams = {
      componentId: COMPONENT_ID,
      operationId: operationId ?? "missing",
      discoveryRevision: discovery.revision,
      args: [],
      confirmed: false,
      initiator: "ai" as const,
    };
    const invocation = await connection.handlers.get(RPC_METHODS.invokeComponentOperation)?.(
      invokeParams,
    );

    expect(isInvokeComponentOperationResult(invocation, invokeParams)).toBe(true);
    expect(invocation).toMatchObject({
      status: "rejected",
      rejection: {
        category: "policy",
        code: "confirmation-required",
      },
      policy: {
        outcome: "denied",
        safety: "mutation",
        reason: "confirmation-required",
        confirmed: false,
      },
      trace: {
        terminal: {
          status: "rejected",
          category: "policy",
          code: "confirmation-required",
        },
      },
    });
    if (
      !isInvokeComponentOperationResult(invocation, invokeParams) ||
      invocation.status !== "rejected"
    ) {
      throw new Error("expected rejected invocation");
    }
    expect(Object.hasOwn(invocation.rejection, "status")).toBe(false);
    const recentParams = {
      componentId: COMPONENT_ID,
      limit: 5,
    };
    const recent = connection.handlers.get(RPC_METHODS.getRecentOperationTraces)?.(recentParams);
    expect(isGetRecentOperationTracesResult(recent, recentParams)).toBe(true);
    if (!isGetRecentOperationTracesResult(recent, recentParams)) {
      throw new Error("invalid recent trace result");
    }
    expect(recent.traces).toHaveLength(1);
    expect(recent.traces[0]?.traceId).toBe(invocation.traceId);
    expect(calls).toBe(0);
    lifecycle.dispose();
  });

  it("projects a Core execution error as an exact Protocol error summary", async () => {
    const bus = createBus();
    bus.registerOperationProvider({
      id: "react",
      getOperations: ({ component }) => [
        {
          id: `${component.id}:controlled-props:refresh`,
          componentId: component.id,
          name: "refresh",
          source: "controlled-props",
          safety: "local-state",
        },
      ],
      invoke: () => {
        throw new Error("provider exploded");
      },
    });
    const connection = fakeConnection();
    const lifecycle = createClientRuntimeRpcLifecycle(bus);
    lifecycle.bindConnection(connection);
    lifecycle.activateOperations();

    const discoveryParams = { componentId: COMPONENT_ID };
    const discovery = await connection.handlers.get(RPC_METHODS.getComponentOperations)?.(
      discoveryParams,
    );
    if (!isGetComponentOperationsResult(discovery, discoveryParams)) {
      throw new Error("invalid discovery");
    }
    const invokeParams = {
      componentId: COMPONENT_ID,
      operationId: discovery.operations[0]?.id ?? "missing",
      discoveryRevision: discovery.revision,
      args: [],
      confirmed: false,
      initiator: "ai" as const,
    };
    const invocation = await connection.handlers.get(RPC_METHODS.invokeComponentOperation)?.(
      invokeParams,
    );

    expect(isInvokeComponentOperationResult(invocation, invokeParams)).toBe(true);
    expect(invocation).toMatchObject({
      status: "error",
      error: { code: "provider-failed", message: "provider exploded" },
      trace: {
        terminal: { status: "error", code: "provider-failed", message: "provider exploded" },
      },
    });
    if (
      !isInvokeComponentOperationResult(invocation, invokeParams) ||
      invocation.status !== "error"
    ) {
      throw new Error("expected error invocation");
    }
    expect(Object.hasOwn(invocation.error, "status")).toBe(false);
    lifecycle.dispose();
  });

  it("rejects a malformed foreign Core invocation result", async () => {
    const bus = createBus();
    vi.spyOn(bus, "invokeComponentOperation").mockResolvedValue({
      status: "rejected",
      invocationId: "operation_malformed",
      trace: {
        id: "operation_malformed",
        componentId: COMPONENT_ID,
        operationId: `${COMPONENT_ID}:ui:submit`,
        operationName: "submit",
        providerId: "react",
        discoveryRevision: "1:0:0",
        initiator: "ai",
        args: [],
        policy: {
          outcome: "denied",
          safety: "mutation",
          reason: "confirmation-required",
          confirmed: false,
        },
        terminal: { status: "succeeded", value: true },
        startedAt: 1,
        completedAt: 1,
        durationMs: 0,
      },
    } as never);
    const connection = fakeConnection();
    const lifecycle = createClientRuntimeRpcLifecycle(bus);
    lifecycle.bindConnection(connection);
    lifecycle.activateOperations();
    const params = {
      componentId: COMPONENT_ID,
      operationId: `${COMPONENT_ID}:ui:submit`,
      discoveryRevision: "1:0:0",
      args: [],
      confirmed: false,
      initiator: "ai" as const,
    };

    await expect(
      connection.handlers.get(RPC_METHODS.invokeComponentOperation)?.(params),
    ).rejects.toThrow("Invalid result for invoke_component_operation");
    lifecycle.dispose();
  });

  it("projects all four visual Core values into exact Protocol results", async () => {
    const bus = createBus();
    const box = {
      id: COMPONENT_ID,
      x: 10,
      y: 20,
      width: 100,
      height: 40,
      visible: true,
    };
    const styleSources = [
      {
        type: "inline" as const,
        provenance: "evidenced" as const,
        declarations: { display: "block" },
      },
    ];
    bus.registerVisualProvider({
      id: "browser",
      capabilities: ["box", "context", "computed-style", "style-sources"],
      collect(request) {
        switch (request.kind) {
          case "box":
            return {
              status: "found",
              value: { kind: "box", componentId: COMPONENT_ID, box, capturedAt: 3 },
            };
          case "context":
            return {
              status: "found",
              value: {
                kind: "context",
                componentId: COMPONENT_ID,
                viewport: { width: 1280, height: 720, deviceScaleFactor: 2 },
                componentBox: box,
                computedStyle: { display: "block" },
                styleSources,
                capturedAt: 3,
              },
            };
          case "computed-style":
            return {
              status: "found",
              value: {
                kind: "computed-style",
                componentId: COMPONENT_ID,
                computedStyle: { display: "block" },
                capturedAt: 3,
              },
            };
          case "style-sources":
            return {
              status: "found",
              value: {
                kind: "style-sources",
                componentId: COMPONENT_ID,
                styleSources,
                capturedAt: 3,
              },
            };
        }
      },
    });
    const connection = fakeConnection();
    const ensureFresh = vi.fn();
    const lifecycle = createClientRuntimeRpcLifecycle(bus, { ensureFresh });
    lifecycle.bindConnection(connection);
    lifecycle.activateVisual();

    const boxParams = { componentId: COMPONENT_ID };
    const boxResult = await connection.handlers.get(RPC_METHODS.getComponentBox)?.(boxParams);
    expect(isGetComponentBoxResult(boxResult, boxParams)).toBe(true);

    const contextParams = {
      componentId: COMPONENT_ID,
      includeComputedStyle: true,
      includeStyleSources: true,
    };
    const context = await connection.handlers.get(RPC_METHODS.captureVisualContext)?.(
      contextParams,
    );
    expect(isCaptureVisualContextResult(context, contextParams)).toBe(true);
    expect(context).toMatchObject({ componentId: COMPONENT_ID, snapshotId: expect.any(String) });

    const computedParams = { componentId: COMPONENT_ID, properties: ["display"] };
    const computed = await connection.handlers.get(RPC_METHODS.getComputedStyle)?.(computedParams);
    expect(isGetComputedStyleResult(computed, computedParams)).toBe(true);

    const sourcesParams = { componentId: COMPONENT_ID, properties: ["display"] };
    const sources = await connection.handlers.get(RPC_METHODS.getStyleSources)?.(sourcesParams);
    expect(isGetStyleSourcesResult(sources, sourcesParams)).toBe(true);
    expect(ensureFresh).toHaveBeenCalledTimes(4);
    expect(connection.handlers.size).toBe(4);

    lifecycle.dispose();
    expect(connection.handlers.size).toBe(0);
    expect(bus.getRuntimeInfo().capabilities).not.toContain("visual-context");
  });
});

function createBus(): ComponentDebugBus {
  const bus = new ComponentDebugBus({ appName: "checkout" });
  bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [RECORD] });
  return bus;
}

function fakeConnection(replayed?: { state: "ready" | "closed" | "disposed" }) {
  const handlers = new Map<string, (params: unknown) => unknown>();
  const lifecycleListeners = new Set<
    (observation: { state: "ready" | "closed" | "disposed" }) => void
  >();
  const lifecycleUnsubscribes: Array<ReturnType<typeof vi.fn>> = [];
  return {
    ready: Promise.resolve({ id: "session-1" }),
    sessionId: "session-1",
    handlers,
    lifecycleUnsubscribes,
    emitLifecycle(observation: { state: "ready" | "closed" | "disposed" }) {
      for (const listener of [...lifecycleListeners]) listener(observation);
    },
    subscribeLifecycle: vi.fn(
      (listener: (observation: { state: "ready" | "closed" | "disposed" }) => void) => {
        lifecycleListeners.add(listener);
        const unsubscribe = vi.fn(() => lifecycleListeners.delete(listener));
        lifecycleUnsubscribes.push(unsubscribe);
        if (replayed !== undefined) listener(replayed);
        return unsubscribe;
      },
    ),
    registerHandler: vi.fn((method: string, handler: (params: unknown) => unknown) => {
      handlers.set(method, handler);
      return vi.fn(() => {
        if (handlers.get(method) === handler) handlers.delete(method);
      });
    }),
    sendEvent: vi.fn(),
    dispose: vi.fn(),
  };
}
