import {checkReviewSelectionEventPayloadConstraints} from "../component/overlay.js";
import {checkIssueAnnotationConstraints} from "./correlation.js";
import {CreateReviewIssueParamsSchema, ResolveIssueParamsSchema} from "../schema/review-issue.js";
import { isReferenceImageDrafts, referenceImageMetadata, type ReferenceImageDraft } from "../../values/index.js";
import {
  isReviewSelectionEventPayload,
  type ReviewSelectionEventPayload,
} from "../component/overlay.js";
import type { EvidenceScope } from "../evidence.js";
import {
  hasOnlyDataProperties,
  hasOnlyKeys,
  hasOptionalBoolean,
  isCanonicalBoundedString,
  isPlainRecord,
  isPositiveSafeInteger,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import { isJsonValue } from "../transport/json.js";
import {
  type IssueIdentifiedUnavailableResult,
  type IssueServiceUnavailableResult,
  isIssueAnnotation,
  isIssueRecord,
  isIssueServiceUnavailableResult,
  matchesScopeFields,
  sameEvidenceTarget,
  sameIssueAnnotation,
} from "./correlation.js";
import {
  type IssueAnnotation,
  type IssueRecord,
  MAX_ISSUE_AUTHOR_LENGTH,
  MAX_ISSUE_NOTE_LENGTH,
} from "./model.js";

export type CreateReviewIssueParams = import("zod").infer<typeof import("../schema/review-issue.js").CreateReviewIssueParamsSchema>;

export type CreateReviewIssueResult = import("zod").infer<typeof import("../schema/review-issue.js").CreateReviewIssueResultSchema>;

export type ResolveIssueParams = import("zod").infer<typeof import("../schema/review-issue.js").ResolveIssueParamsSchema>;

export type ResolveIssueResult = import("zod").infer<typeof import("../schema/review-issue.js").ResolveIssueResultSchema>;

export function checkCreateReviewIssueParamsConstraints(value: unknown): value is CreateReviewIssueParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["clientMutationId", "previewId", "selection", "annotation", "includeScreenshot", "referenceImages"]) &&
      isCanonicalBoundedString(value.clientMutationId, MAX_IDENTIFIER_LENGTH) &&
      (!Object.hasOwn(value, "previewId") || isCanonicalBoundedString(value.previewId, MAX_IDENTIFIER_LENGTH)) &&
      checkReviewSelectionEventPayloadConstraints(value.selection) &&
      checkIssueAnnotationConstraints(value.annotation) &&
      hasOptionalBoolean(value, "includeScreenshot") &&
      (!Object.hasOwn(value, "referenceImages") || isReferenceImageDrafts(value.referenceImages))
    );
  } catch {
    return false;
  }
}

export function isCreateReviewIssueResult(
  value: unknown,
  params: CreateReviewIssueParams,
  sessionId: string,
): value is CreateReviewIssueResult {
  try {
    if (
      !checkCreateReviewIssueParamsConstraints(params) ||
      !isCanonicalBoundedString(sessionId, MAX_IDENTIFIER_LENGTH) ||
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value)
    ) {
      return false;
    }
    if (value.status === "not-found") {
      const componentId = params.selection.target.componentId;
      return (
        componentId !== undefined &&
        hasOnlyKeys(value, ["status", "componentId", "projectId", "sessionId"]) &&
        value.componentId === componentId &&
        matchesScopeFields(value, undefined, sessionId)
      );
    }
    if (value.status === "unavailable") {
      return isIssueServiceUnavailableResult(value, sessionId);
    }
    if (
      !hasOnlyKeys(value, ["status", "issue"]) ||
      (value.status !== "created" && value.status !== "existing") ||
      !isIssueRecord(value.issue) ||
      value.issue.scope.sessionId !== sessionId
    ) {
      return false;
    }
    return (
      value.issue.type === "manual_review" &&
      value.issue.previewId === params.previewId &&
      (params.previewId === undefined || value.issue.previewFacts !== undefined) &&
      sameEvidenceTarget(value.issue.target, params.selection.target) &&
      sameIssueAnnotation(value.issue.annotation, params.annotation) &&
      JSON.stringify(value.issue.referenceImages ?? []) === JSON.stringify((params.referenceImages ?? []).map(referenceImageMetadata)) &&
      (params.includeScreenshot === true
        ? value.issue.evidence.screenshot.status !== "not-requested"
        : value.issue.evidence.screenshot.status === "not-requested") &&
      value.issue.createdAt >= params.selection.selectedAt
    );
  } catch {
    return false;
  }
}

