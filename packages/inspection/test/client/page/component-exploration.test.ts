/** @aiPurpose Verify bounded existing-index exploration and stale producer rejection without a browser fixture claim. */

import { ComponentDebugBus } from "@dancingai/inspection/core";
import { afterEach, expect, it, vi } from "vitest";
import { readComponentExploration } from "../../../src/client/page/component-exploration.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function controlledClock() {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  return (elapsed: number) => {
    now += elapsed;
  };
}

function fixture() {
  const bus = new ComponentDebugBus({ appName: "Exploration" });
  const records = [
    {
      id: "root",
      useSiteId: `dus_${"a".repeat(32)}`,
      displayName: "ZuluApplication",
      childrenIds: ["reader"],
      flags: {},
      source: { file: "src/main.tsx", line: 1 },
      lastSeenAt: 1,
    },
    {
      id: "reader",
      useSiteId: `dus_${"b".repeat(32)}`,
      displayName: "Reader",
      parentId: "root",
      childrenIds: [],
      flags: {},
      source: { file: "src/app.tsx", line: 2 },
      lastSeenAt: 1,
    },
  ];
  bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records });
  const query = {
    componentAtPoint: vi.fn(),
    componentHighlight: vi.fn(async (componentId: string) => ({
      componentId,
      boxes: [{ x: 0, y: 0, width: 500, height: 300 }],
    })),
  };
  return { bus, records, query };
}

it("reads actual root/child/source order and explains absent state/events without invoking component operations", async () => {
  const { bus, query } = fixture();
  const inventory = await readComponentExploration(bus, query, { kind: "inventory" }, () => {});
  expect(inventory).toMatchObject({
    kind: "inventory",
    components: [
      { id: "root", childCount: 1 },
      { id: "reader", parentId: "root" },
    ],
    truncated: false,
  });
  const summary = await readComponentExploration(
    bus,
    query,
    { kind: "summary", componentId: "reader" },
    () => {},
  );
  expect(summary).toMatchObject({
    kind: "summary",
    componentId: "reader",
    state: ["当前页面未提供状态读取。"],
    events: ["当前保留窗口没有该组件的关联事件。"],
  });
  expect(query.componentAtPoint).not.toHaveBeenCalled();
});

it("keeps inventory progress across ordinary committed generations with the same mounted identities", async () => {
  const { bus, records, query } = fixture();
  let generation = 1;
  query.componentHighlight.mockImplementation(async (componentId) => {
    bus.replaceComponentIndex({
      generation: ++generation,
      capturedAt: generation,
      records: records.map((record) => ({ ...record, lastSeenAt: generation })),
    });
    return { componentId, boxes: [{ x: 20, y: 30, width: 500, height: 300 }] };
  });
  await expect(
    readComponentExploration(bus, query, { kind: "inventory" }, () => {}),
  ).resolves.toMatchObject({
    kind: "inventory",
    components: [{ id: "root" }, { id: "reader" }],
    boxes: [{ componentId: "root" }, { componentId: "reader" }],
  });
  expect(query.componentHighlight).toHaveBeenCalledTimes(2);
});

it("withdraws removed IDs and never transfers their pending geometry to replacement IDs", async () => {
  const { bus, records, query } = fixture();
  let finish!: (result: { componentId: string; boxes: never[] }) => void;
  query.componentHighlight.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = readComponentExploration(bus, query, { kind: "inventory" }, () => {});
  bus.replaceComponentIndex({
    generation: 2,
    capturedAt: 2,
    records: records
      .filter((record) => record.id === "root")
      .map((record) => ({ ...record, id: "replacement", childrenIds: [] })),
  });
  finish({ componentId: "root", boxes: [] });
  await expect(pending).resolves.toMatchObject({
    kind: "inventory",
    components: [{ id: "replacement" }],
    boxes: [],
  });
});

it("rejects mismatched highlight IDs and withdrawn Document/session authority", async () => {
  const { bus, query } = fixture();
  query.componentHighlight.mockResolvedValueOnce({
    componentId: "other",
    boxes: [{ x: 0, y: 0, width: 20, height: 20 }],
  });
  await expect(
    readComponentExploration(bus, query, { kind: "inventory" }, () => {}),
  ).rejects.toThrow("highlight identity");
  let admitted = true;
  query.componentHighlight.mockImplementationOnce(async (componentId) => {
    admitted = false;
    return { componentId, boxes: [] };
  });
  await expect(
    readComponentExploration(bus, query, { kind: "inventory" }, () => {
      if (!admitted) throw new Error("Original Document revoked");
    }),
  ).rejects.toThrow("Original Document revoked");
});

