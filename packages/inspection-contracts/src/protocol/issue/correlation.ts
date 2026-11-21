import {checkReviewPreviewFactsConstraints, isReviewPreviewFacts} from "./preview-facts.js";
import {checkEvidenceTargetConstraints} from "../evidence.js";
import {checkComponentSourceLocationConstraints, type ComponentSourceLocation, isComponentSourceLocation} from "../component/query.js";
import {IssueAnnotationSchema, IssueSeveritySchema} from "../schema/review-issue.js";
import {isReferenceImages, isAuditFinding, isComponentLocator} from "../../values/index.js";
import { isComponentUseSiteId } from "../component/use-site.js";
import {
  type EvidenceScope,
  type EvidenceTarget,
  isEvidenceLimitationCollection,
  isEvidenceTarget,
  isIssueEvidenceScope,
} from "../evidence.js";
import {
  hasOnlyArrayDataProperties,
  hasOnlyDataProperties,
  hasOnlyKeys,
  isCanonicalBoundedString,
  isNonNegativeFiniteNumber,
  isPlainRecord,
  isPositiveSafeInteger,
  isRuntimeComponentId,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import { isJsonValue } from "../transport/json.js";
import { isIssueEvidenceManifest, MAX_ISSUE_LIMITATIONS } from "./evidence.js";
import {
  type IssueAnnotation,
  type IssueComponentIdentity,
  type IssueRecord,
  type IssueResolution,
  type IssueSeverity,
  type IssueSummary,
  type IssueTrace,
  MAX_ISSUE_ANNOTATION_LENGTH,
  MAX_ISSUE_AUTHOR_LENGTH,
  MAX_ISSUE_NOTE_LENGTH,
} from "./model.js";
import { isTimelineEventCollection } from "./timeline.js";

export type IssueServiceUnavailableCode = import("zod").infer<typeof import("../schema/review-issue.js").IssueServiceUnavailableCodeSchema>;

export type IssueServiceUnavailableResult = import("zod").infer<typeof import("../schema/review-issue.js").IssueServiceUnavailableResultSchema>;

export type IssueIdentifiedUnavailableResult = import("zod").infer<typeof import("../schema/review-issue.js").IssueIdentifiedUnavailableResultSchema>;

export const MAX_ISSUE_TRACE_LIMIT = 200;

const ISSUE_TYPE_SET: ReadonlySet<string> = new Set([
  "runtime_error",
  "network_error",
  "manual_review",
  "state_anomaly",
  "visual_anomaly",
]);
const ISSUE_SEVERITY_SET: ReadonlySet<string> = new Set(["bug", "suggestion", "question"]);
const ISSUE_SERVICE_UNAVAILABLE_CODE_SET: ReadonlySet<string> = new Set([
  "preview-unavailable",
  "session-unavailable",
  "session-mismatch",
  "collection-invalidated",
  "disposed",
]);

export function checkIssueAnnotationConstraints(value: unknown): value is IssueAnnotation {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["content", "severity", "author"]) &&
      isCanonicalBoundedString(value.content, MAX_ISSUE_ANNOTATION_LENGTH) &&
      typeof value.severity === "string" &&
      ISSUE_SEVERITY_SET.has(value.severity) &&
      (!Object.hasOwn(value, "author") ||
        isCanonicalBoundedString(value.author, MAX_ISSUE_AUTHOR_LENGTH))
    );
  } catch {
    return false;
  }
}

export function isIssueRecord(value: unknown, scope?: EvidenceScope): value is IssueRecord {
  try {
    if (
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value) ||
      (Object.hasOwn(value, "previewId") && !isCanonicalBoundedString(value.previewId, MAX_IDENTIFIER_LENGTH)) ||
      (Object.hasOwn(value, "previewFacts") && (value.previewId === undefined || !checkReviewPreviewFactsConstraints(value.previewFacts))) ||
      !hasOnlyKeys(value, [
        "previewId", "previewFacts",
        "auditSource",
        "id",
        "revision",
        "scope",
        "type",
        "target",
        "component",
        "annotation",
        "referenceImages",
        "evidence",
        "resolution",
        "createdAt",
      ]) ||
      !isCanonicalBoundedString(value.id, MAX_IDENTIFIER_LENGTH) ||
      !isPositiveSafeInteger(value.revision) ||
      !isIssueEvidenceScope(value.scope, scope?.projectId, scope?.sessionId) ||
      typeof value.type !== "string" ||
      !ISSUE_TYPE_SET.has(value.type) ||
      !isIssueRecordTarget(value.target) ||
      (Object.hasOwn(value, "component") && !isIssueComponentIdentity(value.component)) ||
      (Object.hasOwn(value, "annotation") && !checkIssueAnnotationConstraints(value.annotation)) ||
      (Object.hasOwn(value, "referenceImages") && !isReferenceImages(value.referenceImages)) ||
      !isNonNegativeFiniteNumber(value.createdAt) ||
      !isIssueResolution(value.resolution, value.createdAt)
    ) {
      return false;
    }
    if (value.type === "manual_review" && !Object.hasOwn(value, "annotation")) return false;
    if (Object.hasOwn(value, "auditSource") && (!isAuditFinding(value.auditSource) ||
      value.auditSource.scope.projectId !== value.scope.projectId || value.auditSource.scope.sessionId !== value.scope.sessionId)) return false;
    const target = value.target as import("./model.js").IssueRecordTarget;
    const component = value.component as IssueComponentIdentity | undefined;
    if (target.type === "component" && component?.id !== target.componentId) return false;
    if (
      target.type === "region" &&
      component !== undefined &&
      target.componentId !== component.id
    ) {
      return false;
    }
    if (target.type === "page" && component !== undefined) return false;
    const componentId = component?.id ?? (target.type === "page" ? undefined : target.componentId);
    return isIssueEvidenceManifest(value.evidence, value.scope, componentId);
  } catch {
    return false;
  }
}

