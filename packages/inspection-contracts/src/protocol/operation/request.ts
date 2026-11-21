import {
  isBoundedNonEmptyString,
  MAX_IDENTIFIER_LENGTH,
  normalizeComponentIdParams,
} from "../internal/validation.js";
import { RPC_ERROR_CODES, RPC_METHODS } from "../transport/catalog.js";
import { isRpcRequest, type RpcRequest } from "../transport/envelope.js";
import { invalidParamsResult, type RpcError } from "../transport/errors.js";
import { type GetComponentOperationsParams, isGetComponentOperationsParams } from "./discovery.js";
import {
  effectiveOperationTraceLimit,
  type GetRecentOperationTracesParams,
  isGetRecentOperationTracesParams,
} from "./history.js";
import {
  type InvokeComponentOperationParams,
  isInvokeComponentOperationParams,
} from "./invocation.js";

export type OperationMethod =
  | "get_component_operations"
  | "invoke_component_operation"
  | "get_recent_operation_traces";

export type ValidatedOperationRequest =
  | { ok: true; method: "get_component_operations"; params: GetComponentOperationsParams }
  | { ok: true; method: "invoke_component_operation"; params: InvokeComponentOperationParams }
  | {
      ok: true;
      method: "get_recent_operation_traces";
      params: GetRecentOperationTracesParams;
    };

const OPERATION_METHOD_SET: ReadonlySet<string> = new Set([
  RPC_METHODS.getComponentOperations,
  RPC_METHODS.invokeComponentOperation,
  RPC_METHODS.getRecentOperationTraces,
]);

export function isOperationMethod(value: unknown): value is OperationMethod {
  return typeof value === "string" && OPERATION_METHOD_SET.has(value);
}

export function validateOperationRequest(
  request: RpcRequest,
): ValidatedOperationRequest | { ok: false; error: RpcError } {
  try {
    if (!isRpcRequest(request)) return invalidParamsResult("Request is not valid");
    if (!isOperationMethod(request.method)) {
      return {
        ok: false,
        error: { code: RPC_ERROR_CODES.methodNotFound, message: "Method is not an operation RPC" },
      };
    }
    if (!isBoundedNonEmptyString(request.sessionId, MAX_IDENTIFIER_LENGTH)) {
      return invalidParamsResult("Operation RPC requires a sessionId");
    }
    const input = Object.hasOwn(request, "params") ? request.params : {};
    switch (request.method) {
      case RPC_METHODS.getComponentOperations:
        if (!isGetComponentOperationsParams(input)) {
          return invalidParamsResult("Invalid component operation query params");
        }
        return { ok: true, method: request.method, params: normalizeComponentIdParams(input) };
      case RPC_METHODS.invokeComponentOperation:
        if (!isInvokeComponentOperationParams(input)) {
          return invalidParamsResult("Invalid component operation invocation params");
        }
        return { ok: true, method: request.method, params: normalizeOperationInvocation(input) };
      case RPC_METHODS.getRecentOperationTraces:
        if (!isGetRecentOperationTracesParams(input)) {
          return invalidParamsResult("Invalid recent operation trace params");
        }
        return { ok: true, method: request.method, params: normalizeOperationTraceQuery(input) };
    }
  } catch {
    return invalidParamsResult("Invalid operation RPC request");
  }
}

function normalizeOperationInvocation(
  value: InvokeComponentOperationParams,
): InvokeComponentOperationParams {
  return {
    componentId: value.componentId.trim(),
    operationId: value.operationId.trim(),
    discoveryRevision: value.discoveryRevision,
    args: value.args,
    confirmed: value.confirmed,
    ...(value.initiator === undefined ? {} : { initiator: value.initiator }),
  };
}

function normalizeOperationTraceQuery(
  value: GetRecentOperationTracesParams,
): GetRecentOperationTracesParams {
  return {
    ...(value.componentId === undefined ? {} : { componentId: value.componentId.trim() }),
    limit: effectiveOperationTraceLimit(value),
  };
}
