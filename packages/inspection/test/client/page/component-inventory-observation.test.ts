/** Observation-only composition: native graph, bounded units, explicit gaps and terminal withdrawal. */
import { ComponentDebugBus } from "@dancingai/inspection/core";
import type { ReactAssociationPort } from "@dancingai/inspection/react";
import { afterEach, expect, it, vi } from "vitest";
import { readComponentInventoryObservation } from "../../../src/client/page/component-inventory-observation.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function fixture(count = 2) {
  const bus = new ComponentDebugBus({ appName: "Observation" });
  const records = Array.from({ length: count }, (_, index) => ({
    id: `component_observation_${index}`,
    useSiteId: `dus_${(index === 0 ? "a" : "b").repeat(32)}`,
    displayName: index === 0 ? "Application" : "Reader",
    ...(index ? { parentId: "component_observation_0" } : {}),
    childrenIds: index
      ? []
      : Array.from({ length: count - 1 }, (_, child) => `component_observation_${child + 1}`),
    flags: {},
    lastSeenAt: 1,
  }));
  bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records });
  const document = { defaultView: null } as Document;
  const element = {
    ownerDocument: document,
    isConnected: true,
    getBoundingClientRect: () => ({ x: 0.1, y: 0.2, width: 0.2, height: 0.3 }),
  } as Element;
  let afterRead = () => {};
  const observe = vi.fn<NonNullable<ReactAssociationPort["observeComponentDomCandidates"]>>(
    (ids, sample, current) => {
      const startedAt = performance.now();
      const outcomes = ids.map((componentId) => {
        current();
        sample(componentId, element, current);
        afterRead();
        current();
        return {
          componentId,
          rootsTruncated: false,
          association: {
            capability: "component-association" as const,
            status: "ok" as const,
            value: { visited: 1, truncated: false },
          },
        };
      });
      return {
        capability: "component-association",
        status: "ok",
        value: {
          association: { startedAt, endedAt: startedAt },
          geometry: { startedAt, endedAt: performance.now() },
          rootGroups: 1,
          outcomes,
        },
      };
    },
  );
  const association: ReactAssociationPort = {
    observeComponentDomCandidates: observe,
    resolveComponentFromElement: () => ({
      capability: "component-association",
      status: "not-found",
      reason: "fiber-not-found",
    }),
    withComponentDomRoots: () => {
      throw new Error("Observation must not use current highlight borrowing");
    },
  };
  return {
    bus,
    records,
    association,
    observe,
    document,
    element,
    afterRead(callback: () => void) {
      afterRead = callback;
    },
  };
}
const params = { observationId: "observation-original", technical: true };

it("keeps all original targets in 32-target units and exposes genuine task opportunities", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const f = fixture(65);
  const sequence: string[] = [];
  let sampled = 0;
  f.afterRead(() => {
    sampled++;
    now += sampled === 65 ? 64 : 2;
    sequence.push("sample");
  });
  setTimeout(() => {
    sequence.push("ui-task");
  }, 0);
  const pending = readComponentInventoryObservation(
    f.bus,
    f.association,
    f.document,
    params,
    () => {},
  );
  expect(f.observe).toHaveBeenCalledTimes(1);
  await vi.runAllTimersAsync();
  const result = await pending;
  expect(f.observe.mock.calls.map(([ids]) => ids.length)).toEqual([32, 32, 1]);
  expect(sequence.indexOf("ui-task")).toBe(32);
  expect(result.geometry.outcomes).toHaveLength(65);
  expect(result.geometry.outcomes.every((target) => target.status === "mounted-candidate")).toBe(
    true,
  );
  expect(result.inventory.boxes[0]?.box).toEqual({ x: 0.1, y: 0.2, width: 0.2, height: 0.3 });
  expect(result.observation.groups.map((group) => group.rootGroups)).toEqual([1, 1, 1]);
  expect(vi.getTimerCount()).toBe(0);
});

