import {GetAdapterHealthParamsSchema, AdapterHealthRecordSchema, AdapterCompatibilityEvidenceSchema, AdapterHealthFailureSchema} from "../schema/component.js";
import {
  type EvidenceLimitation,
  type EvidenceScope,
  isEvidenceLimitationCollection,
  isEvidenceScope,
} from "../evidence.js";
import {
  hasOnlyArrayDataProperties,
  hasOnlyDataProperties,
  hasOnlyKeys,
  hasOptionalLimit,
  isCanonicalBoundedString,
  isNonNegativeFiniteNumber,
  isNonNegativeSafeInteger,
  isPlainRecord,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import { RPC_ERROR_CODES, RPC_METHODS } from "../transport/catalog.js";
import { isRpcRequest, type RpcRequest } from "../transport/envelope.js";
import { invalidParamsResult, type RpcError } from "../transport/errors.js";
import { isJsonValue } from "../transport/json.js";

export type AdapterKind = import("zod").infer<typeof import("../schema/component.js").AdapterKindSchema>;
export type AdapterCompatibilityStatus = import("zod").infer<typeof import("../schema/component.js").AdapterCompatibilityStatusSchema>;
export type AdapterFailureStage = import("zod").infer<typeof import("../schema/component.js").AdapterFailureStageSchema>;
export type AdapterFailureCode = import("zod").infer<typeof import("../schema/component.js").AdapterFailureCodeSchema>;
export type AdapterHealthStatus = import("zod").infer<typeof import("../schema/component.js").AdapterHealthStatusSchema>;

export type AdapterCompatibilityEvidence = import("zod").infer<typeof import("../schema/component.js").AdapterCompatibilityEvidenceSchema>;

export type AdapterHealthFailure = import("zod").infer<typeof import("../schema/component.js").AdapterHealthFailureSchema>;

export type AdapterHealthRecord = import("zod").infer<typeof import("../schema/component.js").AdapterHealthRecordSchema>;

export type GetAdapterHealthParams = import("zod").infer<typeof import("../schema/component.js").GetAdapterHealthParamsSchema>;

export type GetAdapterHealthResult = import("zod").infer<typeof import("../schema/component.js").GetAdapterHealthResultSchema>;

export type AdapterHealthMethod = "get_adapter_health";

export const DEFAULT_ADAPTER_HEALTH_LIMIT = 50;
export const MAX_ADAPTER_HEALTH_LIMIT = 100;
export const MAX_ADAPTER_HEALTH_IDS = 100;
export const MAX_ADAPTER_COMPATIBILITY_ENTRIES = 32;
export const MAX_ADAPTER_LIMITATIONS = 16;
export const MAX_ADAPTER_HEALTH_MESSAGE_LENGTH = 1_024;

const ADAPTER_KIND_SET: ReadonlySet<string> = new Set(["state", "component", "style"]);
const ADAPTER_STATUS_SET: ReadonlySet<string> = new Set([
  "healthy",
  "degraded",
  "failed",
  "timed-out",
  "aborted",
  "disposed",
]);
const ADAPTER_COMPATIBILITY_STATUS_SET: ReadonlySet<string> = new Set([
  "supported",
  "unknown",
  "incompatible",
]);
const ADAPTER_FAILURE_STAGE_SET: ReadonlySet<string> = new Set([
  "lookup",
  "load",
  "detect",
  "execute",
]);
const ADAPTER_FAILURE_CODE_SET: ReadonlySet<string> = new Set([
  "ADAPTER_NOT_FOUND",
  "ADAPTER_KIND_MISMATCH",
  "ADAPTER_LOAD_FAILED",
  "INVALID_ADAPTER",
  "ADAPTER_DETECTION_FAILED",
  "ADAPTER_EXECUTION_FAILED",
  "ADAPTER_INVALID_CONTEXT",
  "ADAPTER_ABORTED",
  "ADAPTER_TIMED_OUT",
  "ADAPTER_DISPOSED",
  "ADAPTER_VERSION_UNSUPPORTED",
  "ADAPTER_INVALID_RESULT",
]);

export function checkGetAdapterHealthParamsConstraints(value: unknown): value is GetAdapterHealthParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["kind", "adapterIds", "limit"]) &&
      (!Object.hasOwn(value, "kind") || isAdapterKind(value.kind)) &&
      (!Object.hasOwn(value, "adapterIds") || isAdapterIdCollection(value.adapterIds)) &&
      hasOptionalLimit(value, "limit", MAX_ADAPTER_HEALTH_LIMIT)
    );
  } catch {
    return false;
  }
}

