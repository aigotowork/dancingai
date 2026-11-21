import {GetComponentOperationsParamsSchema, OperationDiscoveryFailureSchema} from "../schema/operation.js";
import type { ComponentOperation } from "../../values/index.js";
import {
  hasOnlyArrayDataProperties,
  hasOnlyDataProperties,
  hasOnlyKeys,
  isCanonicalBoundedString,
  isComponentIdInput,
  isPlainRecord,
  isRuntimeComponentId,
  normalizedComponentId,
} from "../internal/validation.js";
import {
  isCanonicalOperationIdentifier,
  isOperationParameters,
  isOperationSafety,
  isOperationSourceLocation,
  MAX_OPERATION_DESCRIPTION_LENGTH,
  MAX_OPERATION_DESCRIPTORS,
  MAX_OPERATION_PROVIDER_ERRORS,
  MAX_OPERATION_PROVIDER_ID_LENGTH,
  MAX_OPERATION_STRING_LENGTH,
  MAX_OPERATION_TRACE_MESSAGE_LENGTH,
} from "./values.js";

export type OperationProviderFailure = import("zod").infer<typeof import("../schema/operation.js").OperationProviderFailureSchema>;

export type GetComponentOperationsParams = import("zod").infer<typeof import("../schema/operation.js").GetComponentOperationsParamsSchema>;

export type OperationDiscoverySuccessStatus = import("zod").infer<typeof import("../schema/operation.js").OperationDiscoverySuccessStatusSchema>;
export type OperationDiscoveryUnavailableReason = "provider-not-registered";
export type OperationDiscoveryFailureCode = import("zod").infer<typeof import("../schema/operation.js").OperationDiscoveryFailureCodeSchema>;
export type OperationDiscoveryStatus =
  | OperationDiscoverySuccessStatus
  | "not-found"
  | "unavailable"
  | "error";

export type OperationDiscoveryFailure = import("zod").infer<typeof import("../schema/operation.js").OperationDiscoveryFailureSchema>;

export type ComponentOperationsSuccessResult = import("zod").infer<typeof import("../schema/operation.js").ComponentOperationsSuccessResultSchema>;

export type ComponentOperationsNotFoundResult = import("zod").infer<typeof import("../schema/operation.js").ComponentOperationsNotFoundResultSchema>;

export type ComponentOperationsUnavailableResult = import("zod").infer<typeof import("../schema/operation.js").ComponentOperationsUnavailableResultSchema>;

export type ComponentOperationsErrorResult = import("zod").infer<typeof import("../schema/operation.js").ComponentOperationsErrorResultSchema>;

export type GetComponentOperationsResult = import("zod").infer<typeof import("../schema/operation.js").GetComponentOperationsResultSchema>;

export function isComponentOperationDescriptor(
  value: unknown,
  componentId?: string,
): value is ComponentOperation {
  try {
    if (
      !isPlainRecord(value) ||
      !hasOnlyDataProperties(value) ||
      !hasOnlyKeys(value, [
        "id",
        "componentId",
        "name",
        "source",
        "safety",
        "description",
        "parameters",
        "sourceLocation",
      ]) ||
      !isCanonicalOperationIdentifier(value.id) ||
      !isRuntimeComponentId(value.componentId) ||
      !isCanonicalBoundedString(value.name, MAX_OPERATION_STRING_LENGTH) ||
      typeof value.source !== "string" ||
      !isOperationSource(value.source) ||
      typeof value.safety !== "string" ||
      !isOperationSafety(value.safety) ||
      (componentId !== undefined && value.componentId !== componentId)
    ) {
      return false;
    }
    if (
      Object.hasOwn(value, "description") &&
      !isCanonicalBoundedString(value.description, MAX_OPERATION_DESCRIPTION_LENGTH)
    ) {
      return false;
    }
    if (Object.hasOwn(value, "parameters") && !isOperationParameters(value.parameters)) {
      return false;
    }
    return (
      !Object.hasOwn(value, "sourceLocation") || isOperationSourceLocation(value.sourceLocation)
    );
  } catch {
    return false;
  }
}

