import {checkComponentSummaryConstraints, isComponentSummary, type ComponentSummary} from "./query.js";
import {ComponentExplorationParamsSchema} from "../schema/component.js";
/** @aiPurpose Bound read-only page exploration without transferring DOM or granting component effects. */
import { hasOnlyKeys, isPlainRecord, isRuntimeComponentId } from "../internal/validation.js";
import { isJsonValue } from "../transport/json.js";
import { isComponentDetailResult, type ComponentDetailResult } from "./detail.js";
export type { ComponentDetailLane, ComponentRenderedRoot, ComponentDomDetail, ComponentDetailResult } from "./detail.js";

export type ComponentExplorationParams = import("zod").infer<typeof import("../schema/component.js").ComponentExplorationParamsSchema>;
export type ComponentExplorationResult = import("zod").infer<typeof import("../schema/component.js").ComponentExplorationResultSchema>;

/** @aiPurpose Validate explicit inventory or single-target hover input. @aiUsage Gate the Client handler before any index/state read. */
export function checkComponentExplorationParamsConstraints(value: unknown): value is ComponentExplorationParams {
  return isPlainRecord(value) && isJsonValue(value) && (
    value.kind === "inventory" ? hasOnlyKeys(value, ["kind", "technical"]) && (value.technical === undefined || typeof value.technical === "boolean") :
    (value.kind === "summary" || value.kind === "detail") && hasOnlyKeys(value, ["kind", "componentId"]) && isRuntimeComponentId(value.componentId)
  );
}
/** @aiPurpose Correlate finite observations to their requested target. @aiUsage Validate before exposing the result in a browser or page surface. */
export function isComponentExplorationResult(value: unknown, params: ComponentExplorationParams): value is ComponentExplorationResult {
  if (!checkComponentExplorationParamsConstraints(params) || !isPlainRecord(value) || !isJsonValue(value) || value.kind !== params.kind) return false;
  if (params.kind === "detail") return isComponentDetailResult(value, params.componentId);
  if (params.kind === "summary") return hasOnlyKeys(value, ["kind", "componentId", "state", "events"]) && value.componentId === params.componentId && lines(value.state) && lines(value.events);
  if (!hasOnlyKeys(value, ["kind", "components", "boxes", "truncated"]) || typeof value.truncated !== "boolean" || !Array.isArray(value.components) || value.components.length > 1000 || !value.components.every(checkComponentSummaryConstraints) || !Array.isArray(value.boxes) || value.boxes.length > 200) return false;
  const ids = new Set(value.components.map(component => checkComponentSummaryConstraints(component) ? component.id : "")), boxes = new Set<string>();
  if (ids.size !== value.components.length) return false;
  return value.boxes.every(item => {
    if (!isPlainRecord(item) || !hasOnlyKeys(item, ["componentId", "box", "basis"]) || (item.basis !== undefined && item.basis !== "component-dom" && item.basis !== "descendant-dom") || typeof item.componentId !== "string" || !ids.has(item.componentId) || boxes.has(item.componentId) || !isPlainRecord(item.box) || !hasOnlyKeys(item.box, ["x", "y", "width", "height"])) return false;
    boxes.add(item.componentId);
    return [item.box.x, item.box.y, item.box.width, item.box.height].every(n => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 10_000_000) && (item.box.width as number) >= 0 && (item.box.height as number) >= 0;
  });
}
function lines(value: unknown): value is string[] { return Array.isArray(value) && value.length <= 4 && value.every(line => typeof line === "string" && line.length <= 200); }

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isComponentExplorationParams(value: unknown): value is ComponentExplorationParams {
  try {return checkComponentExplorationParamsConstraints(value) && ComponentExplorationParamsSchema.safeParse(value).success;} catch {return false;}
}
