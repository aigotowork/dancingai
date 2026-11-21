import {GetComponentStateParamsSchema} from "../schema/component.js";
import type {
  ComponentStateSnapshot,
  NamedHookState,
  SerializedValue,
  SourceLocation,
  StateAdapterSnapshot,
} from "../../values/index.js";

export type {
  ComponentStateSnapshot,
  NamedHookState,
  StateAdapterSnapshot,
} from "../../values/index.js";

import {
  hasOnlyArrayDataProperties,
  hasOnlyDataProperties,
  hasOnlyKeys,
  isBoundedNonEmptyString,
  isCanonicalBoundedString,
  isComponentIdInput,
  isNonNegativeFiniteNumber,
  isNonNegativeSafeInteger,
  isPlainRecord,
  isPositiveSafeInteger,
  isRuntimeComponentId,
  MAX_IDENTIFIER_LENGTH,
  normalizeComponentIdParams,
  normalizedComponentId,
} from "../internal/validation.js";
import { RPC_ERROR_CODES, RPC_METHODS } from "../transport/catalog.js";
import { isRpcRequest, type RpcRequest } from "../transport/envelope.js";
import { invalidParamsResult, type RpcError } from "../transport/errors.js";
import { isJsonValue } from "../transport/json.js";

export type GetComponentStateParams = import("zod").infer<typeof import("../schema/component.js").GetComponentStateParamsSchema>;

export type ComponentStateAdapterFailureCode = import("zod").infer<typeof import("../schema/component.js").ComponentStateAdapterFailureCodeSchema>;

export type ComponentStateAdapterFailure = import("zod").infer<typeof import("../schema/component.js").ComponentStateAdapterFailureSchema>;

export type ComponentStateFailureCode = import("zod").infer<typeof import("../schema/component.js").ComponentStateFailureCodeSchema>;

export type ComponentStateFailure = import("zod").infer<typeof import("../schema/component.js").ComponentStateFailureSchema>;

export type ComponentStateFoundResult = import("zod").infer<typeof import("../schema/component.js").ComponentStateFoundResultSchema>;

export type ComponentStateNotFoundResult = import("zod").infer<typeof import("../schema/component.js").ComponentStateNotFoundResultSchema>;

export type ComponentStateUnavailableResult = import("zod").infer<typeof import("../schema/component.js").ComponentStateUnavailableResultSchema>;

export type ComponentStateErrorResult = import("zod").infer<typeof import("../schema/component.js").ComponentStateErrorResultSchema>;

export type GetComponentStateResult = import("zod").infer<typeof import("../schema/component.js").GetComponentStateResultSchema>;

export type StateMethod = "get_component_state";

export const MAX_STATE_HOOKS = 100;
export const MAX_STATE_ADAPTERS = 50;
export const MAX_STATE_ADAPTER_ERRORS = 50;
export const MAX_STATE_VALUE_DEPTH = 6;
export const MAX_STATE_ARRAY_LENGTH = 50;
export const MAX_STATE_OBJECT_KEYS = 50;
export const MAX_STATE_STRING_LENGTH = 2_000;
export const MAX_STATE_TOTAL_NODES = 500;
export const MAX_STATE_SOURCE_PATH_LENGTH = 1_024;
export const MAX_STATE_ADAPTER_ID_LENGTH = 2_000;
export const MAX_STATE_FAILURE_ADAPTER_ID_LENGTH = 128;
export const MAX_STATE_FAILURE_MESSAGE_LENGTH = 512;
export const MAX_STATE_PROVIDER_FIELD_LENGTH = 128;

const STATE_METHOD_SET: ReadonlySet<string> = new Set([RPC_METHODS.getComponentState]);
const HOOK_KIND_SET: ReadonlySet<string> = new Set([
  "useState",
  "useReducer",
  "useMemo",
  "useRef",
  "unknown",
]);
const ADAPTER_FAILURE_CODE_SET: ReadonlySet<string> = new Set([
  "collector-failed",
  "invalid-snapshot",
  "aborted",
]);
const STATE_FAILURE_CODE_SET: ReadonlySet<string> = new Set([
  "invalid-component-id",
  "collector-failed",
  "invalid-snapshot",
  "collection-invalidated",
]);

interface StateValueValidationContext {
  nodes: number;
}

export function isStateMethod(value: unknown): value is StateMethod {
  return typeof value === "string" && STATE_METHOD_SET.has(value);
}

export function checkGetComponentStateParamsConstraints(value: unknown): value is GetComponentStateParams {
  try {
    return (
      isPlainRecord(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["componentId"]) &&
      isComponentIdInput(value.componentId)
    );
  } catch {
    return false;
  }
}

export function isComponentStateSnapshot(
  value: unknown,
  componentId?: string,
): value is ComponentStateSnapshot {
  try {
    if (
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value) ||
      !hasOnlyKeys(value, ["componentId", "hooks", "relatedGlobalState", "capturedAt"]) ||
      !isRuntimeComponentId(value.componentId) ||
      (componentId !== undefined && value.componentId !== componentId) ||
      !isNonNegativeFiniteNumber(value.capturedAt)
    ) {
      return false;
    }

    const context: StateValueValidationContext = { nodes: 0 };
    if (Object.hasOwn(value, "hooks") && !isNamedHookStates(value.hooks, context)) return false;
    return (
      !Object.hasOwn(value, "relatedGlobalState") ||
      isStateAdapterSnapshots(value.relatedGlobalState, context)
    );
  } catch {
    return false;
  }
}

