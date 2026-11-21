import {rpcRequestSchema, rpcResponseSchema, rpcEventSchema, rpcRequestBudgetSchema, MAX_RPC_REQUEST_TIMEOUT_MS} from '../contract/wire.js';
export {MAX_RPC_REQUEST_TIMEOUT_MS} from '../contract/wire.js';
import {
  assertIdentifier,
  hasOnlyKeys,
  hasOptionalBoundedString,
  isBoundedNonEmptyString,
  isPlainRecord,
  MAX_ERROR_MESSAGE_LENGTH,
  MAX_IDENTIFIER_LENGTH,
  MAX_METHOD_LENGTH,
} from "../internal/validation.js";
import {
  isRpcErrorCode,
  RPC_ERROR_CODES,
  RPC_EVENTS,
  type RpcErrorCode,
  type RpcMethod,
} from "./catalog.js";
import { isRpcError, type RpcError } from "./errors.js";
import { isJsonValue, type JsonValue, MAX_RPC_REFERENCE_IMAGE_MESSAGE_LENGTH, MAX_RPC_MESSAGE_LENGTH } from "./json.js";

/**
 * @aiPurpose Carry a correlated transport-neutral RPC request.
 * @aiUsage Server-to-Runtime requests require budget; registration and client ingress may omit it.
 */
export type RpcRequest<TParams = JsonValue> = Pick<import('zod').infer<typeof import('../contract/wire.js').rpcRequestSchema>, 'id' | 'type' | 'method' | 'sessionId' | 'budget'> & {params?: TParams};

/**
 * @aiPurpose Bound request lifetime across queueing and execution.
 * @aiUsage Durations use milliseconds; expiresAt is Unix epoch milliseconds.
 */
export type RpcRequestBudget = import('zod').infer<typeof import('../contract/wire.js').rpcRequestBudgetSchema>;

/**
 * @aiPurpose Validate the exact wire budget.
 * @aiUsage Use before trusting untyped request timing input.
 */
export function isRpcRequestBudget(value: unknown): value is RpcRequestBudget {
  return (
    isPlainRecord(value) &&
    isJsonValue(value) &&
    hasOnlyKeys(value, ["timeoutMs", "expiresAt"]) &&
    typeof value.timeoutMs === "number" &&
    value.timeoutMs > 0 &&
    value.timeoutMs <= MAX_RPC_REQUEST_TIMEOUT_MS &&
    typeof value.expiresAt === "number" &&
    Number.isSafeInteger(value.expiresAt) &&
    value.expiresAt > 0 &&
    rpcRequestBudgetSchema.safeParse(value).success
  );
}

export interface KnownRpcRequest<TParams = JsonValue> extends RpcRequest<TParams> {
  method: RpcMethod;
}

export type RpcSuccessResponse<TResult = JsonValue> = Pick<import('zod').infer<typeof import('../contract/wire.js').rpcSuccessResponseSchema>, 'id' | 'type' | 'ok'> & {result?: TResult};

export type RpcErrorResponse = import('zod').infer<typeof import('../contract/wire.js').rpcErrorResponseSchema>;

export type RpcResponse<TResult = JsonValue> = RpcSuccessResponse<TResult> | RpcErrorResponse;

export type RpcEvent<TPayload = JsonValue> = Pick<import('zod').infer<typeof import('../contract/wire.js').rpcEventSchema>, 'type' | 'event' | 'sessionId'> & {payload?: TPayload};

/**
 * @aiPurpose Identify connection-local cancellation control.
 * @aiUsage Handle directly on the receiving Runtime socket, never broadcast.
 */
export type RuntimeCancelRequestEvent = RpcEvent<{ requestId: string }> & {
  event: typeof RPC_EVENTS.runtimeCancelRequest;
  payload: { requestId: string };
};

/**
 * @aiPurpose Validate a cancellation event without accepting scope overrides.
 * @aiUsage Ignore unknown request IDs after validation.
 */