export function checkAdapterCompatibilityEvidenceConstraints(
  value: unknown,
): value is AdapterCompatibilityEvidence {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["packageName", "declaredRange", "detectedVersion", "status"]) &&
      isCanonicalBoundedString(value.packageName, MAX_IDENTIFIER_LENGTH) &&
      isCanonicalBoundedString(value.declaredRange, MAX_IDENTIFIER_LENGTH) &&
      (!Object.hasOwn(value, "detectedVersion") ||
        isCanonicalBoundedString(value.detectedVersion, MAX_IDENTIFIER_LENGTH)) &&
      typeof value.status === "string" &&
      ADAPTER_COMPATIBILITY_STATUS_SET.has(value.status)
    );
  } catch {
    return false;
  }
}

export function checkAdapterHealthFailureConstraints(value: unknown): value is AdapterHealthFailure {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["stage", "code", "message", "durationMs", "occurredAt"]) &&
      typeof value.stage === "string" &&
      ADAPTER_FAILURE_STAGE_SET.has(value.stage) &&
      typeof value.code === "string" &&
      ADAPTER_FAILURE_CODE_SET.has(value.code) &&
      isCanonicalBoundedString(value.message, MAX_ADAPTER_HEALTH_MESSAGE_LENGTH) &&
      (!Object.hasOwn(value, "durationMs") || isNonNegativeFiniteNumber(value.durationMs)) &&
      (!Object.hasOwn(value, "occurredAt") || isNonNegativeFiniteNumber(value.occurredAt))
    );
  } catch {
    return false;
  }
}

export function checkAdapterHealthRecordConstraints(value: unknown): value is AdapterHealthRecord {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, [
        "adapterId",
        "name",
        "kind",
        "status",
        "compatibility",
        "limitations",
        "calls",
        "successes",
        "failures",
        "consecutiveFailures",
        "lastFailure",
        "lastDurationMs",
        "lastCheckedAt",
      ]) &&
      isCanonicalBoundedString(value.adapterId, MAX_IDENTIFIER_LENGTH) &&
      isCanonicalBoundedString(value.name, MAX_IDENTIFIER_LENGTH) &&
      isAdapterKind(value.kind) &&
      typeof value.status === "string" &&
      ADAPTER_STATUS_SET.has(value.status) &&
      isAdapterCompatibilityCollection(value.compatibility) &&
      isEvidenceLimitationCollection(value.limitations, MAX_ADAPTER_LIMITATIONS) &&
      isNonNegativeSafeInteger(value.calls) &&
      isNonNegativeSafeInteger(value.successes) &&
      isNonNegativeSafeInteger(value.failures) &&
      isNonNegativeSafeInteger(value.consecutiveFailures) &&
      value.successes + value.failures === value.calls &&
      value.consecutiveFailures <= value.failures &&
      (!Object.hasOwn(value, "lastFailure") || checkAdapterHealthFailureConstraints(value.lastFailure)) &&
      (!Object.hasOwn(value, "lastDurationMs") ||
        isNonNegativeFiniteNumber(value.lastDurationMs)) &&
      (!Object.hasOwn(value, "lastCheckedAt") || isNonNegativeFiniteNumber(value.lastCheckedAt))
    );
  } catch {
    return false;
  }
}

export function isGetAdapterHealthResult(
  value: unknown,
  params: GetAdapterHealthParams,
  sessionId: string,
): value is GetAdapterHealthResult {
  try {
    if (
      !checkGetAdapterHealthParamsConstraints(params) ||
      !isCanonicalBoundedString(sessionId, MAX_IDENTIFIER_LENGTH) ||
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value) ||
      !hasOnlyKeys(value, ["status", "projectId", "sessionId", "limit", "adapters", "truncated"]) ||
      !isEvidenceScope(
        { projectId: value.projectId, sessionId: value.sessionId },
        undefined,
        sessionId,
      ) ||
      (value.status !== "empty" && value.status !== "found" && value.status !== "truncated") ||
      value.limit !== (params.limit ?? DEFAULT_ADAPTER_HEALTH_LIMIT) ||
      !isAdapterHealthRecordCollection(value.adapters, value.limit, params) ||
      typeof value.truncated !== "boolean"
    ) {
      return false;
    }
    if (value.status === "empty") return value.adapters.length === 0 && !value.truncated;
    if (value.status === "truncated") {
      return value.adapters.length === value.limit && value.truncated;
    }
    return value.adapters.length > 0 && !value.truncated;
  } catch {
    return false;
  }
}

