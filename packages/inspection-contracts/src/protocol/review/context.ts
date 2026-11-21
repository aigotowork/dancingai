import {GetReviewContextParamsSchema} from "../schema/review-issue.js";
import { isReviewContextProjection, type ReviewContextProjection } from "../../values/index.js";
import type { EvidenceScope } from "../evidence.js";
import {
  hasOnlyKeys,
  isCanonicalBoundedString,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import type { ReviewUnavailableResult } from "./availability.js";
import {
  isAbsentReviewResult,
  isReviewCollectionStatus,
  isReviewRecord,
  isReviewResultScope,
  matchesReviewScope,
} from "./validation.js";

export type GetReviewContextParams = import("zod").infer<typeof import("../schema/review-issue.js").GetReviewContextParamsSchema>;

export type GetReviewContextResult = import("zod").infer<typeof import("../schema/review-issue.js").GetReviewContextResultSchema>;

export function checkGetReviewContextParamsConstraints(value: unknown): value is GetReviewContextParams {
  try {
    return (
      isReviewRecord(value) &&
      hasOnlyKeys(value, ["issueId"]) &&
      isCanonicalBoundedString(value.issueId, MAX_IDENTIFIER_LENGTH)
    );
  } catch {
    return false;
  }
}

/** Validate a Core projection using trusted Server scope; see docs/review-contracts.md. */
export function isGetReviewContextResult(
  value: unknown,
  params: GetReviewContextParams,
  scope: EvidenceScope,
): value is GetReviewContextResult {
  try {
    if (!checkGetReviewContextParamsConstraints(params) || !isReviewResultScope(scope) || !isReviewRecord(value))
      return false;
    if (value.status === "not-found" || value.status === "unavailable") {
      return (
        value.issueId === params.issueId && isAbsentReviewResult(value, scope, ["issueId"], true)
      );
    }
    if (
      !hasOnlyKeys(value, ["status", "context"]) ||
      !isReviewContextProjection(value.context) ||
      value.context.issueId !== params.issueId ||
      !matchesReviewScope(value.context.scope, scope) ||
      new Set(value.context.sections.map((section) => section.key)).size !==
        value.context.sections.length ||
      (value.context.sections.some((section) => section.truncated === true) &&
        !value.context.truncated)
    )
      return false;
    return isReviewCollectionStatus(
      value.status,
      value.context.sections.length,
      value.context.truncated,
      value.context.limitations,
    );
  } catch {
    return false;
  }
}

export type { ReviewContextProjection, ReviewScope } from "../../values/index.js";
export {
  isReviewContextProjection,
  isReviewScope,
  isReviewSourceMetadata,
  isReviewTaxonomy,
} from "../../values/index.js";

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetReviewContextParams(value: unknown): value is GetReviewContextParams {
  try {return checkGetReviewContextParamsConstraints(value) && GetReviewContextParamsSchema.safeParse(value).success;} catch {return false;}
}