export function isRuntimeCancelRequestEvent(value: unknown): value is RuntimeCancelRequestEvent {
  return (
    isPlainRecord(value) &&
    isRpcEvent(value) &&
    value.event === RPC_EVENTS.runtimeCancelRequest &&
    hasOnlyKeys(value, ["type", "event", "payload"]) &&
    isPlainRecord(value.payload) &&
    hasOnlyKeys(value.payload, ["requestId"]) &&
    isBoundedNonEmptyString(value.payload.requestId, MAX_IDENTIFIER_LENGTH)
  );
}

export type RpcMessage = RpcRequest | RpcResponse | RpcEvent;

export type ParseRpcResult = { ok: true; message: RpcMessage } | { ok: false; error: RpcError };

export function isRpcRequest(value: unknown): value is RpcRequest {
  return validateRpcRequest(value) === undefined && rpcRequestSchema.safeParse(value).success;
}

export function isRpcResponse(value: unknown): value is RpcResponse {
  return validateRpcResponse(value) === undefined && rpcResponseSchema.safeParse(value).success;
}

export function isRpcEvent(value: unknown): value is RpcEvent {
  return validateRpcEvent(value) === undefined && rpcEventSchema.safeParse(value).success;
}

export function isRpcMessage(value: unknown): value is RpcMessage {
  return validateRpcMessage(value) === undefined;
}

export function parseRpcMessage(input: string | unknown): ParseRpcResult {
  let value: unknown = input;
  if (typeof input === "string") {
    if (input.length > MAX_RPC_REFERENCE_IMAGE_MESSAGE_LENGTH) {
      return rpcParseError(`Message exceeds ${MAX_RPC_REFERENCE_IMAGE_MESSAGE_LENGTH} characters`);
    }
    try {
      value = JSON.parse(input);
    } catch {
      return rpcParseError("Message is not valid JSON");
    }
  }

  const validationError = validateRpcMessage(value);
  if (validationError === undefined && typeof input === "string" && input.length > MAX_RPC_MESSAGE_LENGTH) {
    // Only already-validated exact ReferenceImageDraft.base64 strings use the image budget.
    // Numeric metadata, whitespace, and arbitrary nested strings retain the original hard limit.
    let imageCharacters = 0;
    const pending: unknown[] = [value];
    while (pending.length) {
      const item = pending.pop();
      if (!item || typeof item !== "object") continue;
      if (!Array.isArray(item) && "role" in item && item.role === "user-reference" && "base64" in item && typeof item.base64 === "string") imageCharacters += item.base64.length;
      else pending.push(...Object.values(item));
    }
    if (input.length - imageCharacters > MAX_RPC_MESSAGE_LENGTH) return rpcParseError("Message metadata exceeds the original JSON budget");
  }
  return validationError === undefined
    ? { ok: true, message: value as RpcMessage }
    : rpcParseError(validationError);
}

export function rpcSuccess<TResult>(id: string, result?: TResult): RpcSuccessResponse<TResult> {
  assertIdentifier(id, "Response id");
  if (result !== undefined && !isJsonValue(result)) {
    throw new TypeError("RPC result must be JSON-safe");
  }
  return result === undefined
    ? { id, type: "response", ok: true }
    : { id, type: "response", ok: true, result };
}

export function rpcFailure(
  id: string,
  code: RpcErrorCode,
  message: string,
  data?: JsonValue,
): RpcErrorResponse {
  assertIdentifier(id, "Response id");
  if (!isRpcErrorCode(code)) throw new TypeError("RPC error code is not supported");
  if (!isBoundedNonEmptyString(message, MAX_ERROR_MESSAGE_LENGTH)) {
    throw new TypeError("RPC error message must be a non-empty bounded string");
  }
  if (data !== undefined && !isJsonValue(data)) {
    throw new TypeError("RPC error data must be JSON-safe");
  }
  const error: RpcError = data === undefined ? { code, message } : { code, message, data };
  if (!isRpcError(error)) {
    throw new TypeError("RPC error does not match its error code");
  }
  return {
    id,
    type: "response",
    ok: false,
    error,
  };
}

