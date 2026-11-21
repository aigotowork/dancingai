import {PromoteIssueParamsSchema} from "../schema/review-issue.js";
import { type IssuePromotionRequest, isIssuePromotionRequest } from "../../values/index.js";
import type { EvidenceScope } from "../evidence.js";
import {
  hasOnlyKeys,
  isCanonicalBoundedString,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import { isIssueRecord } from "../issue/correlation.js";
import type { IssueRecord } from "../issue/model.js";
import type { ReviewUnavailableResult } from "./availability.js";
import {
  equalReviewJson,
  isAbsentReviewResult,
  isReviewRecord,
  isReviewResultScope,
  matchesReviewScope,
} from "./validation.js";

export type PromoteIssueParams = import("zod").infer<typeof import("../schema/review-issue.js").PromoteIssueParamsSchema>;

export type PromoteIssueResult = import("zod").infer<typeof import("../schema/review-issue.js").PromoteIssueResultSchema>;

export function checkPromoteIssueParamsConstraints(value: unknown): value is PromoteIssueParams {
  try {
    if (
      !isReviewRecord(value) ||
      !hasOnlyKeys(value, [
        "requestId",
        "origin",
        "findingId",
        "runId",
        "taxonomy",
        "issueType",
        "explicit",
        "requestedAt",
      ]) ||
      !isCanonicalBoundedString(value.requestId, MAX_IDENTIFIER_LENGTH) ||
      !isCanonicalBoundedString(value.findingId, MAX_IDENTIFIER_LENGTH) ||
      ((Object.hasOwn(value, "runId") || value.origin === "audit") &&
        !isCanonicalBoundedString(value.runId, MAX_IDENTIFIER_LENGTH))
    )
      return false;
    // The placeholder only exercises Shared's DTO validator; it never leaves this predicate.
    return isIssuePromotionRequest({
      ...value,
      scope: { projectId: "validation", sessionId: "validation" },
    });
  } catch {
    return false;
  }
}

export function isPromoteIssueResult(
  value: unknown,
  params: PromoteIssueParams,
  scope: EvidenceScope,
): value is PromoteIssueResult {
  try {
    if (
      !checkPromoteIssueParamsConstraints(params) ||
      !isReviewResultScope(scope) ||
      !isReviewRecord(value) ||
      !isIssuePromotionRequest(value.promotion) ||
      !equalReviewJson(value.promotion, { ...params, scope })
    )
      return false;
    if (value.status === "not-found" || value.status === "unavailable")
      return isAbsentReviewResult(value, scope, ["promotion"], true);
    return (
      (value.status === "created" || value.status === "existing") &&
      hasOnlyKeys(value, ["status", "issue", "promotion"]) &&
      isIssueRecord(value.issue) &&
      (value.issue.auditSource === undefined || (params.origin === "audit" && value.issue.auditSource.runId === params.runId && value.issue.auditSource.id === params.findingId)) &&
      matchesReviewScope(value.issue.scope, scope) &&
      value.issue.type === params.issueType
    );
  } catch {
    return false;
  }
}

export type { IssuePromotionRequest };
export { isIssuePromotionRequest } from "../../values/index.js";

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isPromoteIssueParams(value: unknown): value is PromoteIssueParams {
  try {return checkPromoteIssueParamsConstraints(value) && PromoteIssueParamsSchema.safeParse(value).success;} catch {return false;}
}
