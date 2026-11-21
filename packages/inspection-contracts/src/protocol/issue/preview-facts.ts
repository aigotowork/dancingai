import {ReviewPreviewFactsSchema, ReviewPreviewFactSchema} from "../schema/review-issue.js";
/** @aiPurpose Keep bounded original display facts portable between a selection preview and its durable Issue. */
import {
  hasOnlyArrayDataProperties,
  hasOnlyDataProperties,
  hasOnlyKeys,
  isCanonicalBoundedString,
  isNonNegativeSafeInteger,
  isPlainRecord,
} from "../internal/validation.js";
import { isJsonValue, type JsonValue } from "../transport/json.js";

export const MAX_REVIEW_PREVIEW_FACT_LENGTH = 65_536;

export type ReviewPreviewFact = import("zod").infer<typeof import("../schema/review-issue.js").ReviewPreviewFactSchema>;

/** @aiPurpose Preserve original capture limits on v6 facts. @aiUsage Absence on historical facts means unknown coverage. */
export type ReviewPreviewCoverage = import("zod").infer<typeof import("../schema/review-issue.js").ReviewPreviewCoverageSchema>;

/** @aiPurpose Retain the same bounded facts displayed before annotation. @aiUsage Optional on new preview Issues; missing on historical records. */
export type ReviewPreviewFacts = import("zod").infer<typeof import("../schema/review-issue.js").ReviewPreviewFactsSchema>;

/** @aiPurpose Bound original facts by both wire text and persistent UTF-8 size. @aiUsage Validate before display or atomic Issue retention. */
export function checkReviewPreviewFactConstraints(value: unknown): value is ReviewPreviewFact {
  try {
    if (!isPlainRecord(value) || !hasOnlyDataProperties(value) || !isJsonValue(value)) return false;
    if (Object.hasOwn(value, "coverage") && !isCoverage(value.coverage)) return false;
    if (value.status === "unavailable")
      return (
        hasOnlyKeys(value, ["status", "reason", "coverage"]) && isCanonicalBoundedString(value.reason, 256)
      );
    return (
      value.status === "captured" &&
      hasOnlyKeys(value, ["status", "capturedAt", "value", "coverage"]) &&
      isNonNegativeSafeInteger(value.capturedAt) &&
      isJsonValue(value.value) &&
      new TextEncoder().encode(JSON.stringify(value.value)).byteLength <=
        MAX_REVIEW_PREVIEW_FACT_LENGTH
    );
  } catch {
    return false;
  }
}

function isCoverage(value: unknown): value is ReviewPreviewCoverage {
  return isPlainRecord(value) && hasOnlyDataProperties(value) &&
    hasOnlyKeys(value, ["partial", "truncated", "limitations"]) &&
    typeof value.partial === "boolean" && typeof value.truncated === "boolean" &&
    (!value.truncated || value.partial) && Array.isArray(value.limitations) &&
    hasOnlyArrayDataProperties(value.limitations) && value.limitations.length <= 64 && value.limitations.every(item => isCanonicalBoundedString(item, 1024)) &&
    (!value.partial || value.limitations.length > 0);
}

/** @aiPurpose Validate all three explicit fact lanes without admitting hidden authority. @aiUsage Preview/result and Issue record guards share this boundary. */
export function checkReviewPreviewFactsConstraints(value: unknown): value is ReviewPreviewFacts {
  try {
    return (
      isPlainRecord(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["state", "visual", "timeline"]) &&
      checkReviewPreviewFactConstraints(value.state) &&
      checkReviewPreviewFactConstraints(value.visual) &&
      checkReviewPreviewFactConstraints(value.timeline)
    );
  } catch {
    return false;
  }
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isReviewPreviewFacts(value: unknown): value is ReviewPreviewFacts {
  try {return checkReviewPreviewFactsConstraints(value) && ReviewPreviewFactsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isReviewPreviewFact(value: unknown): value is ReviewPreviewFact {
  try {return checkReviewPreviewFactConstraints(value) && ReviewPreviewFactSchema.safeParse(value).success;} catch {return false;}
}