export function isGetComponentStateResult(
  value: unknown,
  params: GetComponentStateParams,
): value is GetComponentStateResult {
  try {
    if (!checkGetComponentStateParamsConstraints(params)) return false;
    const componentId = normalizedComponentId(params);
    if (
      componentId === undefined ||
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value) ||
      value.componentId !== componentId
    ) {
      return false;
    }

    switch (value.status) {
      case "found":
        return (
          hasOnlyKeys(value, [
            "status",
            "componentId",
            "snapshot",
            "cacheStatus",
            "adapterErrors",
          ]) &&
          isComponentStateSnapshot(value.snapshot, componentId) &&
          (value.cacheStatus === "hit" || value.cacheStatus === "miss") &&
          isComponentStateAdapterFailures(value.adapterErrors)
        );
      case "not-found":
        return hasOnlyKeys(value, ["status", "componentId"]);
      case "unavailable":
        return (
          hasOnlyKeys(value, ["status", "componentId", "reason"]) &&
          value.reason === "collector-not-registered"
        );
      case "error":
        return (
          hasOnlyKeys(value, ["status", "componentId", "error"]) &&
          isComponentStateFailure(value.error)
        );
      default:
        return false;
    }
  } catch {
    return false;
  }
}

type ValidatedStateRequest = {
  ok: true;
  method: "get_component_state";
  params: GetComponentStateParams;
};

export function validateStateRequest(
  request: RpcRequest,
): ValidatedStateRequest | { ok: false; error: RpcError } {
  try {
    if (!isRpcRequest(request)) return invalidParamsResult("Request is not valid");
    if (!isStateMethod(request.method)) {
      return {
        ok: false,
        error: { code: RPC_ERROR_CODES.methodNotFound, message: "Method is not a state RPC" },
      };
    }
    if (!isCanonicalBoundedString(request.sessionId, MAX_IDENTIFIER_LENGTH)) {
      return invalidParamsResult("State RPC requires a canonical sessionId");
    }
    const input = Object.hasOwn(request, "params") ? request.params : undefined;
    if (!isGetComponentStateParams(input)) {
      return invalidParamsResult("Invalid component state params");
    }
    return { ok: true, method: request.method, params: normalizeComponentIdParams(input) };
  } catch {
    return invalidParamsResult("Invalid component state request");
  }
}

function isNamedHookStates(
  value: unknown,
  context: StateValueValidationContext,
): value is NamedHookState[] {
  if (
    !Array.isArray(value) ||
    !hasOnlyArrayDataProperties(value) ||
    value.length > MAX_STATE_HOOKS
  ) {
    return false;
  }
  const indices = new Set<number>();
  for (const hook of value) {
    if (!isNamedHookState(hook, context) || indices.has(hook.index)) return false;
    indices.add(hook.index);
  }
  return true;
}

function isNamedHookState(
  value: unknown,
  context: StateValueValidationContext,
): value is NamedHookState {
  if (
    !isPlainRecord(value) ||
    !hasOnlyDataProperties(value) ||
    !hasOnlyKeys(value, ["index", "name", "kind", "value", "source"]) ||
    !Object.hasOwn(value, "value") ||
    !isNonNegativeSafeInteger(value.index)
  ) {
    return false;
  }
  if (
    Object.hasOwn(value, "name") &&
    !isCanonicalBoundedString(value.name, MAX_STATE_STRING_LENGTH)
  ) {
    return false;
  }
  if (
    Object.hasOwn(value, "kind") &&
    (typeof value.kind !== "string" || !HOOK_KIND_SET.has(value.kind))
  ) {
    return false;
  }
  if (Object.hasOwn(value, "source") && !isStateSourceLocation(value.source)) return false;
  return isBoundedStateValue(value.value, context);
}

function isStateAdapterSnapshots(
  value: unknown,
  context: StateValueValidationContext,
): value is StateAdapterSnapshot[] {
  if (
    !Array.isArray(value) ||
    !hasOnlyArrayDataProperties(value) ||
    value.length > MAX_STATE_ADAPTERS
  ) {
    return false;
  }
  const adapterIds = new Set<string>();
  for (const adapter of value) {
    if (!isStateAdapterSnapshot(adapter, context) || adapterIds.has(adapter.adapter)) return false;
    adapterIds.add(adapter.adapter);
  }
  return true;
}

function isStateAdapterSnapshot(
  value: unknown,
  context: StateValueValidationContext,
): value is StateAdapterSnapshot {
  return (
    isPlainRecord(value) &&
    hasOnlyDataProperties(value) &&
    hasOnlyKeys(value, ["adapter", "value", "capturedAt"]) &&
    Object.hasOwn(value, "value") &&
    isCanonicalBoundedString(value.adapter, MAX_STATE_ADAPTER_ID_LENGTH) &&
    isNonNegativeFiniteNumber(value.capturedAt) &&
    isBoundedStateValue(value.value, context)
  );
}