export function checkGetComponentOperationsParamsConstraints(
  value: unknown,
): value is GetComponentOperationsParams {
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

export function isGetComponentOperationsResult(
  value: unknown,
  params: GetComponentOperationsParams,
): value is GetComponentOperationsResult {
  try {
    if (!checkGetComponentOperationsParamsConstraints(params)) return false;
    const componentId = normalizedComponentId(params);
    if (
      componentId === undefined ||
      !isPlainRecord(value) ||
      !hasOnlyDataProperties(value) ||
      value.componentId !== componentId
    ) {
      return false;
    }
    switch (value.status) {
      case "empty":
      case "found":
      case "truncated":
        return isSuccessfulDiscoveryResult(value, componentId);
      case "not-found":
        return hasOnlyKeys(value, ["status", "componentId"]);
      case "unavailable":
        return (
          hasOnlyKeys(value, ["status", "componentId", "reason"]) &&
          value.reason === "provider-not-registered"
        );
      case "error":
        return (
          hasOnlyKeys(value, ["status", "componentId", "error", "providerErrors"]) &&
          checkOperationDiscoveryFailureConstraints(value.error) &&
          isOperationProviderFailures(value.providerErrors)
        );
      default:
        return false;
    }
  } catch {
    return false;
  }
}

export function checkOperationDiscoveryFailureConstraints(value: unknown): value is OperationDiscoveryFailure {
  try {
    return (
      isPlainRecord(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["code", "message"]) &&
      (value.code === "invalid-component-id" ||
        value.code === "discovery-failed" ||
        value.code === "collection-invalidated") &&
      isCanonicalBoundedString(value.message, MAX_OPERATION_TRACE_MESSAGE_LENGTH)
    );
  } catch {
    return false;
  }
}

function isSuccessfulDiscoveryResult(
  value: unknown,
  componentId: string,
): value is ComponentOperationsSuccessResult {
  if (
    !isPlainRecord(value) ||
    !hasOnlyDataProperties(value) ||
    !hasOnlyKeys(value, [
      "status",
      "componentId",
      "revision",
      "operations",
      "cacheStatus",
      "providerErrors",
      "truncated",
    ]) ||
    !isCanonicalOperationIdentifier(value.revision) ||
    (value.cacheStatus !== "hit" && value.cacheStatus !== "miss") ||
    typeof value.truncated !== "boolean" ||
    !isOperationDescriptorCollection(value.operations, componentId) ||
    !isOperationProviderFailures(value.providerErrors)
  ) {
    return false;
  }
  if (value.status === "empty") return value.operations.length === 0 && value.truncated === false;
  if (value.status === "truncated") {
    return value.operations.length === MAX_OPERATION_DESCRIPTORS && value.truncated === true;
  }
  return value.status === "found" && value.operations.length > 0 && value.truncated === false;
}

function isOperationSource(value: string): value is ComponentOperation["source"] {
  return (
    value === "ref" ||
    value === "class-instance" ||
    value === "controlled-props" ||
    value === "adapter" ||
    value === "ui"
  );
}

function isOperationDescriptorCollection(
  value: unknown,
  componentId: string,
): value is ComponentOperation[] {
  if (
    !Array.isArray(value) ||
    !hasOnlyArrayDataProperties(value) ||
    value.length > MAX_OPERATION_DESCRIPTORS
  ) {
    return false;
  }
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const operation of value) {
    if (
      !isComponentOperationDescriptor(operation, componentId) ||
      ids.has(operation.id) ||
      names.has(operation.name)
    ) {
      return false;
    }
    ids.add(operation.id);
    names.add(operation.name);
  }
  return true;
}

function isOperationProviderFailures(value: unknown): value is OperationProviderFailure[] {
  if (
    !Array.isArray(value) ||
    !hasOnlyArrayDataProperties(value) ||
    value.length > MAX_OPERATION_PROVIDER_ERRORS
  ) {
    return false;
  }
  const providers = new Set<string>();
  for (const failure of value) {
    if (
      !isPlainRecord(failure) ||
      !hasOnlyDataProperties(failure) ||
      !hasOnlyKeys(failure, ["providerId", "code", "message"]) ||
      !isCanonicalBoundedString(failure.providerId, MAX_OPERATION_PROVIDER_ID_LENGTH) ||
      (failure.code !== "provider-failed" &&
        failure.code !== "invalid-result" &&
        failure.code !== "aborted") ||
      !isCanonicalBoundedString(failure.message, MAX_OPERATION_TRACE_MESSAGE_LENGTH) ||
      providers.has(failure.providerId)
    ) {
      return false;
    }
    providers.add(failure.providerId);
  }
  return true;
}

export type { ComponentOperation };

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetComponentOperationsParams(value: unknown): value is GetComponentOperationsParams {
  try {return checkGetComponentOperationsParamsConstraints(value) && GetComponentOperationsParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isOperationDiscoveryFailure(value: unknown): value is OperationDiscoveryFailure {
  try {return checkOperationDiscoveryFailureConstraints(value) && OperationDiscoveryFailureSchema.safeParse(value).success;} catch {return false;}
}
