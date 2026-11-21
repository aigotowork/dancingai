import {ServerPingResultSchema, ServerListSessionsResultSchema, RuntimeSessionSchema, RuntimeRegistrationSchema, RuntimeInfoSchema} from "../schema/transport.js";
import {
  hasOnlyKeys,
  hasOptionalBoundedString,
  isBoundedNonEmptyString,
  isCanonicalBoundedString,
  isNonNegativeSafeInteger,
  isPlainRecord,
  MAX_IDENTIFIER_LENGTH,
  MAX_METADATA_STRING_LENGTH,
  MAX_METHOD_LENGTH,
} from "../internal/validation.js";
import { CONNECTION_ROLES, PROTOCOL_VERSION, RPC_ERROR_CODES, RPC_METHODS } from "./catalog.js";
import { isRpcRequest, type RpcRequest } from "./envelope.js";
import { invalidParamsResult, type RpcError } from "./errors.js";
import { isJsonValue } from "./json.js";

export type FoundationNoParams = undefined;
export type FoundationMethod =
  | "server.ping"
  | "server.list_sessions"
  | "runtime.register"
  | "get_runtime_info";

export type RuntimeRegistration = import("zod").infer<typeof import("../schema/transport.js").RuntimeRegistrationSchema>;

export type RuntimeSession = import("zod").infer<typeof import("../schema/transport.js").RuntimeSessionSchema>;

export type RuntimeInfo = import("zod").infer<typeof import("../schema/transport.js").RuntimeInfoSchema>;

export type ServerPingResult = import("zod").infer<typeof import("../schema/transport.js").ServerPingResultSchema>;

export type ServerListSessionsResult = import("zod").infer<typeof import("../schema/transport.js").ServerListSessionsResultSchema>;

export type RuntimeRegisterParams = RuntimeRegistration;
export type RuntimeRegisterResult = RuntimeSession;
export type GetRuntimeInfoParams = FoundationNoParams;
export type GetRuntimeInfoResult = RuntimeInfo;

export type ValidatedFoundationRequest =
  | { ok: true; method: "server.ping"; params: FoundationNoParams }
  | { ok: true; method: "server.list_sessions"; params: FoundationNoParams }
  | { ok: true; method: "runtime.register"; params: RuntimeRegisterParams }
  | {
      ok: true;
      method: "get_runtime_info";
      params: GetRuntimeInfoParams;
      sessionId: string;
    };

const FOUNDATION_METHOD_SET: ReadonlySet<string> = new Set([
  RPC_METHODS.serverPing,
  RPC_METHODS.serverListSessions,
  RPC_METHODS.runtimeRegister,
  RPC_METHODS.getRuntimeInfo,
]);

export function isFoundationMethod(value: unknown): value is FoundationMethod {
  return typeof value === "string" && FOUNDATION_METHOD_SET.has(value);
}

export function checkRuntimeRegistrationConstraints(value: unknown): value is RuntimeRegistration {
  if (!isPlainRecord(value) || !isJsonValue(value)) return false;
  if (!hasOnlyKeys(value, ["role", "protocolVersion", "appName", "route", "url", "userAgent"])) {
    return false;
  }
  return (
    value.role === CONNECTION_ROLES.runtime &&
    value.protocolVersion === PROTOCOL_VERSION &&
    isBoundedNonEmptyString(value.appName, MAX_IDENTIFIER_LENGTH) &&
    hasOptionalBoundedString(value, "route", MAX_METADATA_STRING_LENGTH) &&
    hasOptionalBoundedString(value, "url", MAX_METADATA_STRING_LENGTH) &&
    hasOptionalBoundedString(value, "userAgent", MAX_METADATA_STRING_LENGTH)
  );
}

export function checkRuntimeSessionConstraints(value: unknown): value is RuntimeSession {
  if (!isPlainRecord(value) || !isJsonValue(value)) return false;
  if (!hasOnlyKeys(value, ["id", "projectId", "appName", "route", "url", "connectedAt"]))
    return false;
  return (
    isCanonicalBoundedString(value.id, MAX_IDENTIFIER_LENGTH) &&
    isCanonicalBoundedString(value.projectId, MAX_IDENTIFIER_LENGTH) &&
    isBoundedNonEmptyString(value.appName, MAX_IDENTIFIER_LENGTH) &&
    hasOptionalBoundedString(value, "route", MAX_METADATA_STRING_LENGTH) &&
    hasOptionalBoundedString(value, "url", MAX_METADATA_STRING_LENGTH) &&
    isNonNegativeSafeInteger(value.connectedAt)
  );
}

