import {
  isReviewScope,
  isReviewTaxonomy,
  type ReviewScope,
  type ReviewTaxonomy,
} from "./review.js";
import {
  hasOnlyReviewKeys,
  hasReviewDataProperties,
  isReviewIdentifier,
  isReviewNumber,
  isReviewPlainRecord,
  isSafeReviewJson,
} from "./review-validation.js";

export type ReviewPromotionOrigin = "audit" | "visual-anomaly" | "manual";

/** A promotion is an explicit request; there is deliberately no auto-create variant. */
export interface IssuePromotionRequest {
  requestId: string;
  scope: ReviewScope;
  origin: ReviewPromotionOrigin;
  findingId: string;
  runId?: string;
  taxonomy: ReviewTaxonomy;
  issueType: "manual_review" | "visual_anomaly" | "state_anomaly";
  explicit: true;
  requestedAt: number;
}

export type ExplicitIssuePromotion = IssuePromotionRequest;

export const MAX_PROMOTION_REQUEST_ID_LENGTH = 256;

export function isIssuePromotionRequest(value: unknown): value is IssuePromotionRequest {
  try {
    return (
      isReviewPlainRecord(value) &&
      isSafeReviewJson(value) &&
      hasReviewDataProperties(value) &&
      hasOnlyReviewKeys(value, [
        "requestId",
        "scope",
        "origin",
        "findingId",
        "runId",
        "taxonomy",
        "issueType",
        "explicit",
        "requestedAt",
      ]) &&
      isReviewIdentifier(value.requestId) &&
      isReviewScope(value.scope) &&
      (value.origin === "audit" ||
        value.origin === "visual-anomaly" ||
        value.origin === "manual") &&
      isReviewIdentifier(value.findingId) &&
      (!Object.hasOwn(value, "runId") || isReviewIdentifier(value.runId)) &&
      isReviewTaxonomy(value.taxonomy) &&
      (value.issueType === "manual_review" ||
        value.issueType === "visual_anomaly" ||
        value.issueType === "state_anomaly") &&
      value.explicit === true &&
      isReviewNumber(value.requestedAt)
    );
  } catch {
    return false;
  }
}