it.each([false, true])(
  "shows descendant coverage even when the business owner has a tiny direct root (%s)",
  async (tinyRoot) => {
    const { bus, query } = fixture();
    query.componentHighlight.mockImplementation(async (componentId) => ({
      componentId,
      boxes:
        componentId === "reader"
          ? [{ x: 20, y: 30, width: 500, height: 300 }]
          : tinyRoot
            ? [{ x: 20, y: 30, width: 1, height: 1 }]
            : [],
    }));
    const inventory = await readComponentExploration(bus, query, { kind: "inventory" }, () => {});
    expect(inventory).toMatchObject({
      boxes: [
        {
          componentId: "root",
          basis: "descendant-dom",
          box: { x: 20, y: 30, width: 500, height: 300 },
        },
        {
          componentId: "reader",
          basis: "component-dom",
          box: { x: 20, y: 30, width: 500, height: 300 },
        },
      ],
    });
    expect(query.componentHighlight).toHaveBeenCalledTimes(2);
    expect(query.componentAtPoint).not.toHaveBeenCalled();
  },
);

it("yields to queued UI work between expensive geometry targets", async () => {
  const advance = controlledClock();
  const { bus, query } = fixture();
  const events: string[] = [];
  const scheduled = vi.spyOn(globalThis, "setTimeout");
  setTimeout(() => events.push("ui"), 0);
  query.componentHighlight.mockImplementation(async (componentId) => {
    events.push(componentId);
    advance(100);
    return { componentId, boxes: [{ x: 0, y: 0, width: 500, height: 300 }] };
  });

  const pending = readComponentExploration(bus, query, { kind: "inventory" }, () => {});
  await Promise.resolve();
  expect(events).toEqual(["root"]);
  await vi.runAllTimersAsync();
  const inventory = await pending;

  expect(events).toEqual(["root", "ui", "reader"]);
  expect(inventory).toMatchObject({
    components: [{ id: "root" }, { id: "reader" }],
    boxes: [{ componentId: "root" }, { componentId: "reader" }],
    truncated: false,
  });
  expect(scheduled).toHaveBeenCalledTimes(2); // The UI task and one continuation; no final yield.
  expect(vi.getTimerCount()).toBe(0);
});

it.each(["Request aborted", "Original Document/session revoked"])(
  "refuses further borrowing when %s in the task gap",
  async (reason) => {
    const advance = controlledClock();
    const { bus, query } = fixture();
    const controller = new AbortController();
    let admitted = true;
    setTimeout(() => {
      if (reason === "Request aborted") controller.abort();
      else admitted = false;
    }, 0);
    query.componentHighlight.mockImplementation(async (componentId) => {
      advance(100);
      return { componentId, boxes: [{ x: 0, y: 0, width: 500, height: 300 }] };
    });

    const pending = readComponentExploration(bus, query, { kind: "inventory" }, () => {
      if (controller.signal.aborted) throw new Error("Request aborted");
      if (!admitted) throw new Error("Original Document/session revoked");
    });
    const refused = expect(pending).rejects.toThrow(reason);
    await Promise.resolve();
    expect(query.componentHighlight.mock.calls.map(([id]) => id)).toEqual(["root"]);
    await vi.runAllTimersAsync();
    await refused;

    expect(query.componentHighlight.mock.calls.map(([id]) => id)).toEqual(["root"]);
    expect(vi.getTimerCount()).toBe(0);
  },
);

