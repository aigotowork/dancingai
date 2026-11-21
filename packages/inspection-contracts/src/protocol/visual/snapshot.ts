import {checkEvidenceTargetConstraints} from "../evidence.js";
import {checkVisualViewportConstraints} from "./component.js";
import {CreateVisualSnapshotParamsSchema} from "../schema/visual.js";
import {
  type EvidenceLimitation,
  type EvidenceScope,
  type EvidenceTarget,
  isEvidenceTarget,
} from "../evidence.js";
import {
  hasOnlyDataProperties,
  hasOnlyKeys,
  hasOptionalBoolean,
  hasOptionalLimit,
  isCanonicalBoundedString,
  isNonNegativeFiniteNumber,
  isPlainRecord,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import { isJsonValue } from "../transport/json.js";
import { MAX_VISUAL_ANOMALIES } from "./anomaly.js";
import {
  isVisualViewport,
  MAX_VISUAL_BOXES,
  MAX_VISUAL_CSS_PROPERTIES,
  type VisualViewport,
} from "./component.js";
import {
  isSnapshotContentHash,
  isVisualEvidenceLimitations,
  isVisualSnapshotId,
  MAX_VISUAL_SNAPSHOT_LABEL_LENGTH,
  matchesVisualScopeFields,
  sameEvidenceTarget,
} from "./correlation.js";

export type CreateVisualSnapshotParams = import("zod").infer<typeof import("../schema/visual.js").CreateVisualSnapshotParamsSchema>;

export type VisualSnapshotDescriptor = import("zod").infer<typeof import("../schema/visual.js").VisualSnapshotDescriptorSchema>;

export type CreateVisualSnapshotResult = import("zod").infer<typeof import("../schema/visual.js").CreateVisualSnapshotResultSchema>;

export function checkCreateVisualSnapshotParamsConstraints(value: unknown): value is CreateVisualSnapshotParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, [
        "target",
        "label",
        "includeComputedStyle",
        "includeRelations",
        "includeAnomalies",
        "maxBoxes",
        "maxCssProperties",
        "maxAnomalies",
      ]) &&
      checkEvidenceTargetConstraints(value.target) &&
      (!Object.hasOwn(value, "label") ||
        isCanonicalBoundedString(value.label, MAX_VISUAL_SNAPSHOT_LABEL_LENGTH)) &&
      hasOptionalBoolean(value, "includeComputedStyle") &&
      hasOptionalBoolean(value, "includeRelations") &&
      hasOptionalBoolean(value, "includeAnomalies") &&
      hasOptionalLimit(value, "maxBoxes", MAX_VISUAL_BOXES) &&
      hasOptionalLimit(value, "maxCssProperties", MAX_VISUAL_CSS_PROPERTIES) &&
      hasOptionalLimit(value, "maxAnomalies", MAX_VISUAL_ANOMALIES)
    );
  } catch {
    return false;
  }
}

export function isVisualSnapshotDescriptor(
  value: unknown,
  scope?: EvidenceScope,
): value is VisualSnapshotDescriptor {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, [
        "id",
        "projectId",
        "sessionId",
        "target",
        "viewport",
        "label",
        "contentHash",
        "capturedAt",
        "limitations",
      ]) &&
      matchesVisualScopeFields(value, scope?.projectId, scope?.sessionId) &&
      isVisualSnapshotId(value.id) &&
      checkEvidenceTargetConstraints(value.target) &&
      checkVisualViewportConstraints(value.viewport) &&
      (!Object.hasOwn(value, "label") ||
        isCanonicalBoundedString(value.label, MAX_VISUAL_SNAPSHOT_LABEL_LENGTH)) &&
      (!Object.hasOwn(value, "contentHash") || isSnapshotContentHash(value.contentHash)) &&
      isNonNegativeFiniteNumber(value.capturedAt) &&
      isVisualEvidenceLimitations(value.limitations)
    );
  } catch {
    return false;
  }
}

export function isCreateVisualSnapshotResult(
  value: unknown,
  params: CreateVisualSnapshotParams,
  sessionId: string,
): value is CreateVisualSnapshotResult {
  try {
    return (
      checkCreateVisualSnapshotParamsConstraints(params) &&
      isCanonicalBoundedString(sessionId, MAX_IDENTIFIER_LENGTH) &&
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["status", "snapshot"]) &&
      value.status === "created" &&
      isVisualSnapshotDescriptor(value.snapshot) &&
      value.snapshot.sessionId === sessionId &&
      sameEvidenceTarget(value.snapshot.target, params.target) &&
      value.snapshot.label === params.label
    );
  } catch {
    return false;
  }
}

export { MAX_VISUAL_SNAPSHOT_LABEL_LENGTH } from "./correlation.js";

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isCreateVisualSnapshotParams(value: unknown): value is CreateVisualSnapshotParams {
  try {return checkCreateVisualSnapshotParamsConstraints(value) && CreateVisualSnapshotParamsSchema.safeParse(value).success;} catch {return false;}
}
