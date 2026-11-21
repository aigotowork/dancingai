import type { ComponentIndexRecord, ComponentOperation, SerializedValue } from "@dancingai/inspection-contracts/values";
import { describe, expect, it } from "vitest";
import { ComponentDebugBus } from "../../../../src/runtime/core/index.js";

const COMPONENT_ID = "cmp_counter";
const OTHER_COMPONENT_ID = "cmp_other";
const COMPONENT_SITE_ID = "dus_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const OTHER_SITE_ID = "dus_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

function component(id = COMPONENT_ID, displayName = "Counter"): ComponentIndexRecord {
  return {
    id,
    useSiteId: id === COMPONENT_ID ? COMPONENT_SITE_ID : OTHER_SITE_ID,
    displayName,
    childrenIds: [],
    flags: {},
    lastSeenAt: 1,
  };
}

function operation(
  id: string,
  safety: ComponentOperation["safety"] = "read",
  overrides: Partial<ComponentOperation> = {},
): ComponentOperation {
  return {
    id,
    componentId: COMPONENT_ID,
    name: id,
    source: "controlled-props",
    safety,
    ...overrides,
  };
}

function createBus(
  operations: ConstructorParameters<typeof ComponentDebugBus>[0]["operations"] = {},
) {
  const bus = new ComponentDebugBus({ appName: "test", operations });
  bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [component()] });
  return bus;
}

