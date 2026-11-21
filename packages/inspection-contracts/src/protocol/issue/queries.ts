import {checkIssueSeverityConstraints} from "./correlation.js";
import {GetIssuesParamsSchema, GetIssueTraceParamsSchema, GetRecentTimelineParamsSchema} from "../schema/review-issue.js";
import type { EvidenceLimitation, EvidenceScope } from "../evidence.js";
import { isEvidenceLimitationCollection } from "../evidence.js";
import {
  hasOnlyDataProperties,
  hasOnlyKeys,
  hasOptionalLimit,
  isCanonicalBoundedString,
  isNonNegativeFiniteNumber,
  isPlainRecord,
  isRuntimeComponentId,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import { isJsonValue } from "../transport/json.js";
import {
  type IssueIdentifiedUnavailableResult,
  type IssueServiceUnavailableResult,
  isIssueServiceUnavailableResult,
  isIssueSeverity,
  isIssueSummaryCollection,
  isIssueTrace,
  MAX_ISSUE_TRACE_LIMIT,
  matchesScopeFields,
} from "./correlation.js";
import { MAX_ISSUE_LIMITATIONS } from "./evidence.js";
import type { IssueSeverity, IssueStatus, IssueSummary, IssueTrace } from "./model.js";
import {
  isTimelineEventCollection,
  isTimelineEventTypeCollection,
  MAX_TIMELINE_QUERY_LIMIT,
  type TimelineEvent,
  type TimelineEventType,
} from "./timeline.js";

export type GetIssuesParams = import("zod").infer<typeof import("../schema/review-issue.js").GetIssuesParamsSchema>;

export type IssueListResult = import("zod").infer<typeof import("../schema/review-issue.js").IssueListResultSchema>;

export type GetIssuesResult = import("zod").infer<typeof import("../schema/review-issue.js").GetIssuesResultSchema>;

export type GetIssueTraceParams = import("zod").infer<typeof import("../schema/review-issue.js").GetIssueTraceParamsSchema>;

export type GetIssueTraceResult = import("zod").infer<typeof import("../schema/review-issue.js").GetIssueTraceResultSchema>;

export type GetRecentTimelineParams = import("zod").infer<typeof import("../schema/review-issue.js").GetRecentTimelineParamsSchema>;

export type RecentTimelineResult = import("zod").infer<typeof import("../schema/review-issue.js").RecentTimelineResultSchema>;

export type GetRecentTimelineResult = import("zod").infer<typeof import("../schema/review-issue.js").GetRecentTimelineResultSchema>;

export const DEFAULT_ISSUE_QUERY_LIMIT = 50;
export const MAX_ISSUE_QUERY_LIMIT = 100;
export const DEFAULT_ISSUE_TRACE_LIMIT = 100;
export const DEFAULT_TIMELINE_QUERY_LIMIT = 50;

export function checkGetIssuesParamsConstraints(value: unknown): value is GetIssuesParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["componentId", "status", "severity", "cursor", "limit"]) &&
      (!Object.hasOwn(value, "componentId") || isRuntimeComponentId(value.componentId)) &&
      (!Object.hasOwn(value, "status") || value.status === "open" || value.status === "resolved") &&
      (!Object.hasOwn(value, "severity") || checkIssueSeverityConstraints(value.severity)) &&
      (!Object.hasOwn(value, "cursor") ||
        isCanonicalBoundedString(value.cursor, MAX_IDENTIFIER_LENGTH)) &&
      hasOptionalLimit(value, "limit", MAX_ISSUE_QUERY_LIMIT)
    );
  } catch {
    return false;
  }
}

export function isGetIssuesResult(
  value: unknown,
  params: GetIssuesParams,
  sessionId: string,
): value is GetIssuesResult {
  try {
    if (
      !checkGetIssuesParamsConstraints(params) ||
      !isCanonicalBoundedString(sessionId, MAX_IDENTIFIER_LENGTH) ||
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value)
    ) {
      return false;
    }
    if (value.status === "unavailable") return isIssueServiceUnavailableResult(value, sessionId);
    if (
      !hasOnlyKeys(value, [
        "status",
        "projectId",
        "sessionId",
        "limit",
        "issues",
        "nextCursor",
        "truncated",
      ]) ||
      !matchesScopeFields(value, undefined, sessionId) ||
      (value.status !== "empty" && value.status !== "found" && value.status !== "truncated") ||
      value.limit !== effectiveIssueLimit(params) ||
      typeof value.truncated !== "boolean" ||
      !isIssueSummaryCollection(
        value.issues,
        { projectId: value.projectId, sessionId },
        value.limit,
        params,
      )
    ) {
      return false;
    }
    if (value.status === "empty") {
      return value.issues.length === 0 && !value.truncated && !Object.hasOwn(value, "nextCursor");
    }
    if (value.status === "truncated") {
      return (
        value.issues.length === value.limit &&
        value.truncated &&
        isCanonicalBoundedString(value.nextCursor, MAX_IDENTIFIER_LENGTH)
      );
    }
    return value.issues.length > 0 && !value.truncated && !Object.hasOwn(value, "nextCursor");
  } catch {
    return false;
  }
}

