import {EvidenceLimitationSchema, EvidenceRectSchema, EvidenceTargetSchema} from "./schema/evidence.js";
/** @aiPurpose Validate portable evidence references, including explicit screenshot sampling geometry. */
import { isScreenshotSampling, type ScreenshotSampling } from "../values/index.js";
import {
  hasOnlyArrayDataProperties,
  hasOnlyDataProperties,
  hasOnlyKeys,
  isCanonicalBoundedString,
  isFiniteNumber,
  isNonNegativeFiniteNumber,
  isPlainRecord,
  isRuntimeComponentId,
  MAX_IDENTIFIER_LENGTH,
  MAX_METADATA_STRING_LENGTH,
} from "./internal/validation.js";
import { isJsonValue } from "./transport/json.js";

export type EvidenceScope = import("zod").infer<typeof import("./schema/evidence.js").EvidenceScopeSchema>;

/** Portable Issue scope captured by the runtime; never accepted from Issue request params. */
export type IssueEvidenceScope = import("zod").infer<typeof import("./schema/evidence.js").IssueEvidenceScopeSchema>;

export type EvidenceRect = import("zod").infer<typeof import("./schema/evidence.js").EvidenceRectSchema>;

export type EvidenceTarget = import("zod").infer<typeof import("./schema/evidence.js").EvidenceTargetSchema>;

export type EvidenceReferenceKind = import("zod").infer<typeof import("./schema/evidence.js").EvidenceReferenceKindSchema>;

export type CapturedEvidenceReference = import("zod").infer<typeof import("./schema/evidence.js").CapturedEvidenceReferenceSchema>;

export type EvidenceAvailability = import("zod").infer<typeof import("./schema/evidence.js").EvidenceAvailabilitySchema>;

export type EvidenceLimitation = import("zod").infer<typeof import("./schema/evidence.js").EvidenceLimitationSchema>;

export const MAX_EVIDENCE_REFERENCES = 64;
export const MAX_EVIDENCE_LIMITATIONS = 16;
export const MAX_EVIDENCE_CODE_LENGTH = 128;
export const MAX_EVIDENCE_MESSAGE_LENGTH = 1_024;
export const MAX_EVIDENCE_ROUTE_LENGTH = MAX_METADATA_STRING_LENGTH;
export const MAX_EVIDENCE_URL_LENGTH = MAX_METADATA_STRING_LENGTH;

const EVIDENCE_REFERENCE_KIND_SET: ReadonlySet<string> = new Set([
  "state-snapshot",
  "visual-snapshot",
  "screenshot",
  "operation-trace",
  "network-record",
  "error-record",
  "interaction-record",
  "visual-anomaly",
  "visual-diff",
]);
const EVIDENCE_CODE_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

export function isEvidenceScope(
  value: unknown,
  projectId?: string,
  sessionId?: string,
): value is EvidenceScope {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["projectId", "sessionId"]) &&
      isCanonicalBoundedString(value.projectId, MAX_IDENTIFIER_LENGTH) &&
      isCanonicalBoundedString(value.sessionId, MAX_IDENTIFIER_LENGTH) &&
      (projectId === undefined || value.projectId === projectId) &&
      (sessionId === undefined || value.sessionId === sessionId)
    );
  } catch {
    return false;
  }
}

export function isIssueEvidenceScope(
  value: unknown,
  projectId?: string,
  sessionId?: string,
): value is IssueEvidenceScope {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["projectId", "sessionId", "route", "url"]) &&
      isCanonicalBoundedString(value.projectId, MAX_IDENTIFIER_LENGTH) &&
      isCanonicalBoundedString(value.sessionId, MAX_IDENTIFIER_LENGTH) &&
      (!Object.hasOwn(value, "route") ||
        isCanonicalBoundedString(value.route, MAX_EVIDENCE_ROUTE_LENGTH)) &&
      (!Object.hasOwn(value, "url") ||
        isCanonicalBoundedString(value.url, MAX_EVIDENCE_URL_LENGTH)) &&
      (projectId === undefined || value.projectId === projectId) &&
      (sessionId === undefined || value.sessionId === sessionId)
    );
  } catch {
    return false;
  }
}

export function isCapturedEvidenceReference(
  value: unknown,
  scope?: EvidenceScope,
  allowedKinds?: ReadonlySet<EvidenceReferenceKind>,
): value is CapturedEvidenceReference {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["kind", "id", "projectId", "sessionId", "capturedAt", "componentId", "sampling", "role", "sourceComponentId"]) &&
      (!Object.hasOwn(value, "role") || (value.kind === "screenshot" && ["component", "parent", "page"].includes(value.role as string))) &&
      (!Object.hasOwn(value, "sourceComponentId") || (value.kind === "screenshot" && (value.role === "component" || value.role === "parent") && isRuntimeComponentId(value.sourceComponentId))) &&
      (!Object.hasOwn(value, "sampling") ||
        (value.kind === "screenshot" && isScreenshotSampling(value.sampling))) &&
      typeof value.kind === "string" &&
      EVIDENCE_REFERENCE_KIND_SET.has(value.kind) &&
      (allowedKinds === undefined || allowedKinds.has(value.kind as EvidenceReferenceKind)) &&
      isCanonicalBoundedString(value.id, MAX_IDENTIFIER_LENGTH) &&
      isCanonicalBoundedString(value.projectId, MAX_IDENTIFIER_LENGTH) &&
      isCanonicalBoundedString(value.sessionId, MAX_IDENTIFIER_LENGTH) &&
      (scope === undefined ||
        (value.projectId === scope.projectId && value.sessionId === scope.sessionId)) &&
      isNonNegativeFiniteNumber(value.capturedAt) &&
      (!Object.hasOwn(value, "componentId") || isRuntimeComponentId(value.componentId))
    );
  } catch {
    return false;
  }
}

