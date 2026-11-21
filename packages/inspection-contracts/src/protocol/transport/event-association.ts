import {SetEventAssociationParamsSchema} from "../schema/transport.js";
import {
  hasOnlyDataProperties,
  hasOnlyKeys,
  isCanonicalBoundedString,
  isPlainRecord,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import { RPC_ERROR_CODES, RPC_METHODS } from "./catalog.js";
import { isRpcRequest, type RpcRequest } from "./envelope.js";
import { invalidParamsResult, type RpcError } from "./errors.js";

export type SetEventAssociationParams = import("zod").infer<typeof import("../schema/transport.js").SetEventAssociationParamsSchema>;

export type EventAssociation = import("zod").infer<typeof import("../schema/transport.js").EventAssociationSchema>;

export type SetEventAssociationResult = import("zod").infer<typeof import("../schema/transport.js").SetEventAssociationResultSchema>;

export function checkSetEventAssociationParamsConstraints(value: unknown): value is SetEventAssociationParams {
  try {
    if (!isPlainRecord(value) || !hasOnlyDataProperties(value)) return false;
    if (value.action === "clear") return hasOnlyKeys(value, ["action"]);
    return (
      value.action === "set" &&
      hasOnlyKeys(value, ["action", "sessionId"]) &&
      isCanonicalBoundedString(value.sessionId, MAX_IDENTIFIER_LENGTH)
    );
  } catch {
    return false;
  }
}

export function isSetEventAssociationResult(
  value: unknown,
  params: SetEventAssociationParams,
): value is SetEventAssociationResult {
  try {
    if (
      !checkSetEventAssociationParamsConstraints(params) ||
      !isPlainRecord(value) ||
      !hasOnlyDataProperties(value) ||
      !hasOnlyKeys(value, ["association"]) ||
      !isPlainRecord(value.association) ||
      !hasOnlyDataProperties(value.association)
    ) {
      return false;
    }
    if (params.action === "clear") {
      return hasOnlyKeys(value.association, ["status"]) && value.association.status === "cleared";
    }
    return (
      hasOnlyKeys(value.association, ["status", "sessionId"]) &&
      value.association.status === "associated" &&
      value.association.sessionId === params.sessionId
    );
  } catch {
    return false;
  }
}

export function validateSetEventAssociationRequest(
  request: RpcRequest,
):
  | { ok: true; method: "server.set_event_association"; params: SetEventAssociationParams }
  | { ok: false; error: RpcError } {
  try {
    if (!isRpcRequest(request)) return invalidParamsResult("Request is not valid");
    if (request.method !== RPC_METHODS.serverSetEventAssociation) {
      return {
        ok: false,
        error: {
          code: RPC_ERROR_CODES.methodNotFound,
          message: "Method is not an event association RPC",
        },
      };
    }
    if (Object.hasOwn(request, "sessionId")) {
      return invalidParamsResult("Event association RPC must not include an envelope sessionId");
    }
    if (!isSetEventAssociationParams(request.params)) {
      return invalidParamsResult("Invalid event association params");
    }
    return { ok: true, method: request.method, params: request.params };
  } catch {
    return invalidParamsResult("Invalid event association RPC request");
  }
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isSetEventAssociationParams(value: unknown): value is SetEventAssociationParams {
  try {return checkSetEventAssociationParamsConstraints(value) && SetEventAssociationParamsSchema.safeParse(value).success;} catch {return false;}
}
