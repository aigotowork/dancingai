import type { ComponentIndexRecord } from "@dancingai/inspection-contracts/values";
import { describe, expect, it } from "vitest";
import {
  ComponentDebugBus,
  type ComponentVisualContextQueryResult,
  type ComponentVisualContextValue,
  ComponentVisualInputError,
  type ComponentVisualProviderRegistration,
} from "../../../../src/runtime/core/index.js";

const SITE_ID = "dus_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

function component(displayName = "Page", id = "page", useSiteId = SITE_ID): ComponentIndexRecord {
  return {
    id,
    useSiteId,
    displayName,
    childrenIds: [],
    flags: { hasVisualWarning: false },
    lastSeenAt: 1,
  };
}

function visualBox(id = "page", x = 10) {
  return { id, visible: true, x, y: 20, width: 300, height: 200 };
}

function contextValue(capturedAt = 100, x = 10): ComponentVisualContextValue {
  return {
    kind: "context",
    componentId: "page",
    viewport: { width: 1280, height: 720, deviceScaleFactor: 2 },
    componentBox: visualBox("page", x),
    childBoxes: [visualBox("child", x + 5)],
    domBoxes: [visualBox("dom:button", x + 10)],
    computedStyle: { display: "flex", gap: "16px" },
    capturedAt,
  };
}

function contextValueFor(
  componentId: string,
  capturedAt = 100,
  x = 10,
): ComponentVisualContextValue {
  return {
    ...contextValue(capturedAt, x),
    componentId,
    componentBox: visualBox(componentId, x),
  };
}

function useSiteId(index: number): string {
  return `dus_${index.toString(16).padStart(32, "0")}`;
}

function createBus(
  visual: { ttlMs?: number; snapshotLimit?: number; clock?: () => number } = {},
): ComponentDebugBus {
  const bus = new ComponentDebugBus({ appName: "visual-test", visual });
  bus.replaceComponentIndex({ generation: 1, capturedAt: 10, records: [component()] });
  return bus;
}

function deferred(): { readonly promise: Promise<void>; readonly release: () => void } {
  let release: (() => void) | undefined;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {
    promise,
    release: () => {
      if (release === undefined) throw new Error("Deferred release is unavailable");
      release();
    },
  };
}

function deferredValue<T>(): {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
} {
  let resolve: ((value: T) => void) | undefined;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return {
    promise,
    resolve: (value) => {
      if (resolve === undefined) throw new Error("Deferred resolution is unavailable");
      resolve(value);
    },
  };
}

function snapshotId(result: ComponentVisualContextQueryResult): string {
  expect(result.status).toBe("found");
  if (result.status !== "found") throw new Error("Expected a captured visual context");
  return result.snapshotId;
}