export function isIssueSummary(value: unknown, scope?: EvidenceScope): value is IssueSummary {
  try {
    if (
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value) ||
      !hasOnlyKeys(value, [
        "id",
        "revision",
        "scope",
        "type",
        "target",
        "component",
        "annotation",
        "referenceImages",
        "status",
        "evidenceStatus",
        "createdAt",
        "resolvedAt",
      ]) ||
      !isCanonicalBoundedString(value.id, MAX_IDENTIFIER_LENGTH) ||
      !isPositiveSafeInteger(value.revision) ||
      !isIssueEvidenceScope(value.scope, scope?.projectId, scope?.sessionId) ||
      typeof value.type !== "string" ||
      !ISSUE_TYPE_SET.has(value.type) ||
      !isIssueRecordTarget(value.target) ||
      (Object.hasOwn(value, "component") && !isIssueComponentIdentity(value.component)) ||
      (Object.hasOwn(value, "annotation") && !checkIssueAnnotationConstraints(value.annotation)) ||
      (Object.hasOwn(value, "referenceImages") && !isReferenceImages(value.referenceImages)) ||
      (value.status !== "open" && value.status !== "resolved") ||
      (value.evidenceStatus !== "complete" &&
        value.evidenceStatus !== "partial" &&
        value.evidenceStatus !== "unavailable") ||
      !isNonNegativeFiniteNumber(value.createdAt)
    ) {
      return false;
    }
    if (value.type === "manual_review" && !Object.hasOwn(value, "annotation")) return false;
    if (value.status === "open") return !Object.hasOwn(value, "resolvedAt");
    return (
      Object.hasOwn(value, "resolvedAt") &&
      isNonNegativeFiniteNumber(value.resolvedAt) &&
      value.resolvedAt >= value.createdAt
    );
  } catch {
    return false;
  }
}

