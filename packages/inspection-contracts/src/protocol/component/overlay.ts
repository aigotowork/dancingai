import {checkEvidenceTargetConstraints, isEvidenceTarget} from "../evidence.js";
import {SetInspectModeParamsSchema, HighlightComponentParamsSchema, SetReviewModeParamsSchema, ReviewSelectionEventPayloadSchema} from "../schema/component.js";
import {
  hasOnlyKeys,
  isBoundedNonEmptyString,
  isCanonicalBoundedString,
  isComponentIdInput,
  isNonNegativeSafeInteger,
  isPlainRecord,
  isRuntimeComponentId,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import { RPC_ERROR_CODES, RPC_EVENTS, RPC_METHODS } from "../transport/catalog.js";
import { isRpcRequest, type RpcRequest } from "../transport/envelope.js";
import { invalidParamsResult, type RpcError } from "../transport/errors.js";
import { isJsonValue } from "../transport/json.js";
import { isInteractionControlLeaseId } from "./interaction-control.js";

export type SetInspectModeParams = import("zod").infer<typeof import("../schema/component.js").SetInspectModeParamsSchema>;

export type SetInspectModeResult = import("zod").infer<typeof import("../schema/component.js").SetInspectModeResultSchema>;

export type HighlightComponentParams = import("zod").infer<typeof import("../schema/component.js").HighlightComponentParamsSchema>;

export type HighlightComponentResult = import("zod").infer<typeof import("../schema/component.js").HighlightComponentResultSchema>;

export type ComponentSelectedEventPayload = import("zod").infer<typeof import("../contract/events.js").componentSelectedEventPayloadSchema>;

export type ComponentSelectedEvent = import("zod").infer<typeof import("../contract/events.js").componentSelectedEventSchema>;

export type ReviewSelectionMode = import("zod").infer<typeof import("../schema/component.js").ReviewSelectionModeSchema>;

export type SetReviewModeParams = import("zod").infer<typeof import("../schema/component.js").SetReviewModeParamsSchema>;

export type SetReviewModeResult = import("zod").infer<typeof import("../schema/component.js").SetReviewModeResultSchema>;

export type ReviewSelectionEventPayload = import("zod").infer<typeof import("../schema/component.js").ReviewSelectionEventPayloadSchema>;

export type ReviewSelectionEvent = import("zod").infer<typeof import("../contract/events.js").reviewSelectionEventSchema>;

export type OverlayCommandMethod =
  | "overlay.set_inspect_mode"
  | "overlay.highlight_component"
  | "overlay.set_review_mode";

const OVERLAY_COMMAND_METHOD_SET: ReadonlySet<string> = new Set([
  RPC_METHODS.overlaySetInspectMode,
  RPC_METHODS.overlayHighlightComponent,
  RPC_METHODS.overlaySetReviewMode,
]);

export function isOverlayCommandMethod(value: unknown): value is OverlayCommandMethod {
  return typeof value === "string" && OVERLAY_COMMAND_METHOD_SET.has(value);
}

export function checkSetInspectModeParamsConstraints(value: unknown): value is SetInspectModeParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["enabled", "interactionLeaseId"]) &&
      typeof value.enabled === "boolean" &&
      (!Object.hasOwn(value, "interactionLeaseId") ||
        isInteractionControlLeaseId(value.interactionLeaseId))
    );
  } catch {
    return false;
  }
}

export function isSetInspectModeResult(
  value: unknown,
  params: SetInspectModeParams,
): value is SetInspectModeResult {
  try {
    return (
      checkSetInspectModeParamsConstraints(params) &&
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["enabled", "interactionLeaseId"]) &&
      value.enabled === params.enabled &&
      hasMatchingInteractionLease(value, params)
    );
  } catch {
    return false;
  }
}

export function checkHighlightComponentParamsConstraints(value: unknown): value is HighlightComponentParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["componentId"]) &&
      isComponentIdInput(value.componentId)
    );
  } catch {
    return false;
  }
}

export function isHighlightComponentResult(
  value: unknown,
  params: HighlightComponentParams,
): value is HighlightComponentResult {
  try {
    return (
      checkHighlightComponentParamsConstraints(params) &&
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["componentId"]) &&
      isRuntimeComponentId(value.componentId) &&
      value.componentId === params.componentId.trim()
    );
  } catch {
    return false;
  }
}

export function checkSetReviewModeParamsConstraints(value: unknown): value is SetReviewModeParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["enabled", "selectionMode", "interactionLeaseId"]) &&
      typeof value.enabled === "boolean" &&
      (!Object.hasOwn(value, "selectionMode") || isReviewSelectionMode(value.selectionMode)) &&
      (!Object.hasOwn(value, "interactionLeaseId") ||
        isInteractionControlLeaseId(value.interactionLeaseId))
    );
  } catch {
    return false;
  }
}

export function isSetReviewModeResult(
  value: unknown,
  params: SetReviewModeParams,
): value is SetReviewModeResult {
  try {
    return (
      checkSetReviewModeParamsConstraints(params) &&
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["enabled", "selectionMode", "interactionLeaseId"]) &&
      value.enabled === params.enabled &&
      value.selectionMode === (params.selectionMode ?? "component-or-region") &&
      hasMatchingInteractionLease(value, params)
    );
  } catch {
    return false;
  }
}

