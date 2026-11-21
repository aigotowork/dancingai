/** Preserve supplied observation evidence without granting current highlight or hit authority. */
import type { ComponentGeometryObservation, ExplorationInventory } from "./contracts.js";
import { projectExplorationComponents } from "./hierarchy.js";

export function observationInventory(
  observation: ComponentGeometryObservation,
): ExplorationInventory {
  if (observation.semantics !== "association-before-geometry/v1")
    throw new Error("Unsupported component geometry observation");
  const inventory = observation.inventory;
  const semantic = new Set(
    projectExplorationComponents(inventory.components).map((node) => node.id),
  );
  const missing = observation.geometry.outcomes.filter(
    (target) => target.status !== "mounted-candidate",
  ).length;
  return {
    basis: "runtime-observation",
    observation,
    gaps: [
      "本轮位置候选；测量时组件归属未知，当前位置请重新定位。",
      `目标缺口 ${missing}；图中未观察 ${observation.coverage.unobservedComponents}；未完成单元 ${observation.coverage.incompleteGroups}。`,
    ],
    truncated: inventory.truncated,
    nodes: inventory.components.map((node) => ({
      id: node.id,
      label: node.displayName,
      semantic: semantic.has(node.id),
      ...(node.parentId ? { parentId: node.parentId } : {}),
      ...(node.source ? { source: node.source } : {}),
    })),
    boxes: inventory.boxes.map((item) => ({ nodeId: item.componentId, box: item.box })),
  };
}
