import { type AuditTarget, isAuditTarget } from "./audit.js";
import { isReviewScope, type ReviewScope } from "./review.js";
import {
  hasOnlyReviewKeys,
  hasReviewDataProperties,
  isBoundedString,
  isReviewFiniteNumber,
  isReviewIdentifier,
  isReviewNumber,
  isReviewPlainRecord,
  isReviewString,
  isSafeReviewJson,
  MAX_REVIEW_ITEMS,
} from "./review-validation.js";

export type ReviewAnomalyType =
  | "overflow"
  | "clipping"
  | "overlap"
  | "click-blocked"
  | "invisible"
  | "zero-size"
  | "alignment"
  | "spacing"
  | "responsive"
  | "contrast";
export type ReviewAnomalySeverity = "suggestion" | "warning" | "error";
export type ReviewAnomalyConfidence = "high" | "medium" | "low";
export type AnomalyConfidence = ReviewAnomalyConfidence;
export type AnomalySeverity = ReviewAnomalySeverity;

export interface AnomalyMeasurement {
  name: string;
  value: number;
  unit?: string;
}

export interface AnomalyEvidence {
  id: string;
  scope: ReviewScope;
  type: ReviewAnomalyType;
  severity: ReviewAnomalySeverity;
  confidence: ReviewAnomalyConfidence;
  message: string;
  target: AuditTarget;
  measurements: AnomalyMeasurement[];
  limitations: string[];
  observedAt: number;
}

export type VisualAnomalyEvidence = AnomalyEvidence;

export const MAX_ANOMALY_MEASUREMENTS = 16;
export const MAX_ANOMALY_LIMITATIONS = 16;
export const MAX_ANOMALY_MESSAGE_LENGTH = 1_024;

const ANOMALY_TYPES: ReadonlySet<string> = new Set([
  "overflow",
  "clipping",
  "overlap",
  "click-blocked",
  "invisible",
  "zero-size",
  "alignment",
  "spacing",
  "responsive",
  "contrast",
]);

export function isAnomalyMeasurement(value: unknown): value is AnomalyMeasurement {
  try {
    return (
      isReviewPlainRecord(value) &&
      isSafeReviewJson(value) &&
      hasReviewDataProperties(value) &&
      hasOnlyReviewKeys(value, ["name", "value", "unit"]) &&
      isReviewString(value.name, 128) &&
      isReviewFiniteNumber(value.value) &&
      (!Object.hasOwn(value, "unit") || isBoundedString(value.unit, 32))
    );
  } catch {
    return false;
  }
}

export function isAnomalyEvidence(value: unknown): value is AnomalyEvidence {
  try {
    return (
      isReviewPlainRecord(value) &&
      isSafeReviewJson(value) &&
      hasReviewDataProperties(value) &&
      hasOnlyReviewKeys(value, [
        "id",
        "scope",
        "type",
        "severity",
        "confidence",
        "message",
        "target",
        "measurements",
        "limitations",
        "observedAt",
      ]) &&
      isReviewIdentifier(value.id) &&
      isReviewScope(value.scope) &&
      typeof value.type === "string" &&
      ANOMALY_TYPES.has(value.type) &&
      (value.severity === "suggestion" ||
        value.severity === "warning" ||
        value.severity === "error") &&
      (value.confidence === "high" ||
        value.confidence === "medium" ||
        value.confidence === "low") &&
      isReviewString(value.message, MAX_ANOMALY_MESSAGE_LENGTH) &&
      isAuditTarget(value.target) &&
      Array.isArray(value.measurements) &&
      value.measurements.length <= MAX_ANOMALY_MEASUREMENTS &&
      value.measurements.every(isAnomalyMeasurement) &&
      Array.isArray(value.limitations) &&
      value.limitations.length <= MAX_ANOMALY_LIMITATIONS &&
      value.limitations.every((item) => isReviewString(item, 256)) &&
      isReviewNumber(value.observedAt)
    );
  } catch {
    return false;
  }
}

export function isAnomalyEvidenceCollection(value: unknown): value is AnomalyEvidence[] {
  if (
    !Array.isArray(value) ||
    value.length > MAX_REVIEW_ITEMS ||
    Object.keys(value).length !== value.length
  )
    return false;
  const ids = new Set<string>();
  for (const item of value) {
    if (!isAnomalyEvidence(item) || ids.has(item.id)) return false;
    ids.add(item.id);
  }
  return true;
}
