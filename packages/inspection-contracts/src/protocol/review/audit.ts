import {RunComponentAuditParamsSchema, GetAuditRunParamsSchema} from "../schema/review-issue.js";
import { type AuditFinding, type AuditRun, isAuditFinding, isAuditRun } from "../../values/index.js";
import type { EvidenceScope } from "../evidence.js";
import {
  hasOnlyKeys,
  hasOptionalLimit,
  isCanonicalBoundedString,
  isRuntimeComponentId,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import type { ReviewUnavailableResult } from "./availability.js";
import {
  isAbsentReviewResult,
  isReviewCollectionStatus,
  isReviewRecord,
  isReviewResultLimitations,
  isReviewResultScope,
  matchesReviewScope,
} from "./validation.js";

export type AuditTriggerUnavailableReason = import("zod").infer<typeof import("../schema/review-issue.js").AuditTriggerUnavailableReasonSchema>;

export const DEFAULT_AUDIT_FINDING_LIMIT = 50;
export const MAX_AUDIT_FINDING_LIMIT = 100;
export const MAX_AUDIT_RESULT_LIMITATIONS = 16;

export type GetAuditRunParams = import("zod").infer<typeof import("../schema/review-issue.js").GetAuditRunParamsSchema>;

export type RunComponentAuditParams = import("zod").infer<typeof import("../schema/review-issue.js").RunComponentAuditParamsSchema>;

interface AuditTriggerIdentity extends EvidenceScope {
  componentId: string;
  requestId: string;
  maxFindings: number;
}

export type RunComponentAuditSuccess = import("zod").infer<typeof import("../schema/review-issue.js").RunComponentAuditSuccessSchema>;

export type RunComponentAuditResult = import("zod").infer<typeof import("../schema/review-issue.js").RunComponentAuditResultSchema>;

const AUDIT_TRIGGER_IDENTITY_KEYS = [
  "status",
  "projectId",
  "sessionId",
  "componentId",
  "requestId",
  "maxFindings",
] as const;

export type AuditRunListResult = import("zod").infer<typeof import("../schema/review-issue.js").AuditRunListResultSchema>;

export type GetAuditRunResult = import("zod").infer<typeof import("../schema/review-issue.js").GetAuditRunResultSchema>;

export function checkGetAuditRunParamsConstraints(value: unknown): value is GetAuditRunParams {
  try {
    return (
      isReviewRecord(value) &&
      hasOnlyKeys(value, ["runId", "limit"]) &&
      isCanonicalBoundedString(value.runId, MAX_IDENTIFIER_LENGTH) &&
      hasOptionalLimit(value, "limit", MAX_AUDIT_FINDING_LIMIT)
    );
  } catch {
    return false;
  }
}

export function checkRunComponentAuditParamsConstraints(value: unknown): value is RunComponentAuditParams {
  try {
    return (
      isReviewRecord(value) &&
      hasOnlyKeys(value, ["componentId", "requestId", "explicit", "maxFindings"]) &&
      isCanonicalBoundedString(value.componentId, MAX_IDENTIFIER_LENGTH) &&
      isRuntimeComponentId(value.componentId) &&
      isCanonicalBoundedString(value.requestId, MAX_IDENTIFIER_LENGTH) &&
      value.explicit === true &&
      hasOptionalLimit(value, "maxFindings", MAX_AUDIT_FINDING_LIMIT)
    );
  } catch {
    return false;
  }
}

/** Correlates the wire result; Client/Core own replay, retention and freshness facts. */
export function isRunComponentAuditResult(
  value: unknown,
  params: RunComponentAuditParams,
  scope: EvidenceScope,
): value is RunComponentAuditResult {
  try {
    if (
      !checkRunComponentAuditParamsConstraints(params) ||
      !isReviewResultScope(scope) ||
      !isReviewRecord(value) ||
      value.componentId !== params.componentId ||
      value.requestId !== params.requestId
    )
      return false;
    const maxFindings = params.maxFindings ?? DEFAULT_AUDIT_FINDING_LIMIT;
    if (value.maxFindings !== maxFindings || !matchesReviewScope(value, scope)) return false;
    if (value.status === "conflict" || value.status === "not-found")
      return hasOnlyKeys(value, AUDIT_TRIGGER_IDENTITY_KEYS);
    if (value.status === "expired")
      return (
        hasOnlyKeys(value, [...AUDIT_TRIGGER_IDENTITY_KEYS, "reason"]) &&
        (value.reason === "ttl" ||
          value.reason === "evicted" ||
          value.reason === "session-replaced")
      );
    if (value.status === "unavailable")
      return (
        (value.reason === "capacity" &&
          hasOnlyKeys(value, [...AUDIT_TRIGGER_IDENTITY_KEYS, "reason"])) ||
        isAbsentReviewResult(value, scope, ["componentId", "requestId", "maxFindings"], false)
      );
    const limitations = value.limitations;
    return (
      (value.status === "completed" || value.status === "existing") &&
      hasOnlyKeys(value, [...AUDIT_TRIGGER_IDENTITY_KEYS, "run", "truncated", "limitations"]) &&
      isAuditRun(value.run) &&
      isCanonicalBoundedString(value.run.id, MAX_IDENTIFIER_LENGTH) &&
      value.run.status === "completed" &&
      matchesReviewScope(value.run.scope, scope) &&
      value.run.findingCount <= maxFindings &&
      value.truncated === value.run.truncated &&
      isReviewResultLimitations(limitations, MAX_AUDIT_RESULT_LIMITATIONS) &&
      value.run.limitations.every((limitation) => limitations.includes(limitation)) &&
      (!value.truncated || limitations.length > 0)
    );
  } catch {
    return false;
  }
}

export function isGetAuditRunResult(
  value: unknown,
  params: GetAuditRunParams,
  scope: EvidenceScope,
): value is GetAuditRunResult {
  try {
    if (!checkGetAuditRunParamsConstraints(params) || !isReviewResultScope(scope) || !isReviewRecord(value))
      return false;
    const limit = params.limit ?? DEFAULT_AUDIT_FINDING_LIMIT;
    if (value.limit !== limit) return false;
    if (value.status === "not-found" || value.status === "unavailable")
      return (
        value.runId === params.runId && isAbsentReviewResult(value, scope, ["runId", "limit"], true)
      );
    if (
      !hasOnlyKeys(value, [
        "status",
        "projectId",
        "sessionId",
        "run",
        "findings",
        "limit",
        "truncated",
        "limitations",
      ]) ||
      !matchesReviewScope(value, scope) ||
      !isAuditRun(value.run) ||
      value.run.id !== params.runId ||
      value.run.status === "failed" ||
      !matchesReviewScope(value.run.scope, scope) ||
      !Array.isArray(value.findings) ||
      value.findings.length !== Math.min(limit, value.run.findingCount) ||
      !isReviewResultLimitations(value.limitations, MAX_AUDIT_RESULT_LIMITATIONS)
    )
      return false;
    const ids = new Set<string>();
    for (const finding of value.findings) {
      if (
        !isAuditFinding(finding) ||
        !matchesReviewScope(finding.scope, scope) ||
        !isCanonicalBoundedString(finding.id, MAX_IDENTIFIER_LENGTH) ||
        finding.runId !== params.runId ||
        ids.has(finding.id)
      )
        return false;
      ids.add(finding.id);
    }
    const limitations = value.limitations;
    const truncated = value.run.truncated || value.run.findingCount > value.findings.length;
    return (
      value.truncated === truncated &&
      value.run.limitations.every((limitation) => limitations.includes(limitation)) &&
      isReviewCollectionStatus(value.status, value.findings.length, truncated, limitations)
    );
  } catch {
    return false;
  }
}

export type { AuditFinding, AuditRun, AuditTarget } from "../../values/index.js";
export { isAuditFinding, isAuditRun, isAuditTarget } from "../../values/index.js";

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isRunComponentAuditParams(value: unknown): value is RunComponentAuditParams {
  try {return checkRunComponentAuditParamsConstraints(value) && RunComponentAuditParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetAuditRunParams(value: unknown): value is GetAuditRunParams {
  try {return checkGetAuditRunParamsConstraints(value) && GetAuditRunParamsSchema.safeParse(value).success;} catch {return false;}
}