export function checkGetIssueTraceParamsConstraints(value: unknown): value is GetIssueTraceParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["issueId", "limit"]) &&
      isCanonicalBoundedString(value.issueId, MAX_IDENTIFIER_LENGTH) &&
      hasOptionalLimit(value, "limit", MAX_ISSUE_TRACE_LIMIT)
    );
  } catch {
    return false;
  }
}

export function isGetIssueTraceResult(
  value: unknown,
  params: GetIssueTraceParams,
  sessionId: string,
): value is GetIssueTraceResult {
  try {
    if (
      !checkGetIssueTraceParamsConstraints(params) ||
      !isCanonicalBoundedString(sessionId, MAX_IDENTIFIER_LENGTH) ||
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value)
    ) {
      return false;
    }
    if (value.status === "found") {
      return (
        hasOnlyKeys(value, ["status", "trace"]) &&
        isIssueTrace(value.trace, undefined, effectiveIssueTraceLimit(params)) &&
        value.trace.issue.scope.sessionId === sessionId &&
        value.trace.issue.id === params.issueId
      );
    }
    if (value.status === "unavailable") {
      return isIssueServiceUnavailableResult(value, sessionId, params.issueId);
    }
    return (
      value.status === "not-found" &&
      hasOnlyKeys(value, ["status", "issueId", "projectId", "sessionId"]) &&
      value.issueId === params.issueId &&
      matchesScopeFields(value, undefined, sessionId)
    );
  } catch {
    return false;
  }
}

export function checkGetRecentTimelineParamsConstraints(value: unknown): value is GetRecentTimelineParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["componentId", "types", "before", "limit"]) &&
      (!Object.hasOwn(value, "componentId") || isRuntimeComponentId(value.componentId)) &&
      (!Object.hasOwn(value, "types") || isTimelineEventTypeCollection(value.types)) &&
      (!Object.hasOwn(value, "before") || isNonNegativeFiniteNumber(value.before)) &&
      hasOptionalLimit(value, "limit", MAX_TIMELINE_QUERY_LIMIT)
    );
  } catch {
    return false;
  }
}

export function isGetRecentTimelineResult(
  value: unknown,
  params: GetRecentTimelineParams,
  sessionId: string,
): value is GetRecentTimelineResult {
  try {
    if (
      !checkGetRecentTimelineParamsConstraints(params) ||
      !isCanonicalBoundedString(sessionId, MAX_IDENTIFIER_LENGTH) ||
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value)
    ) {
      return false;
    }
    if (value.status === "unavailable") return isIssueServiceUnavailableResult(value, sessionId);
    if (
      !hasOnlyKeys(value, [
        "status",
        "projectId",
        "sessionId",
        "limit",
        "events",
        "partial",
        "truncated",
        "limitations",
      ]) ||
      !matchesScopeFields(value, undefined, sessionId) ||
      (value.status !== "empty" && value.status !== "found" && value.status !== "truncated") ||
      value.limit !== effectiveTimelineLimit(params) ||
      typeof value.partial !== "boolean" ||
      typeof value.truncated !== "boolean" ||
      (value.truncated && !value.partial) ||
      !isEvidenceLimitationCollection(value.limitations, MAX_ISSUE_LIMITATIONS) ||
      ((value.partial || value.truncated) && value.limitations.length === 0) ||
      !isTimelineEventCollection(
        value.events,
        { projectId: value.projectId, sessionId },
        value.limit,
        "descending",
        params,
      )
    ) {
      return false;
    }
    if (value.status === "empty") return value.events.length === 0 && !value.truncated;
    if (value.status === "truncated") return value.events.length === value.limit && value.truncated;
    return value.events.length > 0 && !value.truncated;
  } catch {
    return false;
  }
}

export function normalizeGetIssuesParams(params: GetIssuesParams): GetIssuesParams {
  return { ...params, limit: effectiveIssueLimit(params) };
}

export function normalizeIssueTraceParams(params: GetIssueTraceParams): GetIssueTraceParams {
  return { ...params, limit: effectiveIssueTraceLimit(params) };
}

export function normalizeTimelineParams(params: GetRecentTimelineParams): GetRecentTimelineParams {
  return { ...params, limit: effectiveTimelineLimit(params) };
}

function effectiveIssueLimit(params: GetIssuesParams): number {
  return params.limit ?? DEFAULT_ISSUE_QUERY_LIMIT;
}

function effectiveIssueTraceLimit(params: GetIssueTraceParams): number {
  return params.limit ?? DEFAULT_ISSUE_TRACE_LIMIT;
}

function effectiveTimelineLimit(params: GetRecentTimelineParams): number {
  return params.limit ?? DEFAULT_TIMELINE_QUERY_LIMIT;
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetIssuesParams(value: unknown): value is GetIssuesParams {
  try {return checkGetIssuesParamsConstraints(value) && GetIssuesParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetIssueTraceParams(value: unknown): value is GetIssueTraceParams {
  try {return checkGetIssueTraceParamsConstraints(value) && GetIssueTraceParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetRecentTimelineParams(value: unknown): value is GetRecentTimelineParams {
  try {return checkGetRecentTimelineParamsConstraints(value) && GetRecentTimelineParamsSchema.safeParse(value).success;} catch {return false;}
}