export function isIssueTrace(
  value: unknown,
  scope?: EvidenceScope,
  maximumEvents = MAX_ISSUE_TRACE_LIMIT,
): value is IssueTrace {
  try {
    if (
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value) ||
      !hasOnlyKeys(value, ["issue", "events", "partial", "truncated", "limitations"]) ||
      !isIssueRecord(value.issue, scope) ||
      typeof value.partial !== "boolean" ||
      typeof value.truncated !== "boolean" ||
      !isTimelineEventCollection(value.events, value.issue.scope, maximumEvents, "ascending") ||
      !isEvidenceLimitationCollection(value.limitations, MAX_ISSUE_LIMITATIONS) ||
      (value.truncated && !value.partial) ||
      ((value.partial || value.truncated) && value.limitations.length === 0)
    ) {
      return false;
    }
    if (value.truncated && value.events.length !== maximumEvents) return false;
    if (!value.partial && value.issue.evidence.timeline.status === "captured") {
      const events = new Map(value.events.map((event) => [event.id, event]));
      for (const reference of value.issue.evidence.timeline.references) {
        const event = events.get(reference.id);
        if (
          event === undefined ||
          event.type !== reference.type ||
          event.occurredAt !== reference.occurredAt
        ) {
          return false;
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function isIssueServiceUnavailableResult(
  value: unknown,
  sessionId?: string,
  issueId?: string,
): value is IssueServiceUnavailableResult | IssueIdentifiedUnavailableResult {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, [
        "status",
        "code",
        "message",
        "projectId",
        "sessionId",
        ...(issueId === undefined ? [] : ["issueId"]),
      ]) &&
      value.status === "unavailable" &&
      typeof value.code === "string" &&
      ISSUE_SERVICE_UNAVAILABLE_CODE_SET.has(value.code) &&
      isCanonicalBoundedString(value.message, MAX_ISSUE_NOTE_LENGTH) &&
      matchesScopeFields(value, undefined, sessionId) &&
      (issueId === undefined || value.issueId === issueId)
    );
  } catch {
    return false;
  }
}

export function isIssueSummaryCollection(
  value: unknown,
  scope: EvidenceScope,
  limit: number,
  params: { componentId?: string | undefined; status?: string | undefined; severity?: IssueSeverity | undefined },
): value is IssueSummary[] {
  if (!Array.isArray(value) || !hasOnlyArrayDataProperties(value) || value.length > limit) {
    return false;
  }
  const ids = new Set<string>();
  for (const issue of value) {
    if (!isIssueSummary(issue, scope) || ids.has(issue.id)) return false;
    if (params.status !== undefined && issue.status !== params.status) return false;
    if (params.severity !== undefined && issue.annotation?.severity !== params.severity)
      return false;
    if (params.componentId !== undefined && issue.component?.id !== params.componentId)
      return false;
    ids.add(issue.id);
  }
  return true;
}

export function checkIssueSeverityConstraints(value: unknown): value is IssueSeverity {
  return typeof value === "string" && ISSUE_SEVERITY_SET.has(value);
}

export function matchesScopeFields(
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

function isIssueRecordTarget(value: unknown): value is import("./model.js").IssueRecordTarget {
  return checkEvidenceTargetConstraints(value) || (isPlainRecord(value) && hasOnlyKeys(value, ["type", "anchor"]) && value.type === "page" && isCanonicalBoundedString(value.anchor, 512));
}

export function sameEvidenceTarget(left: import("./model.js").IssueRecordTarget, right: import("./model.js").IssueRecordTarget): boolean {
  if (left.type !== right.type) return false;
  if (left.type === "page" && right.type === "page") return left.anchor === right.anchor;
  if (left.type === "component" && right.type === "component") {
    return left.componentId === right.componentId;
  }
  if (left.type !== "region" || right.type !== "region") return false;
  return (
    left.componentId === right.componentId &&
    left.rect.x === right.rect.x &&
    left.rect.y === right.rect.y &&
    left.rect.width === right.rect.width &&
    left.rect.height === right.rect.height
  );
}

export function sameIssueAnnotation(
  left: IssueAnnotation | undefined,
  right: IssueAnnotation,
): boolean {
  return (
    left !== undefined &&
    left.content === right.content &&
    left.severity === right.severity &&
    left.author === right.author
  );
}

function isIssueComponentIdentity(value: unknown): value is IssueComponentIdentity {
  return (
    isPlainRecord(value) &&
    hasOnlyDataProperties(value) &&
    hasOnlyKeys(value, ["id", "useSiteId", "displayName", "metaName", "source", "locator"]) &&
    (!Object.hasOwn(value, "locator") || isComponentLocator(value.locator)) &&
    isRuntimeComponentId(value.id) &&
    (!Object.hasOwn(value, "useSiteId") || isComponentUseSiteId(value.useSiteId)) &&
    isCanonicalBoundedString(value.displayName, MAX_ISSUE_AUTHOR_LENGTH) &&
    (!Object.hasOwn(value, "metaName") ||
      isCanonicalBoundedString(value.metaName, MAX_ISSUE_AUTHOR_LENGTH)) &&
    (!Object.hasOwn(value, "source") || checkComponentSourceLocationConstraints(value.source))
  );
}

function isIssueResolution(value: unknown, createdAt: number): value is IssueResolution {
  if (!isPlainRecord(value) || !hasOnlyDataProperties(value)) return false;
  if (value.status === "open") return hasOnlyKeys(value, ["status"]);
  return (
    value.status === "resolved" &&
    hasOnlyKeys(value, ["status", "resolvedAt", "resolvedBy", "note"]) &&
    isNonNegativeFiniteNumber(value.resolvedAt) &&
    value.resolvedAt >= createdAt &&
    (!Object.hasOwn(value, "resolvedBy") ||
      isCanonicalBoundedString(value.resolvedBy, MAX_ISSUE_AUTHOR_LENGTH)) &&
    (!Object.hasOwn(value, "note") || isCanonicalBoundedString(value.note, MAX_ISSUE_NOTE_LENGTH))
  );
}

export type { ComponentSourceLocation };

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isIssueAnnotation(value: unknown): value is IssueAnnotation {
  try {return checkIssueAnnotationConstraints(value) && IssueAnnotationSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isIssueSeverity(value: unknown): value is IssueSeverity {
  try {return checkIssueSeverityConstraints(value) && IssueSeveritySchema.safeParse(value).success;} catch {return false;}
}
