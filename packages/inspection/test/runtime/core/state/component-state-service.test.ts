import type { ComponentIndexRecord, ComponentStateSnapshot } from "@dancingai/inspection-contracts/values";
import { describe, expect, it, vi } from "vitest";
import { ComponentRegistry } from "../../../../src/runtime/core/component/component-registry.js";
import { ComponentDebugBus } from "../../../../src/runtime/core/index.js";
import { ComponentStateService } from "../../../../src/runtime/core/state/component-state-service.js";

const SITE_ID = "dus_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

function component(displayName = "Page"): ComponentIndexRecord {
  return {
    id: "page",
    useSiteId: SITE_ID,
    displayName,
    childrenIds: [],
    flags: { hasState: true },
    lastSeenAt: 1,
  };
}

function snapshot(value: unknown, capturedAt = 100): ComponentStateSnapshot {
  return {
    componentId: "page",
    hooks: [{ index: 0, name: "value", kind: "useState", value: value as never }],
    capturedAt,
  };
}

function createBus(
  options: { ttlMs?: number; timeoutMs?: number; clock?: () => number } = {},
): ComponentDebugBus {
  const bus = new ComponentDebugBus({ appName: "state-test", state: options });
  bus.replaceComponentIndex({ generation: 1, capturedAt: 10, records: [component()] });
  return bus;
}

