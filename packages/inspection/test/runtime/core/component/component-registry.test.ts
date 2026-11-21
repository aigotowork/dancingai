import type { ComponentIndexRecord } from "@dancingai/inspection-contracts/values";
import { describe, expect, it } from "vitest";
import { ComponentRegistry } from "../../../../src/runtime/core/component/component-registry.js";
import {
  ComponentDebugBus,
  ComponentIndexSnapshotError,
  ComponentQueryInputError,
} from "../../../../src/runtime/core/index.js";

const SITE_A = "dus_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const SITE_B = "dus_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const SITE_C = "dus_cccccccccccccccccccccccccccccccc";

function siteFor(id: string): string {
  if (id === "root") return SITE_A;
  if (id === "child") return SITE_B;
  return SITE_C;
}

function generatedSite(index: number): string {
  return `dus_${index.toString(16).padStart(32, "0")}`;
}

function component(
  input: Partial<ComponentIndexRecord> & Pick<ComponentIndexRecord, "id" | "displayName">,
): ComponentIndexRecord {
  const { id, displayName, useSiteId, ...rest } = input;
  return {
    id,
    useSiteId: useSiteId ?? siteFor(id),
    displayName,
    childrenIds: [],
    flags: {},
    lastSeenAt: 1,
    ...rest,
  };
}

function snapshot(
  generation: number,
  records: readonly ComponentIndexRecord[],
  capturedAt = generation * 10,
) {
  return { generation, capturedAt, records };
}

function expectSnapshotError(
  action: () => unknown,
  code: ComponentIndexSnapshotError["code"],
): void {
  let caught: unknown;
  try {
    action();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ComponentIndexSnapshotError);
  expect(caught).toMatchObject({ code });
}

function required<T>(value: T | undefined): T {
  expect(value).toBeDefined();
  if (value === undefined) throw new Error("Expected test value to be defined");
  return value;
}

