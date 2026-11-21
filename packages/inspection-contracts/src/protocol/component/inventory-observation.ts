/** Bounded copied association observations, never current DOM or operation authority. */
import {
  ComponentInventoryObservationParamsSchema,
  InventoryGeometryObservationV1Schema,
  MAX_INVENTORY_OBSERVATION_BYTES,
  MAX_INVENTORY_OBSERVATION_TARGETS,
} from "../schema/inventory-observation.js";
import { RPC_METHODS } from "../transport/catalog.js";
import { isRpcRequest, type RpcRequest } from "../transport/envelope.js";
import { invalidParamsResult, type RpcError } from "../transport/errors.js";
import { isRpcDataValue } from "../transport/json.js";
import { isComponentExplorationResult } from "./exploration.js";

export type ComponentInventoryObservationParams = import("zod").infer<
  typeof ComponentInventoryObservationParamsSchema
>;
export type InventoryGeometryObservationV1 = import("zod").infer<
  typeof InventoryGeometryObservationV1Schema
>;
export type InventoryGeometryOutcome =
  InventoryGeometryObservationV1["geometry"]["outcomes"][number];
export type InventoryObservationGroup =
  InventoryGeometryObservationV1["observation"]["groups"][number];
export type InventoryObservationCoverage = InventoryGeometryObservationV1["coverage"];
type Rect = NonNullable<InventoryGeometryOutcome["rect"]>;

export function isComponentInventoryObservationParams(
  value: unknown,
): value is ComponentInventoryObservationParams {
  try {
    return (
      isRpcDataValue(value) && ComponentInventoryObservationParamsSchema.safeParse(value).success
    );
  } catch {
    return false;
  }
}

export function isInventoryGeometryObservationV1(
  value: unknown,
  params: ComponentInventoryObservationParams,
): value is InventoryGeometryObservationV1 {
  try {
    if (!isComponentInventoryObservationParams(params) || !isRpcDataValue(value)) return false;
    const result = InventoryGeometryObservationV1Schema.safeParse(value);
    return result.success && result.data.observationId === params.observationId;
  } catch {
    return false;
  }
}

/** Shape is owned by the native schema; this refinement checks interdependent facts. */
export function checkInventoryGeometryObservationConstraints(value: unknown): boolean {
  try {
    if (
      !isRpcDataValue(value) ||
      new TextEncoder().encode(JSON.stringify(value)).byteLength > MAX_INVENTORY_OBSERVATION_BYTES
    )
      return false;
    const result = value as InventoryGeometryObservationV1;
    const { inventory, observation, geometry, coverage } = result;
    if (
      !isComponentExplorationResult(inventory, { kind: "inventory" }) ||
      inventory.kind !== "inventory"
    )
      return false;
    const components = new Map(inventory.components.map((component) => [component.id, component]));
    const targets = new Map<string, InventoryGeometryOutcome>();
    const groupCounts = observation.groups.map(() => 0);
    const direct = new Map<string, Rect>();
    let survivingTargets = 0;
    let previousEnd = 0;
    for (const [index, group] of observation.groups.entries()) {
      if (
        group.unitIndex !== index ||
        !interval(group.association, observation.durationMs) ||
        group.association.startMs < previousEnd
      )
        return false;
      if (
        group.geometry !== null &&
        (!interval(group.geometry, observation.durationMs) ||
          group.geometry.startMs < group.association.endMs)
      )
        return false;
      previousEnd = group.geometry?.endMs ?? group.association.endMs;
    }
    for (const target of geometry.outcomes) {
      if (
        targets.has(target.componentId) ||
        target.componentId === target.useSiteId ||
        target.roots.measured > target.roots.sampled
      )
        return false;
      targets.set(target.componentId, target);
      const component = components.get(target.componentId);
      const survives = component?.useSiteId === target.useSiteId;
      if (survives) survivingTargets++;
      const group = target.groupIndex === null ? undefined : observation.groups[target.groupIndex];
      if (target.groupIndex !== null) {
        if (!group) return false;
        groupCounts[target.groupIndex] = (groupCounts[target.groupIndex] ?? 0) + 1;
      }
      if (target.roots.sampled > 0 && (!group || group.geometry === null)) return false;
      if (
        (target.roots.sampled > 0 || target.roots.truncated) &&
        (!group || group.rootGroups === 0)
      )
        return false;
      if (target.status === "mounted-candidate") {
        if (
          target.reason !== null ||
          !survives ||
          !group?.geometry ||
          !target.rect ||
          target.roots.measured < 1
        )
          return false;
        direct.set(target.componentId, target.rect);
      } else {
        if (target.rect !== null || !reasonFor(target)) return false;
        if (target.status === "unmeasurable" && (!group?.geometry || target.roots.measured !== 0))
          return false;
        if (
          ["not-found", "unsupported", "not-observed"].includes(target.status) &&
          (target.roots.sampled !== 0 || target.roots.truncated)
        )
          return false;
        if (target.status === "not-observed" && group?.geometry != null) return false;
        if (
          target.status === "discarded" &&
          (survives ||
            (target.reason === "not-in-final-graph" && component !== undefined) ||
            (target.reason === "use-site-changed" &&
              (!component || component.useSiteId === target.useSiteId)))
        )
          return false;
      }
    }
    if (
      groupCounts.some(
        (count, index) =>
          count === 0 || (observation.groups[index]?.rootGroups ?? Infinity) > count,
      ) ||
      geometry.outcomes.length !==
        Math.min(coverage.initialComponentCount, MAX_INVENTORY_OBSERVATION_TARGETS) ||
      coverage.targetLimitReached !==
        coverage.initialComponentCount > MAX_INVENTORY_OBSERVATION_TARGETS ||
      coverage.unobservedComponents !== inventory.components.length - survivingTargets ||
      coverage.incompleteGroups !==
        observation.groups.filter((group) => group.geometry === null).length ||
      ((coverage.graphTruncated ||
        coverage.targetLimitReached ||
        coverage.unobservedComponents > 0) &&
        !inventory.truncated)
    )
      return false;

    // Linear forest reduction: only surviving direct candidate rectangles may form unions.
    // This checks output association, not whether a DOM read really happened at a claimed time.
    const remaining = new Map(inventory.components.map((component) => [component.id, 0]));
    for (const component of inventory.components) {
      if (component.parentId && components.has(component.parentId))
        remaining.set(component.parentId, (remaining.get(component.parentId) ?? 0) + 1);
    }
    const pending = inventory.components
      .filter((component) => remaining.get(component.id) === 0)
      .map((component) => component.id);
    const edges = new Map(
      [...direct].map(([id, box]) => [
        id,
        {
          left: box.x,
          top: box.y,
          right: box.x + box.width,
          bottom: box.y + box.height,
        },
      ]),
    );
    let visited = 0;
    while (pending.length) {
      const id = pending.pop();
      if (id === undefined) break;
      visited++;
      const parentId = components.get(id)?.parentId;
      if (!parentId || !components.has(parentId)) continue;
      const box = edges.get(id),
        parent = edges.get(parentId);
      if (box)
        edges.set(
          parentId,
          parent
            ? {
                left: Math.min(parent.left, box.left),
                top: Math.min(parent.top, box.top),
                right: Math.max(parent.right, box.right),
                bottom: Math.max(parent.bottom, box.bottom),
              }
            : { ...box },
        );
      const count = (remaining.get(parentId) ?? 0) - 1;
      remaining.set(parentId, count);
      if (count === 0) pending.push(parentId);
    }
    if (visited !== components.size) return false;
    return inventory.boxes.every((item) => {
      const bounds = edges.get(item.componentId),
        own = direct.get(item.componentId);
      const directBasis =
        own !== undefined &&
        bounds !== undefined &&
        bounds.left === own.x &&
        bounds.top === own.y &&
        bounds.right === own.x + own.width &&
        bounds.bottom === own.y + own.height;
      const box = directBasis
        ? own
        : bounds && {
            x: bounds.left,
            y: bounds.top,
            width: bounds.right - bounds.left,
            height: bounds.bottom - bounds.top,
          };
      return (
        box !== undefined &&
        equalRect(item.box, box) &&
        item.basis === (directBasis ? "component-dom" : "descendant-dom")
      );
    });
  } catch {
    return false;
  }
}

