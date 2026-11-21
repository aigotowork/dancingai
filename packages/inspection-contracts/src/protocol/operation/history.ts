import {GetRecentOperationTracesParamsSchema} from "../schema/operation.js";
import {
  hasOnlyDataProperties,
  hasOnlyKeys,
  hasOptionalLimit,
  isComponentIdInput,
  isPlainRecord,
} from "../internal/validation.js";
import { type OperationTrace, operationTraceCollection } from "./trace.js";
import { DEFAULT_OPERATION_QUERY_LIMIT, MAX_OPERATION_QUERY_LIMIT } from "./values.js";

export type GetRecentOperationTracesParams = import("zod").infer<typeof import("../schema/operation.js").GetRecentOperationTracesParamsSchema>;

export type RecentOperationTracesStatus = import("zod").infer<typeof import("../schema/operation.js").RecentOperationTracesStatusSchema>;

export type GetRecentOperationTracesResult = import("zod").infer<typeof import("../schema/operation.js").GetRecentOperationTracesResultSchema>;

export function checkGetRecentOperationTracesParamsConstraints(
  value: unknown,
): value is GetRecentOperationTracesParams {
  try {
    return (
      isPlainRecord(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["componentId", "limit"]) &&
      (!Object.hasOwn(value, "componentId") || isComponentIdInput(value.componentId)) &&
      hasOptionalLimit(value, "limit", MAX_OPERATION_QUERY_LIMIT)
    );
  } catch {
    return false;
  }
}

export function isGetRecentOperationTracesResult(
  value: unknown,
  params: GetRecentOperationTracesParams,
): value is GetRecentOperationTracesResult {
  try {
    if (
      !checkGetRecentOperationTracesParamsConstraints(params) ||
      !isPlainRecord(value) ||
      !hasOnlyDataProperties(value) ||
      !hasOnlyKeys(value, ["status", "componentId", "limit", "traces", "truncated"]) ||
      (value.status !== "empty" && value.status !== "found" && value.status !== "truncated") ||
      typeof value.limit !== "number" ||
      value.limit !== effectiveOperationTraceLimit(params) ||
      typeof value.truncated !== "boolean"
    ) {
      return false;
    }
    const componentId =
      typeof params.componentId === "string" ? params.componentId.trim() : undefined;
    if (
      (componentId === undefined && Object.hasOwn(value, "componentId")) ||
      (componentId !== undefined && value.componentId !== componentId) ||
      !operationTraceCollection(value.traces, value.limit, componentId)
    ) {
      return false;
    }
    if (value.status === "empty") return value.traces.length === 0 && value.truncated === false;
    if (value.status === "truncated") {
      return value.traces.length === value.limit && value.truncated === true;
    }
    return value.traces.length > 0 && value.truncated === false;
  } catch {
    return false;
  }
}

export function effectiveOperationTraceLimit(value: GetRecentOperationTracesParams): number {
  return value.limit ?? DEFAULT_OPERATION_QUERY_LIMIT;
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetRecentOperationTracesParams(value: unknown): value is GetRecentOperationTracesParams {
  try {return checkGetRecentOperationTracesParamsConstraints(value) && GetRecentOperationTracesParamsSchema.safeParse(value).success;} catch {return false;}
}
