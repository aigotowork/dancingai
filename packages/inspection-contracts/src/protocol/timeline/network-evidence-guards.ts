import {checkNetworkBodyCaptureConstraints, isNetworkBodyCapture} from "./network-body-guards.js";
import {ReadNetworkEvidenceParamsSchema} from "../schema/timeline.js";
/** @aiPurpose Validate exact network values, source cursors, and correlated finite responses. */

import type { NetworkRecord } from "../../values/index.js";
import type { EvidenceScope } from "../evidence.js";
import {
  hasOnlyArrayDataProperties,
  hasOnlyDataProperties,
  hasOnlyKeys,
  hasOptionalLimit,
  isCanonicalBoundedString,
  isNonNegativeSafeInteger,
  isPlainRecord,
  isRuntimeComponentId,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import { RPC_METHODS } from "../transport/catalog.js";
import { isRpcRequest, type RpcRequest } from "../transport/envelope.js";
import { invalidParamsResult, type RpcError } from "../transport/errors.js";
import { isJsonValue } from "../transport/json.js";
import {
  DEFAULT_NETWORK_EVIDENCE_LIMIT,
  MAX_NETWORK_EVIDENCE_LIMIT,
  MAX_NETWORK_EVIDENCE_PAGE_BYTES,
  MAX_NETWORK_EVIDENCE_PAYLOAD_BYTES,
  NETWORK_BODY_EVIDENCE_SCHEMA,
  NETWORK_EVIDENCE_SCHEMA,
  type NetworkEvidenceCursor,
  type NetworkEvidenceEvent,
  type NetworkEvidenceScope,
  type ReadNetworkEvidenceParams,
  type ReadNetworkEvidenceResult,
} from "./network-evidence.js";

/** @aiPurpose Validate canonical NetworkRecord fields only. @aiUsage Producer strings may already be redacted or bounded. */
export function isNetworkEvidencePayload(value: unknown): value is NetworkRecord {
  try {
    if (
      !record(value) ||
      !hasOnlyKeys(value, [
        "id",
        "transport",
        "method",
        "url",
        "outcome",
        "startedAt",
        "finishedAt",
        "durationMs",
        "status",
        "statusText",
        "componentId",
        "errorMessage",
        "bodyCapture",
      ]) ||
      bytes(value) > MAX_NETWORK_EVIDENCE_PAYLOAD_BYTES
    )
      return false;
    if (
      !id(value.id) ||
      !["fetch", "xhr"].includes(value.transport as string) ||
      !text(value.method, false) ||
      !text(value.url, false) ||
      !["succeeded", "failed", "aborted"].includes(value.outcome as string) ||
      !isNonNegativeSafeInteger(value.startedAt)
    )
      return false;
    for (const key of ["finishedAt", "durationMs", "status"])
      if (Object.hasOwn(value, key) && !isNonNegativeSafeInteger(value[key])) return false;
    if (typeof value.finishedAt === "number" && value.finishedAt < value.startedAt) return false;
    if (
      typeof value.durationMs === "number" &&
      typeof value.finishedAt === "number" &&
      value.durationMs !== value.finishedAt - value.startedAt
    )
      return false;
    if (typeof value.status === "number" && value.status > 599) return false;
    return (
      (!Object.hasOwn(value, "bodyCapture") ||
        (checkNetworkBodyCaptureConstraints(value.bodyCapture) &&
          (value.bodyCapture.phase !== "summary" || value.bodyCapture.requestId === value.id))) &&
      (!Object.hasOwn(value, "componentId") || isRuntimeComponentId(value.componentId)) &&
      ["statusText", "errorMessage"].every(
        (key) => !Object.hasOwn(value, key) || text(value[key], true),
      )
    );
  } catch {
    return false;
  }
}

/** @aiPurpose Reject hidden authority and cross-scope cursors. @aiUsage Validate untrusted params before dispatch. */
export function checkReadNetworkEvidenceParamsConstraints(value: unknown): value is ReadNetworkEvidenceParams {
  try {
    return (
      record(value) &&
      hasOnlyKeys(value, ["scope", "cursor", "limit"]) &&
      scope(value.scope) &&
      hasOptionalLimit(value, "limit", MAX_NETWORK_EVIDENCE_LIMIT) &&
      (!Object.hasOwn(value, "cursor") ||
        (cursor(value.cursor) && sameScope(value.scope, value.cursor.scope)))
    );
  } catch {
    return false;
  }
}

/** @aiPurpose Correlate output with admitted Runtime and finite query. @aiUsage Validate before publishing or retaining wire results. */
export function isReadNetworkEvidenceResult(
  value: unknown,
  params: ReadNetworkEvidenceParams,
  authority: EvidenceScope,
): value is ReadNetworkEvidenceResult {
  try {
    if (
      !checkReadNetworkEvidenceParamsConstraints(params) ||
      !id(authority.projectId) ||
      !id(authority.sessionId) ||
      !record(value) ||
      value.projectId !== authority.projectId ||
      value.sessionId !== authority.sessionId
    )
      return false;
    if (value.status === "unavailable")
      return (
        hasOnlyKeys(value, ["status", "reason", "projectId", "sessionId"]) &&
        ["runtime-not-ready", "document-unavailable", "source-changed", "invalid-cursor"].includes(
          value.reason as string,
        )
      );
    if (
      value.status !== "read" ||
      !hasOnlyKeys(value, [
        "status",
        "projectId",
        "sessionId",
        "scope",
        "sourceId",
        "afterSequence",
        "throughSequence",
        "limit",
        "events",
        "coverage",
        "nextCursor",
        "resumeCursor",
      ]) ||
      !scope(value.scope) ||
      !sameScope(value.scope, params.scope) ||
      !id(value.sourceId) ||
      (params.cursor !== undefined && value.sourceId !== params.cursor.sourceId) ||
      value.afterSequence !== (params.cursor?.afterSequence ?? 0) ||
      !isNonNegativeSafeInteger(value.throughSequence) ||
      value.throughSequence < (value.afterSequence as number) ||
      (params.cursor?.throughSequence !== undefined &&
        value.throughSequence !== params.cursor.throughSequence) ||
      value.limit !== (params.limit ?? DEFAULT_NETWORK_EVIDENCE_LIMIT) ||
      !Array.isArray(value.events) ||
      !hasOnlyArrayDataProperties(value.events) ||
      value.events.length > (value.limit as number) ||
      bytes(value.events) > MAX_NETWORK_EVIDENCE_PAGE_BYTES
    )
      return false;
    const ids = new Set<string>();
    let previous = value.afterSequence as number;
    for (const event of value.events) {
      if (
        !isEvent(event) ||
        event.sequence <= previous ||
        event.sequence > value.throughSequence ||
        ids.has(event.id) ||
        (params.scope.type === "component" && event.componentId !== params.scope.componentId)
      )
        return false;
      ids.add(event.id);
      previous = event.sequence;
    }
    const c = value.coverage;
    if (
      !record(c) ||
      !hasOnlyKeys(c, [
        "partial",
        "truncated",
        "evicted",
        "oldestRetainedSequence",
        "limitations",
      ]) ||
      !isNonNegativeSafeInteger(c.evicted) ||
      !isNonNegativeSafeInteger(c.oldestRetainedSequence) ||
      c.oldestRetainedSequence < 1 ||
      typeof c.partial !== "boolean" ||
      typeof c.truncated !== "boolean" ||
      !Array.isArray(c.limitations)
    )
      return false;
    if (
      !hasOnlyArrayDataProperties(c.limitations) ||
      c.evicted !== c.oldestRetainedSequence - 1 ||
      value.events.some((event) => event.sequence < (c.oldestRetainedSequence as number))
    )
      return false;
    const limitations = [
      value.events.some(
        (e) => e.payload.status === "available" && e.payload.value.bodyCapture !== undefined,
      )
        ? "fetch-xhr-configured-bodies"
        : "fetch-xhr-metadata-only",
      "producer-redacted-and-bounded",
      ...(params.scope.type === "component" ? ["unattributed-page-network-excluded"] : []),
      ...(c.evicted > 0 && (value.afterSequence as number) < c.oldestRetainedSequence - 1
        ? ["timeline-evicted"]
        : []),
      ...(value.nextCursor !== null ? ["page-limit"] : []),
      ...(value.events.some((e) => e.payload.status === "unavailable")
        ? ["payload-unavailable"]
        : []),
    ];
    if (
      JSON.stringify(c.limitations) !== JSON.stringify(limitations) ||
      c.truncated !== (value.nextCursor !== null) ||
      c.partial !==
        limitations.some((x) =>
          ["timeline-evicted", "page-limit", "payload-unavailable"].includes(x),
        )
    )
      return false;
    if (
      value.nextCursor !== null &&
      (!cursor(value.nextCursor) ||
        !sameScope(value.nextCursor.scope, params.scope) ||
        value.events.length === 0 ||
        value.nextCursor.sourceId !== value.sourceId ||
        value.nextCursor.afterSequence !== previous ||
        value.nextCursor.throughSequence !== value.throughSequence ||
        previous >= value.throughSequence)
    )
      return false;
    return (
      cursor(value.resumeCursor) &&
      sameScope(value.resumeCursor.scope, params.scope) &&
      value.resumeCursor.sourceId === value.sourceId &&
      value.resumeCursor.afterSequence ===
        (value.nextCursor === null ? value.throughSequence : previous) &&
      !Object.hasOwn(value.resumeCursor, "throughSequence")
    );
  } catch {
    return false;
  }
}

/** @aiPurpose Guard the independent read-only RPC family. @aiUsage Use after generic envelope parsing and before routing. */
export function validateReadNetworkEvidenceRequest(
  request: RpcRequest,
):
  | { ok: true; method: "read_network_evidence"; params: ReadNetworkEvidenceParams }
  | { ok: false; error: RpcError } {
  if (
    !isRpcRequest(request) ||
    request.method !== RPC_METHODS.readNetworkEvidence ||
    !id(request.sessionId) ||
    !isReadNetworkEvidenceParams(request.params)
  )
    return invalidParamsResult("Invalid network evidence request");
  return { ok: true, method: request.method, params: request.params };
}

function isEvent(value: unknown): value is NetworkEvidenceEvent {
  if (
    !record(value) ||
    !hasOnlyKeys(value, ["id", "sequence", "occurredAt", "componentId", "payload"]) ||
    !id(value.id) ||
    !isNonNegativeSafeInteger(value.sequence) ||
    value.sequence < 1 ||
    !isNonNegativeSafeInteger(value.occurredAt) ||
    (Object.hasOwn(value, "componentId") && !isRuntimeComponentId(value.componentId)) ||
    !record(value.payload)
  )
    return false;
  const p = value.payload;
  if (p.status === "unavailable")
    return (
      hasOnlyKeys(p, ["status", "reason"]) &&
      ["payload-too-large", "payload-invalid"].includes(p.reason as string)
    );
  return (
    p.status === "available" &&
    hasOnlyKeys(p, ["status", "schema", "value"]) &&
    isNetworkEvidencePayload(p.value) &&
    p.schema === (p.value.bodyCapture ? NETWORK_BODY_EVIDENCE_SCHEMA : NETWORK_EVIDENCE_SCHEMA) &&
    p.value.id === value.id &&
    p.value.startedAt === value.occurredAt &&
    p.value.componentId === value.componentId
  );
}
function scope(value: unknown): value is NetworkEvidenceScope {
  return (
    record(value) &&
    (value.type === "page"
      ? hasOnlyKeys(value, ["type"])
      : value.type === "component" &&
        hasOnlyKeys(value, ["type", "componentId"]) &&
        isRuntimeComponentId(value.componentId))
  );
}
function sameScope(a: NetworkEvidenceScope, b: NetworkEvidenceScope): boolean {
  return (
    a.type === b.type &&
    (a.type === "page" || (b.type === "component" && a.componentId === b.componentId))
  );
}
function cursor(value: unknown): value is NetworkEvidenceCursor {
  return (
    record(value) &&
    hasOnlyKeys(value, ["sourceId", "scope", "afterSequence", "throughSequence"]) &&
    id(value.sourceId) &&
    scope(value.scope) &&
    isNonNegativeSafeInteger(value.afterSequence) &&
    (!Object.hasOwn(value, "throughSequence") ||
      (isNonNegativeSafeInteger(value.throughSequence) &&
        value.throughSequence >= value.afterSequence))
  );
}
function record(value: unknown): value is Record<string, unknown> {
  return isPlainRecord(value) && hasOnlyDataProperties(value) && isJsonValue(value);
}
function id(value: unknown): value is string {
  return isCanonicalBoundedString(value, MAX_IDENTIFIER_LENGTH);
}
function text(value: unknown, empty: boolean): value is string {
  return typeof value === "string" && (empty || value.length > 0);
}
function bytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isReadNetworkEvidenceParams(value: unknown): value is ReadNetworkEvidenceParams {
  try {return checkReadNetworkEvidenceParamsConstraints(value) && ReadNetworkEvidenceParamsSchema.safeParse(value).success;} catch {return false;}
}