describe("ComponentVisualService", () => {
  it("keeps visual collection request-only across construction, registration, indexing, and invalidation", async () => {
    let calls = 0;
    const bus = new ComponentDebugBus({ appName: "lazy" });
    bus.registerVisualProvider({
      id: "browser-visual",
      tags: ["layout"],
      capabilities: ["box"],
      collect: () => {
        calls += 1;
        return {
          status: "found",
          value: { kind: "box", componentId: "page", box: visualBox(), capturedAt: 100 },
        };
      },
    });
    bus.replaceComponentIndex({ generation: 1, capturedAt: 10, records: [component()] });
    bus.getRuntimeInfo();
    bus.getPageSnapshot();
    bus.notifyComponentVisualChanged("page");
    bus.invalidateVisualCacheTag("layout");
    bus.invalidateAllComponentVisuals();

    expect(calls).toBe(0);
    expect(await bus.getComponentBox("missing")).toEqual({
      status: "not-found",
      componentId: "missing",
    });
    expect(calls).toBe(0);
    expect(await bus.getComponentComputedStyle("page")).toEqual({
      status: "unavailable",
      componentId: "page",
      reason: "capability-not-supported",
    });
    expect(calls).toBe(0);
    expect(await bus.getComponentBox("page")).toMatchObject({
      status: "found",
      cacheStatus: "miss",
    });
    expect(calls).toBe(1);
  });

  it("normalizes request options, caches within TTL, and preserves a context snapshot id", async () => {
    let now = 1_000;
    let calls = 0;
    const seenProperties: readonly string[][] = [];
    const bus = createBus({ ttlMs: 10, clock: () => now });
    bus.registerVisualProvider({
      id: "browser-visual",
      tags: ["theme"],
      capabilities: ["computed-style", "context"],
      collect: (request) => {
        calls += 1;
        if (request.kind === "computed-style") {
          (seenProperties as string[][]).push([...(request.options.properties ?? [])]);
          return {
            status: "found",
            value: {
              kind: "computed-style",
              componentId: "page",
              computedStyle: { color: "rgb(0, 0, 0)", display: "block" },
              capturedAt: now,
            },
          };
        }
        return { status: "found", value: contextValue(now, calls) };
      },
    });

    const computed = await bus.getComponentComputedStyle("page", {
      properties: ["display", "color"],
    });
    expect(computed).toMatchObject({ status: "found", cacheStatus: "miss" });
    expect(
      await bus.getComponentComputedStyle("page", { properties: ["color", "display"] }),
    ).toMatchObject({ status: "found", cacheStatus: "hit" });
    expect(seenProperties).toEqual([["color", "display"]]);

    const first = await bus.captureComponentVisualContext("page", {
      includeStyleSources: true,
    });
    const firstId = snapshotId(first);
    expect(first).toMatchObject({ cacheStatus: "miss" });
    now += 9;
    const hit = await bus.captureComponentVisualContext("page", {
      includeStyleSources: true,
    });
    expect(hit).toMatchObject({ status: "found", cacheStatus: "hit", snapshotId: firstId });
    now += 1;
    const expired = await bus.captureComponentVisualContext("page", {
      includeStyleSources: true,
    });
    expect(expired).toMatchObject({ status: "found", cacheStatus: "miss" });
    expect(snapshotId(expired)).not.toBe(firstId);
    expect(calls).toBe(3);
  });

  it("coalesces concurrent identical context misses into one committed snapshot", async () => {
    const first = deferredValue<{
      readonly status: "found";
      readonly value: ComponentVisualContextValue;
    }>();
    const second = deferredValue<{
      readonly status: "found";
      readonly value: ComponentVisualContextValue;
    }>();
    let calls = 0;
    const bus = createBus();
    bus.registerVisualProvider({
      id: "browser-visual",
      capabilities: ["context"],
      collect: () => {
        calls += 1;
        return calls === 1 ? first.promise : second.promise;
      },
    });

    const firstPending = bus.captureComponentVisualContext("page");
    const secondPending = bus.captureComponentVisualContext("page");
    if (calls === 2) {
      second.resolve({ status: "found", value: contextValue(200, 2) });
      await secondPending;
    }
    first.resolve({ status: "found", value: contextValue(100, 1) });
    const [firstResult, secondResult] = await Promise.all([firstPending, secondPending]);
    if (firstResult.status !== "found" || secondResult.status !== "found") {
      throw new Error("Expected coalesced visual contexts");
    }
    (firstResult.value.componentBox as { x: number }).x = 999;
    const cached = await bus.captureComponentVisualContext("page");

    expect.soft(calls).toBe(1);
    expect.soft(snapshotId(secondResult)).toBe(snapshotId(firstResult));
    expect.soft(secondResult.value.componentBox.x).toBe(1);
    expect.soft(cached).toMatchObject({
      status: "found",
      cacheStatus: "hit",
      snapshotId: snapshotId(firstResult),
      value: { capturedAt: 100, componentBox: { x: 1 } },
    });
  });

  it("keeps distinct canonical context keys independent during out-of-order completion", async () => {
    const compact = deferredValue<{
      readonly status: "found";
      readonly value: ComponentVisualContextValue;
    }>();
    const detailed = deferredValue<{
      readonly status: "found";
      readonly value: ComponentVisualContextValue;
    }>();
    let calls = 0;
    const bus = createBus();
    bus.registerVisualProvider({
      id: "browser-visual",
      capabilities: ["context"],
      collect: (request) => {
        calls += 1;
        return request.kind === "context" && request.options.includeStyleSources
          ? detailed.promise
          : compact.promise;
      },
    });

    const compactPending = bus.captureComponentVisualContext("page");
    const detailedPending = bus.captureComponentVisualContext("page", {
      includeStyleSources: true,
    });
    detailed.resolve({ status: "found", value: contextValue(200, 2) });
    const detailedResult = await detailedPending;
    compact.resolve({ status: "found", value: contextValue(100, 1) });
    const compactResult = await compactPending;

    expect(calls).toBe(2);
    expect(snapshotId(compactResult)).not.toBe(snapshotId(detailedResult));
    expect(await bus.captureComponentVisualContext("page")).toMatchObject({
      status: "found",
      cacheStatus: "hit",
      snapshotId: snapshotId(compactResult),
      value: { capturedAt: 100 },
    });
    expect(
      await bus.captureComponentVisualContext("page", { includeStyleSources: true }),
    ).toMatchObject({
      status: "found",
      cacheStatus: "hit",
      snapshotId: snapshotId(detailedResult),
      value: { capturedAt: 200 },
    });
  });

  it("does not materialize an evicted waiter snapshot at capacity one", async () => {
    const first = deferredValue<{
      readonly status: "found";
      readonly value: ComponentVisualContextValue;
    }>();
    const second = deferredValue<{
      readonly status: "found";
      readonly value: ComponentVisualContextValue;
    }>();
    let calls = 0;
    const bus = new ComponentDebugBus({
      appName: "waiter-retention-capacity-one",
      visual: { snapshotLimit: 1 },
    });
    bus.replaceComponentIndex({
      generation: 1,
      capturedAt: 10,
      records: [
        component("First", "first", useSiteId(1)),
        component("Second", "second", useSiteId(2)),
      ],
    });
    bus.registerVisualProvider({
      id: "browser-visual",
      capabilities: ["context"],
      collect: (request) => {
        calls += 1;
        return request.componentId === "first" ? first.promise : second.promise;
      },
    });

    const pending = [
      bus.captureComponentVisualContext("first"),
      bus.captureComponentVisualContext("second"),
    ];
    first.resolve({ status: "found", value: contextValueFor("first", 100, 1) });
    second.resolve({ status: "found", value: contextValueFor("second", 200, 2) });
    const results = await Promise.all(pending);

    let found = 0;
    let invalidated = 0;
    let missingReferences = 0;
    for (const result of results) {
      if (result.status === "found") {
        found += 1;
        if (bus.getVisualSnapshot(result.snapshotId).status === "not-found") {
          missingReferences += 1;
        }
      } else if (result.status === "error" && result.error.code === "collection-invalidated") {
        invalidated += 1;
      }
    }

    expect.soft(calls).toBe(2);
    expect.soft(found).toBe(1);
    expect.soft(invalidated).toBe(1);
    expect.soft(missingReferences).toBe(0);
  });

  it("keeps every found waiter resolvable under default concurrent snapshot pressure", async () => {
    const componentCount = 101;
    const gates = Array.from({ length: componentCount }, () =>
      deferredValue<{
        readonly status: "found";
        readonly value: ComponentVisualContextValue;
      }>(),
    );
    let calls = 0;
    const bus = new ComponentDebugBus({ appName: "default-waiter-retention" });
    bus.replaceComponentIndex({
      generation: 1,
      capturedAt: 10,
      records: Array.from({ length: componentCount }, (_, index) =>
        component(`Page ${index}`, `page:${index}`, useSiteId(index + 1)),
      ),
    });
    bus.registerVisualProvider({
      id: "browser-visual",
      capabilities: ["context"],
      collect: (request) => {
        calls += 1;
        const index = Number(request.componentId.slice("page:".length));
        const gate = gates[index];
        if (gate === undefined) throw new Error("Unexpected component id");
        return gate.promise;
      },
    });

    const pending = Array.from({ length: componentCount }, (_, index) =>
      bus.captureComponentVisualContext(`page:${index}`),
    );
    for (let index = 0; index < componentCount; index += 1) {
      const gate = gates[index];
      if (gate === undefined) throw new Error("Missing provider gate");
      gate.resolve({
        status: "found",
        value: contextValueFor(`page:${index}`, 100 + index, index),
      });
    }
    const results = await Promise.all(pending);

    let found = 0;
    let invalidated = 0;
    let missingReferences = 0;
    for (const result of results) {
      if (result.status === "found") {
        found += 1;
        if (bus.getVisualSnapshot(result.snapshotId).status === "not-found") {
          missingReferences += 1;
        }
      } else if (result.status === "error" && result.error.code === "collection-invalidated") {
        invalidated += 1;
      }
    }

    expect.soft(calls).toBe(componentCount);
    expect.soft(found).toBe(100);
    expect.soft(invalidated).toBe(1);
    expect.soft(missingReferences).toBe(0);
  });

  it("prevents an invalidated older attempt from replacing a newer committed result", async () => {
    const older = deferredValue<{
      readonly status: "found";
      readonly value: ComponentVisualContextValue;
    }>();
    let calls = 0;
    const bus = createBus();
    bus.registerVisualProvider({
      id: "browser-visual",
      capabilities: ["context"],
      collect: () => {
        calls += 1;
        return calls === 1 ? older.promise : { status: "found", value: contextValue(200, 2) };
      },
    });

    const olderPending = bus.captureComponentVisualContext("page");
    bus.invalidateComponentVisual("page");
    const current = await bus.captureComponentVisualContext("page");
    older.resolve({ status: "found", value: contextValue(100, 1) });

    expect(await olderPending).toMatchObject({
      status: "error",
      error: { code: "collection-invalidated" },
    });
    expect(await bus.captureComponentVisualContext("page")).toMatchObject({
      status: "found",
      cacheStatus: "hit",
      snapshotId: snapshotId(current),
      value: { capturedAt: 200, componentBox: { x: 2 } },
    });
  });

  it("recollects after component, provider-tag, and all invalidation without mutating old snapshots", async () => {
    let calls = 0;
    const bus = createBus();
    bus.registerVisualProvider({
      id: "browser-visual",
      tags: ["theme"],
      capabilities: ["context"],
      collect: () => ({ status: "found", value: contextValue(100 + calls, ++calls) }),
    });

    const firstId = snapshotId(
      await bus.captureComponentVisualContext("page", { includeStyleSources: true }),
    );
    expect(bus.invalidateComponentVisual("page")).toBe(1);
    const secondId = snapshotId(
      await bus.captureComponentVisualContext("page", { includeStyleSources: true }),
    );
    expect(bus.invalidateVisualCacheTag("theme")).toBe(1);
    const thirdId = snapshotId(
      await bus.captureComponentVisualContext("page", { includeStyleSources: true }),
    );
    expect(bus.invalidateAllComponentVisuals()).toBe(1);
    const fourthId = snapshotId(
      await bus.captureComponentVisualContext("page", { includeStyleSources: true }),
    );

    expect(new Set([firstId, secondId, thirdId, fourthId]).size).toBe(4);
    expect(bus.getVisualSnapshot(firstId)).toMatchObject({
      status: "found",
      value: { componentBox: { x: 1 } },
    });
    expect(calls).toBe(4);
  });

  it("suppresses a late provider result after provider replacement", async () => {
    const gate = deferred();
    const bus = createBus();
    bus.registerVisualProvider({
      id: "old-provider",
      capabilities: ["context"],
      collect: async () => {
        await gate.promise;
        return { status: "found", value: contextValue(100, 1) };
      },
    });

    const pending = bus.captureComponentVisualContext("page");
    bus.registerVisualProvider({
      id: "new-provider",
      capabilities: ["context"],
      collect: () => ({ status: "found", value: contextValue(200, 2) }),
    });
    gate.release();

    expect(await pending).toMatchObject({
      status: "error",
      error: { code: "collection-invalidated" },
    });
    const current = await bus.captureComponentVisualContext("page");
    expect(current).toMatchObject({
      status: "found",
      cacheStatus: "miss",
      value: { capturedAt: 200 },
    });
  });

  it("suppresses a late result after an index generation unmount", async () => {
    const gate = deferred();
    const bus = createBus();
    bus.registerVisualProvider({
      id: "browser-visual",
      capabilities: ["context"],
      collect: async () => {
        await gate.promise;
        return { status: "found", value: contextValue() };
      },
    });

    const pending = bus.captureComponentVisualContext("page");
    bus.replaceComponentIndex({ generation: 2, capturedAt: 20, records: [] });
    gate.release();

    expect(await pending).toMatchObject({
      status: "error",
      error: { code: "collection-invalidated" },
    });
    expect(await bus.captureComponentVisualContext("page")).toEqual({
      status: "not-found",
      componentId: "page",
    });
  });

  it.each(["render", "component", "tag", "all"] as const)(
    "suppresses late cache and snapshot writes after %s invalidation",
    async (kind) => {
      const gate = deferred();
      let calls = 0;
      const bus = createBus();
      bus.registerVisualProvider({
        id: "browser-visual",
        tags: ["layout"],
        capabilities: ["context"],
        collect: async () => {
          calls += 1;
          if (calls === 1) await gate.promise;
          return { status: "found", value: contextValue(100 + calls, calls) };
        },
      });

      const pending = bus.captureComponentVisualContext("page");
      if (kind === "render") bus.notifyComponentRendered("page");
      if (kind === "component") bus.invalidateComponentVisual("page");
      if (kind === "tag") bus.invalidateVisualCacheTag("layout");
      if (kind === "all") bus.invalidateAllComponentVisuals();
      gate.release();

      expect(await pending).toMatchObject({
        status: "error",
        error: { code: "collection-invalidated" },
      });
      expect(await bus.captureComponentVisualContext("page")).toMatchObject({
        status: "found",
        cacheStatus: "miss",
        value: { capturedAt: 102 },
      });
      expect(calls).toBe(2);
    },
  );

  it("returns explicit unavailable and provider-failed outcomes", async () => {
    const bus = createBus();
    expect(await bus.getComponentBox("page")).toEqual({
      status: "unavailable",
      componentId: "page",
      reason: "provider-not-registered",
    });

    bus.registerVisualProvider({
      id: "unavailable",
      capabilities: ["box"],
      collect: () => ({ status: "unavailable", reason: "target-unavailable" }),
    });
    expect(await bus.getComponentBox("page")).toEqual({
      status: "unavailable",
      componentId: "page",
      reason: "target-unavailable",
    });

    bus.registerVisualProvider({
      id: "throws",
      capabilities: ["box"],
      collect: () => {
        throw new Error("DOM measurement failed");
      },
    });
    expect(await bus.getComponentBox("page")).toMatchObject({
      status: "error",
      componentId: "page",
      error: { code: "provider-failed", message: "DOM measurement failed" },
    });
  });

  it.each([
    [
      "cross-component output",
      { kind: "box", componentId: "other", box: visualBox("other"), capturedAt: 100 },
    ],
    [
      "non-finite geometry",
      {
        kind: "box",
        componentId: "page",
        box: { ...visualBox(), width: Number.POSITIVE_INFINITY },
        capturedAt: 100,
      },
    ],
    ["browser-like object", { kind: "box", componentId: "page", box: new Date(), capturedAt: 100 }],
    [
      "over-limit boxes",
      {
        ...contextValue(),
        childBoxes: Array.from({ length: 65 }, (_, index) => visualBox(`child:${index}`)),
      },
    ],
  ] as const)("rejects %s without caching it", async (_label, value) => {
    let calls = 0;
    const bus = createBus();
    const kind = "kind" in value && value.kind === "context" ? "context" : "box";
    bus.registerVisualProvider({
      id: "invalid",
      capabilities: [kind],
      collect: () => {
        calls += 1;
        return { status: "found", value };
      },
    });

    const first =
      kind === "context"
        ? await bus.captureComponentVisualContext("page")
        : await bus.getComponentBox("page");
    const second =
      kind === "context"
        ? await bus.captureComponentVisualContext("page")
        : await bus.getComponentBox("page");
    expect(first).toMatchObject({ status: "error", error: { code: "invalid-result" } });
    expect(second).toMatchObject({ status: "error", error: { code: "invalid-result" } });
    expect(calls).toBe(2);
  });

  it("rejects accessor-bearing output without invoking the accessor", async () => {
    let getterCalls = 0;
    const value = { kind: "box", componentId: "page", capturedAt: 100 } as Record<string, unknown>;
    Object.defineProperty(value, "box", {
      enumerable: true,
      get: () => {
        getterCalls += 1;
        return visualBox();
      },
    });
    const bus = createBus();
    bus.registerVisualProvider({
      id: "accessor",
      capabilities: ["box"],
      collect: () => ({ status: "found", value }),
    });

    expect(await bus.getComponentBox("page")).toMatchObject({
      status: "error",
      error: { code: "invalid-result" },
    });
    expect(getterCalls).toBe(0);
  });

  it("defensively copies provider output, cache hits, and retained snapshots", async () => {
    const raw = contextValue(100, 10);
    const bus = createBus();
    bus.registerVisualProvider({
      id: "browser-visual",
      capabilities: ["context"],
      collect: () => ({ status: "found", value: raw }),
    });

    const first = await bus.captureComponentVisualContext("page", {
      includeStyleSources: true,
    });
    const id = snapshotId(first);
    if (first.status !== "found") throw new Error("Expected visual context");
    (first.value.componentBox as { x: number }).x = 999;
    (first.value.computedStyle as Record<string, string>).display = "none";
    (raw.componentBox as { x: number }).x = 777;
    (raw.computedStyle as Record<string, string>).display = "grid";

    const hit = await bus.captureComponentVisualContext("page", {
      includeStyleSources: true,
    });
    expect(hit).toMatchObject({
      status: "found",
      cacheStatus: "hit",
      snapshotId: id,
      value: { componentBox: { x: 10 }, computedStyle: { display: "flex" } },
    });
    const retained = bus.getVisualSnapshot(id);
    expect(retained).toMatchObject({
      status: "found",
      value: { componentBox: { x: 10 }, computedStyle: { display: "flex" } },
    });
    if (retained.status !== "found") throw new Error("Expected retained visual snapshot");
    (retained.value.componentBox as { x: number }).x = 555;
    expect(bus.getVisualSnapshot(id)).toMatchObject({
      status: "found",
      value: { componentBox: { x: 10 } },
    });
  });

  it("evicts complete-context snapshots in FIFO order without substituting current data", async () => {
    let calls = 0;
    const bus = createBus({ snapshotLimit: 2 });
    bus.registerVisualProvider({
      id: "browser-visual",
      capabilities: ["context"],
      collect: () => ({ status: "found", value: contextValue(100 + calls, ++calls) }),
    });

    const firstId = snapshotId(await bus.captureComponentVisualContext("page"));
    bus.invalidateComponentVisual("page");
    const secondId = snapshotId(await bus.captureComponentVisualContext("page"));
    bus.invalidateComponentVisual("page");
    const thirdId = snapshotId(await bus.captureComponentVisualContext("page"));

    expect(bus.getVisualSnapshot(firstId)).toEqual({ status: "not-found", snapshotId: firstId });
    expect(bus.getVisualSnapshot(secondId)).toMatchObject({
      status: "found",
      value: { componentBox: { x: 2 } },
    });
    expect(bus.getVisualSnapshot(thirdId)).toMatchObject({
      status: "found",
      value: { componentBox: { x: 3 } },
    });
  });

  it("recollects when a live cache entry references an evicted snapshot", async () => {
    let calls = 0;
    const bus = new ComponentDebugBus({
      appName: "snapshot-cache-coherence",
      visual: { snapshotLimit: 1, ttlMs: 1_000, clock: () => 100 },
    });
    bus.replaceComponentIndex({
      generation: 1,
      capturedAt: 10,
      records: [
        component("First", "first", useSiteId(1)),
        component("Second", "second", useSiteId(2)),
      ],
    });
    bus.registerVisualProvider({
      id: "browser-visual",
      capabilities: ["context"],
      collect: (request) => {
        calls += 1;
        return {
          status: "found",
          value: contextValueFor(request.componentId, 100 + calls, calls),
        };
      },
    });

    const firstId = snapshotId(await bus.captureComponentVisualContext("first"));
    snapshotId(await bus.captureComponentVisualContext("second"));
    expect(bus.getVisualSnapshot(firstId)).toEqual({
      status: "not-found",
      snapshotId: firstId,
    });

    const recollected = await bus.captureComponentVisualContext("first");
    expect.soft(recollected).toMatchObject({ status: "found", cacheStatus: "miss" });
    expect.soft(snapshotId(recollected)).not.toBe(firstId);
    expect.soft(bus.getVisualSnapshot(snapshotId(recollected))).toMatchObject({
      status: "found",
    });
    expect.soft(calls).toBe(3);
  });

  it("keeps default snapshot retention coherent across more live component cache entries", async () => {
    const componentCount = 101;
    let calls = 0;
    const bus = new ComponentDebugBus({
      appName: "default-snapshot-cache-coherence",
      visual: { ttlMs: 30_000, clock: () => 100 },
    });
    bus.replaceComponentIndex({
      generation: 1,
      capturedAt: 10,
      records: Array.from({ length: componentCount }, (_, index) =>
        component(`Page ${index}`, `page:${index}`, useSiteId(index + 1)),
      ),
    });
    bus.registerVisualProvider({
      id: "browser-visual",
      capabilities: ["context"],
      collect: (request) => {
        calls += 1;
        return {
          status: "found",
          value: contextValueFor(request.componentId, 100 + calls, calls),
        };
      },
    });

    const firstId = snapshotId(await bus.captureComponentVisualContext("page:0"));
    for (let index = 1; index < componentCount; index += 1) {
      await bus.captureComponentVisualContext(`page:${index}`);
    }
    expect(bus.getVisualSnapshot(firstId)).toEqual({
      status: "not-found",
      snapshotId: firstId,
    });

    const recollected = await bus.captureComponentVisualContext("page:0");
    expect.soft(recollected).toMatchObject({ status: "found", cacheStatus: "miss" });
    expect.soft(snapshotId(recollected)).not.toBe(firstId);
    expect.soft(bus.getVisualSnapshot(snapshotId(recollected))).toMatchObject({
      status: "found",
    });
    expect.soft(calls).toBe(componentCount + 1);
  });

  it("exposes all four found value kinds while assigning snapshot ids only to context", async () => {
    const provider: ComponentVisualProviderRegistration = {
      id: "browser-visual",
      capabilities: ["box", "context", "computed-style", "style-sources"],
      collect: (request) => {
        if (request.kind === "box") {
          return {
            status: "found",
            value: { kind: request.kind, componentId: "page", box: visualBox(), capturedAt: 100 },
          };
        }
        if (request.kind === "context") {
          return { status: "found", value: contextValue() };
        }
        if (request.kind === "computed-style") {
          return {
            status: "found",
            value: {
              kind: request.kind,
              componentId: "page",
              computedStyle: { display: "block" },
              capturedAt: 100,
            },
          };
        }
        return {
          status: "found",
          value: {
            kind: request.kind,
            componentId: "page",
            styleSources: [
              {
                type: "unknown",
                provenance: "unresolved",
                reason: "no-matching-rule",
              },
            ],
            capturedAt: 100,
          },
        };
      },
    };
    const bus = createBus();
    bus.registerVisualProvider(provider);

    expect(await bus.getComponentBox("page")).toMatchObject({
      status: "found",
      value: { kind: "box" },
    });
    expect(await bus.captureComponentVisualContext("page")).toMatchObject({
      status: "found",
      value: { kind: "context" },
    });
    expect(await bus.getComponentComputedStyle("page")).toMatchObject({
      status: "found",
      value: { kind: "computed-style" },
    });
    expect(await bus.getComponentStyleSources("page")).toMatchObject({
      status: "found",
      value: { kind: "style-sources" },
    });
  });

  it("validates direct Core inputs before provider execution", () => {
    const bus = createBus();
    expect(() => bus.getComponentBox("dus_definition")).toThrowError(ComponentVisualInputError);
    expect(() => bus.getComponentComputedStyle("page", { properties: ["--brand"] })).toThrowError(
      ComponentVisualInputError,
    );
    expect(() => bus.captureComponentVisualContext("page", { maxBoxes: 65 })).toThrowError(
      ComponentVisualInputError,
    );
    expect(() => bus.getVisualSnapshot(" bad ")).toThrowError(ComponentVisualInputError);
  });

  it("requires explicit custom-property opt-in and keeps style-source declarations bounded", async () => {
    const bus = createBus();
    bus.registerVisualProvider({
      id: "browser-visual",
      capabilities: ["computed-style", "style-sources"],
      collect: (request) =>
        request.kind === "computed-style"
          ? {
              status: "found",
              value: {
                kind: request.kind,
                componentId: "page",
                computedStyle: { "--brand": "#123456" },
                capturedAt: 100,
              },
            }
          : {
              status: "found",
              value: {
                kind: request.kind,
                componentId: "page",
                styleSources: [
                  {
                    type: "class",
                    provenance: "evidenced",
                    selector: ".page",
                    declarations: { "--brand": "#123456" },
                  },
                ],
                capturedAt: 100,
              },
            },
    });

    expect(await bus.getComponentComputedStyle("page")).toMatchObject({
      status: "error",
      error: { code: "invalid-result" },
    });
    expect(
      await bus.getComponentComputedStyle("page", {
        includeCustomProperties: true,
        properties: ["--brand"],
      }),
    ).toMatchObject({ status: "found", value: { computedStyle: { "--brand": "#123456" } } });
    expect(await bus.getComponentStyleSources("page", { properties: ["--brand"] })).toMatchObject({
      status: "found",
      value: { styleSources: [{ type: "class" }] },
    });
  });
});
