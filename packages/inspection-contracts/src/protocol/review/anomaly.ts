import {DetectReviewAnomaliesParamsSchema} from "../schema/review-issue.js";
import { type AnomalyEvidence, isAnomalyEvidence } from "../../values/index.js";
import type { EvidenceScope } from "../evidence.js";
import {
  hasOnlyKeys,
  hasOptionalLimit,
  isCanonicalBoundedString,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import {
  DEFAULT_AUDIT_FINDING_LIMIT,
  MAX_AUDIT_FINDING_LIMIT,
  MAX_AUDIT_RESULT_LIMITATIONS,
} from "./audit.js";
import type { ReviewUnavailableResult } from "./availability.js";
import {
  isAbsentReviewResult,
  isReviewCollectionStatus,
  isReviewRecord,
  isReviewResultLimitations,
  isReviewResultScope,
  matchesReviewScope,
} from "./validation.js";

export type DetectReviewAnomaliesParams = import("zod").infer<typeof import("../schema/review-issue.js").DetectReviewAnomaliesParamsSchema>;

export type ReviewAnomalyListResult = import("zod").infer<typeof import("../schema/review-issue.js").ReviewAnomalyListResultSchema>;

export type DetectReviewAnomaliesResult = import("zod").infer<typeof import("../schema/review-issue.js").DetectReviewAnomaliesResultSchema>;

export function checkDetectReviewAnomaliesParamsConstraints(
  value: unknown,
): value is DetectReviewAnomaliesParams {
  try {
    return (
      isReviewRecord(value) &&
      hasOnlyKeys(value, ["componentId", "limit"]) &&
      isCanonicalBoundedString(value.componentId, MAX_IDENTIFIER_LENGTH) &&
      hasOptionalLimit(value, "limit", MAX_AUDIT_FINDING_LIMIT)
    );
  } catch {
    return false;
  }
}

export function isDetectReviewAnomaliesResult(
  value: unknown,
  params: DetectReviewAnomaliesParams,
  scope: EvidenceScope,
): value is DetectReviewAnomaliesResult {
  try {
    if (
      !checkDetectReviewAnomaliesParamsConstraints(params) ||
      !isReviewResultScope(scope) ||
      !isReviewRecord(value)
    )
      return false;
    const limit = params.limit ?? DEFAULT_AUDIT_FINDING_LIMIT;
    if (value.limit !== limit || value.componentId !== params.componentId) return false;
    if (value.status === "unavailable")
      return isAbsentReviewResult(value, scope, ["componentId", "limit"], false);
    if (
      !hasOnlyKeys(value, [
        "status",
        "projectId",
        "sessionId",
        "componentId",
        "anomalies",
        "limit",
        "truncated",
        "limitations",
      ]) ||
      !matchesReviewScope(value, scope) ||
      !Array.isArray(value.anomalies) ||
      value.anomalies.length > limit ||
      !isReviewResultLimitations(value.limitations, MAX_AUDIT_RESULT_LIMITATIONS)
    )
      return false;
    const ids = new Set<string>();
    for (const anomaly of value.anomalies) {
      if (
        !isAnomalyEvidence(anomaly) ||
        !isCanonicalBoundedString(anomaly.id, MAX_IDENTIFIER_LENGTH) ||
        !matchesReviewScope(anomaly.scope, scope) ||
        anomaly.target.type !== "component" ||
        anomaly.target.componentId !== params.componentId ||
        ids.has(anomaly.id)
      )
        return false;
      ids.add(anomaly.id);
    }
    return isReviewCollectionStatus(
      value.status,
      value.anomalies.length,
      value.truncated,
      value.limitations,
    );
  } catch {
    return false;
  }
}

export type { AnomalyEvidence };
export { isAnomalyEvidence } from "../../values/index.js";

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isDetectReviewAnomaliesParams(value: unknown): value is DetectReviewAnomaliesParams {
  try {return checkDetectReviewAnomaliesParamsConstraints(value) && DetectReviewAnomaliesParamsSchema.safeParse(value).success;} catch {return false;}
}