export function checkResolveIssueParamsConstraints(value: unknown): value is ResolveIssueParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, [
        "issueId",
        "clientMutationId",
        "expectedRevision",
        "action",
        "note",
        "author",
      ]) &&
      isCanonicalBoundedString(value.issueId, MAX_IDENTIFIER_LENGTH) &&
      isCanonicalBoundedString(value.clientMutationId, MAX_IDENTIFIER_LENGTH) &&
      isPositiveSafeInteger(value.expectedRevision) &&
      (value.action === "resolve" || value.action === "reopen") &&
      (!Object.hasOwn(value, "note") ||
        isCanonicalBoundedString(value.note, MAX_ISSUE_NOTE_LENGTH)) &&
      (!Object.hasOwn(value, "author") ||
        isCanonicalBoundedString(value.author, MAX_ISSUE_AUTHOR_LENGTH))
    );
  } catch {
    return false;
  }
}

export function isResolveIssueResult(
  value: unknown,
  params: ResolveIssueParams,
  sessionId: string,
): value is ResolveIssueResult {
  try {
    if (
      !checkResolveIssueParamsConstraints(params) ||
      !isCanonicalBoundedString(sessionId, MAX_IDENTIFIER_LENGTH) ||
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value)
    ) {
      return false;
    }
    if (value.status === "updated") {
      return (
        hasOnlyKeys(value, ["status", "issue"]) &&
        isIssueRecord(value.issue) &&
        value.issue.scope.sessionId === sessionId &&
        value.issue.id === params.issueId &&
        value.issue.revision === params.expectedRevision + 1 &&
        ((params.action === "resolve" && value.issue.resolution.status === "resolved") ||
          (params.action === "reopen" && value.issue.resolution.status === "open"))
      );
    }
    if (value.status === "unchanged") {
      return (
        hasOnlyKeys(value, ["status", "reason", "issue"]) &&
        ((params.action === "resolve" && value.reason === "already-resolved") ||
          (params.action === "reopen" && value.reason === "already-open")) &&
        isIssueRecord(value.issue) &&
        value.issue.scope.sessionId === sessionId &&
        value.issue.id === params.issueId &&
        value.issue.revision === params.expectedRevision &&
        ((value.reason === "already-resolved" && value.issue.resolution.status === "resolved") ||
          (value.reason === "already-open" && value.issue.resolution.status === "open"))
      );
    }
    if (value.status === "not-found") {
      return (
        hasOnlyKeys(value, ["status", "issueId", "projectId", "sessionId"]) &&
        value.issueId === params.issueId &&
        matchesScopeFields(value, undefined, sessionId)
      );
    }
    if (value.status === "unavailable") {
      return isIssueServiceUnavailableResult(value, sessionId, params.issueId);
    }
    return (
      value.status === "conflict" &&
      hasOnlyKeys(value, [
        "status",
        "reason",
        "issueId",
        "currentRevision",
        "projectId",
        "sessionId",
      ]) &&
      value.reason === "stale-resolution" &&
      value.issueId === params.issueId &&
      isPositiveSafeInteger(value.currentRevision) &&
      value.currentRevision !== params.expectedRevision &&
      matchesScopeFields(value, undefined, sessionId)
    );
  } catch {
    return false;
  }
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isCreateReviewIssueParams(value: unknown): value is CreateReviewIssueParams {
  try {return checkCreateReviewIssueParamsConstraints(value) && CreateReviewIssueParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isResolveIssueParams(value: unknown): value is ResolveIssueParams {
  try {return checkResolveIssueParamsConstraints(value) && ResolveIssueParamsSchema.safeParse(value).success;} catch {return false;}
}