it("retains identities across a task-gap commit with one graph refresh", async () => {
  const advance = controlledClock();
  const { bus, records, query } = fixture();
  const snapshots = vi.spyOn(bus, "getPageSnapshot");
  setTimeout(() => {
    bus.replaceComponentIndex({
      generation: 2,
      capturedAt: 2,
      records: records.map((record) => ({ ...record, lastSeenAt: 2 })),
    });
  }, 0);
  query.componentHighlight.mockImplementation(async (componentId) => {
    advance(100);
    return { componentId, boxes: [{ x: 0, y: 0, width: 500, height: 300 }] };
  });

  const pending = readComponentExploration(bus, query, { kind: "inventory" }, () => {});
  await Promise.resolve();
  expect(query.componentHighlight.mock.calls.map(([id]) => id)).toEqual(["root"]);
  await vi.runAllTimersAsync();
  await expect(pending).resolves.toMatchObject({
    components: [{ id: "root" }, { id: "reader" }],
    boxes: [{ componentId: "root" }, { componentId: "reader" }],
    truncated: false,
  });
  expect(query.componentHighlight.mock.calls.map(([id]) => id)).toEqual(["root", "reader"]);
  expect(snapshots).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it.each(["replacement-id", "changed-use-site"])(
  "drops withdrawn geometry after a %s in the task gap without measuring new targets",
  async (change) => {
    const advance = controlledClock();
    const { bus, records, query } = fixture();
    const [root, reader] = records;
    if (!root || !reader) throw new Error("Expected the two original fixture records");
    const snapshots = vi.spyOn(bus, "getPageSnapshot");
    const nextId = change === "replacement-id" ? "replacement" : "reader";
    const nextUseSiteId = `dus_${"c".repeat(32)}`;
    setTimeout(() => {
      bus.replaceComponentIndex({
        generation: 2,
        capturedAt: 2,
        records: [
          {
            ...root,
            childrenIds: [nextId],
            useSiteId: change === "changed-use-site" ? `dus_${"d".repeat(32)}` : root.useSiteId,
            lastSeenAt: 2,
          },
          { ...reader, id: nextId, useSiteId: nextUseSiteId, lastSeenAt: 2 },
        ],
      });
    }, 0);
    query.componentHighlight.mockImplementation(async (componentId) => {
      advance(100);
      return { componentId, boxes: [{ x: 0, y: 0, width: 500, height: 300 }] };
    });

    const pending = readComponentExploration(bus, query, { kind: "inventory" }, () => {});
    await Promise.resolve();
    expect(query.componentHighlight.mock.calls.map(([id]) => id)).toEqual(["root"]);
    await vi.runAllTimersAsync();
    const inventory = await pending;
    expect(inventory).toMatchObject({
      components: [{ id: "root" }, { id: nextId }],
      boxes: change === "replacement-id" ? [{ componentId: "root" }] : [],
      truncated: change === "replacement-id",
    });
    expect(query.componentHighlight.mock.calls.map(([id]) => id)).toEqual(["root"]);
    expect(snapshots).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  },
);

it("avoids scheduling after the final target or for short inventories", async () => {
  const advance = controlledClock();
  const { bus, records, query } = fixture();
  const scheduled = vi.spyOn(globalThis, "setTimeout");
  await readComponentExploration(bus, query, { kind: "inventory" }, () => {});
  expect(scheduled).not.toHaveBeenCalled();

  const root = records[0];
  if (!root) throw new Error("Expected the original fixture root");
  bus.replaceComponentIndex({
    generation: 2,
    capturedAt: 2,
    records: [{ ...root, childrenIds: [], lastSeenAt: 2 }],
  });
  query.componentHighlight.mockImplementation(async (componentId) => {
    advance(1000);
    return { componentId, boxes: [{ x: 0, y: 0, width: 500, height: 300 }] };
  });
  await expect(
    readComponentExploration(bus, query, { kind: "inventory" }, () => {}),
  ).resolves.toMatchObject({ components: [{ id: "root" }] });
  expect(scheduled).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it("preserves the 1000-record graph and ordered 200-target geometry bounds", async () => {
  controlledClock();
  const { bus, records, query } = fixture();
  const [root, reader] = records;
  if (!root || !reader) throw new Error("Expected the original fixture root and child");
  const children = Array.from({ length: 1099 }, (_, index) => ({
    ...reader,
    id: `reader-${String(index).padStart(4, "0")}`,
  }));
  bus.replaceComponentIndex({
    generation: 2,
    capturedAt: 2,
    records: [{ ...root, childrenIds: children.map((child) => child.id) }, ...children],
  });

  const inventory = await readComponentExploration(
    bus,
    query,
    { kind: "inventory", technical: true },
    () => {},
  );
  expect(inventory.kind).toBe("inventory");
  if (inventory.kind !== "inventory") throw new Error("Expected the structural inventory");
  expect(inventory.components).toHaveLength(1000);
  expect(inventory.truncated).toBe(true);
  expect(query.componentHighlight.mock.calls.map(([id]) => id)).toEqual(
    inventory.components.slice(0, 200).map((component) => component.id),
  );
  expect(inventory.boxes.length).toBeLessThanOrEqual(200);
  expect(vi.getTimerCount()).toBe(0);
});