function validateRpcMessage(value: unknown): string | undefined {
  if (!isPlainRecord(value)) {
    return "Message must be an object with a type";
  }
  const typeDescriptor = Object.getOwnPropertyDescriptor(value, "type");
  if (typeDescriptor === undefined || !("value" in typeDescriptor)) {
    return "Message must be an object with a type";
  }
  if (typeof typeDescriptor.value !== "string") return "Message must be an object with a type";
  if (!isJsonValue(value)) return "Message must contain only bounded JSON-safe values";

  switch (typeDescriptor.value) {
    case "request":
      return validateRpcRequest(value);
    case "response":
      return validateRpcResponse(value);
    case "event":
      return validateRpcEvent(value);
    default:
      return `Unknown message type: ${typeDescriptor.value}`;
  }
}

function validateRpcRequest(value: unknown): string | undefined {
  if (!isPlainRecord(value)) return "Message is not a valid request";
  const typeDescriptor = Object.getOwnPropertyDescriptor(value, "type");
  if (
    typeDescriptor === undefined ||
    !("value" in typeDescriptor) ||
    typeDescriptor.value !== "request" ||
    !isJsonValue(value)
  ) {
    return "Message is not a valid request";
  }
  if (
    !isBoundedNonEmptyString(value.id, MAX_IDENTIFIER_LENGTH) ||
    !isBoundedNonEmptyString(value.method, MAX_METHOD_LENGTH)
  ) {
    return "Request requires non-empty bounded id and method";
  }
  if (!hasOptionalBoundedString(value, "sessionId", MAX_IDENTIFIER_LENGTH)) {
    return "Request sessionId must be a non-empty bounded string";
  }
  if (Object.hasOwn(value, "budget") && !isRpcRequestBudget(value.budget)) {
    return "Request budget must contain a bounded timeout and Unix expiry";
  }
  return undefined;
}

function validateRpcResponse(value: unknown): string | undefined {
  if (!isPlainRecord(value)) return "Message is not a valid response";
  const typeDescriptor = Object.getOwnPropertyDescriptor(value, "type");
  if (
    typeDescriptor === undefined ||
    !("value" in typeDescriptor) ||
    typeDescriptor.value !== "response" ||
    !isJsonValue(value)
  ) {
    return "Message is not a valid response";
  }
  if (!isBoundedNonEmptyString(value.id, MAX_IDENTIFIER_LENGTH) || typeof value.ok !== "boolean") {
    return "Response requires a non-empty bounded id and boolean ok";
  }
  if (value.ok) {
    return Object.hasOwn(value, "error")
      ? "Successful response must not include an error"
      : undefined;
  }
  if (Object.hasOwn(value, "result")) return "Failed response must not include a result";
  return isRpcError(value.error) ? undefined : "Failed response requires a valid error";
}

function validateRpcEvent(value: unknown): string | undefined {
  if (!isPlainRecord(value)) return "Message is not a valid event";
  const typeDescriptor = Object.getOwnPropertyDescriptor(value, "type");
  if (
    typeDescriptor === undefined ||
    !("value" in typeDescriptor) ||
    typeDescriptor.value !== "event" ||
    !isJsonValue(value)
  ) {
    return "Message is not a valid event";
  }
  if (!isBoundedNonEmptyString(value.event, MAX_METHOD_LENGTH)) {
    return "Event requires a non-empty bounded event name";
  }
  if (!hasOptionalBoundedString(value, "sessionId", MAX_IDENTIFIER_LENGTH)) {
    return "Event sessionId must be a non-empty bounded string";
  }
  return undefined;
}

function rpcParseError(message: string): ParseRpcResult {
  return { ok: false, error: { code: RPC_ERROR_CODES.invalidMessage, message } };
}