type ValidatedOverlayCommandRequest =
  | { ok: true; method: "overlay.set_inspect_mode"; params: SetInspectModeParams }
  | { ok: true; method: "overlay.highlight_component"; params: HighlightComponentParams }
  | { ok: true; method: "overlay.set_review_mode"; params: SetReviewModeParams };

export function validateOverlayCommandRequest(
  request: RpcRequest,
): ValidatedOverlayCommandRequest | { ok: false; error: RpcError } {
  try {
    if (!isRpcRequest(request)) return invalidParamsResult("Request is not valid");
    if (!isOverlayCommandMethod(request.method)) {
      return {
        ok: false,
        error: {
          code: RPC_ERROR_CODES.methodNotFound,
          message: "Method is not an overlay command",
        },
      };
    }
    if (!isBoundedNonEmptyString(request.sessionId, MAX_IDENTIFIER_LENGTH)) {
      return invalidParamsResult("Overlay command requires a sessionId");
    }
    const input = Object.hasOwn(request, "params") ? request.params : undefined;
    switch (request.method) {
      case RPC_METHODS.overlaySetInspectMode:
        if (!isSetInspectModeParams(input)) {
          return invalidParamsResult("Invalid inspect mode params");
        }
        return { ok: true, method: request.method, params: input };
      case RPC_METHODS.overlayHighlightComponent:
        if (!isHighlightComponentParams(input)) {
          return invalidParamsResult("Invalid component highlight params");
        }
        return {
          ok: true,
          method: request.method,
          params: { componentId: input.componentId.trim() },
        };
      case RPC_METHODS.overlaySetReviewMode:
        if (!isSetReviewModeParams(input)) {
          return invalidParamsResult("Invalid review mode params");
        }
        return {
          ok: true,
          method: request.method,
          params: {
            enabled: input.enabled,
            selectionMode: input.selectionMode ?? "component-or-region",
            ...(input.interactionLeaseId === undefined
              ? {}
              : { interactionLeaseId: input.interactionLeaseId }),
          },
        };
    }
  } catch {
    return invalidParamsResult("Invalid overlay command request");
  }
}

export function isComponentSelectedEventPayload(
  value: unknown,
): value is ComponentSelectedEventPayload {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["componentId"]) &&
      isRuntimeComponentId(value.componentId)
    );
  } catch {
    return false;
  }
}

export function isComponentSelectedEvent(value: unknown): value is ComponentSelectedEvent {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["type", "event", "sessionId", "payload"]) &&
      value.type === "event" &&
      value.event === RPC_EVENTS.componentSelected &&
      Object.hasOwn(value, "sessionId") &&
      isBoundedNonEmptyString(value.sessionId, MAX_IDENTIFIER_LENGTH) &&
      isComponentSelectedEventPayload(value.payload)
    );
  } catch {
    return false;
  }
}

export function checkReviewSelectionEventPayloadConstraints(
  value: unknown,
): value is ReviewSelectionEventPayload {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["selectionId", "target", "selectedAt"]) &&
      isCanonicalBoundedString(value.selectionId, MAX_IDENTIFIER_LENGTH) &&
      isReviewSelectionTarget(value.target) &&
      isNonNegativeSafeInteger(value.selectedAt)
    );
  } catch {
    return false;
  }
}

export function isReviewSelectionEvent(value: unknown): value is ReviewSelectionEvent {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["type", "event", "sessionId", "payload"]) &&
      value.type === "event" &&
      value.event === RPC_EVENTS.reviewSelection &&
      isCanonicalBoundedString(value.sessionId, MAX_IDENTIFIER_LENGTH) &&
      checkReviewSelectionEventPayloadConstraints(value.payload)
    );
  } catch {
    return false;
  }
}

function isReviewSelectionMode(value: unknown): value is ReviewSelectionMode {
  return value === "component" || value === "region" || value === "component-or-region";
}

function isReviewSelectionTarget(value: unknown): value is ReviewSelectionEventPayload["target"] {
  if (isPlainRecord(value) && value.type === "page") {
    return hasOnlyKeys(value, ["type", "anchor"]) && isCanonicalBoundedString(value.anchor, 512);
  }
  if (!checkEvidenceTargetConstraints(value)) return false;
  return value.type !== "region" || (value.rect.width > 0 && value.rect.height > 0);
}

function hasMatchingInteractionLease(
  result: Record<string, unknown>,
  params: SetInspectModeParams | SetReviewModeParams,
): boolean {
  const hasParamLease = Object.hasOwn(params, "interactionLeaseId");
  const hasResultLease = Object.hasOwn(result, "interactionLeaseId");
  return (
    hasParamLease === hasResultLease &&
    (!hasParamLease || result.interactionLeaseId === params.interactionLeaseId)
  );
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isSetInspectModeParams(value: unknown): value is SetInspectModeParams {
  try {return checkSetInspectModeParamsConstraints(value) && SetInspectModeParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isHighlightComponentParams(value: unknown): value is HighlightComponentParams {
  try {return checkHighlightComponentParamsConstraints(value) && HighlightComponentParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isSetReviewModeParams(value: unknown): value is SetReviewModeParams {
  try {return checkSetReviewModeParamsConstraints(value) && SetReviewModeParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isReviewSelectionEventPayload(value: unknown): value is ReviewSelectionEventPayload {
  try {return checkReviewSelectionEventPayloadConstraints(value) && ReviewSelectionEventPayloadSchema.safeParse(value).success;} catch {return false;}
}
