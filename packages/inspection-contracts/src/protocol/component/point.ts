import {GetComponentAtPointParamsSchema} from "../schema/component.js";
/** Read a mounted component at one viewport point; no DOM or interaction lease crosses the wire. */
import { hasOnlyKeys, isPlainRecord, isRuntimeComponentId } from "../internal/validation.js";
import { isJsonValue } from "../transport/json.js";

export type GetComponentAtPointParams = import("zod").infer<typeof import("../schema/component.js").GetComponentAtPointParamsSchema>;
export type GetComponentAtPointResult = import("zod").infer<typeof import("../schema/component.js").GetComponentAtPointResultSchema>;
export const MAX_COMPONENT_POINT_COORDINATE = 1_000_000;
export function checkGetComponentAtPointParamsConstraints(value: unknown): value is GetComponentAtPointParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["x", "y"]) &&
      [value.x, value.y].every(
        (v) =>
          typeof v === "number" &&
          Number.isFinite(v) &&
          Math.abs(v) <= MAX_COMPONENT_POINT_COORDINATE,
      )
    );
  } catch {
    return false;
  }
}
export function isGetComponentAtPointResult(
  value: unknown,
  params: GetComponentAtPointParams,
): value is GetComponentAtPointResult {
  try {
    return (
      checkGetComponentAtPointParamsConstraints(params) &&
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["x", "y", "componentId"]) &&
      value.x === params.x &&
      value.y === params.y &&
      (value.componentId === null || isRuntimeComponentId(value.componentId))
    );
  } catch {
    return false;
  }
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetComponentAtPointParams(value: unknown): value is GetComponentAtPointParams {
  try {return checkGetComponentAtPointParamsConstraints(value) && GetComponentAtPointParamsSchema.safeParse(value).success;} catch {return false;}
}
