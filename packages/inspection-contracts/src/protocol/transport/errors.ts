import {rpcErrorSchema} from '../contract/wire.js';
import {
  hasOnlyKeys,
  isBoundedNonEmptyString,
  isPlainRecord,
  isRuntimeComponentId,
  MAX_ERROR_MESSAGE_LENGTH,
} from "../internal/validation.js";
import { isRpcErrorCode, RPC_ERROR_CODES, type RpcErrorCode } from "./catalog.js";
import { isJsonValue, type JsonValue } from "./json.js";

export type RpcError = import('zod').infer<typeof rpcErrorSchema>;

export interface ComponentNotFoundErrorData extends Record<string, JsonValue> {
  method: "dive_into_component" | "get_component_summary" | "get_component_source";
  componentId: string;
}

export interface ComponentNotFoundError extends RpcError {
  code: "COMPONENT_NOT_FOUND";
  data?: ComponentNotFoundErrorData;
}

export interface ComponentIndexNotReadyErrorData extends Record<string, JsonValue> {
  capability: "component-index";
  status: "starting";
}

export type ComponentIndexUnavailableErrorData =
  | {
      capability: "component-index";
      status: "unsupported" | "failed";
    }
  | {
      capability: "component-index";
      status: "unsupported" | "failed";
      reason: string;
    };

export interface ComponentIndexNotReadyError extends RpcError {
  code: "COMPONENT_INDEX_NOT_READY";
  message: "Component index is starting";
  data: ComponentIndexNotReadyErrorData;
}

export interface ComponentIndexUnavailableError extends RpcError {
  code: "COMPONENT_INDEX_UNAVAILABLE";
  message: "Component index is unavailable";
  data: ComponentIndexUnavailableErrorData;
}

export type ComponentIndexReadinessError =
  | ComponentIndexNotReadyError
  | ComponentIndexUnavailableError;

export type ComponentIndexReadinessStatus = "starting" | "unsupported" | "failed";

export const MAX_COMPONENT_INDEX_REASON_LENGTH = 64;

const COMPONENT_INDEX_REASON_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

export function checkRpcErrorConstraints(value: unknown): value is RpcError {
  try {
    if (
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyKeys(value, ["code", "message", "data"]) ||
      !isRpcErrorCode(value.code) ||
      !isBoundedNonEmptyString(value.message, MAX_ERROR_MESSAGE_LENGTH)
    ) {
      return false;
    }

    switch (value.code) {
      case RPC_ERROR_CODES.componentNotFound:
        return isComponentNotFoundErrorData(value.data, value);
      case RPC_ERROR_CODES.componentIndexNotReady:
        return isComponentIndexNotReadyError(value);
      case RPC_ERROR_CODES.componentIndexUnavailable:
        return isComponentIndexUnavailableError(value);
      default:
        return !Object.hasOwn(value, "data") || isJsonValue(value.data);
    }
  } catch {
    return false;
  }
}

export function isComponentNotFoundError(value: unknown): value is ComponentNotFoundError {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["code", "message", "data"]) &&
      value.code === RPC_ERROR_CODES.componentNotFound &&
      isBoundedNonEmptyString(value.message, MAX_ERROR_MESSAGE_LENGTH) &&
      isComponentNotFoundErrorData(value.data, value)
    );
  } catch {
    return false;
  }
}

export function isComponentIndexNotReadyError(
  value: unknown,
): value is ComponentIndexNotReadyError {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["code", "message", "data"]) &&
      value.code === RPC_ERROR_CODES.componentIndexNotReady &&
      value.message === "Component index is starting" &&
      Object.hasOwn(value, "data") &&
      isPlainRecord(value.data) &&
      isJsonValue(value.data) &&
      hasOnlyKeys(value.data, ["capability", "status"]) &&
      value.data.capability === "component-index" &&
      value.data.status === "starting"
    );
  } catch {
    return false;
  }
}

export function isComponentIndexUnavailableError(
  value: unknown,
): value is ComponentIndexUnavailableError {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["code", "message", "data"]) &&
      value.code === RPC_ERROR_CODES.componentIndexUnavailable &&
      value.message === "Component index is unavailable" &&
      Object.hasOwn(value, "data") &&
      isPlainRecord(value.data) &&
      isJsonValue(value.data) &&
      hasOnlyKeys(value.data, ["capability", "status", "reason"]) &&
      value.data.capability === "component-index" &&
      (value.data.status === "unsupported" || value.data.status === "failed") &&
      (!Object.hasOwn(value.data, "reason") || isComponentIndexReason(value.data.reason))
    );
  } catch {
    return false;
  }
}

export function isComponentIndexReadinessError(
  value: unknown,
): value is ComponentIndexReadinessError {
  return isComponentIndexNotReadyError(value) || isComponentIndexUnavailableError(value);
}

export function createComponentIndexReadinessError(
  status: ComponentIndexReadinessStatus,
): ComponentIndexReadinessError {
  if (status === "starting") {
    return {
      code: RPC_ERROR_CODES.componentIndexNotReady,
      message: "Component index is starting",
      data: { capability: "component-index", status },
    };
  }
  return {
    code: RPC_ERROR_CODES.componentIndexUnavailable,
    message: "Component index is unavailable",
    data: { capability: "component-index", status },
  };
}

export function invalidParamsResult(message: string): { ok: false; error: RpcError } {
  return { ok: false, error: { code: RPC_ERROR_CODES.invalidParams, message } };
}

function isComponentIndexReason(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= 1 &&
    value.length <= MAX_COMPONENT_INDEX_REASON_LENGTH &&
    COMPONENT_INDEX_REASON_RE.test(value)
  );
}

function isComponentNotFoundErrorData(data: unknown, error?: Record<string, unknown>): boolean {
  if (data === undefined) return !error || !Object.hasOwn(error, "data");
  return (
    isPlainRecord(data) &&
    isJsonValue(data) &&
    hasOnlyKeys(data, ["method", "componentId"]) &&
    (data.method === "dive_into_component" ||
      data.method === "get_component_summary" ||
      data.method === "get_component_source") &&
    isRuntimeComponentId(data.componentId)
  );
}

/** Descriptor-safe admission precedes native error schema projection. */
export function isRpcError(value: unknown): value is RpcError {
  try {return checkRpcErrorConstraints(value) && rpcErrorSchema.safeParse(value).success;} catch {return false;}
}