describe("ComponentRegistry Phase 2 snapshots", () => {
  it("commits complete generations atomically and removes omitted records", () => {
    const registry = new ComponentRegistry();
    const root = component({ id: "root", displayName: "Page", childrenIds: ["child"] });
    const child = component({ id: "child", displayName: "Child", parentId: "root" });

    expect(registry.replaceAll(snapshot(1, [child, root]))).toEqual({
      status: "committed",
      generation: 1,
      previousGeneration: 0,
      componentCount: 2,
      removedCount: 0,
    });
    expect(registry.replaceAll(snapshot(2, [{ ...root, childrenIds: [] }]))).toMatchObject({
      status: "committed",
      generation: 2,
      componentCount: 1,
      removedCount: 1,
    });
    expect(registry.getComponentSummary("child")).toEqual({
      status: "not-found",
      componentId: "child",
    });
  });

  it("rejects stale generations before validating their records", () => {
    const registry = new ComponentRegistry();
    registry.replaceAll(snapshot(2, [component({ id: "root", displayName: "Page" })]));

    expect(registry.replaceAll({ generation: 1, capturedAt: -1, records: "bad" as never })).toEqual(
      {
        status: "stale",
        generation: 1,
        currentGeneration: 2,
      },
    );
    expect(registry.generation).toBe(2);
  });

  it("rolls back every invalid candidate", () => {
    const registry = new ComponentRegistry();
    registry.replaceAll(snapshot(1, [component({ id: "root", displayName: "Page" })], 101));
    const before = registry.getPageSnapshot();

    const invalid = component({ id: "child", displayName: "Child", parentId: "missing" });
    expectSnapshotError(() => registry.replaceAll(snapshot(2, [invalid])), "missing-parent");
    expect(registry.generation).toBe(1);
    expect(registry.getPageSnapshot()).toEqual(before);
  });

  it("validates the complete envelope without advancing state", () => {
    const registry = new ComponentRegistry({ recordLimit: 1 });
    registry.replaceAll(snapshot(1, [component({ id: "root", displayName: "Page" })], 101));
    const before = registry.getPageSnapshot();

    expectSnapshotError(
      () => registry.replaceAll({ generation: 0, capturedAt: 1, records: [] }),
      "invalid-generation",
    );
    expectSnapshotError(
      () => registry.replaceAll({ generation: 2, capturedAt: -1, records: [] }),
      "invalid-captured-at",
    );
    expectSnapshotError(
      () =>
        registry.replaceAll(
          snapshot(2, [
            component({ id: "root", displayName: "Page" }),
            component({ id: "child", displayName: "Child" }),
          ]),
        ),
      "record-limit-exceeded",
    );
    expectSnapshotError(
      () => registry.replaceAll(snapshot(2, [component({ id: "root", displayName: "" })])),
      "invalid-record",
    );
    expect(registry.generation).toBe(1);
    expect(registry.getPageSnapshot()).toEqual(before);
  });

  it.each([
    [
      "duplicate-id",
      [
        component({ id: "root", displayName: "Page" }),
        component({ id: "root", displayName: "Page" }),
      ],
    ],
    ["missing-child", [component({ id: "root", displayName: "Page", childrenIds: ["child"] })]],
    [
      "inconsistent-relation",
      [
        component({ id: "root", displayName: "Page" }),
        component({ id: "child", displayName: "Child", parentId: "root" }),
      ],
    ],
    [
      "cycle",
      [
        component({
          id: "a",
          displayName: "A",
          useSiteId: SITE_A,
          parentId: "b",
          childrenIds: ["b"],
        }),
        component({
          id: "b",
          displayName: "B",
          useSiteId: SITE_B,
          parentId: "a",
          childrenIds: ["a"],
        }),
      ],
    ],
  ] as const)("rejects %s closed-graph violations", (code, records) => {
    const registry = new ComponentRegistry();
    expectSnapshotError(() => registry.replaceAll(snapshot(1, records)), code);
  });

  it("requires distinct canonical use-site and instance identities", () => {
    const registry = new ComponentRegistry();
    expectSnapshotError(
      () =>
        registry.replaceAll(
          snapshot(1, [component({ id: "root", displayName: "Page", useSiteId: "bad" })]),
        ),
      "invalid-use-site-id",
    );
    expectSnapshotError(
      () =>
        registry.replaceAll(
          snapshot(1, [component({ id: SITE_A, displayName: "Page", useSiteId: SITE_A })]),
        ),
      "identity-collision",
    );
    expectSnapshotError(
      () => registry.replaceAll(snapshot(1, [component({ id: "dus_bad", displayName: "Page" })])),
      "identity-collision",
    );
  });

  it("allows repeated instances with one definition but rejects conflicting facts", () => {
    const registry = new ComponentRegistry();
    const first = component({
      id: "one",
      displayName: "Row",
      useSiteId: SITE_A,
      source: { file: "src/rows.tsx", line: 4 },
      meta: { role: "row" },
    });
    const second = component({
      id: "two",
      displayName: "Row",
      useSiteId: SITE_A,
      source: { file: "src/rows.tsx", line: 4 },
      meta: { role: "row" },
    });
    registry.replaceAll(snapshot(1, [first, second]));
    expect(registry.searchComponents()).toMatchObject({
      components: [
        { id: "one", useSiteId: SITE_A },
        { id: "two", useSiteId: SITE_A },
      ],
    });

    expectSnapshotError(
      () => registry.replaceAll(snapshot(2, [first, { ...second, displayName: "Other" }])),
      "conflicting-use-site-definition",
    );
  });

  it.each([
    [
      "source presence",
      () =>
        component({
          id: "two",
          displayName: "Row",
          useSiteId: SITE_A,
          meta: { role: "row", tags: ["a", "b"] },
        }),
    ],
    [
      "source location",
      () =>
        component({
          id: "two",
          displayName: "Row",
          useSiteId: SITE_A,
          source: { file: "src/rows.tsx", line: 5 },
          meta: { role: "row", tags: ["a", "b"] },
        }),
    ],
    [
      "meta presence",
      () =>
        component({
          id: "two",
          displayName: "Row",
          useSiteId: SITE_A,
          source: { file: "src/rows.tsx", line: 4 },
        }),
    ],
    [
      "meta field",
      () =>
        component({
          id: "two",
          displayName: "Row",
          useSiteId: SITE_A,
          source: { file: "src/rows.tsx", line: 4 },
          meta: { role: "other", tags: ["a", "b"] },
        }),
    ],
    [
      "tag order",
      () =>
        component({
          id: "two",
          displayName: "Row",
          useSiteId: SITE_A,
          source: { file: "src/rows.tsx", line: 4 },
          meta: { role: "row", tags: ["b", "a"] },
        }),
    ],
  ])("rejects repeated-definition conflicts in %s", (_label, createSecond) => {
    const registry = new ComponentRegistry();
    const facts = {
      displayName: "Row",
      useSiteId: SITE_A,
      source: { file: "src/rows.tsx", line: 4 },
      meta: { role: "row", tags: ["a", "b"] },
    };
    const first = component({ id: "one", ...facts });
    const second = createSecond();
    expectSnapshotError(
      () => registry.replaceAll(snapshot(1, [first, second])),
      "conflicting-use-site-definition",
    );
  });

  it("accepts empty and multi-root forests", () => {
    const registry = new ComponentRegistry();
    expect(registry.replaceAll(snapshot(1, []))).toMatchObject({
      status: "committed",
      componentCount: 0,
    });
    registry.replaceAll(
      snapshot(2, [
        component({ id: "z", displayName: "Zed", useSiteId: SITE_A }),
        component({ id: "a", displayName: "Alpha", useSiteId: SITE_B }),
      ]),
    );
    expect(registry.getPageSnapshot().components.map(({ id }) => id)).toEqual(["a", "z"]);
  });

  it("orders roots and children independently of input order and exposes bounded outcomes", () => {
    const registry = new ComponentRegistry();
    const rootA = component({
      id: "a",
      displayName: "Same",
      useSiteId: SITE_A,
      childrenIds: ["z", "y"],
    });
    const rootB = component({ id: "b", displayName: "Same", useSiteId: SITE_A });
    const childY = component({ id: "y", displayName: "Alpha", useSiteId: SITE_B, parentId: "a" });
    const childZ = component({ id: "z", displayName: "Beta", useSiteId: SITE_C, parentId: "a" });
    registry.replaceAll(snapshot(1, [childZ, rootB, childY, rootA], 77));

    expect(registry.getPageSnapshot({ limit: 1 })).toEqual({
      components: [expect.objectContaining({ id: "a" })],
      capturedAt: 77,
      truncated: true,
    });
    expect(registry.diveIntoComponent("a", { limit: 1 })).toMatchObject({
      status: "found",
      componentId: "a",
      children: [expect.objectContaining({ id: "y" })],
      truncated: true,
    });
    expect(registry.diveIntoComponent("leaf")).toEqual({
      status: "not-found",
      componentId: "leaf",
    });
    expect(registry.diveIntoComponent("b")).toEqual({
      status: "found",
      componentId: "b",
      children: [],
      truncated: false,
    });
    expect(registry.searchComponents({ text: "same", limit: 2 })).toMatchObject({
      components: [expect.objectContaining({ id: "a" }), expect.objectContaining({ id: "b" })],
      truncated: false,
    });
  });

  it("rejects invalid depth and limits instead of clamping", () => {
    const registry = new ComponentRegistry();
    expect(() => registry.getPageSnapshot({ depth: 0 as never })).toThrowError(
      ComponentQueryInputError,
    );
    expect(() => registry.getPageSnapshot({ depth: 2 as never })).toThrowError(
      ComponentQueryInputError,
    );
    expect(() => registry.searchComponents({ limit: 201 })).toThrowError(ComponentQueryInputError);
    expect(() => registry.diveIntoComponent("root", { limit: 0 })).toThrowError(
      ComponentQueryInputError,
    );
    expect(() => registry.searchComponents({ text: "   " })).toThrowError(ComponentQueryInputError);
    expect(() => registry.searchComponents({ text: "x".repeat(257) })).toThrowError(
      ComponentQueryInputError,
    );
  });

  it("applies the default, exact, and maximum query limits after filtering", () => {
    const registry = new ComponentRegistry();
    const records = Array.from({ length: 201 }, (_, index) =>
      component({
        id: `item-${index.toString().padStart(3, "0")}`,
        displayName: "Item",
        useSiteId: generatedSite(index + 1),
        flags: { hasState: index < 50 },
      }),
    );
    registry.replaceAll(snapshot(1, records));

    const defaultPage = registry.getPageSnapshot();
    expect(defaultPage.components).toHaveLength(50);
    expect(defaultPage.truncated).toBe(true);
    const maximumPage = registry.getPageSnapshot({ limit: 200 });
    expect(maximumPage.components).toHaveLength(200);
    expect(maximumPage.truncated).toBe(true);
    const exactSearch = registry.searchComponents({ hasState: true, limit: 50 });
    expect(exactSearch.components).toHaveLength(50);
    expect(exactSearch.truncated).toBe(false);
    const filteredSearch = registry.searchComponents({ hasState: false, limit: 1 });
    expect(filteredSearch.components).toHaveLength(1);
    expect(filteredSearch.truncated).toBe(true);

    const parent = component({
      id: "parent",
      displayName: "Parent",
      useSiteId: generatedSite(202),
      childrenIds: records.map(({ id }) => id),
    });
    const children = records.map((record) => ({ ...record, parentId: parent.id }));
    registry.replaceAll(snapshot(2, [parent, ...children]));
    const defaultDive = registry.diveIntoComponent(parent.id);
    expect(defaultDive).toMatchObject({ status: "found", truncated: true });
    if (defaultDive.status === "found") expect(defaultDive.children).toHaveLength(50);
    const maximumDive = registry.diveIntoComponent(parent.id, { limit: 200 });
    expect(maximumDive).toMatchObject({ status: "found", truncated: true });
    if (maximumDive.status === "found") expect(maximumDive.children).toHaveLength(200);

    const exactChildren = children.slice(0, 50);
    registry.replaceAll(
      snapshot(3, [
        { ...parent, childrenIds: exactChildren.map(({ id }) => id) },
        ...exactChildren,
      ]),
    );
    expect(registry.diveIntoComponent(parent.id, { limit: 50 })).toMatchObject({
      status: "found",
      children: { length: 50 },
      truncated: false,
    });
  });

  it("returns discriminated summary and source outcomes with defensive copies", () => {
    const registry = new ComponentRegistry();
    registry.replaceAll(
      snapshot(1, [
        component({
          id: "with",
          displayName: "With",
          source: { file: "src/with.tsx", line: 3 },
          useSiteId: SITE_A,
        }),
        component({
          id: "without",
          displayName: "Without",
          useSiteId: SITE_B,
          meta: { name: "Original", tags: ["stable"] },
          flags: { hasState: true },
        }),
      ]),
    );
    const summary = registry.getComponentSummary("with");
    expect(summary).toMatchObject({
      status: "found",
      component: { id: "with", useSiteId: SITE_A },
    });
    const source = registry.getComponentSource("with");
    expect(source).toEqual({
      status: "with-source",
      componentId: "with",
      useSiteId: SITE_A,
      source: { file: "src/with.tsx", line: 3 },
    });
    expect(registry.getComponentSource("without")).toEqual({
      status: "without-source",
      componentId: "without",
      useSiteId: SITE_B,
    });
    expect(registry.getComponentSource("missing")).toEqual({
      status: "not-found",
      componentId: "missing",
    });
    if (source.status === "with-source") source.source.line = 99;
    expect(registry.getComponentSource("with")).toMatchObject({
      status: "with-source",
      source: { line: 3 },
    });
    const withoutSummary = registry.getComponentSummary("without");
    if (withoutSummary.status === "found") {
      withoutSummary.component.meta?.tags?.push("mutated");
      withoutSummary.component.flags.hasState = false;
      withoutSummary.component.childrenIds.push("mutated");
    }
    expect(registry.getComponentSummary("without")).toMatchObject({
      status: "found",
      component: {
        meta: { tags: ["stable"] },
        flags: { hasState: true },
        childrenIds: [],
      },
    });
    expect(registry.getComponentSummary("missing")).toEqual({
      status: "not-found",
      componentId: "missing",
    });
    void required(summary);
  });
});

