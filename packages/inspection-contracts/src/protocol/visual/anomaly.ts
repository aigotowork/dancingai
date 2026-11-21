import {checkEvidenceTargetConstraints} from "../evidence.js";
import {DetectVisualAnomaliesParamsSchema, VisualAnomalyTypeSchema} from "../schema/visual.js";
import {
  type CapturedEvidenceReference,
  type EvidenceLimitation,
  type EvidenceScope,
  type EvidenceTarget,
  isEvidenceTarget,
} from "../evidence.js";
import {
  hasOnlyArrayDataProperties,
  hasOnlyDataProperties,
  hasOnlyKeys,
  hasOptionalLimit,
  isCanonicalBoundedString,
  isFiniteNumber,
  isNonNegativeFiniteNumber,
  isPlainRecord,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import { isJsonValue } from "../transport/json.js";
import {
  isBoundedIdentifierCollection,
  isEvidenceTargetCollection,
  isVisualEvidenceLimitations,
  isVisualEvidenceReferences,
  isVisualSnapshotId,
  MAX_VISUAL_SNAPSHOT_LABEL_LENGTH,
  matchesVisualScopeFields,
  sameEvidenceTarget,
} from "./correlation.js";

export type VisualAnomalyType = import("zod").infer<typeof import("../schema/visual.js").VisualAnomalyTypeSchema>;
export type VisualAnomalySeverity = import("zod").infer<typeof import("../schema/visual.js").VisualAnomalySeveritySchema>;

export type VisualMeasurement = import("zod").infer<typeof import("../schema/visual.js").VisualMeasurementSchema>;

export type VisualAnomalyEvidence = import("zod").infer<typeof import("../schema/visual.js").VisualAnomalyEvidenceSchema>;

export type DetectVisualAnomaliesParams = import("zod").infer<typeof import("../schema/visual.js").DetectVisualAnomaliesParamsSchema>;

export type DetectVisualAnomaliesResult = import("zod").infer<typeof import("../schema/visual.js").DetectVisualAnomaliesResultSchema>;

export const MAX_VISUAL_ANOMALIES = 32;
export const MAX_VISUAL_ANOMALY_MEASUREMENTS = 16;
export const MAX_VISUAL_ANOMALY_RELATED_TARGETS = 16;
export const MAX_VISUAL_EVIDENCE_MESSAGE_LENGTH = 1_024;
export const DEFAULT_VISUAL_ANOMALY_LIMIT = 16;

const VISUAL_ANOMALY_TYPE_SET: ReadonlySet<string> = new Set([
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
const VISUAL_ANOMALY_SEVERITY_SET: ReadonlySet<string> = new Set([
  "suggestion",
  "warning",
  "error",
]);

export function isVisualAnomalyEvidence(
  value: unknown,
  scope?: EvidenceScope,
): value is VisualAnomalyEvidence {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, [
        "id",
        "type",
        "severity",
        "confidence",
        "message",
        "target",
        "elementIds",
        "relatedTargets",
        "measurements",
        "references",
        "limitations",
      ]) &&
      isCanonicalBoundedString(value.id, MAX_IDENTIFIER_LENGTH) &&
      checkVisualAnomalyTypeConstraints(value.type) &&
      typeof value.severity === "string" &&
      VISUAL_ANOMALY_SEVERITY_SET.has(value.severity) &&
      (value.confidence === "high" ||
        value.confidence === "medium" ||
        value.confidence === "low") &&
      isCanonicalBoundedString(value.message, MAX_VISUAL_EVIDENCE_MESSAGE_LENGTH) &&
      checkEvidenceTargetConstraints(value.target) &&
      isBoundedIdentifierCollection(value.elementIds, MAX_VISUAL_ANOMALY_RELATED_TARGETS) &&
      isEvidenceTargetCollection(value.relatedTargets, MAX_VISUAL_ANOMALY_RELATED_TARGETS) &&
      isVisualMeasurementCollection(value.measurements) &&
      isVisualEvidenceReferences(value.references, MAX_VISUAL_ANOMALY_RELATED_TARGETS, scope) &&
      isVisualEvidenceLimitations(value.limitations)
    );
  } catch {
    return false;
  }
}

export function checkDetectVisualAnomaliesParamsConstraints(
  value: unknown,
): value is DetectVisualAnomaliesParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["target", "detectors", "maxAnomalies"]) &&
      checkEvidenceTargetConstraints(value.target) &&
      (!Object.hasOwn(value, "detectors") || isVisualAnomalyTypeCollection(value.detectors)) &&
      hasOptionalLimit(value, "maxAnomalies", MAX_VISUAL_ANOMALIES)
    );
  } catch {
    return false;
  }
}