it("discards original rectangles after the final graph replaces their identity", async () => {
  const f = fixture();
  let changed = false;
  f.afterRead(() => {
    if (changed) return;
    changed = true;
    const root = f.records[0],
      reader = f.records[1];
    if (!root || !reader) throw new Error("Expected root and reader");
    f.bus.replaceComponentIndex({
      generation: 2,
      capturedAt: 2,
      records: [
        { ...root, childrenIds: ["component_replacement"] },
        { ...reader, id: "component_replacement" },
      ],
    });
  });
  const snapshots = vi.spyOn(f.bus, "getPageSnapshot");
  const result = await readComponentInventoryObservation(
    f.bus,
    f.association,
    f.document,
    params,
    () => {},
  );
  expect(result.geometry.outcomes[1]).toMatchObject({
    status: "discarded",
    reason: "not-in-final-graph",
    rect: null,
  });
  expect(result.coverage.unobservedComponents).toBe(1);
  expect(result.inventory.boxes.some((box) => box.componentId === "component_replacement")).toBe(
    false,
  );
  expect(snapshots).toHaveBeenCalledTimes(2);
});

it("keeps stale sampling effects and intervals while withdrawing candidate rectangles", async () => {
  const f = fixture();
  const original = f.observe.getMockImplementation();
  if (!original) throw new Error("Expected observer implementation");
  f.observe.mockImplementation((...args) => {
    const result = original(...args);
    if (result.status !== "ok") return result;
    return {
      ...result,
      value: {
        ...result.value,
        outcomes: result.value.outcomes.map((outcome) => ({
          ...outcome,
          association: {
            capability: "component-association",
            status: "stale",
            reason: "association-invalidated",
          },
        })),
      },
    };
  });
  const result = await readComponentInventoryObservation(
    f.bus,
    f.association,
    f.document,
    params,
    () => {},
  );
  expect(result.observation.groups[0]?.geometry).not.toBeNull();
  expect(result.geometry.outcomes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        status: "stale",
        roots: { sampled: 1, measured: 1, truncated: false },
        rect: null,
      }),
    ]),
  );
  expect(result.inventory.boxes).toEqual([]);
});

it("refuses the remaining units after cancellation during a task gap", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const f = fixture(65),
    controller = new AbortController();
  f.afterRead(() => {
    now += 3;
  });
  setTimeout(() => controller.abort(), 0);
  const pending = readComponentInventoryObservation(
    f.bus,
    f.association,
    f.document,
    params,
    () => {
      if (controller.signal.aborted) throw new Error("Original request aborted");
    },
  );
  const refusal = expect(pending).rejects.toThrow("Original request aborted");
  await vi.runAllTimersAsync();
  await refusal;
  expect(f.observe).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

it("does not invoke a rect method after its getter withdraws permission", async () => {
  const f = fixture();
  let allowed = true,
    invoked = 0;
  Object.defineProperty(f.element, "getBoundingClientRect", {
    get() {
      allowed = false;
      return () => {
        invoked++;
        return {};
      };
    },
  });
  await expect(
    readComponentInventoryObservation(f.bus, f.association, f.document, params, () => {
      if (!allowed) throw new Error("Scope withdrawn");
    }),
  ).rejects.toThrow("Scope withdrawn");
  expect(invoked).toBe(0);
});

it("preserves the original graph and target caps with explicit unobserved coverage", async () => {
  vi.spyOn(performance, "now").mockReturnValue(0);
  const f = fixture(1001);
  const result = await readComponentInventoryObservation(
    f.bus,
    f.association,
    f.document,
    params,
    () => {},
  );
  expect(result.inventory.components).toHaveLength(1000);
  expect(result.geometry.outcomes).toHaveLength(200);
  expect(f.observe.mock.calls.map(([ids]) => ids.length)).toEqual([32, 32, 32, 32, 32, 32, 8]);
  expect(result.coverage).toEqual({
    initialComponentCount: 1000,
    graphTruncated: true,
    targetLimitReached: true,
    unobservedComponents: 800,
    incompleteGroups: 0,
  });
});

it("reports a unit refused before sampling without inventing a geometry interval", async () => {
  const f = fixture();
  f.observe.mockReturnValue({
    capability: "component-association",
    status: "unavailable",
    reason: "index-not-ready",
  });
  const result = await readComponentInventoryObservation(
    f.bus,
    f.association,
    f.document,
    params,
    () => {},
  );
  expect(result.observation.groups[0]).toMatchObject({ rootGroups: 0, geometry: null });
  expect(
    result.geometry.outcomes.every(
      (target) =>
        target.status === "stale" &&
        target.reason === "index-not-ready" &&
        target.roots.sampled === 0 &&
        target.rect === null,
    ),
  ).toBe(true);
  expect(result.coverage.incompleteGroups).toBe(1);
  expect(result.inventory.boxes).toEqual([]);
});
