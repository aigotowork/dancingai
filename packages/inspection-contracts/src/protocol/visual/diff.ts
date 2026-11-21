import {checkEvidenceRectConstraints} from "../evidence.js";
import {checkVisualAnomalyTypeConstraints} from "./anomaly.js";
import {CompareVisualSnapshotsParamsSchema} from "../schema/visual.js";
import {
  type EvidenceLimitation,
  type EvidenceRect,
  type EvidenceScope,
  isEvidenceRect,
} from "../evidence.js";
import {
  hasOnlyArrayDataProperties,
  hasOnlyDataProperties,
  hasOnlyKeys,
  hasOptionalLimit,
  isCanonicalBoundedString,
  isNonNegativeSafeInteger,
  isPlainRecord,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import { isJsonValue } from "../transport/json.js";
import {
  isVisualAnomalyType,
  MAX_VISUAL_EVIDENCE_MESSAGE_LENGTH,
  type VisualAnomalyType,
} from "./anomaly.js";
import {
  isVisualEvidenceLimitations,
  isVisualSnapshotId,
  MAX_VISUAL_SNAPSHOT_LABEL_LENGTH,
  matchesVisualScopeFields,
  sameOptionalRect,
} from "./correlation.js";

export type CompareVisualSnapshotsParams = import("zod").infer<typeof import("../schema/visual.js").CompareVisualSnapshotsParamsSchema>;

export type VisualDiffChange = import("zod").infer<typeof import("../schema/visual.js").VisualDiffChangeSchema>;

export type VisualSnapshotDiff = import("zod").infer<typeof import("../schema/visual.js").VisualSnapshotDiffSchema>;

export type CompareVisualSnapshotsResult = import("zod").infer<typeof import("../schema/visual.js").CompareVisualSnapshotsResultSchema>;

export const MAX_VISUAL_DIFF_CHANGES = 200;
export const DEFAULT_VISUAL_DIFF_CHANGE_LIMIT = 100;

export function checkCompareVisualSnapshotsParamsConstraints(
  value: unknown,
): value is CompareVisualSnapshotsParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["beforeSnapshotId", "afterSnapshotId", "maxChanges"]) &&
      isVisualSnapshotId(value.beforeSnapshotId) &&
      isVisualSnapshotId(value.afterSnapshotId) &&
      value.beforeSnapshotId !== value.afterSnapshotId &&
      hasOptionalLimit(value, "maxChanges", MAX_VISUAL_DIFF_CHANGES)
    );
  } catch {
    return false;
  }
}

export function isVisualSnapshotDiff(
  value: unknown,
  params: CompareVisualSnapshotsParams,
  scope?: EvidenceScope,
): value is VisualSnapshotDiff {
  try {
    if (
      !checkCompareVisualSnapshotsParamsConstraints(params) ||
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value) ||
      !hasOnlyKeys(value, [
        "projectId",
        "sessionId",
        "beforeSnapshotId",
        "afterSnapshotId",
        "changed",
        "metrics",
        "changes",
        "limitations",
        "truncated",
      ]) ||
      !matchesVisualScopeFields(value, scope?.projectId, scope?.sessionId) ||
      value.beforeSnapshotId !== params.beforeSnapshotId ||
      value.afterSnapshotId !== params.afterSnapshotId ||
      typeof value.changed !== "boolean" ||
      !isVisualDiffMetrics(value.metrics) ||
      !isVisualDiffChangeCollection(value.changes, effectiveDiffLimit(params)) ||
      !isVisualEvidenceLimitations(value.limitations) ||
      typeof value.truncated !== "boolean"
    ) {
      return false;
    }
    const changes = value.changes as VisualDiffChange[];
    const metrics = value.metrics as VisualSnapshotDiff["metrics"];
    const boxChanges = changes.filter((change) => change.kind === "box").length;
    const styleChanges = changes.filter((change) => change.kind === "style").length;
    let addedAnomalies = 0;
    let removedAnomalies = 0;
    for (const change of changes) {
      if (change.kind !== "anomaly") continue;
      addedAnomalies += Math.max(0, change.afterCount - change.beforeCount);
      removedAnomalies += Math.max(0, change.beforeCount - change.afterCount);
    }
    const hasChanges =
      metrics.changedBoxCount > 0 ||
      metrics.changedStyleCount > 0 ||
      metrics.addedAnomalyCount > 0 ||
      metrics.removedAnomalyCount > 0 ||
      metrics.screenshotChanged;
    const metricsMatchReturnedChanges = value.truncated
      ? metrics.changedBoxCount >= boxChanges &&
        metrics.changedStyleCount >= styleChanges &&
        metrics.addedAnomalyCount >= addedAnomalies &&
        metrics.removedAnomalyCount >= removedAnomalies
      : metrics.changedBoxCount === boxChanges &&
        metrics.changedStyleCount === styleChanges &&
        metrics.addedAnomalyCount === addedAnomalies &&
        metrics.removedAnomalyCount === removedAnomalies;
    return (
      metricsMatchReturnedChanges &&
      value.changed === hasChanges &&
      (!value.truncated ||
        (changes.length === effectiveDiffLimit(params) && value.limitations.length > 0))
    );
  } catch {
    return false;
  }
}