export function isEvidenceAvailability(
  value: unknown,
  scope?: EvidenceScope,
  allowedKinds?: ReadonlySet<EvidenceReferenceKind>,
): value is EvidenceAvailability {
  try {
    if (!isPlainRecord(value) || !isJsonValue(value) || !hasOnlyDataProperties(value)) {
      return false;
    }
    if (value.status === "captured") {
      return (
        hasOnlyKeys(value, [
          "status",
          "capturedAt",
          "references",
          "partial",
          "truncated",
          "limitations",
        ]) &&
        isNonNegativeFiniteNumber(value.capturedAt) &&
        isEvidenceReferenceCollection(value.references, scope, allowedKinds) &&
        typeof value.partial === "boolean" &&
        typeof value.truncated === "boolean" &&
        (!value.truncated || value.partial) &&
        isEvidenceLimitationCollection(value.limitations) &&
        (!(value.partial || value.truncated) || value.limitations.length > 0)
      );
    }
    if (value.status === "unavailable") {
      return hasOnlyKeys(value, ["status", "reason"]) && isEvidenceCode(value.reason);
    }
    if (value.status === "not-requested") return hasOnlyKeys(value, ["status"]);
    return (
      value.status === "error" &&
      hasOnlyKeys(value, ["status", "code", "message"]) &&
      isEvidenceCode(value.code) &&
      isCanonicalBoundedString(value.message, MAX_EVIDENCE_MESSAGE_LENGTH)
    );
  } catch {
    return false;
  }
}

export function checkEvidenceLimitationConstraints(value: unknown): value is EvidenceLimitation {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["code", "message"]) &&
      isEvidenceCode(value.code) &&
      isCanonicalBoundedString(value.message, MAX_EVIDENCE_MESSAGE_LENGTH)
    );
  } catch {
    return false;
  }
}

export function isEvidenceLimitationCollection(
  value: unknown,
  maximum = MAX_EVIDENCE_LIMITATIONS,
): value is EvidenceLimitation[] {
  const limit = Math.min(maximum, MAX_EVIDENCE_LIMITATIONS);
  if (
    !Number.isSafeInteger(limit) ||
    limit < 0 ||
    !Array.isArray(value) ||
    !hasOnlyArrayDataProperties(value) ||
    value.length > limit
  ) {
    return false;
  }
  const codes = new Set<string>();
  for (const limitation of value) {
    if (!checkEvidenceLimitationConstraints(limitation) || codes.has(limitation.code)) return false;
    codes.add(limitation.code);
  }
  return true;
}

export function checkEvidenceRectConstraints(value: unknown): value is EvidenceRect {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["x", "y", "width", "height"]) &&
      isFiniteNumber(value.x) &&
      isFiniteNumber(value.y) &&
      isNonNegativeFiniteNumber(value.width) &&
      isNonNegativeFiniteNumber(value.height)
    );
  } catch {
    return false;
  }
}

export function checkEvidenceTargetConstraints(value: unknown): value is EvidenceTarget {
  try {
    if (!isPlainRecord(value) || !isJsonValue(value) || !hasOnlyDataProperties(value)) {
      return false;
    }
    if (value.type === "component") {
      return hasOnlyKeys(value, ["type", "componentId"]) && isRuntimeComponentId(value.componentId);
    }
    return (
      value.type === "region" &&
      hasOnlyKeys(value, ["type", "rect", "componentId"]) &&
      checkEvidenceRectConstraints(value.rect) &&
      (!Object.hasOwn(value, "componentId") || isRuntimeComponentId(value.componentId))
    );
  } catch {
    return false;
  }
}

function isEvidenceReferenceCollection(
  value: unknown,
  scope?: EvidenceScope,
  allowedKinds?: ReadonlySet<EvidenceReferenceKind>,
): value is CapturedEvidenceReference[] {
  if (
    !Array.isArray(value) ||
    !hasOnlyArrayDataProperties(value) ||
    value.length > MAX_EVIDENCE_REFERENCES
  ) {
    return false;
  }
  const identities = new Set<string>();
  for (const reference of value) {
    if (!isCapturedEvidenceReference(reference, scope, allowedKinds)) return false;
    const identity = `${reference.kind}:${reference.id}`;
    if (identities.has(identity)) return false;
    identities.add(identity);
  }
  return true;
}

function isEvidenceCode(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_EVIDENCE_CODE_LENGTH &&
    EVIDENCE_CODE_RE.test(value)
  );
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isEvidenceLimitation(value: unknown): value is EvidenceLimitation {
  try {return checkEvidenceLimitationConstraints(value) && EvidenceLimitationSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isEvidenceRect(value: unknown): value is EvidenceRect {
  try {return checkEvidenceRectConstraints(value) && EvidenceRectSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isEvidenceTarget(value: unknown): value is EvidenceTarget {
  try {return checkEvidenceTargetConstraints(value) && EvidenceTargetSchema.safeParse(value).success;} catch {return false;}
}
