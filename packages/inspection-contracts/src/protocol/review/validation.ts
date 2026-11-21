import type { EvidenceScope } from "../evidence.js";
import {
  hasOnlyDataProperties,
  hasOnlyKeys,
  isCanonicalBoundedString,
  isPlainRecord,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import { isJsonValue } from "../transport/json.js";

export function isReviewRecord(value: unknown): value is Record<string, unknown> {
  return isPlainRecord(value) && isJsonValue(value) && hasOnlyDataProperties(value);
}

export function isReviewResultScope(value: unknown): value is EvidenceScope {
  return (
    isReviewRecord(value) &&
    hasOnlyKeys(value, ["projectId", "sessionId"]) &&
    isCanonicalBoundedString(value.projectId, MAX_IDENTIFIER_LENGTH) &&
    isCanonicalBoundedString(value.sessionId, MAX_IDENTIFIER_LENGTH)
  );
}

export function matchesReviewScope(
  value: { projectId?: unknown; sessionId?: unknown },
  scope: EvidenceScope,
): boolean {
  return value.projectId === scope.projectId && value.sessionId === scope.sessionId;
}

export function isAbsentReviewResult(
  value: Record<string, unknown>,
  scope: EvidenceScope,
  identityKeys: string[],
  allowNotFound: boolean,
): boolean {
  const keys = ["status", "projectId", "sessionId", ...identityKeys];
  if (!matchesReviewScope(value, scope)) return false;
  if (allowNotFound && value.status === "not-found") return hasOnlyKeys(value, keys);
  return (
    value.status === "unavailable" &&
    hasOnlyKeys(value, [...keys, "reason"]) &&
    (value.reason === "provider-unavailable" ||
      value.reason === "session-unavailable" ||
      value.reason === "disposed" ||
      value.reason === "stale-generation" ||
      value.reason === "collection-failed" ||
      value.reason === "projection-unavailable")
  );
}

export function isReviewCollectionStatus(
  status: unknown,
  count: number,
  truncated: unknown,
  limitations: string[],
): boolean {
  if (status === "empty") return count === 0 && truncated === false;
  if (status === "found") return count > 0 && truncated === false;
  return status === "truncated" && truncated === true && limitations.length > 0;
}

export function isReviewResultLimitations(value: unknown, maximum: number): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= maximum &&
    value.every((item) => isCanonicalBoundedString(item, 256)) &&
    new Set(value).size === value.length
  );
}

/** Inputs are bounded JSON validated before comparison; key order is not identity. */
export function equalReviewJson(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left)) {
    return (
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((item, index) => equalReviewJson(item, right[index]))
    );
  }
  if (!isPlainRecord(left) || !isPlainRecord(right)) return false;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && equalReviewJson(left[key], right[key]))
  );
}
