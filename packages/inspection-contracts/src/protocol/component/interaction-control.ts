import {SetInteractionControlParamsSchema} from "../schema/component.js";
import {
  hasOnlyDataProperties,
  hasOnlyKeys,
  isCanonicalBoundedString,
  isPlainRecord,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import { RPC_ERROR_CODES, RPC_METHODS } from "../transport/catalog.js";
import { isRpcRequest, type RpcRequest } from "../transport/envelope.js";
import { invalidParamsResult, type RpcError } from "../transport/errors.js";
import { isJsonValue } from "../transport/json.js";

export type SetInteractionControlParams = import("zod").infer<typeof import("../schema/component.js").SetInteractionControlParamsSchema>;

export type SetInteractionControlResult = import("zod").infer<typeof import("../schema/component.js").SetInteractionControlResultSchema>;

export type InteractionControlMethod = "overlay.set_interaction_control";

export function isInteractionControlLeaseId(value: unknown): value is string {
  return isCanonicalBoundedString(value, MAX_IDENTIFIER_LENGTH);
}

export function checkSetInteractionControlParamsConstraints(
  value: unknown,
): value is SetInteractionControlParams {
  try {
    if (!isPlainRecord(value) || !isJsonValue(value) || !hasOnlyDataProperties(value)) {
      return false;
    }
    if (value.action === "acquire") {
      return (
        hasOnlyKeys(value, ["action", "clientMutationId", "ttlMs"]) &&
        isCanonicalBoundedString(value.clientMutationId, MAX_IDENTIFIER_LENGTH) &&
        (!Object.hasOwn(value, "ttlMs") ||
          (Number.isSafeInteger(value.ttlMs) &&
            (value.ttlMs as number) > 0 &&
            (value.ttlMs as number) <= 60_000))
      );
    }
    return (
      value.action === "release" &&
      hasOnlyKeys(value, ["action", "leaseId"]) &&
      isInteractionControlLeaseId(value.leaseId)
    );
  } catch {
    return false;
  }
}

export function isSetInteractionControlResult(
  value: unknown,
  params: SetInteractionControlParams,
): value is SetInteractionControlResult {
  try {
    if (
      !checkSetInteractionControlParamsConstraints(params) ||
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value)
    ) {
      return false;
    }
    if (params.action === "acquire") {
      if (value.status === "controlled-elsewhere") {
        return hasOnlyKeys(value, ["status"]);
      }
      return (
        value.status === "acquired" &&
        hasOnlyKeys(value, ["status", "leaseId"]) &&
        isInteractionControlLeaseId(value.leaseId)
      );
    }
    return (
      (value.status === "released" || value.status === "lease-lost") &&
      hasOnlyKeys(value, ["status", "leaseId"]) &&
      value.leaseId === params.leaseId
    );
  } catch {
    return false;
  }
}

export function validateInteractionControlRequest(request: RpcRequest):
  | {
      ok: true;
      method: InteractionControlMethod;
      params: SetInteractionControlParams;
    }
  | { ok: false; error: RpcError } {
  try {
    if (!isRpcRequest(request)) return invalidParamsResult("Request is not valid");
    if (request.method !== RPC_METHODS.overlaySetInteractionControl) {
      return {
        ok: false,
        error: {
          code: RPC_ERROR_CODES.methodNotFound,
          message: "Method is not interaction control",
        },
      };
    }
    if (!isCanonicalBoundedString(request.sessionId, MAX_IDENTIFIER_LENGTH)) {
      return invalidParamsResult("Interaction control requires a canonical sessionId");
    }
    const input = Object.hasOwn(request, "params") ? request.params : undefined;
    if (!isSetInteractionControlParams(input)) {
      return invalidParamsResult("Invalid interaction-control params");
    }
    return { ok: true, method: request.method, params: input };
  } catch {
    return invalidParamsResult("Invalid interaction-control request");
  }
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isSetInteractionControlParams(value: unknown): value is SetInteractionControlParams {
  try {return checkSetInteractionControlParamsConstraints(value) && SetInteractionControlParamsSchema.safeParse(value).success;} catch {return false;}
}