function isStateSourceLocation(value: unknown): value is SourceLocation {
  return (
    isPlainRecord(value) &&
    hasOnlyDataProperties(value) &&
    hasOnlyKeys(value, ["file", "line", "column"]) &&
    isCanonicalBoundedString(value.file, MAX_STATE_SOURCE_PATH_LENGTH) &&
    isPositiveSafeInteger(value.line) &&
    (!Object.hasOwn(value, "column") || isNonNegativeSafeInteger(value.column))
  );
}

function isBoundedStateValue(
  value: unknown,
  context: StateValueValidationContext,
): value is SerializedValue {
  interface Frame {
    value: unknown;
    depth: number;
  }

  const stack: Frame[] = [{ value, depth: 0 }];
  try {
    while (stack.length > 0) {
      const frame = stack.pop();
      if (frame === undefined) break;
      context.nodes += 1;
      if (context.nodes > MAX_STATE_TOTAL_NODES || frame.depth > MAX_STATE_VALUE_DEPTH) {
        return false;
      }
      if (frame.value === null || typeof frame.value === "boolean") continue;
      if (typeof frame.value === "number") {
        if (!Number.isFinite(frame.value)) return false;
        continue;
      }
      if (typeof frame.value === "string") {
        if (frame.value.length > MAX_STATE_STRING_LENGTH) return false;
        continue;
      }
      if (frame.depth >= MAX_STATE_VALUE_DEPTH) return false;
      if (Array.isArray(frame.value)) {
        if (
          !hasOnlyArrayDataProperties(frame.value) ||
          frame.value.length > MAX_STATE_ARRAY_LENGTH
        ) {
          return false;
        }
        for (let index = frame.value.length - 1; index >= 0; index -= 1) {
          const descriptor = Object.getOwnPropertyDescriptor(frame.value, String(index));
          if (descriptor === undefined || !("value" in descriptor)) return false;
          stack.push({ value: descriptor.value, depth: frame.depth + 1 });
        }
        continue;
      }
      if (!isPlainRecord(frame.value) || !hasOnlyDataProperties(frame.value)) return false;
      const keys = Object.keys(frame.value);
      if (keys.length > MAX_STATE_OBJECT_KEYS) return false;
      for (const key of keys) {
        if (
          key.length > MAX_STATE_STRING_LENGTH ||
          key === "__proto__" ||
          key === "constructor" ||
          key === "prototype"
        ) {
          return false;
        }
        const descriptor = Object.getOwnPropertyDescriptor(frame.value, key);
        if (descriptor === undefined || !("value" in descriptor)) return false;
        stack.push({ value: descriptor.value, depth: frame.depth + 1 });
      }
    }
  } catch {
    return false;
  }
  return true;
}

function isComponentStateAdapterFailures(value: unknown): value is ComponentStateAdapterFailure[] {
  if (
    !Array.isArray(value) ||
    !hasOnlyArrayDataProperties(value) ||
    value.length > MAX_STATE_ADAPTER_ERRORS
  ) {
    return false;
  }
  const adapterIds = new Set<string>();
  for (const failure of value) {
    if (
      !isPlainRecord(failure) ||
      !hasOnlyDataProperties(failure) ||
      !hasOnlyKeys(failure, ["adapterId", "code", "message"]) ||
      !isCanonicalBoundedString(failure.adapterId, MAX_STATE_FAILURE_ADAPTER_ID_LENGTH) ||
      typeof failure.code !== "string" ||
      !ADAPTER_FAILURE_CODE_SET.has(failure.code) ||
      !isBoundedNonEmptyString(failure.message, MAX_STATE_FAILURE_MESSAGE_LENGTH) ||
      adapterIds.has(failure.adapterId)
    ) {
      return false;
    }
    adapterIds.add(failure.adapterId);
  }
  return true;
}

function isComponentStateFailure(value: unknown): value is ComponentStateFailure {
  return (
    isPlainRecord(value) &&
    hasOnlyDataProperties(value) &&
    hasOnlyKeys(value, ["code", "message", "providerStatus", "providerReason", "providerDetail"]) &&
    typeof value.code === "string" &&
    STATE_FAILURE_CODE_SET.has(value.code) &&
    isBoundedNonEmptyString(value.message, MAX_STATE_FAILURE_MESSAGE_LENGTH) &&
    optionalProviderField(value.providerStatus) &&
    optionalProviderField(value.providerReason) &&
    optionalProviderField(value.providerDetail)
  );
}

function optionalProviderField(value: unknown): boolean {
  if (value === undefined) return true;
  return (
    isCanonicalBoundedString(value, MAX_STATE_PROVIDER_FIELD_LENGTH) &&
    !value.includes("/") &&
    !/secret|password|token|authorization|cookie|private|home|users/i.test(value)
  );
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetComponentStateParams(value: unknown): value is GetComponentStateParams {
  try {return checkGetComponentStateParamsConstraints(value) && GetComponentStateParamsSchema.safeParse(value).success;} catch {return false;}
}
