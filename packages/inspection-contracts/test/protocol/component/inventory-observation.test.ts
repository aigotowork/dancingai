import { describe, expect, it } from "vitest";
import {
  COMPONENT_INVENTORY_OBSERVATION_SEMANTICS,
  ComponentInventoryObservationParamsSchema,
  correlateInspectionResult,
  type InventoryGeometryObservationV1,
  InventoryGeometryObservationV1Schema,
  inspectionContract,
  isComponentExplorationResult,
  isComponentInventoryObservationParams,
  isInventoryGeometryObservationV1,
  isRpcDataValue,
  RPC_METHODS,
  validateComponentInventoryObservationRequest,
} from "../../../src/protocol/index.js";

const params = { observationId: "observation-original" };
const site = (index: number) => `dus_${index.toString(16).padStart(32, "0")}`;
const rect = { x: 0.5, y: 1.25, width: 20.75, height: 10.5 };
function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("Expected a present fixture value");
  return value;
}
function fixture(): InventoryGeometryObservationV1 {
  return {
    semantics: COMPONENT_INVENTORY_OBSERVATION_SEMANTICS,
    observationId: params.observationId,
    inventory: {
      kind: "inventory",
      components: [
        {
          id: "parent",
          useSiteId: site(1),
          displayName: "Wrapper",
          childCount: 1,
          flags: {},
          lastSeenAt: 1,
        },
        {
          id: "child",
          useSiteId: site(2),
          displayName: "Counter",
          parentId: "parent",
          childCount: 0,
          flags: {},
          lastSeenAt: 1,
        },
      ],
      boxes: [
        { componentId: "parent", box: { ...rect }, basis: "descendant-dom" },
        { componentId: "child", box: { ...rect }, basis: "component-dom" },
      ],
      truncated: false,
    },
    observation: {
      startedAt: 1794454326640,
      durationMs: 5,
      groups: [
        {
          unitIndex: 0,
          rootGroups: 1,
          association: { startMs: 0.25, endMs: 1.5 },
          geometry: { startMs: 1.75, endMs: 4 },
        },
      ],
    },
    geometry: {
      outcomes: [
        {
          componentId: "parent",
          useSiteId: site(1),
          groupIndex: 0,
          status: "unmeasurable",
          reason: "no-eligible-root",
          roots: { sampled: 0, measured: 0, truncated: false },
          rect: null,
        },
        {
          componentId: "child",
          useSiteId: site(2),
          groupIndex: 0,
          status: "mounted-candidate",
          reason: null,
          roots: { sampled: 1, measured: 1, truncated: false },
          rect: { ...rect },
        },
      ],
    },
    coverage: {
      initialComponentCount: 2,
      graphTruncated: false,
      targetLimitReached: false,
      unobservedComponents: 0,
      incompleteGroups: 0,
    },
  };
}
function fullInventory(): InventoryGeometryObservationV1 {
  const value = fixture();
  value.inventory.components = Array.from({ length: 1000 }, (_, index) => ({
    id: `component-${index}`,
    useSiteId: site(index),
    displayName: "Item",
    childCount: 0,
    flags: {},
    lastSeenAt: 1,
  }));
  value.geometry.outcomes = value.inventory.components.slice(0, 200).map((component, index) => ({
    componentId: component.id,
    useSiteId: component.useSiteId,
    groupIndex: Math.floor(index / 32),
    status: "mounted-candidate",
    reason: null,
    roots: { sampled: 1, measured: 1, truncated: false },
    rect: { ...rect },
  }));
  value.inventory.boxes = value.geometry.outcomes.map((target) => ({
    componentId: target.componentId,
    box: { ...rect },
    basis: "component-dom",
  }));
  value.observation.groups = Array.from({ length: 7 }, (_, index) => ({
    unitIndex: index,
    rootGroups: 1,
    association: { startMs: index * 3, endMs: index * 3 + 1 },
    geometry: { startMs: index * 3 + 1, endMs: index * 3 + 2 },
  }));
  value.observation.durationMs = 21;
  value.coverage = {
    initialComponentCount: 1000,
    graphTruncated: false,
    targetLimitReached: true,
    unobservedComponents: 800,
    incompleteGroups: 0,
  };
  value.inventory.truncated = true;
  return value;
}