describe("ComponentStateService", () => {
  it.each(["render", "component", "tag", "all", "index", "collector", "adapter", "dispose"])(
    "ends a never-settling collection on %s and removes its abort listener/timer",
    async (event) => {
      vi.useFakeTimers();
      try {
        const bus = createBus();
        let signal: AbortSignal | undefined;
        bus.registerStateCollector((_id, context) => {
          signal = context.signal;
          return new Promise<never>(() => {});
        });
        const pending = bus.getComponentState("page");
        expect(signal?.aborted).toBe(false);
        if (event === "render") bus.notifyComponentRendered("page");
        if (event === "component") bus.invalidateComponentState("page");
        if (event === "tag") bus.invalidateStateCacheTag("state");
        if (event === "all") bus.invalidateAllComponentState();
        if (event === "index")
          bus.replaceComponentIndex({ generation: 2, capturedAt: 20, records: [component()] });
        if (event === "collector") bus.registerStateCollector(() => snapshot(2));
        if (event === "adapter")
          bus.registerStateAdapterSlot({
            id: "store",
            collect: () => ({ adapter: "store", value: null, capturedAt: 1 }),
          });
        if (event === "dispose") {
          bus.dispose();
          bus.dispose();
        }
        expect(signal?.aborted).toBe(true);
        await expect(pending).resolves.toMatchObject({
          status: "error",
          error: { code: "collection-invalidated" },
        });
        expect(vi.getTimerCount()).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it("times out ignored abort, rejects late cache writes, and releases listeners on success", async () => {
    vi.useFakeTimers();
    try {
      const bus = createBus({ timeoutMs: 10 });
      let complete: (value: ComponentStateSnapshot) => void = () => {};
      let signal: AbortSignal | undefined;
      let removeListener: ReturnType<typeof vi.spyOn> | undefined;
      let calls = 0;
      bus.registerStateCollector((_id, context) => {
        calls += 1;
        signal = context.signal;
        removeListener = vi.spyOn(context.signal, "removeEventListener");
        return calls === 1
          ? new Promise<ComponentStateSnapshot>((resolve) => {
              complete = resolve;
            })
          : snapshot("fresh");
      });
      const pending = bus.getComponentState("page");
      await vi.advanceTimersByTimeAsync(10);
      await expect(pending).resolves.toMatchObject({
        error: { code: "collector-failed", providerReason: "collection-timeout" },
      });
      expect(signal?.aborted).toBe(true);
      complete(snapshot("late"));
      await Promise.resolve();
      await expect(bus.getComponentState("page")).resolves.toMatchObject({
        cacheStatus: "miss",
        snapshot: { hooks: [{ value: "fresh" }] },
      });
      expect(removeListener).toHaveBeenCalledWith("abort", expect.any(Function));
      await expect(bus.getComponentState("page")).resolves.toMatchObject({
        cacheStatus: "hit",
        snapshot: { hooks: [{ value: "fresh" }] },
      });
      expect(calls).toBe(2);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("bounds a stuck adapter and never starts the next slot after invalidation", async () => {
    const bus = createBus();
    let enteredResolve: () => void = () => {};
    const entered = new Promise<void>((resolve) => {
      enteredResolve = resolve;
    });
    let signal: AbortSignal | undefined;
    const next = vi.fn(() => ({ adapter: "z-next", value: null, capturedAt: 1 }));
    bus.registerStateCollector(() => snapshot(null));
    bus.registerStateAdapterSlot({
      id: "a-stuck",
      collect: (_id, context) => {
        signal = context.signal;
        enteredResolve();
        return new Promise<never>(() => {});
      },
    });
    bus.registerStateAdapterSlot({ id: "z-next", collect: next });
    const pending = bus.getComponentState("page");
    await entered;
    bus.invalidateComponentState("page");
    await expect(pending).resolves.toMatchObject({ error: { code: "collection-invalidated" } });
    expect(signal?.aborted).toBe(true);
    expect(next).not.toHaveBeenCalled();
  });

  it("accepts explicit provider outcomes and rejects hostile JS values without invoking getters", async () => {
    const bus = createBus();
    bus.registerStateCollector(() => ({
      status: "unavailable",
      message: "Hook layout unsupported",
      providerStatus: "unsupported",
      providerReason: "hook-layout",
    }));
    await expect(bus.getComponentState("page")).resolves.toMatchObject({
      error: { code: "collector-failed", providerStatus: "unsupported" },
    });
    const getter = vi.fn(() => "unavailable");
    // Deliberate JavaScript boundary injection; the author contract disallows this shape.
    bus.registerStateCollector(
      () => Object.defineProperty({}, "status", { get: getter }) as ComponentStateSnapshot,
    );
    await expect(bus.getComponentState("page")).resolves.toMatchObject({
      error: { code: "invalid-snapshot" },
    });
    expect(getter).not.toHaveBeenCalled();
  });

  it("keeps collectors and adapters lazy during startup, indexing, and page queries", () => {
    let collectorCalls = 0;
    let adapterCalls = 0;
    const bus = new ComponentDebugBus({ appName: "lazy" });

    bus.registerStateCollector({
      id: "react-hooks",
      collect: () => {
        collectorCalls += 1;
        return snapshot(null);
      },
    });
    bus.registerStateAdapterSlot({
      id: "store",
      collect: () => {
        adapterCalls += 1;
        return { adapter: "store", value: null, capturedAt: 100 };
      },
    });
    bus.replaceComponentIndex({ generation: 1, capturedAt: 10, records: [component()] });
    bus.getRuntimeInfo();
    bus.getPageSnapshot();
    bus.searchComponents({ hasState: true });

    expect({ collectorCalls, adapterCalls }).toEqual({ collectorCalls: 0, adapterCalls: 0 });
  });

  it("caches within the short TTL and recollects at expiry", async () => {
    let now = 1_000;
    let calls = 0;
    const bus = createBus({ ttlMs: 10, clock: () => now });
    bus.registerStateCollector({
      id: "react-hooks",
      collect: () => snapshot(++calls, now),
    });

    expect(await bus.getComponentState("page")).toMatchObject({
      status: "found",
      cacheStatus: "miss",
      snapshot: { hooks: [{ value: 1 }] },
    });
    now += 9;
    expect(await bus.getComponentState("page")).toMatchObject({
      status: "found",
      cacheStatus: "hit",
      snapshot: { hooks: [{ value: 1 }] },
    });
    now += 1;
    expect(await bus.getComponentState("page")).toMatchObject({
      status: "found",
      cacheStatus: "miss",
      snapshot: { hooks: [{ value: 2 }] },
    });
    expect(calls).toBe(2);
  });

  it("invalidates cache on render, tags, bus replacement, and direct registry replacement", async () => {
    let calls = 0;
    const bus = createBus();
    bus.registerStateCollector({
      id: "react-hooks",
      tags: ["store:checkout"],
      collect: () => snapshot(++calls),
    });

    await bus.getComponentState("page");
    expect(await bus.getComponentState("page")).toMatchObject({ cacheStatus: "hit" });
    expect(bus.notifyComponentRendered("page")).toBe(1);
    expect(await bus.getComponentState("page")).toMatchObject({
      cacheStatus: "miss",
      snapshot: { hooks: [{ value: 2 }] },
    });
    expect(bus.invalidateStateCacheTag("store:checkout")).toBe(1);
    await bus.getComponentState("page");

    bus.replaceComponentIndex({
      generation: 2,
      capturedAt: 20,
      records: [component("Page 2")],
    });
    await bus.getComponentState("page");
    expect(calls).toBe(4);

    let directCalls = 0;
    const registry = new ComponentRegistry();
    registry.replaceAll({
      generation: 1,
      capturedAt: 20,
      records: [component("Direct 1")],
    });
    const service = new ComponentStateService(registry);
    service.registerStateCollector(() => snapshot(++directCalls));
    await service.getComponentState("page");
    registry.replaceAll({
      generation: 2,
      capturedAt: 30,
      records: [component("Direct 2")],
    });
    await service.getComponentState("page");
    expect(directCalls).toBe(2);
  });

  it("rejects a collection invalidated by a render before async completion", async () => {
    let release: (() => void) | undefined;
    let calls = 0;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const bus = createBus();
    bus.registerStateCollector({
      id: "react-hooks",
      collect: async () => {
        calls += 1;
        await gate;
        return snapshot(calls);
      },
    });

    const pending = bus.getComponentState("page");
    bus.notifyComponentRendered("page");
    release?.();

    expect(await pending).toMatchObject({
      status: "error",
      error: { code: "collection-invalidated" },
    });
    expect(await bus.getComponentState("page")).toMatchObject({
      status: "found",
      cacheStatus: "miss",
      snapshot: { hooks: [{ value: 2 }] },
    });
  });

  it("runs adapter slots lazily in stable order and preserves isolated failure evidence", async () => {
    const calls: string[] = [];
    const bus = createBus();
    bus.registerStateCollector({
      id: "react-hooks",
      collect: (_componentId, context) => {
        calls.push("collector");
        context.component.displayName = "mutated by collector";
        return snapshot("hook");
      },
    });
    bus.registerStateAdapterSlot({
      id: "z-store",
      tags: ["state:z"],
      collect: () => {
        calls.push("z-store");
        throw new Error("z-store failed");
      },
    });
    bus.registerStateAdapterSlot({
      id: "a-store",
      tags: ["state:a"],
      collect: (_componentId, context) => {
        calls.push("a-store");
        expect(context.component.displayName).toBe("Page");
        return { adapter: "a-store", value: { ready: true }, capturedAt: 101 };
      },
    });

    expect(bus.listStateAdapterSlots()).toEqual([
      { id: "a-store", tags: ["state:a"] },
      { id: "z-store", tags: ["state:z"] },
    ]);
    expect(calls).toEqual([]);
    const first = await bus.getComponentState("page");
    expect(calls).toEqual(["collector", "a-store", "z-store"]);
    expect(first).toMatchObject({
      status: "found",
      cacheStatus: "miss",
      snapshot: { relatedGlobalState: [{ adapter: "a-store", value: { ready: true } }] },
      adapterErrors: [{ adapterId: "z-store", code: "collector-failed" }],
    });
    expect(await bus.getComponentState("page")).toMatchObject({
      status: "found",
      cacheStatus: "hit",
      adapterErrors: [{ adapterId: "z-store", code: "collector-failed" }],
    });
    expect(calls).toEqual(["collector", "a-store", "z-store"]);
  });

  it("returns explicit missing, unavailable, thrown, and invalid snapshot outcomes", async () => {
    const bus = createBus();
    expect(await bus.getComponentState("missing")).toEqual({
      status: "not-found",
      componentId: "missing",
    });
    expect(await bus.getComponentState("page")).toEqual({
      status: "unavailable",
      componentId: "page",
      reason: "collector-not-registered",
    });
    expect(await bus.getComponentState(" dus_bad ")).toMatchObject({
      status: "error",
      error: { code: "invalid-component-id" },
    });

    bus.registerStateCollector({
      id: "throws",
      collect: () => {
        const error = new Error("collector failed");
        Object.assign(error, {
          providerStatus: "unsupported",
          providerReason: "source-map-incomplete",
          providerDetail: "map-marked-incomplete",
        });
        throw error;
      },
    });
    expect(await bus.getComponentState("page")).toMatchObject({
      status: "error",
      error: {
        code: "collector-failed",
        providerStatus: "unsupported",
        providerReason: "source-map-incomplete",
        providerDetail: "map-marked-incomplete",
      },
    });

    bus.registerStateCollector({
      id: "invalid",
      collect: () => ({
        componentId: "page",
        hooks: [
          { index: 0, value: null },
          { index: 0, value: null },
        ],
        capturedAt: 100,
      }),
    });
    expect(await bus.getComponentState("page")).toMatchObject({
      status: "error",
      error: { code: "invalid-snapshot" },
    });
  });

  it("accepts empty serialized Hook strings while retaining metadata validation", async () => {
    const bus = createBus();
    bus.registerStateCollector({
      id: "react-hooks",
      collect: () => snapshot(""),
    });

    expect(await bus.getComponentState("page")).toMatchObject({
      status: "found",
      snapshot: { hooks: [{ value: "" }] },
    });
  });

  it("defensively clones collector values, returned misses, and returned cache hits", async () => {
    const nested = { count: 1 };
    const bus = createBus();
    bus.registerStateCollector({
      id: "react-hooks",
      collect: () => snapshot({ nested }),
    });

    const first = await bus.getComponentState("page");
    expect(first.status).toBe("found");
    if (first.status !== "found") throw new Error("Expected state result");
    const firstValue = first.snapshot.hooks?.[0]?.value as { nested: { count: number } };
    firstValue.nested.count = 99;
    nested.count = 77;

    const second = await bus.getComponentState("page");
    expect(second).toMatchObject({
      status: "found",
      cacheStatus: "hit",
      snapshot: { hooks: [{ value: { nested: { count: 1 } } }] },
    });
    if (second.status !== "found") throw new Error("Expected cached state result");
    const secondValue = second.snapshot.hooks?.[0]?.value as { nested: { count: number } };
    secondValue.nested.count = 55;
    expect(await bus.getComponentState("page")).toMatchObject({
      snapshot: { hooks: [{ value: { nested: { count: 1 } } }] },
    });
  });
});