export function isDetectVisualAnomaliesResult(
  value: unknown,
  params: DetectVisualAnomaliesParams,
  sessionId: string,
): value is DetectVisualAnomaliesResult {
  try {
    if (
      !checkDetectVisualAnomaliesParamsConstraints(params) ||
      !isCanonicalBoundedString(sessionId, MAX_IDENTIFIER_LENGTH) ||
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value) ||
      !hasOnlyKeys(value, [
        "status",
        "projectId",
        "sessionId",
        "snapshotId",
        "anomalies",
        "limitations",
        "capturedAt",
        "truncated",
      ]) ||
      !matchesVisualScopeFields(value, undefined, sessionId) ||
      (value.status !== "empty" && value.status !== "found" && value.status !== "truncated") ||
      !isVisualSnapshotId(value.snapshotId) ||
      !isVisualAnomalyCollection(
        value.anomalies,
        { projectId: value.projectId, sessionId },
        effectiveAnomalyLimit(params),
        params,
        value.snapshotId,
      ) ||
      !isVisualEvidenceLimitations(value.limitations) ||
      !isNonNegativeFiniteNumber(value.capturedAt) ||
      typeof value.truncated !== "boolean"
    ) {
      return false;
    }
    if (value.status === "empty") return value.anomalies.length === 0 && !value.truncated;
    if (value.status === "truncated") {
      return (
        value.anomalies.length === effectiveAnomalyLimit(params) &&
        value.truncated &&
        value.limitations.length > 0
      );
    }
    return value.anomalies.length > 0 && !value.truncated;
  } catch {
    return false;
  }
}

export function checkVisualAnomalyTypeConstraints(value: unknown): value is VisualAnomalyType {
  return typeof value === "string" && VISUAL_ANOMALY_TYPE_SET.has(value);
}

export function normalizeAnomalyParams(
  params: DetectVisualAnomaliesParams,
): DetectVisualAnomaliesParams {
  return { ...params, maxAnomalies: effectiveAnomalyLimit(params) };
}

function isVisualAnomalyCollection(
  value: unknown,
  scope: EvidenceScope,
  maximum: number,
  params: DetectVisualAnomaliesParams,
  snapshotId: string,
): value is VisualAnomalyEvidence[] {
  if (!Array.isArray(value) || !hasOnlyArrayDataProperties(value) || value.length > maximum) {
    return false;
  }
  const ids = new Set<string>();
  for (const anomaly of value) {
    if (
      !isVisualAnomalyEvidence(anomaly, scope) ||
      ids.has(anomaly.id) ||
      !sameEvidenceTarget(anomaly.target, params.target) ||
      (params.detectors !== undefined && !params.detectors.includes(anomaly.type)) ||
      !anomaly.references.some(
        (reference) => reference.kind === "visual-snapshot" && reference.id === snapshotId,
      )
    ) {
      return false;
    }
    ids.add(anomaly.id);
  }
  return true;
}

function isVisualMeasurementCollection(value: unknown): value is VisualMeasurement[] {
  if (
    !Array.isArray(value) ||
    !hasOnlyArrayDataProperties(value) ||
    value.length > MAX_VISUAL_ANOMALY_MEASUREMENTS
  ) {
    return false;
  }
  const names = new Set<string>();
  for (const measurement of value) {
    if (
      !isPlainRecord(measurement) ||
      !hasOnlyDataProperties(measurement) ||
      !hasOnlyKeys(measurement, ["name", "value", "unit"]) ||
      !isCanonicalBoundedString(measurement.name, MAX_VISUAL_SNAPSHOT_LABEL_LENGTH) ||
      !isFiniteNumber(measurement.value) ||
      (Object.hasOwn(measurement, "unit") && !isCanonicalBoundedString(measurement.unit, 64)) ||
      names.has(measurement.name)
    ) {
      return false;
    }
    names.add(measurement.name);
  }
  return true;
}

function isVisualAnomalyTypeCollection(value: unknown): value is VisualAnomalyType[] {
  return (
    Array.isArray(value) &&
    hasOnlyArrayDataProperties(value) &&
    value.length > 0 &&
    value.length <= VISUAL_ANOMALY_TYPE_SET.size &&
    value.every(checkVisualAnomalyTypeConstraints) &&
    new Set(value).size === value.length
  );
}

function effectiveAnomalyLimit(params: DetectVisualAnomaliesParams): number {
  return params.maxAnomalies ?? DEFAULT_VISUAL_ANOMALY_LIMIT;
}

export { MAX_VISUAL_ANOMALY_LIMITATIONS } from "./correlation.js";

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isDetectVisualAnomaliesParams(value: unknown): value is DetectVisualAnomaliesParams {
  try {return checkDetectVisualAnomaliesParamsConstraints(value) && DetectVisualAnomaliesParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isVisualAnomalyType(value: unknown): value is VisualAnomalyType {
  try {return checkVisualAnomalyTypeConstraints(value) && VisualAnomalyTypeSchema.safeParse(value).success;} catch {return false;}
}
