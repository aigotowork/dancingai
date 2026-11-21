import {NetworkBodyCaptureSchema} from "../schema/shared.js";
/** @aiPurpose Validate configured inline body observations and effective policy without accepting arbitrary payload fields. */
import type { NetworkBodyCapture, NetworkBodyResult } from "../../values/index.js";
import {
  hasOnlyDataProperties,
  hasOnlyKeys,
  isNonNegativeSafeInteger,
  isPlainRecord,
} from "../internal/validation.js";

export function checkNetworkBodyCaptureConstraints(value: unknown): value is NetworkBodyCapture {
  if (
    !record(value) ||
    !hasOnlyKeys(value, ["policy", "requestId", "phase", "request", "response"]) ||
    typeof value.requestId !== "string" ||
    !value.requestId.trim() ||
    value.requestId.length > 256 ||
    !["summary", "complete"].includes(value.phase as string) ||
    !record(value.policy)
  )
    return false;
  const p = value.policy;
  if (
    !hasOnlyKeys(p, [
      "version",
      "request",
      "response",
      "maxBodyBytes",
      "maxTotalBytes",
      "maxConcurrentReads",
      "timeoutMs",
      "urlIncludes",
      "methods",
    ]) ||
    p.version !== 1 ||
    typeof p.request !== "boolean" ||
    typeof p.response !== "boolean" ||
    !positive(p.maxBodyBytes, 61_440) ||
    !positive(p.maxTotalBytes, 1_048_576) ||
    !positive(p.maxConcurrentReads, 16) ||
    !positive(p.timeoutMs, 5000) ||
    !selection(p.urlIncludes) ||
    !selection(p.methods)
  )
    return false;
  if (!body(value.request) || !body(value.response)) return false;
  for (const direction of ["request", "response"] as const) {
    const b = value[direction] as NetworkBodyResult;
    if (
      b.capturedBytes > (p.maxBodyBytes as number) ||
      b.capturedBytes > (p.maxTotalBytes as number) ||
      (!p[direction] && b.state !== "disabled")
    )
      return false;
  }
  const pending = value.request.state === "pending" || value.response.state === "pending";
  return (value.phase === "summary") === pending;
}
function body(value: unknown): value is NetworkBodyResult {
  if (
    !record(value) ||
    !hasOnlyKeys(value, [
      "state",
      "startedAt",
      "finishedAt",
      "capturedBytes",
      "totalBytes",
      "mediaType",
      "text",
      "reason",
    ]) ||
    !["disabled", "pending", "empty", "complete", "truncated", "unavailable", "failed"].includes(
      value.state as string,
    ) ||
    !isNonNegativeSafeInteger(value.startedAt) ||
    !isNonNegativeSafeInteger(value.capturedBytes) ||
    (value.mediaType !== undefined &&
      (typeof value.mediaType !== "string" || value.mediaType.length > 128)) ||
    (value.reason !== undefined &&
      (typeof value.reason !== "string" || !value.reason || value.reason.length > 128))
  )
    return false;
  if (value.state === "pending")
    return (
      !Object.hasOwn(value, "finishedAt") &&
      !Object.hasOwn(value, "text") &&
      !Object.hasOwn(value, "totalBytes") &&
      value.capturedBytes === 0
    );
  if (!isNonNegativeSafeInteger(value.finishedAt) || value.finishedAt < value.startedAt)
    return false;
  if (
    value.text !== undefined &&
    (typeof value.text !== "string" ||
      new TextEncoder().encode(value.text).length !== value.capturedBytes)
  )
    return false;
  if (value.text === undefined && value.capturedBytes !== 0) return false;
  if (
    value.totalBytes !== undefined &&
    (!isNonNegativeSafeInteger(value.totalBytes) || value.totalBytes < value.capturedBytes)
  )
    return false;
  if (
    ["empty", "complete", "truncated"].includes(value.state as string) &&
    typeof value.text !== "string"
  )
    return false;
  if (value.state === "empty" && (value.text !== "" || value.totalBytes !== 0)) return false;
  if (
    value.state === "complete" &&
    (value.capturedBytes === 0 || value.totalBytes !== value.capturedBytes)
  )
    return false;
  if (
    value.state === "disabled" &&
    (value.capturedBytes !== 0 || value.text !== undefined || value.totalBytes !== undefined)
  )
    return false;
  return (
    !["disabled", "truncated", "unavailable", "failed"].includes(value.state as string) ||
    typeof value.reason === "string"
  );
}
function record(value: unknown): value is Record<string, unknown> {
  return isPlainRecord(value) && hasOnlyDataProperties(value);
}
function positive(value: unknown, max: number): boolean {
  return isNonNegativeSafeInteger(value) && value > 0 && value <= max;
}
function selection(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length <= 16 &&
    value.every((item) => typeof item === "string" && item.length <= 128)
  );
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isNetworkBodyCapture(value: unknown): value is NetworkBodyCapture {
  try {return checkNetworkBodyCaptureConstraints(value) && NetworkBodyCaptureSchema.safeParse(value).success;} catch {return false;}
}
