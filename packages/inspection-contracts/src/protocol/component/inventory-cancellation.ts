/** Only an explicitly cancellable inventory may be withdrawn; never component effects. */
import type { z } from "zod";
import {
  CancellableComponentInventoryParamsSchema,
  CancelComponentInventoryParamsSchema,
  CancelComponentInventoryResultSchema,
} from "../schema/inventory-cancellation.js";
import { isRpcDataValue } from "../transport/json.js";
import {
  type ComponentExplorationResult,
  isComponentExplorationResult,
} from "./exploration.js";

export type CancellableComponentInventoryParams = z.infer<typeof CancellableComponentInventoryParamsSchema>;
export type CancellableComponentInventoryResult = Extract<ComponentExplorationResult, { kind: "inventory" }>;
export type CancelComponentInventoryParams = z.infer<typeof CancelComponentInventoryParamsSchema>;
export type CancelComponentInventoryResult = z.infer<typeof CancelComponentInventoryResultSchema>;

export function isCancellableComponentInventoryParams(value: unknown): value is CancellableComponentInventoryParams {
  return isRpcDataValue(value) && CancellableComponentInventoryParamsSchema.safeParse(value).success;
}

export function isCancellableComponentInventoryResult(value: unknown): value is CancellableComponentInventoryResult {
  return isRpcDataValue(value) && isComponentExplorationResult(value, { kind: "inventory" });
}

export function isCancelComponentInventoryParams(value: unknown): value is CancelComponentInventoryParams {
  return isRpcDataValue(value) && CancelComponentInventoryParamsSchema.safeParse(value).success;
}

export function isCancelComponentInventoryResult(
  value: unknown,
  params: CancelComponentInventoryParams,
): value is CancelComponentInventoryResult {
  if (!isCancelComponentInventoryParams(params) || !isRpcDataValue(value)) return false;
  const parsed = CancelComponentInventoryResultSchema.safeParse(value);
  return parsed.success && parsed.data.requestId === params.requestId && parsed.data.requestKey === params.requestKey;
}