export function validateAdapterHealthRequest(
  request: RpcRequest,
):
  | { ok: true; method: "get_adapter_health"; params: GetAdapterHealthParams }
  | { ok: false; error: RpcError } {
  try {
    if (!isRpcRequest(request)) return invalidParamsResult("Request is not valid");
    if (request.method !== RPC_METHODS.getAdapterHealth) {
      return {
        ok: false,
        error: { code: RPC_ERROR_CODES.methodNotFound, message: "Method is not adapter health" },
      };
    }
    if (!isCanonicalBoundedString(request.sessionId, MAX_IDENTIFIER_LENGTH)) {
      return invalidParamsResult("Adapter health RPC requires a canonical sessionId");
    }
    const input = Object.hasOwn(request, "params") ? request.params : undefined;
    if (!isGetAdapterHealthParams(input))
      return invalidParamsResult("Invalid adapter health params");
    return {
      ok: true,
      method: request.method,
      params: {
        ...(input.kind === undefined ? {} : { kind: input.kind }),
        ...(input.adapterIds === undefined ? {} : { adapterIds: [...input.adapterIds] }),
        limit: input.limit ?? DEFAULT_ADAPTER_HEALTH_LIMIT,
      },
    };
  } catch {
    return invalidParamsResult("Invalid adapter health RPC request");
  }
}

function isAdapterKind(value: unknown): value is AdapterKind {
  return typeof value === "string" && ADAPTER_KIND_SET.has(value);
}

function isAdapterIdCollection(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    hasOnlyArrayDataProperties(value) &&
    value.length > 0 &&
    value.length <= MAX_ADAPTER_HEALTH_IDS &&
    value.every((id) => isCanonicalBoundedString(id, MAX_IDENTIFIER_LENGTH)) &&
    new Set(value).size === value.length
  );
}

function isAdapterCompatibilityCollection(value: unknown): value is AdapterCompatibilityEvidence[] {
  if (
    !Array.isArray(value) ||
    !hasOnlyArrayDataProperties(value) ||
    value.length > MAX_ADAPTER_COMPATIBILITY_ENTRIES
  ) {
    return false;
  }
  const identities = new Set<string>();
  for (const evidence of value) {
    if (!checkAdapterCompatibilityEvidenceConstraints(evidence)) return false;
    const identity = `${evidence.packageName}:${evidence.declaredRange}`;
    if (identities.has(identity)) return false;
    identities.add(identity);
  }
  return true;
}

function isAdapterHealthRecordCollection(
  value: unknown,
  limit: number,
  params: GetAdapterHealthParams,
): value is AdapterHealthRecord[] {
  if (!Array.isArray(value) || !hasOnlyArrayDataProperties(value) || value.length > limit)
    return false;
  const ids = new Set<string>();
  for (const record of value) {
    if (
      !checkAdapterHealthRecordConstraints(record) ||
      ids.has(record.adapterId) ||
      (params.kind !== undefined && record.kind !== params.kind) ||
      (params.adapterIds !== undefined && !params.adapterIds.includes(record.adapterId))
    )
      return false;
    ids.add(record.adapterId);
  }
  return true;
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetAdapterHealthParams(value: unknown): value is GetAdapterHealthParams {
  try {return checkGetAdapterHealthParamsConstraints(value) && GetAdapterHealthParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isAdapterHealthRecord(value: unknown): value is AdapterHealthRecord {
  try {return checkAdapterHealthRecordConstraints(value) && AdapterHealthRecordSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isAdapterCompatibilityEvidence(value: unknown): value is AdapterCompatibilityEvidence {
  try {return checkAdapterCompatibilityEvidenceConstraints(value) && AdapterCompatibilityEvidenceSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isAdapterHealthFailure(value: unknown): value is AdapterHealthFailure {
  try {return checkAdapterHealthFailureConstraints(value) && AdapterHealthFailureSchema.safeParse(value).success;} catch {return false;}
}
