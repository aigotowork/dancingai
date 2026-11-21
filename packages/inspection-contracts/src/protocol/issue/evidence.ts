import {checkTimelineEventReferenceConstraints} from "./timeline.js";
import {IssueTimelineEvidenceSchema} from "../schema/review-issue.js";
import {
  type EvidenceAvailability,
  type EvidenceLimitation,
  type EvidenceReferenceKind,
  type EvidenceScope,
  isEvidenceAvailability,
  isEvidenceLimitationCollection,
  isIssueEvidenceScope,
} from "../evidence.js";
import {
  hasOnlyArrayDataProperties,
  hasOnlyDataProperties,
  hasOnlyKeys,
  isNonNegativeFiniteNumber,
  isPlainRecord,
} from "../internal/validation.js";
import { isJsonValue } from "../transport/json.js";
import {
  isTimelineEventReference,
  MAX_ISSUE_EVIDENCE_REFERENCES,
  type TimelineEventReference,
} from "./timeline.js";

export type IssueTimelineEvidence = import("zod").infer<typeof import("../schema/review-issue.js").IssueTimelineEvidenceSchema>;

export type IssueEvidenceManifest = import("zod").infer<typeof import("../schema/review-issue.js").IssueEvidenceManifestSchema>;

export const MAX_ISSUE_LIMITATIONS = 16;

const STATE_EVIDENCE_KINDS = new Set(["state-snapshot"] as const);
const VISUAL_EVIDENCE_KINDS = new Set(["visual-snapshot"] as const);
const SCREENSHOT_EVIDENCE_KINDS = new Set(["screenshot"] as const);
const OPERATION_EVIDENCE_KINDS = new Set(["operation-trace"] as const);
const BROWSER_EVIDENCE_KINDS = new Set([
  "network-record",
  "error-record",
  "interaction-record",
] as const);
const ANOMALY_EVIDENCE_KINDS = new Set(["visual-anomaly"] as const);
const DIFF_EVIDENCE_KINDS = new Set(["visual-diff"] as const);

export function isIssueEvidenceManifest(
  value: unknown,
  scope: EvidenceScope,
  componentId?: string,
): value is IssueEvidenceManifest {
  try {
    if (
      !isIssueEvidenceScope(scope) ||
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value) ||
      !hasOnlyKeys(value, [
        "state",
        "visual",
        "screenshot",
        "operation",
        "browser",
        "anomaly",
        "diff",
        "timeline",
        "limitations",
      ]) ||
      !isIssueEvidenceAvailability(value.state, scope, STATE_EVIDENCE_KINDS) ||
      !isIssueEvidenceAvailability(value.visual, scope, VISUAL_EVIDENCE_KINDS) ||
      !isIssueEvidenceAvailability(value.screenshot, scope, SCREENSHOT_EVIDENCE_KINDS) ||
      !isEvidenceAvailability(value.operation, scope, OPERATION_EVIDENCE_KINDS) ||
      !isEvidenceAvailability(value.browser, scope, BROWSER_EVIDENCE_KINDS) ||
      !isIssueEvidenceAvailability(value.anomaly, scope, ANOMALY_EVIDENCE_KINDS) ||
      !isIssueEvidenceAvailability(value.diff, scope, DIFF_EVIDENCE_KINDS) ||
      !checkIssueTimelineEvidenceConstraints(value.timeline) ||
      !isEvidenceLimitationCollection(value.limitations, MAX_ISSUE_LIMITATIONS)
    ) {
      return false;
    }
    const screenshot = (value as unknown as IssueEvidenceManifest).screenshot;
    if (screenshot.status === "captured" && screenshot.references.some(ref => ref.role !== undefined)) {
      const references = screenshot.references;
      if (references.length > 3 || references.some(ref => ref.role === undefined) || new Set(references.map(ref => ref.role)).size !== references.length) return false;
      if (references.some(ref => ref.role === "component" && ref.sourceComponentId !== undefined && componentId !== undefined && ref.sourceComponentId !== componentId)) return false;
    }
    return evidenceManifestMatchesComponent(value as unknown as IssueEvidenceManifest, componentId);
  } catch {
    return false;
  }
}

export function checkIssueTimelineEvidenceConstraints(value: unknown): value is IssueTimelineEvidence {
  if (isEvidenceAvailability(value) && value.status !== "captured") return true;
  if (
    !isPlainRecord(value) ||
    !isJsonValue(value) ||
    !hasOnlyDataProperties(value) ||
    !hasOnlyKeys(value, [
      "status",
      "capturedAt",
      "references",
      "partial",
      "truncated",
      "limitations",
    ]) ||
    value.status !== "captured" ||
    !isNonNegativeFiniteNumber(value.capturedAt) ||
    typeof value.partial !== "boolean" ||
    typeof value.truncated !== "boolean" ||
    (value.truncated && !value.partial) ||
    !isEvidenceLimitationCollection(value.limitations, MAX_ISSUE_LIMITATIONS) ||
    ((value.partial || value.truncated) && value.limitations.length === 0) ||
    !Array.isArray(value.references) ||
    !hasOnlyArrayDataProperties(value.references) ||
    value.references.length > MAX_ISSUE_EVIDENCE_REFERENCES
  ) {
    return false;
  }
  const ids = new Set<string>();
  for (const reference of value.references) {
    if (!checkTimelineEventReferenceConstraints(reference) || ids.has(reference.id)) return false;
    ids.add(reference.id);
  }
  return !value.truncated || value.references.length === MAX_ISSUE_EVIDENCE_REFERENCES;
}

function isIssueEvidenceAvailability(
  value: unknown,
  scope: EvidenceScope,
  allowedKinds: ReadonlySet<EvidenceReferenceKind>,
): value is EvidenceAvailability {
  return (
    isEvidenceAvailability(value, scope, allowedKinds) &&
    (value.status !== "captured" || value.references.length > 0)
  );
}

function evidenceManifestMatchesComponent(
  manifest: IssueEvidenceManifest,
  componentId?: string,
): boolean {
  if (componentId === undefined) return true;
  for (const slot of [
    manifest.state,
    manifest.visual,
    manifest.screenshot,
    manifest.operation,
    manifest.browser,
    manifest.anomaly,
    manifest.diff,
  ]) {
    if (
      slot.status === "captured" &&
      slot.references.some(
        (reference) => reference.componentId !== undefined && reference.componentId !== componentId,
      )
    ) {
      return false;
    }
  }
  return true;
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isIssueTimelineEvidence(value: unknown): value is IssueTimelineEvidence {
  try {return checkIssueTimelineEvidenceConstraints(value) && IssueTimelineEvidenceSchema.safeParse(value).success;} catch {return false;}
}