describe("ComponentDebugBus", () => {
  it("owns replacement and component-first query facade", () => {
    const capabilities = ["runtime-info", "component-index"];
    const bus = new ComponentDebugBus({ appName: "example", route: "/refund", capabilities });
    capabilities.push("mutated");
    bus.replaceComponentIndex(snapshot(1, [component({ id: "page", displayName: "RefundPage" })]));

    expect(bus.getRuntimeInfo()).toMatchObject({
      appName: "example",
      route: "/refund",
      componentCount: 1,
      capabilities: ["runtime-info", "component-index"],
    });
    expect(bus.getPageSnapshot().components[0]).toMatchObject({ id: "page", useSiteId: SITE_C });
  });

  it("registers dynamic capabilities with deterministic copied advertisement", () => {
    const bus = new ComponentDebugBus({ appName: "capabilities" });
    const releaseZ = bus.registerRuntimeCapability("zeta");
    const releaseA = bus.registerRuntimeCapability("alpha");

    expect(bus.getRuntimeInfo().capabilities).toEqual([
      "runtime-info",
      "component-index",
      "alpha",
      "zeta",
    ]);

    const info = bus.getRuntimeInfo();
    info.capabilities.push("mutated");
    expect(bus.getRuntimeInfo().capabilities).toEqual([
      "runtime-info",
      "component-index",
      "alpha",
      "zeta",
    ]);

    releaseZ();
    releaseA();
    expect(bus.getRuntimeInfo().capabilities).toEqual(["runtime-info", "component-index"]);
  });

  it("coalesces duplicate capability owners and releases only the caller lease", () => {
    const bus = new ComponentDebugBus({ appName: "capability-owners" });
    const releaseFirst = bus.registerRuntimeCapability("overlay-inspect");
    const releaseSecond = bus.registerRuntimeCapability("overlay-inspect");

    releaseFirst();
    expect(bus.getRuntimeInfo().capabilities).toEqual([
      "runtime-info",
      "component-index",
      "overlay-inspect",
    ]);

    releaseFirst();
    expect(bus.getRuntimeInfo().capabilities).toEqual([
      "runtime-info",
      "component-index",
      "overlay-inspect",
    ]);

    releaseSecond();
    expect(bus.getRuntimeInfo().capabilities).toEqual(["runtime-info", "component-index"]);
    releaseSecond();
    expect(bus.getRuntimeInfo().capabilities).toEqual(["runtime-info", "component-index"]);
  });

  it("keeps defaults stable when a caller leases a default capability", () => {
    const bus = new ComponentDebugBus({ appName: "capability-default" });
    const release = bus.registerRuntimeCapability("runtime-info");

    expect(bus.getRuntimeInfo().capabilities).toEqual(["runtime-info", "component-index"]);
    release();
    expect(bus.getRuntimeInfo().capabilities).toEqual(["runtime-info", "component-index"]);
  });

  it.each([
    "",
    " ",
    " overlay-inspect",
    "overlay-inspect ",
    "overlay\u0000inspect",
    "x".repeat(257),
    null,
    42,
  ])("rejects non-canonical capability names without mutating state: %p", (name) => {
    const bus = new ComponentDebugBus({ appName: "capability-validation" });

    expect(() => bus.registerRuntimeCapability(name as never)).toThrowError(TypeError);
    expect(bus.getRuntimeInfo().capabilities).toEqual(["runtime-info", "component-index"]);
  });
});