export function checkRuntimeInfoConstraints(value: unknown): value is RuntimeInfo {
  if (!isPlainRecord(value) || !isJsonValue(value)) return false;
  if (
    !hasOnlyKeys(value, [
      "protocolVersion",
      "appName",
      "route",
      "url",
      "componentCount",
      "capabilities",
    ])
  ) {
    return false;
  }
  return (
    value.protocolVersion === PROTOCOL_VERSION &&
    isBoundedNonEmptyString(value.appName, MAX_IDENTIFIER_LENGTH) &&
    hasOptionalBoundedString(value, "route", MAX_METADATA_STRING_LENGTH) &&
    hasOptionalBoundedString(value, "url", MAX_METADATA_STRING_LENGTH) &&
    isNonNegativeSafeInteger(value.componentCount) &&
    Array.isArray(value.capabilities) &&
    value.capabilities.every((capability) => isBoundedNonEmptyString(capability, MAX_METHOD_LENGTH))
  );
}

export function checkServerPingResultConstraints(value: unknown): value is ServerPingResult {
  return (
    isPlainRecord(value) &&
    isJsonValue(value) &&
    hasOnlyKeys(value, ["pong", "timestamp"]) &&
    value.pong === true &&
    isNonNegativeSafeInteger(value.timestamp)
  );
}

export function checkServerListSessionsResultConstraints(value: unknown): value is ServerListSessionsResult {
  if (!isPlainRecord(value) || !isJsonValue(value) || !hasOnlyKeys(value, ["sessions"]))
    return false;
  const sessions: unknown = value.sessions;
  return (
    Array.isArray(sessions) &&
    sessions.every(checkRuntimeSessionConstraints) &&
    new Set(sessions.map((session) => session.id)).size === sessions.length
  );
}

export function validateFoundationRequest(
  request: RpcRequest,
): ValidatedFoundationRequest | { ok: false; error: RpcError } {
  try {
    if (!isRpcRequest(request)) return invalidParamsResult("Request is not valid");
    if (!isFoundationMethod(request.method)) {
      return {
        ok: false,
        error: { code: RPC_ERROR_CODES.methodNotFound, message: "Method is not a foundation RPC" },
      };
    }

    switch (request.method) {
      case RPC_METHODS.serverPing:
      case RPC_METHODS.serverListSessions:
        if (Object.hasOwn(request, "params")) {
          return invalidParamsResult("Foundation RPC does not accept params");
        }
        return { ok: true, method: request.method, params: undefined };
      case RPC_METHODS.runtimeRegister:
        if (Object.hasOwn(request, "sessionId")) {
          return invalidParamsResult("Runtime registration must not include a sessionId");
        }
        if (!isRuntimeRegistration(request.params)) {
          return invalidParamsResult("Invalid runtime registration params");
        }
        return { ok: true, method: request.method, params: request.params };
      case RPC_METHODS.getRuntimeInfo:
        if (Object.hasOwn(request, "params")) {
          return invalidParamsResult("Foundation RPC does not accept params");
        }
        if (!isCanonicalBoundedString(request.sessionId, MAX_IDENTIFIER_LENGTH)) {
          return invalidParamsResult("Runtime info RPC requires a canonical sessionId");
        }
        return {
          ok: true,
          method: request.method,
          params: undefined,
          sessionId: request.sessionId,
        };
    }
  } catch {
    return invalidParamsResult("Invalid foundation RPC request");
  }
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isServerPingResult(value: unknown): value is ServerPingResult {
  try {return checkServerPingResultConstraints(value) && ServerPingResultSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isServerListSessionsResult(value: unknown): value is ServerListSessionsResult {
  try {return checkServerListSessionsResultConstraints(value) && ServerListSessionsResultSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isRuntimeSession(value: unknown): value is RuntimeSession {
  try {return checkRuntimeSessionConstraints(value) && RuntimeSessionSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isRuntimeRegistration(value: unknown): value is RuntimeRegistration {
  try {return checkRuntimeRegistrationConstraints(value) && RuntimeRegistrationSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isRuntimeInfo(value: unknown): value is RuntimeInfo {
  try {return checkRuntimeInfoConstraints(value) && RuntimeInfoSchema.safeParse(value).success;} catch {return false;}
}