describe("ComponentOperationService Phase 5", () => {
  it("retains known success and one trace when settle and after evidence fail", async () => {
    const bus = createBus({
      settle: () => {
        throw new Error("settle failed");
      },
    });
    bus.registerOperationProvider({
      id: "provider",
      getOperations: () => [operation("read")],
      invoke: () => ({ status: "succeeded", value: 42 }),
    });
    bus.registerOperationEvidenceProvider({
      id: "evidence",
      collect: ({ phase }) => {
        if (phase === "after") throw new Error("evidence failed");
        return [];
      },
    });
    const discovery = await bus.getComponentOperations(COMPONENT_ID);
    if (discovery.status !== "found") throw new Error("Expected discovery");
    const result = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "read",
      discoveryRevision: discovery.revision,
    });
    expect(result.status).toBe("succeeded");
    expect(result.trace.terminal).toEqual({ status: "succeeded", value: 42 });
    expect(result.trace.after?.errors).toEqual(
      expect.arrayContaining([
        {
          providerId: "runtime-core:settle",
          phase: "after",
          code: "provider-failed",
          message: "settle failed",
        },
        {
          providerId: "evidence",
          phase: "after",
          code: "provider-failed",
          message: "evidence failed",
        },
      ]),
    );
    expect(bus.getRecentOperationTraces().traces).toHaveLength(1);
  });

  it("bounds settle diagnostics with a full evidence failure set and colliding provider ID", async () => {
    const bus = createBus({
      settle: () => {
        throw new Error("settle failed");
      },
    });
    bus.registerOperationProvider({
      id: "provider",
      getOperations: () => [operation("read")],
      invoke: () => ({ status: "succeeded", value: null }),
    });
    for (let index = 0; index < 16; index += 1) {
      bus.registerOperationEvidenceProvider({
        id: index === 0 ? "runtime-core:settle" : `evidence:${index}`,
        collect: () => {
          throw new Error("evidence failed");
        },
      });
    }
    const discovery = await bus.getComponentOperations(COMPONENT_ID);
    if (discovery.status !== "found") throw new Error("Expected discovery");
    const result = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "read",
      discoveryRevision: discovery.revision,
    });
    expect(result.status).toBe("succeeded");
    expect(result.trace.after?.errors).toHaveLength(16);
    expect(result.trace.after?.errors[0]).toMatchObject({
      providerId: "runtime-core:settle:1",
      message: expect.stringContaining("1 additional evidence failure(s) omitted"),
    });
    expect(new Set(result.trace.after?.errors.map(({ providerId }) => providerId)).size).toBe(16);
  });

  it("validates explicit errors and hostile invocation results received from JavaScript", async () => {
    const bus = createBus();
    let hostile = false;
    let getterCalls = 0;
    bus.registerOperationProvider({
      id: "provider",
      getOperations: () => [operation("read")],
      invoke: () => {
        if (!hostile)
          return {
            status: "error",
            code: "execution-unknown",
            message: "Dispatched; execution result unknown",
          };
        return Object.defineProperty({}, "status", {
          get: () => {
            getterCalls += 1;
            return "succeeded";
          },
        }) as never;
      },
    });
    for (const malformed of [false, true]) {
      hostile = malformed;
      const discovery = await bus.getComponentOperations(COMPONENT_ID);
      if (discovery.status !== "found") throw new Error("Expected discovery");
      const result = await bus.invokeComponentOperation({
        componentId: COMPONENT_ID,
        operationId: "read",
        discoveryRevision: discovery.revision,
      });
      expect(result.trace.terminal).toMatchObject({
        status: "error",
        code: malformed ? "invalid-provider-result" : "provider-failed",
      });
    }
    expect(getterCalls).toBe(0);
  });

  it("discovers lazily, orders providers deterministically, deduplicates, and isolates invalid providers", async () => {
    const calls: string[] = [];
    const bus = createBus();
    bus.registerOperationProvider({
      id: "z-low",
      priority: 1,
      getOperations: () => {
        calls.push("z-low:get");
        return [
          operation("shared", "read", { name: "Shared" }),
          operation("low-only", "read", { name: "Low only" }),
        ];
      },
      invoke: () => ({ status: "succeeded", value: null }),
    });
    bus.registerOperationProvider({
      id: "a-high",
      priority: 2,
      getOperations: () => {
        calls.push("a-high:get");
        return [operation("shared", "mutation", { name: "Shared" }), operation("high-only")];
      },
      invoke: () => ({ status: "succeeded", value: null }),
    });
    bus.registerOperationProvider({
      id: "broken",
      priority: 0,
      // @ts-expect-error Deliberately invalid JavaScript provider output exercises runtime validation.
      getOperations: () => {
        calls.push("broken:get");
        return [{ invalid: true }];
      },
      invoke: () => ({ status: "succeeded", value: null }),
    });

    expect(calls).toEqual([]);
    expect(bus.listOperationProviders()).toEqual([
      { id: "a-high", priority: 2, tags: [] },
      { id: "z-low", priority: 1, tags: [] },
      { id: "broken", priority: 0, tags: [] },
    ]);

    const first = await bus.getComponentOperations(COMPONENT_ID);
    expect(first).toMatchObject({ status: "found", cacheStatus: "miss" });
    if (first.status !== "found") throw new Error("Expected operations");
    expect(first.operations.map(({ id }) => id)).toEqual(["shared", "high-only", "low-only"]);
    expect(first.operations.find(({ id }) => id === "shared")?.safety).toBe("mutation");
    expect(first.providerErrors).toMatchObject([{ providerId: "broken", code: "invalid-result" }]);
    expect(calls).toEqual(["a-high:get", "z-low:get", "broken:get"]);

    const cached = await bus.getComponentOperations(COMPONENT_ID);
    expect(cached).toMatchObject({ status: "found", cacheStatus: "hit" });
    expect(calls).toHaveLength(3);
  });

  it("returns explicit unavailable and discovery-failed outcomes", async () => {
    const bus = createBus();
    expect(await bus.getComponentOperations(COMPONENT_ID)).toEqual({
      status: "unavailable",
      componentId: COMPONENT_ID,
      reason: "provider-not-registered",
    });

    bus.registerOperationProvider({
      id: "throws",
      getOperations: () => {
        throw new Error("provider offline");
      },
      invoke: () => ({ status: "succeeded", value: null }),
    });
    expect(await bus.getComponentOperations(COMPONENT_ID)).toMatchObject({
      status: "error",
      error: { code: "discovery-failed", message: "Every operation provider failed discovery" },
      providerErrors: [{ providerId: "throws", code: "provider-failed" }],
    });
  });

  it("invalidates cached discovery on component, tag, provider, and registry changes", async () => {
    let now = 100;
    let calls = 0;
    const bus = createBus({ ttlMs: 10, clock: () => now });
    bus.registerOperationProvider({
      id: "provider",
      tags: ["store:cart"],
      getOperations: () => {
        calls += 1;
        return [operation(`read-${calls}`)];
      },
      invoke: () => ({ status: "succeeded", value: null }),
    });

    expect(await bus.getComponentOperations(COMPONENT_ID)).toMatchObject({ cacheStatus: "miss" });
    now += 5;
    expect(await bus.getComponentOperations(COMPONENT_ID)).toMatchObject({ cacheStatus: "hit" });
    expect(bus.notifyComponentOperationsChanged(COMPONENT_ID)).toBe(1);
    expect(await bus.getComponentOperations(COMPONENT_ID)).toMatchObject({ cacheStatus: "miss" });
    expect(bus.invalidateOperationCacheTag("store:cart")).toBe(1);
    expect(await bus.getComponentOperations(COMPONENT_ID)).toMatchObject({ cacheStatus: "miss" });
    bus.replaceComponentIndex({ generation: 2, capturedAt: 2, records: [component()] });
    expect(await bus.getComponentOperations(COMPONENT_ID)).toMatchObject({ cacheStatus: "miss" });
    now += 11;
    expect(await bus.getComponentOperations(COMPONENT_ID)).toMatchObject({ cacheStatus: "miss" });
    expect(calls).toBe(5);
  });

  it("rejects stale revisions and unmounted components before invoking a provider", async () => {
    let invokes = 0;
    const bus = createBus();
    bus.registerOperationProvider({
      id: "provider",
      getOperations: () => [operation("refresh")],
      invoke: () => {
        invokes += 1;
        return { status: "succeeded", value: "ran" };
      },
    });
    const discovered = await bus.getComponentOperations(COMPONENT_ID);
    if (discovered.status !== "found") throw new Error("Expected discovery");

    bus.notifyComponentOperationsChanged(COMPONENT_ID);
    const stale = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "refresh",
      discoveryRevision: discovered.revision,
    });
    expect(stale.trace.terminal).toMatchObject({ status: "rejected", code: "stale-discovery" });
    expect(invokes).toBe(0);

    bus.replaceComponentIndex({ generation: 2, capturedAt: 2, records: [] });
    const unmounted = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "refresh",
      discoveryRevision: discovered.revision,
    });
    expect(unmounted.trace.terminal).toMatchObject({
      status: "rejected",
      code: "component-not-found",
    });
    expect(invokes).toBe(0);
  });

  it("maps discovery invalidation to stale-discovery instead of provider failure", async () => {
    let release: (() => void) | undefined;
    let discoveryCalls = 0;
    let invokes = 0;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const bus = createBus();
    bus.registerOperationProvider({
      id: "provider",
      getOperations: async () => {
        discoveryCalls += 1;
        if (discoveryCalls === 2) await gate;
        return [operation("read")];
      },
      invoke: () => {
        invokes += 1;
        return { status: "succeeded", value: null };
      },
    });
    const discovered = await bus.getComponentOperations(COMPONENT_ID);
    if (discovered.status !== "found") throw new Error("Expected discovery");

    bus.notifyComponentOperationsChanged(COMPONENT_ID);
    const pending = bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "read",
      discoveryRevision: discovered.revision,
    });
    bus.notifyComponentOperationsChanged(COMPONENT_ID);
    release?.();

    const result = await pending;
    expect(result.trace.policy.reason).toBe("stale-discovery");
    expect(result.trace.terminal).toMatchObject({ status: "rejected", code: "stale-discovery" });
    expect(invokes).toBe(0);
  });

  it("maps abort before discovery to one terminal aborted trace without provider work", async () => {
    let discoveries = 0;
    const controller = new AbortController();
    controller.abort();
    const bus = createBus();
    bus.registerOperationProvider({
      id: "provider",
      getOperations: () => {
        discoveries += 1;
        return [operation("read")];
      },
      invoke: () => ({ status: "succeeded", value: null }),
    });

    const result = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "read",
      discoveryRevision: "1:0:0",
      signal: controller.signal,
    });
    expect(result.trace.terminal).toEqual({
      status: "rejected",
      code: "aborted",
      message: "Operation invocation was aborted before discovery",
    });
    expect(result.trace.policy.reason).toBe("aborted");
    expect(discoveries).toBe(0);
    expect(bus.getOperationTrace(result.invocationId)).toMatchObject({ status: "found" });
  });

  it("enforces policy, captures before/after evidence, and settles successful operations", async () => {
    const invocations: SerializedValue[][] = [];
    const evidenceCalls: string[] = [];
    let stateCalls = 0;
    let now = 10;
    const bus = createBus({
      clock: () => now++,
      settle: ({ componentId }) => {
        expect(componentId).toBe(COMPONENT_ID);
      },
    });
    bus.registerStateCollector({
      id: "state",
      collect: () => ({
        componentId: COMPONENT_ID,
        hooks: [{ index: 0, value: { count: ++stateCalls } }],
        capturedAt: stateCalls,
      }),
    });
    bus.registerOperationEvidenceProvider({
      id: "visual",
      collect: ({ phase }) => {
        evidenceCalls.push(phase);
        return { kind: "visual-snapshot", id: `shot-${phase}`, capturedAt: 20 };
      },
    });
    bus.registerOperationProvider({
      id: "provider",
      getOperations: () => [
        operation("local", "local-state", {
          parameters: [{ name: "count", type: "number", required: true }],
        }),
        operation("mutate", "mutation"),
        operation("danger", "dangerous"),
      ],
      invoke: ({ args }) => {
        invocations.push([...args]);
        return { status: "succeeded", value: { ok: true } };
      },
    });
    const discovered = await bus.getComponentOperations(COMPONENT_ID);
    if (discovered.status !== "found") throw new Error("Expected discovery");

    const invalidArgs = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "local",
      discoveryRevision: discovered.revision,
    });
    expect(invalidArgs.trace.terminal).toMatchObject({
      status: "rejected",
      code: "invalid-arguments",
    });
    expect(invocations).toEqual([]);
    expect(evidenceCalls).toEqual([]);

    const local = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "local",
      discoveryRevision: discovered.revision,
      args: [3],
    });
    expect(local.status).toBe("succeeded");
    expect(local.trace.policy).toMatchObject({ outcome: "allowed", safety: "local-state" });
    expect(local.trace.before?.state.status).toBe("captured");
    expect(local.trace.after?.state.status).toBe("captured");
    expect(local.trace.before?.references).toEqual([
      { kind: "visual-snapshot", id: "shot-before", capturedAt: 20 },
    ]);
    expect(local.trace.after?.references).toEqual([
      { kind: "visual-snapshot", id: "shot-after", capturedAt: 20 },
    ]);
    expect(invocations).toEqual([[3]]);
    expect(evidenceCalls).toEqual(["before", "after"]);

    const afterLocal = await bus.getComponentOperations(COMPONENT_ID);
    if (afterLocal.status !== "found") throw new Error("Expected refreshed discovery");

    const mutation = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "mutate",
      discoveryRevision: afterLocal.revision,
    });
    expect(mutation.trace.terminal).toMatchObject({
      status: "rejected",
      code: "confirmation-required",
    });
    expect(invocations).toHaveLength(1);

    const confirmed = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "mutate",
      discoveryRevision: afterLocal.revision,
      confirmed: true,
    });
    expect(confirmed.status).toBe("succeeded");
    expect(confirmed.trace.policy).toMatchObject({ outcome: "allowed", reason: "confirmed" });

    const afterMutation = await bus.getComponentOperations(COMPONENT_ID);
    if (afterMutation.status !== "found") throw new Error("Expected refreshed discovery");

    const dangerous = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "danger",
      discoveryRevision: afterMutation.revision,
      confirmed: true,
    });
    expect(dangerous.trace.terminal).toMatchObject({
      status: "rejected",
      code: "dangerous-denied",
    });
    expect(invocations).toHaveLength(2);
  });

  it("isolates nested provider argument mutation from immutable terminal traces", async () => {
    const bus = createBus();
    bus.registerOperationProvider({
      id: "provider",
      getOperations: () => [
        operation("mutate-nested", "read", {
          parameters: [{ name: "input", type: "object", required: true }],
        }),
        operation("expand-budget", "read", {
          parameters: [{ name: "input", type: "object", required: true }],
        }),
      ],
      invoke: ({ operation: current, args }) => {
        if (current.id === "mutate-nested") {
          const input = args[0] as { nested: { value: number } };
          input.nested.value = 2;
          return { status: "succeeded", value: null };
        }
        const input = args[0] as { items: SerializedValue[] };
        for (let index = 0; index < 51; index += 1) input.items.push(index);
        return { status: "succeeded", value: null };
      },
    });
    const discovered = await bus.getComponentOperations(COMPONENT_ID);
    if (discovered.status !== "found") throw new Error("Expected discovery");

    const nestedInput = { nested: { value: 1 } };
    const nested = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "mutate-nested",
      discoveryRevision: discovered.revision,
      args: [nestedInput],
    });
    expect(nested.status).toBe("succeeded");
    expect(nestedInput).toEqual({ nested: { value: 1 } });
    expect(nested.trace.args).toEqual([{ nested: { value: 1 } }]);
    expect(bus.getOperationTrace(nested.invocationId)).toMatchObject({
      status: "found",
      trace: { args: [{ nested: { value: 1 } }] },
    });

    const refreshed = await bus.getComponentOperations(COMPONENT_ID);
    if (refreshed.status !== "found") throw new Error("Expected refreshed discovery");
    const expandedInput = { items: [] as SerializedValue[] };
    const expanded = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "expand-budget",
      discoveryRevision: refreshed.revision,
      args: [expandedInput],
    });
    expect(expanded.status).toBe("succeeded");
    expect(expandedInput).toEqual({ items: [] });
    expect(expanded.trace.args).toEqual([{ items: [] }]);
    expect(bus.getOperationTrace(expanded.invocationId)).toMatchObject({
      status: "found",
      trace: {
        args: [{ items: [] }],
        terminal: { status: "succeeded" },
      },
    });
    expect(bus.getRecentOperationTraces().traces).toHaveLength(2);
  });

  it("commits evidence provider deduplication only after accepting the full contribution", async () => {
    const bus = createBus();
    const referenceA = { kind: "visual-snapshot" as const, id: "snapshot-a", capturedAt: 1 };
    const referenceB = { kind: "visual-snapshot" as const, id: "snapshot-b", capturedAt: 2 };
    bus.registerOperationEvidenceProvider({ id: "a-base", collect: () => [referenceA] });
    bus.registerOperationEvidenceProvider({
      id: "b-bad",
      collect: () => [referenceB, referenceA],
    });
    bus.registerOperationEvidenceProvider({ id: "c-good", collect: () => [referenceB] });
    bus.registerOperationProvider({
      id: "provider",
      getOperations: () => [operation("read")],
      invoke: () => ({ status: "succeeded", value: null }),
    });
    const discovered = await bus.getComponentOperations(COMPONENT_ID);
    if (discovered.status !== "found") throw new Error("Expected discovery");

    const result = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "read",
      discoveryRevision: discovered.revision,
    });
    expect(result.status).toBe("succeeded");
    expect(result.trace.before?.references).toEqual([referenceA, referenceB]);
    expect(result.trace.after?.references).toEqual([referenceA, referenceB]);
    expect(result.trace.before?.errors).toMatchObject([
      { providerId: "b-bad", phase: "before", code: "invalid-result" },
    ]);
    expect(result.trace.after?.errors).toMatchObject([
      { providerId: "b-bad", phase: "after", code: "invalid-result" },
    ]);
  });

  it("records unsupported and thrown provider outcomes exactly once", async () => {
    const bus = createBus();
    bus.registerOperationProvider({
      id: "provider",
      getOperations: () => [operation("unsupported"), operation("throws")],
      invoke: ({ operation: current }) => {
        if (current.id === "unsupported") {
          return { status: "unsupported", code: "not-mounted", message: "No public handle" };
        }
        throw new Error("invoke failed");
      },
    });
    const discovered = await bus.getComponentOperations(COMPONENT_ID);
    if (discovered.status !== "found") throw new Error("Expected discovery");

    const unsupported = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "unsupported",
      discoveryRevision: discovered.revision,
    });
    const refreshed = await bus.getComponentOperations(COMPONENT_ID);
    if (refreshed.status !== "found") throw new Error("Expected refreshed discovery");
    const thrown = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "throws",
      discoveryRevision: refreshed.revision,
    });
    expect(unsupported.trace.terminal).toMatchObject({
      status: "rejected",
      code: "provider-unsupported",
    });
    expect(thrown.trace.terminal).toMatchObject({ status: "error", code: "provider-failed" });
    expect(bus.getRecentOperationTraces()).toMatchObject({
      traces: [
        { id: thrown.invocationId, terminal: { status: "error" } },
        { id: unsupported.invocationId, terminal: { status: "rejected" } },
      ],
      truncated: false,
    });
  });

  it("returns immutable filtered recent traces with explicit truncation and evicts oldest entries", async () => {
    let sequence = 0;
    const bus = new ComponentDebugBus({
      appName: "test",
      operations: { traceLimit: 2, clock: () => ++sequence },
    });
    bus.replaceComponentIndex({
      generation: 1,
      capturedAt: 1,
      records: [component(), component(OTHER_COMPONENT_ID, "Other")],
    });
    bus.registerOperationProvider({
      id: "provider",
      getOperations: () => [operation("read")],
      invoke: () => ({ status: "succeeded", value: { nested: { ok: true } } }),
    });
    const discovered = await bus.getComponentOperations(COMPONENT_ID);
    if (discovered.status !== "found") throw new Error("Expected discovery");
    const first = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "read",
      discoveryRevision: discovered.revision,
    });
    const secondDiscovery = await bus.getComponentOperations(COMPONENT_ID);
    if (secondDiscovery.status !== "found") throw new Error("Expected refreshed discovery");
    const second = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "read",
      discoveryRevision: secondDiscovery.revision,
    });
    const recent = bus.getRecentOperationTraces({ limit: 1 });
    expect(recent.traces).toHaveLength(1);
    expect(recent.truncated).toBe(true);
    expect(recent.traces[0]?.id).toBe(second.invocationId);

    const mutable = recent.traces[0] as unknown as {
      args: SerializedValue[];
      terminal: { value: SerializedValue };
    };
    mutable.args.push("tampered");
    mutable.terminal.value = null;
    const stored = bus.getOperationTrace(second.invocationId);
    expect(stored).toMatchObject({
      status: "found",
      trace: { args: [], terminal: { value: { nested: { ok: true } } } },
    });
    expect(bus.getOperationTrace(first.invocationId)).toMatchObject({ status: "found" });

    const thirdDiscovery = await bus.getComponentOperations(COMPONENT_ID);
    if (thirdDiscovery.status !== "found") throw new Error("Expected refreshed discovery");
    const third = await bus.invokeComponentOperation({
      componentId: COMPONENT_ID,
      operationId: "read",
      discoveryRevision: thirdDiscovery.revision,
    });
    expect(bus.getOperationTrace(first.invocationId)).toEqual({
      status: "not-found",
      traceId: first.invocationId,
    });
    expect(bus.getRecentOperationTraces({ componentId: OTHER_COMPONENT_ID })).toEqual({
      traces: [],
      truncated: false,
    });
    expect(third.trace.id).toBe(third.invocationId);
  });
});