export function isCompareVisualSnapshotsResult(
  value: unknown,
  params: CompareVisualSnapshotsParams,
  sessionId: string,
): value is CompareVisualSnapshotsResult {
  try {
    if (
      !checkCompareVisualSnapshotsParamsConstraints(params) ||
      !isCanonicalBoundedString(sessionId, MAX_IDENTIFIER_LENGTH) ||
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value)
    ) {
      return false;
    }
    if (value.status === "compared") {
      return (
        hasOnlyKeys(value, ["status", "diff"]) &&
        isVisualSnapshotDiff(value.diff, params) &&
        value.diff.sessionId === sessionId
      );
    }
    if (value.status === "not-found") {
      return (
        hasOnlyKeys(value, ["status", "projectId", "sessionId", "missingSnapshotIds"]) &&
        matchesVisualScopeFields(value, undefined, sessionId) &&
        isMissingSnapshotIds(value.missingSnapshotIds, params)
      );
    }
    return (
      value.status === "incompatible" &&
      hasOnlyKeys(value, [
        "status",
        "projectId",
        "sessionId",
        "beforeSnapshotId",
        "afterSnapshotId",
        "reason",
        "limitations",
      ]) &&
      matchesVisualScopeFields(value, undefined, sessionId) &&
      value.beforeSnapshotId === params.beforeSnapshotId &&
      value.afterSnapshotId === params.afterSnapshotId &&
      isCanonicalBoundedString(value.reason, MAX_VISUAL_EVIDENCE_MESSAGE_LENGTH) &&
      isVisualEvidenceLimitations(value.limitations) &&
      value.limitations.length > 0
    );
  } catch {
    return false;
  }
}

export function normalizeCompareParams(
  params: CompareVisualSnapshotsParams,
): CompareVisualSnapshotsParams {
  return { ...params, maxChanges: effectiveDiffLimit(params) };
}

function isVisualDiffMetrics(value: unknown): value is VisualSnapshotDiff["metrics"] {
  return (
    isPlainRecord(value) &&
    hasOnlyDataProperties(value) &&
    hasOnlyKeys(value, [
      "changedBoxCount",
      "changedStyleCount",
      "addedAnomalyCount",
      "removedAnomalyCount",
      "screenshotChanged",
    ]) &&
    isNonNegativeSafeInteger(value.changedBoxCount) &&
    isNonNegativeSafeInteger(value.changedStyleCount) &&
    isNonNegativeSafeInteger(value.addedAnomalyCount) &&
    isNonNegativeSafeInteger(value.removedAnomalyCount) &&
    typeof value.screenshotChanged === "boolean"
  );
}

function isVisualDiffChangeCollection(
  value: unknown,
  maximum: number,
): value is VisualDiffChange[] {
  if (!Array.isArray(value) || !hasOnlyArrayDataProperties(value) || value.length > maximum) {
    return false;
  }
  const identities = new Set<string>();
  for (const change of value) {
    if (!isVisualDiffChange(change)) return false;
    const identity =
      change.kind === "anomaly"
        ? `${change.kind}:${change.type}`
        : `${change.kind}:${change.kind === "box" ? change.id : change.property}`;
    if (identities.has(identity)) return false;
    identities.add(identity);
  }
  return true;
}

function isVisualDiffChange(value: unknown): value is VisualDiffChange {
  if (!isPlainRecord(value) || !hasOnlyDataProperties(value)) return false;
  if (value.kind === "box") {
    return (
      hasOnlyKeys(value, ["kind", "id", "before", "after"]) &&
      isCanonicalBoundedString(value.id, MAX_IDENTIFIER_LENGTH) &&
      (Object.hasOwn(value, "before") || Object.hasOwn(value, "after")) &&
      (!Object.hasOwn(value, "before") || checkEvidenceRectConstraints(value.before)) &&
      (!Object.hasOwn(value, "after") || checkEvidenceRectConstraints(value.after)) &&
      !sameOptionalRect(value.before, value.after)
    );
  }
  if (value.kind === "style") {
    return (
      hasOnlyKeys(value, ["kind", "property", "before", "after"]) &&
      isCanonicalBoundedString(value.property, MAX_VISUAL_SNAPSHOT_LABEL_LENGTH) &&
      (Object.hasOwn(value, "before") || Object.hasOwn(value, "after")) &&
      (!Object.hasOwn(value, "before") ||
        isCanonicalBoundedString(value.before, MAX_VISUAL_EVIDENCE_MESSAGE_LENGTH)) &&
      (!Object.hasOwn(value, "after") ||
        isCanonicalBoundedString(value.after, MAX_VISUAL_EVIDENCE_MESSAGE_LENGTH)) &&
      value.before !== value.after
    );
  }
  return (
    value.kind === "anomaly" &&
    hasOnlyKeys(value, ["kind", "type", "beforeCount", "afterCount"]) &&
    checkVisualAnomalyTypeConstraints(value.type) &&
    isNonNegativeSafeInteger(value.beforeCount) &&
    isNonNegativeSafeInteger(value.afterCount) &&
    value.beforeCount !== value.afterCount
  );
}

function isMissingSnapshotIds(
  value: unknown,
  params: CompareVisualSnapshotsParams,
): value is string[] {
  return (
    Array.isArray(value) &&
    hasOnlyArrayDataProperties(value) &&
    value.length >= 1 &&
    value.length <= 2 &&
    value.every((id) => id === params.beforeSnapshotId || id === params.afterSnapshotId) &&
    new Set(value).size === value.length
  );
}

function effectiveDiffLimit(params: CompareVisualSnapshotsParams): number {
  return params.maxChanges ?? DEFAULT_VISUAL_DIFF_CHANGE_LIMIT;
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isCompareVisualSnapshotsParams(value: unknown): value is CompareVisualSnapshotsParams {
  try {return checkCompareVisualSnapshotsParamsConstraints(value) && CompareVisualSnapshotsParamsSchema.safeParse(value).success;} catch {return false;}
}