export function validateComponentInventoryObservationRequest(request: RpcRequest):
  | {
      ok: true;
      method: typeof RPC_METHODS.getComponentInventoryObservation;
      params: ComponentInventoryObservationParams;
    }
  | { ok: false; error: RpcError } {
  if (!isRpcRequest(request)) return invalidParamsResult("Invalid inventory observation request");
  if (request.method !== RPC_METHODS.getComponentInventoryObservation)
    return {
      ok: false,
      error: { code: "METHOD_NOT_FOUND", message: "Method is not an inventory observation" },
    };
  if (
    typeof request.sessionId !== "string" ||
    !request.sessionId.trim() ||
    !isComponentInventoryObservationParams(request.params)
  )
    return invalidParamsResult("Invalid inventory observation request");
  // Capture primitive association inputs before a custom handler can mutate its params.
  return {
    ok: true,
    method: RPC_METHODS.getComponentInventoryObservation,
    params: {
      observationId: request.params.observationId,
      ...(typeof request.params.technical === "boolean"
        ? { technical: request.params.technical }
        : {}),
    },
  };
}

function interval(value: { startMs: number; endMs: number }, duration: number): boolean {
  return value.startMs <= value.endMs && value.endMs <= duration;
}
function reasonFor(target: InventoryGeometryOutcome): boolean {
  switch (target.status) {
    case "not-found":
      return target.reason === "component-not-found" || target.reason === "unmounted";
    case "unsupported":
      return [
        "association-unsupported",
        "invalid-layout",
        "membership-mismatch",
        "traversal-limit",
        "provider-unavailable",
      ].some((reason) => reason === target.reason);
    case "stale":
      return (
        target.reason === "association-invalidated" ||
        target.reason === "index-changed" ||
        target.reason === "index-not-ready"
      );
    case "unmeasurable":
      return target.reason === "no-eligible-root" || target.reason === "no-valid-rect";
    case "not-observed":
      return target.reason === "index-not-ready" || target.reason === "index-unavailable";
    case "discarded":
      return target.reason === "not-in-final-graph" || target.reason === "use-site-changed";
    default:
      return false;
  }
}
function equalRect(left: Rect, right: Rect): boolean {
  return (
    left.x === right.x &&
    left.y === right.y &&
    left.width === right.width &&
    left.height === right.height
  );
}
