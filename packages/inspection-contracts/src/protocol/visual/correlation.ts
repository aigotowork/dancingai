import {checkEvidenceTargetConstraints, checkEvidenceRectConstraints} from "../evidence.js";
import {
  type CapturedEvidenceReference,
  type EvidenceLimitation,
  type EvidenceRect,
  type EvidenceScope,
  type EvidenceTarget,
  isCapturedEvidenceReference,
  isEvidenceLimitationCollection,
  isEvidenceRect,
  isEvidenceTarget,
} from "../evidence.js";
import {
  hasOnlyArrayDataProperties,
  isCanonicalBoundedString,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";

const VISUAL_REFERENCE_KINDS = new Set(["visual-snapshot", "screenshot"] as const);
const SNAPSHOT_HASH_RE = /^[a-f0-9]{16,128}$/;

export const MAX_VISUAL_ANOMALY_LIMITATIONS = 16;
export const MAX_VISUAL_SNAPSHOT_LABEL_LENGTH = 256;

export function isVisualEvidenceReferences(
  value: unknown,
  maximum: number,
  scope?: EvidenceScope,
): value is CapturedEvidenceReference[] {
  if (
    !Array.isArray(value) ||
    !hasOnlyArrayDataProperties(value) ||
    value.length === 0 ||
    value.length > maximum
  ) {
    return false;
  }
  const ids = new Set<string>();
  for (const reference of value) {
    if (!isCapturedEvidenceReference(reference, scope, VISUAL_REFERENCE_KINDS)) return false;
    const id = `${reference.kind}:${reference.id}`;
    if (ids.has(id)) return false;
    ids.add(id);
  }
  return true;
}

export function isEvidenceTargetCollection(
  value: unknown,
  maximum: number,
): value is EvidenceTarget[] {
  if (!Array.isArray(value) || !hasOnlyArrayDataProperties(value) || value.length > maximum) {
    return false;
  }
  const identities = new Set<string>();
  for (const target of value) {
    if (!checkEvidenceTargetConstraints(target)) return false;
    const identity = JSON.stringify(target);
    if (identities.has(identity)) return false;
    identities.add(identity);
  }
  return true;
}

export function isBoundedIdentifierCollection(value: unknown, maximum: number): value is string[] {
  return (
    Array.isArray(value) &&
    hasOnlyArrayDataProperties(value) &&
    value.length <= maximum &&
    value.every((item) => isCanonicalBoundedString(item, MAX_IDENTIFIER_LENGTH)) &&
    new Set(value).size === value.length
  );
}

export function isSnapshotContentHash(value: unknown): value is string {
  return typeof value === "string" && SNAPSHOT_HASH_RE.test(value);
}

export function isVisualSnapshotId(value: unknown): value is string {
  return isCanonicalBoundedString(value, MAX_IDENTIFIER_LENGTH);
}

export function isVisualEvidenceLimitations(value: unknown): value is EvidenceLimitation[] {
  return isEvidenceLimitationCollection(value, MAX_VISUAL_ANOMALY_LIMITATIONS);
}

export function sameOptionalRect(left: unknown, right: unknown): boolean {
  if (!checkEvidenceRectConstraints(left) || !checkEvidenceRectConstraints(right)) return false;
  return (
    left.x === right.x &&
    left.y === right.y &&
    left.width === right.width &&
    left.height === right.height
  );
}

export function sameEvidenceTarget(left: EvidenceTarget, right: EvidenceTarget): boolean {
  if (left.type === "component" || right.type === "component") {
    return (
      left.type === "component" &&
      right.type === "component" &&
      left.componentId === right.componentId
    );
  }
  return left.componentId === right.componentId && sameOptionalRect(left.rect, right.rect);
}

export function matchesVisualScopeFields(
  value: Record<string, unknown>,
  projectId?: string,
  sessionId?: string,
): value is Record<string, unknown> & EvidenceScope {
  return (
    isCanonicalBoundedString(value.projectId, MAX_IDENTIFIER_LENGTH) &&
    isCanonicalBoundedString(value.sessionId, MAX_IDENTIFIER_LENGTH) &&
    (projectId === undefined || value.projectId === projectId) &&
    (sessionId === undefined || value.sessionId === sessionId)
  );
}

export type { CapturedEvidenceReference, EvidenceRect, EvidenceScope, EvidenceTarget };