describe("explicit inventory association-before-geometry v1", () => {
  it("preserves original inventory, correlated identity and distinct old/new results", () => {
    const value = fixture();
    expect(isInventoryGeometryObservationV1(value, params)).toBe(true);
    expect(InventoryGeometryObservationV1Schema.safeParse(value).success).toBe(true);
    expect(isComponentExplorationResult(value.inventory, { kind: "inventory" })).toBe(true);
    expect(isComponentExplorationResult(value, { kind: "inventory" })).toBe(false);
    expect(isInventoryGeometryObservationV1(value.inventory, params)).toBe(false);
    expect(isInventoryGeometryObservationV1(value, { observationId: "another-request" })).toBe(
      false,
    );
    expect(
      correlateInspectionResult(
        inspectionContract[RPC_METHODS.getComponentInventoryObservation],
        value,
        params,
        { sessionId: "session" },
      ),
    ).toBe(true);
    expect(
      correlateInspectionResult(
        inspectionContract[RPC_METHODS.getComponentInventoryObservation],
        value,
        { observationId: "other" },
        {},
      ),
    ).toBe(false);
  });

  it("requires explicit params and preserves omission/strict data boundaries", () => {
    expect(isComponentInventoryObservationParams(params)).toBe(true);
    expect(isComponentInventoryObservationParams({ ...params, technical: false })).toBe(true);
    for (const invalid of [
      {},
      { kind: "inventory" },
      { ...params, kind: "inventory" },
      { ...params, technical: undefined },
      { ...params, componentId: "child" },
      { ...params, observationId: " padded " },
      { ...params, observationId: "x".repeat(257) },
    ]) {
      expect(isComponentInventoryObservationParams(invalid)).toBe(false);
      expect(ComponentInventoryObservationParamsSchema.safeParse(invalid).success).toBe(false);
    }
    let reads = 0;
    const accessor = Object.defineProperty({}, "observationId", {
      enumerable: true,
      get() {
        reads++;
        return params.observationId;
      },
    });
    expect(isComponentInventoryObservationParams(accessor)).toBe(false);
    const hidden = Object.defineProperty({ ...params }, "privateRoot", {
      value: {},
      enumerable: false,
    });
    expect(isComponentInventoryObservationParams(hidden)).toBe(false);
    const value = fixture();
    Object.defineProperty(value.geometry, "rawError", {
      enumerable: true,
      get() {
        reads++;
        return "private";
      },
    });
    expect(isInventoryGeometryObservationV1(value, params)).toBe(false);
    expect(reads).toBe(0);
    expect(
      isInventoryGeometryObservationV1(
        { ...fixture(), semantics: "association-before-geometry/v2" },
        params,
      ),
    ).toBe(false);
  });

  it("enforces association-before-geometry and one finite page clock", () => {
    const edits: Array<(value: InventoryGeometryObservationV1) => void> = [
      (value) => {
        value.observation.startedAt = Infinity;
      },
      (value) => {
        value.observation.durationMs = -1;
      },
      (value) => {
        required(value.observation.groups[0]).association.endMs = 2;
      },
      (value) => {
        required(required(value.observation.groups[0]).geometry).endMs = 6;
      },
      (value) => {
        required(required(value.observation.groups[0]).geometry).startMs = NaN;
      },
      (value) => {
        required(value.observation.groups[0]).unitIndex = 1;
      },
      (value) => {
        required(value.observation.groups[0]).rootGroups = 3;
      },
      (value) => {
        required(value.geometry.outcomes[1]).groupIndex = 1;
      },
    ];
    for (const edit of edits) {
      const value = fixture();
      edit(value);
      expect(isInventoryGeometryObservationV1(value, params)).toBe(false);
    }
    const overlapping = fullInventory();
    required(overlapping.observation.groups[1]).association.startMs = 1;
    expect(isInventoryGeometryObservationV1(overlapping, params)).toBe(false);
  });

  it("keeps unsupported, stale, not-found and unobserved gaps explicit", () => {
    for (const [status, reason] of [
      ["unsupported", "membership-mismatch"],
      ["stale", "association-invalidated"],
      ["not-found", "unmounted"],
      ["not-observed", "index-not-ready"],
    ] as const) {
      const value = fixture(),
        target = required(value.geometry.outcomes[1]);
      Object.assign(target, {
        status,
        reason,
        rect: null,
        groupIndex: status === "not-observed" ? null : 0,
        roots: { sampled: 0, measured: 0, truncated: false },
      });
      value.inventory.boxes = [];
      expect(isInventoryGeometryObservationV1(value, params)).toBe(true);
      target.reason = "no-eligible-root";
      expect(isInventoryGeometryObservationV1(value, params)).toBe(false);
    }
    const incomplete = fixture();
    required(incomplete.observation.groups[0]).geometry = null;
    incomplete.coverage.incompleteGroups = 1;
    incomplete.inventory.boxes = [];
    for (const target of incomplete.geometry.outcomes)
      Object.assign(target, {
        status: "stale",
        reason: "index-changed",
        rect: null,
        roots: { sampled: 0, measured: 0, truncated: false },
      });
    expect(isInventoryGeometryObservationV1(incomplete, params)).toBe(true);
    for (const target of incomplete.geometry.outcomes)
      Object.assign(target, { status: "not-observed", reason: "index-not-ready" });
    required(incomplete.observation.groups[0]).rootGroups = 0;
    expect(isInventoryGeometryObservationV1(incomplete, params)).toBe(true);
    incomplete.coverage.incompleteGroups = 0;
    expect(isInventoryGeometryObservationV1(incomplete, params)).toBe(false);
  });

  it("rejects stale boxes, changed use-sites and fabricated descendant unions", () => {
    const wrongUnion = fixture();
    required(wrongUnion.inventory.boxes[0]).box.x++;
    expect(isInventoryGeometryObservationV1(wrongUnion, params)).toBe(false);
    const wrongBasis = fixture();
    required(wrongBasis.inventory.boxes[0]).basis = "component-dom";
    expect(isInventoryGeometryObservationV1(wrongBasis, params)).toBe(false);
    const stale = fixture();
    Object.assign(required(stale.geometry.outcomes[1]), {
      status: "stale",
      reason: "index-changed",
      rect: null,
    });
    expect(isInventoryGeometryObservationV1(stale, params)).toBe(false);
    const replaced = fixture();
    required(replaced.inventory.components[1]).useSiteId = site(3);
    expect(isInventoryGeometryObservationV1(replaced, params)).toBe(false);
    Object.assign(required(replaced.geometry.outcomes[1]), {
      status: "discarded",
      reason: "use-site-changed",
      rect: null,
    });
    replaced.inventory.boxes = [];
    replaced.coverage.unobservedComponents = 1;
    replaced.inventory.truncated = true;
    expect(isInventoryGeometryObservationV1(replaced, params)).toBe(true);
    const cycle = fixture();
    required(cycle.inventory.components[0]).parentId = "child";
    expect(isInventoryGeometryObservationV1(cycle, params)).toBe(false);
  });

  it("preserves observed direct fractions while reducing descendant edges", () => {
    const value = fixture(),
      box = { x: 0.1, y: 0.1, width: 0.2, height: 0.2 };
    required(value.geometry.outcomes[1]).rect = box;
    required(value.inventory.boxes[1]).box = { ...box };
    required(value.inventory.boxes[0]).box = {
      x: box.x,
      y: box.y,
      width: box.x + box.width - box.x,
      height: box.y + box.height - box.y,
    };
    expect(isInventoryGeometryObservationV1(value, params)).toBe(true);
  });

  it("retains 200 targets and 1000 graph nodes with strict counts/coverage/root limits", () => {
    expect(isInventoryGeometryObservationV1(fullInventory(), params)).toBe(true);
    const edits: Array<(value: InventoryGeometryObservationV1) => void> = [
      (value) => {
        value.geometry.outcomes.pop();
      },
      (value) => {
        value.geometry.outcomes.push({
          ...required(value.geometry.outcomes[0]),
          componentId: "extra",
        });
      },
      (value) => {
        value.inventory.components.push({
          ...required(value.inventory.components[0]),
          id: "extra",
        });
      },
      (value) => {
        required(value.geometry.outcomes[1]).componentId = required(
          value.geometry.outcomes[0],
        ).componentId;
      },
      (value) => {
        required(value.geometry.outcomes[0]).roots.sampled = 17;
      },
      (value) => {
        required(value.geometry.outcomes[0]).roots.measured = 2;
      },
      (value) => {
        value.coverage.unobservedComponents = 0;
      },
      (value) => {
        value.coverage.targetLimitReached = false;
      },
      (value) => {
        value.inventory.truncated = false;
      },
    ];
    for (const edit of edits) {
      const value = fullInventory();
      edit(value);
      expect(isInventoryGeometryObservationV1(value, params)).toBe(false);
    }
    const partialRoots = fixture();
    required(partialRoots.geometry.outcomes[1]).roots = {
      sampled: 16,
      measured: 12,
      truncated: true,
    };
    expect(isInventoryGeometryObservationV1(partialRoots, params)).toBe(true);
  });

  it("counts UTF-8 JSON bytes independently of graph/target limits", () => {
    const value = fullInventory();
    for (const component of value.inventory.components) {
      component.displayName = "界".repeat(128);
      component.source = { file: "src/" + "界".repeat(600) + ".tsx", line: 1 };
    }
    expect(isRpcDataValue(value)).toBe(true);
    expect(isComponentExplorationResult(value.inventory, { kind: "inventory" })).toBe(true);
    expect(isInventoryGeometryObservationV1(value, params)).toBe(false);
  });

  it("validates explicit wire method/session before dispatch", () => {
    const request = {
      type: "request" as const,
      id: "request",
      method: RPC_METHODS.getComponentInventoryObservation,
      sessionId: "session",
      params,
    };
    expect(validateComponentInventoryObservationRequest(request).ok).toBe(true);
    const invalidRequests: import("../../../src/protocol/index.js").RpcRequest[] = [
      { ...request, method: RPC_METHODS.getComponentExploration },
      { ...request, sessionId: "" },
      { ...request, params: { kind: "inventory" } },
    ];
    for (const invalid of invalidRequests)
      expect(validateComponentInventoryObservationRequest(invalid).ok).toBe(false);
  });
});
