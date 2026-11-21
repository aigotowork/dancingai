import {TimelineEventReferenceSchema} from "../schema/review-issue.js";
import {
  type CapturedEvidenceReference,
  type EvidenceScope,
  isCapturedEvidenceReference,
} from "../evidence.js";
import {
  hasOnlyArrayDataProperties,
  hasOnlyDataProperties,
  hasOnlyKeys,
  isCanonicalBoundedString,
  isNonNegativeFiniteNumber,
  isPlainRecord,
  isRuntimeComponentId,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import { isJsonValue } from "../transport/json.js";

export type TimelineEventType = import("zod").infer<typeof import("../schema/review-issue.js").TimelineEventTypeSchema>;

export type TimelineEventReference = import("zod").infer<typeof import("../schema/review-issue.js").TimelineEventReferenceSchema>;

export type TimelineEvent = import("zod").infer<typeof import("../schema/review-issue.js").TimelineEventSchema>;

export interface TimelineQueryFilter {
  componentId?: string | undefined;
  types?: TimelineEventType[] | undefined;
  before?: number | undefined;
}

export const MAX_TIMELINE_SUMMARY_LENGTH = 512;
export const MAX_ISSUE_EVIDENCE_REFERENCES = 64;
export const MAX_TIMELINE_QUERY_LIMIT = 200;

const TIMELINE_EVENT_TYPE_SET: ReadonlySet<string> = new Set([
  "interaction",
  "operation",
  "state_snapshot",
  "visual_snapshot",
  "network",
  "error",
  "issue_created",
  "issue_resolved",
  "issue_reopened",
  "visual_anomaly",
  "visual_diff",
]);

export function checkTimelineEventReferenceConstraints(value: unknown): value is TimelineEventReference {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["id", "type", "occurredAt"]) &&
      isCanonicalBoundedString(value.id, MAX_IDENTIFIER_LENGTH) &&
      isTimelineEventType(value.type) &&
      isNonNegativeFiniteNumber(value.occurredAt)
    );
  } catch {
    return false;
  }
}

export function isTimelineEvent(value: unknown, scope?: EvidenceScope): value is TimelineEvent {
  try {
    if (
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value) ||
      !hasOnlyKeys(value, [
        "id",
        "type",
        "projectId",
        "sessionId",
        "occurredAt",
        "summary",
        "componentId",
        "correlationId",
        "evidence",
      ]) ||
      !matchesScopeFields(value, scope?.projectId, scope?.sessionId) ||
      !isCanonicalBoundedString(value.id, MAX_IDENTIFIER_LENGTH) ||
      !isTimelineEventType(value.type) ||
      !isNonNegativeFiniteNumber(value.occurredAt) ||
      !isCanonicalBoundedString(value.summary, MAX_TIMELINE_SUMMARY_LENGTH) ||
      (Object.hasOwn(value, "componentId") && !isRuntimeComponentId(value.componentId)) ||
      (Object.hasOwn(value, "correlationId") &&
        !isCanonicalBoundedString(value.correlationId, MAX_IDENTIFIER_LENGTH)) ||
      !isTimelineEvidenceReferences(value.evidence, {
        projectId: value.projectId,
        sessionId: value.sessionId,
      })
    ) {
      return false;
    }
    if (typeof value.componentId === "string") {
      return value.evidence.every(
        (reference) =>
          reference.componentId === undefined || reference.componentId === value.componentId,
      );
    }
    return true;
  } catch {
    return false;
  }
}

export function isTimelineEventCollection(
  value: unknown,
  scope: EvidenceScope,
  maximum: number,
  order: "ascending" | "descending",
  params?: TimelineQueryFilter,
): value is TimelineEvent[] {
  if (
    !Array.isArray(value) ||
    !hasOnlyArrayDataProperties(value) ||
    value.length > maximum ||
    value.length > MAX_TIMELINE_QUERY_LIMIT
  ) {
    return false;
  }
  const ids = new Set<string>();
  let previous: number | undefined;
  for (const event of value) {
    if (!isTimelineEvent(event, scope) || ids.has(event.id)) return false;
    if (params?.componentId !== undefined && event.componentId !== params.componentId) return false;
    if (params?.types !== undefined && !params.types.includes(event.type)) return false;
    if (params?.before !== undefined && event.occurredAt >= params.before) return false;
    if (
      previous !== undefined &&
      ((order === "ascending" && event.occurredAt < previous) ||
        (order === "descending" && event.occurredAt > previous))
    ) {
      return false;
    }
    previous = event.occurredAt;
    ids.add(event.id);
  }
  return true;
}

export function isTimelineEventTypeCollection(value: unknown): value is TimelineEventType[] {
  return (
    Array.isArray(value) &&
    hasOnlyArrayDataProperties(value) &&
    value.length > 0 &&
    value.length <= TIMELINE_EVENT_TYPE_SET.size &&
    value.every(isTimelineEventType) &&
    new Set(value).size === value.length
  );
}

function isTimelineEventType(value: unknown): value is TimelineEventType {
  return typeof value === "string" && TIMELINE_EVENT_TYPE_SET.has(value);
}

function isTimelineEvidenceReferences(
  value: unknown,
  scope: EvidenceScope,
): value is CapturedEvidenceReference[] {
  if (
    !Array.isArray(value) ||
    !hasOnlyArrayDataProperties(value) ||
    value.length > MAX_ISSUE_EVIDENCE_REFERENCES
  ) {
    return false;
  }
  const ids = new Set<string>();
  for (const reference of value) {
    if (!isCapturedEvidenceReference(reference, scope)) return false;
    const identity = `${reference.kind}:${reference.id}`;
    if (ids.has(identity)) return false;
    ids.add(identity);
  }
  return true;
}

function matchesScopeFields(
  value: Record<string, unknown>,
  projectId?: string,
  sessionId?: string,
): value is Record<string, unknown> & EvidenceScope {
  return (
    isCanonicalBoundedString(value.projectId, MAX_IDENTIFIER_LENGTH) &&
    isCanonicalBoundedString(value.sessionId, MAX_IDENTIFIER_LENGTH) &&
    (projectId === undefined || value.projectId === projectId) &&
    (sessionId === undefined || value.sessionId === sessionId)
  );
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isTimelineEventReference(value: unknown): value is TimelineEventReference {
  try {return checkTimelineEventReferenceConstraints(value) && TimelineEventReferenceSchema.safeParse(value).success;} catch {return false;}
}
