import {GetPersistentIssueScopesParamsSchema, PersistentIssueScopeSelectorSchema, GetPersistentIssuesParamsSchema, GetPersistentIssueTraceParamsSchema} from "../schema/review-issue.js";
import { type EvidenceScope, isEvidenceScope } from "../evidence.js";
import {
  hasOnlyArrayDataProperties,
  hasOnlyDataProperties,
  hasOnlyKeys,
  hasOptionalLimit,
  isCanonicalBoundedString,
  isNonNegativeFiniteNumber,
  isPlainRecord,
  isPositiveSafeInteger,
  isRuntimeComponentId,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import { RPC_ERROR_CODES, RPC_METHODS } from "../transport/catalog.js";
import { isRpcRequest, type RpcRequest } from "../transport/envelope.js";
import { invalidParamsResult, type RpcError } from "../transport/errors.js";
import { isJsonValue } from "../transport/json.js";
import { isIssueSummary, isIssueTrace, MAX_ISSUE_TRACE_LIMIT } from "./correlation.js";
import type { IssueSeverity, IssueStatus, IssueSummary, IssueTrace } from "./model.js";
import {
  DEFAULT_ISSUE_QUERY_LIMIT,
  DEFAULT_ISSUE_TRACE_LIMIT,
  MAX_ISSUE_QUERY_LIMIT,
} from "./queries.js";

export type PersistentIssueScopeSelector = import("zod").infer<typeof import("../schema/review-issue.js").PersistentIssueScopeSelectorSchema>;

export type PersistentIssueScopeDescriptor = import("zod").infer<typeof import("../schema/review-issue.js").PersistentIssueScopeDescriptorSchema>;

export type GetPersistentIssueScopesParams = import("zod").infer<typeof import("../schema/review-issue.js").GetPersistentIssueScopesParamsSchema>;

export type PersistentIssueScopeListResult = import("zod").infer<typeof import("../schema/review-issue.js").PersistentIssueScopeListResultSchema>;

export type GetPersistentIssuesParams = import("zod").infer<typeof import("../schema/review-issue.js").GetPersistentIssuesParamsSchema>;

export type PersistentIssueListResult = import("zod").infer<typeof import("../schema/review-issue.js").PersistentIssueListResultSchema>;

export type GetPersistentIssueTraceParams = import("zod").infer<typeof import("../schema/review-issue.js").GetPersistentIssueTraceParamsSchema>;

export type PersistentIssueTraceFoundResult = import("zod").infer<typeof import("../schema/review-issue.js").PersistentIssueTraceFoundResultSchema>;

export type PersistentIssueRecoveryUnavailableCode = import("zod").infer<typeof import("../schema/review-issue.js").PersistentIssueRecoveryUnavailableCodeSchema>;

export type PersistentIssueRecoveryUnavailableResult = import("zod").infer<typeof import("../schema/review-issue.js").PersistentIssueRecoveryUnavailableResultSchema>;

export type PersistentIssueSelectedRecoveryUnavailableResult = import("zod").infer<typeof import("../schema/review-issue.js").PersistentIssueSelectedRecoveryUnavailableResultSchema>;

export type PersistentIssueScopeNotFoundResult = import("zod").infer<typeof import("../schema/review-issue.js").PersistentIssueScopeNotFoundResultSchema>;

export type PersistentIssueTraceNotFoundResult = import("zod").infer<typeof import("../schema/review-issue.js").PersistentIssueTraceNotFoundResultSchema>;

export type GetPersistentIssueScopesResult = import("zod").infer<typeof import("../schema/review-issue.js").GetPersistentIssueScopesResultSchema>;
export type GetPersistentIssuesResult = import("zod").infer<typeof import("../schema/review-issue.js").GetPersistentIssuesResultSchema>;
export type GetPersistentIssueTraceResult = import("zod").infer<typeof import("../schema/review-issue.js").GetPersistentIssueTraceResultSchema>;

export type PersistentIssueMethod =
  | "get_persistent_issue_scopes"
  | "get_persistent_issues"
  | "get_persistent_issue_trace";

export const DEFAULT_PERSISTENT_ISSUE_SCOPE_LIMIT = 25;
export const MAX_PERSISTENT_ISSUE_SCOPE_LIMIT = 100;
export const MAX_PERSISTENT_ISSUE_RECOVERY_MESSAGE_LENGTH = 2_048;

const PERSISTENT_ISSUE_METHOD_SET: ReadonlySet<string> = new Set([
  RPC_METHODS.getPersistentIssueScopes,
  RPC_METHODS.getPersistentIssues,
  RPC_METHODS.getPersistentIssueTrace,
]);
const PERSISTENT_ISSUE_UNAVAILABLE_CODE_SET: ReadonlySet<string> = new Set([
  "persistent-storage-disabled",
  "persistent-recovery-unavailable",
]);
const ISSUE_SEVERITY_SET: ReadonlySet<string> = new Set(["bug", "suggestion", "question"]);

// This family is Server-handled: the envelope session authorizes a project, while the
// selector names a disconnected retained session without reviving it as a credential.

export function isPersistentIssueMethod(value: unknown): value is PersistentIssueMethod {
  return typeof value === "string" && PERSISTENT_ISSUE_METHOD_SET.has(value);
}

export function checkPersistentIssueScopeSelectorConstraints(
  value: unknown,
): value is PersistentIssueScopeSelector {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["retainedSessionId"]) &&
      isCanonicalBoundedString(value.retainedSessionId, MAX_IDENTIFIER_LENGTH)
    );
  } catch {
    return false;
  }
}

export function isPersistentIssueScopeDescriptor(
  value: unknown,
  authorization?: EvidenceScope,
): value is PersistentIssueScopeDescriptor {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["selector", "scope", "issueCount", "oldestIssueAt", "newestIssueAt"]) &&
      checkPersistentIssueScopeSelectorConstraints(value.selector) &&
      isEvidenceScope(value.scope) &&
      value.selector.retainedSessionId === value.scope.sessionId &&
      (authorization === undefined ||
        (value.scope.projectId === authorization.projectId &&
          value.scope.sessionId !== authorization.sessionId)) &&
      isPositiveSafeInteger(value.issueCount) &&
      isNonNegativeFiniteNumber(value.oldestIssueAt) &&
      isNonNegativeFiniteNumber(value.newestIssueAt) &&
      value.oldestIssueAt <= value.newestIssueAt
    );
  } catch {
    return false;
  }
}

export function checkGetPersistentIssueScopesParamsConstraints(
  value: unknown,
): value is GetPersistentIssueScopesParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["cursor", "limit"]) &&
      (!Object.hasOwn(value, "cursor") ||
        isCanonicalBoundedString(value.cursor, MAX_IDENTIFIER_LENGTH)) &&
      hasOptionalLimit(value, "limit", MAX_PERSISTENT_ISSUE_SCOPE_LIMIT)
    );
  } catch {
    return false;
  }
}

export function checkGetPersistentIssuesParamsConstraints(value: unknown): value is GetPersistentIssuesParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["selector", "componentId", "status", "severity", "cursor", "limit"]) &&
      checkPersistentIssueScopeSelectorConstraints(value.selector) &&
      (!Object.hasOwn(value, "componentId") || isRuntimeComponentId(value.componentId)) &&
      (!Object.hasOwn(value, "status") || value.status === "open" || value.status === "resolved") &&
      (!Object.hasOwn(value, "severity") ||
        (typeof value.severity === "string" && ISSUE_SEVERITY_SET.has(value.severity))) &&
      (!Object.hasOwn(value, "cursor") ||
        isCanonicalBoundedString(value.cursor, MAX_IDENTIFIER_LENGTH)) &&
      hasOptionalLimit(value, "limit", MAX_ISSUE_QUERY_LIMIT)
    );
  } catch {
    return false;
  }
}

export function checkGetPersistentIssueTraceParamsConstraints(
  value: unknown,
): value is GetPersistentIssueTraceParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["selector", "issueId", "limit"]) &&
      checkPersistentIssueScopeSelectorConstraints(value.selector) &&
      isCanonicalBoundedString(value.issueId, MAX_IDENTIFIER_LENGTH) &&
      hasOptionalLimit(value, "limit", MAX_ISSUE_TRACE_LIMIT)
    );
  } catch {
    return false;
  }
}

export function isGetPersistentIssueScopesResult(
  value: unknown,
  params: GetPersistentIssueScopesParams,
  authorizationSessionId: string,
): value is GetPersistentIssueScopesResult {
  try {
    if (!checkGetPersistentIssueScopesParamsConstraints(params) || !isResultRecord(value)) return false;
    if (value.status === "unavailable") {
      return isPersistentIssueRecoveryUnavailableResult(value, authorizationSessionId);
    }
    if (
      !hasOnlyKeys(value, [
        "status",
        "authorization",
        "limit",
        "scopes",
        "nextCursor",
        "truncated",
      ]) ||
      !isAuthorization(value.authorization, authorizationSessionId) ||
      (value.status !== "empty" && value.status !== "found" && value.status !== "truncated") ||
      value.limit !== effectivePersistentScopeLimit(params) ||
      typeof value.truncated !== "boolean" ||
      !isPersistentScopeCollection(value.scopes, value.authorization, value.limit)
    ) {
      return false;
    }
    return matchesPageStatus(value as unknown as PersistentIssueScopeListResult);
  } catch {
    return false;
  }
}

export function isGetPersistentIssuesResult(
  value: unknown,
  params: GetPersistentIssuesParams,
  authorizationSessionId: string,
): value is GetPersistentIssuesResult {
  try {
    if (
      !checkGetPersistentIssuesParamsConstraints(params) ||
      params.selector.retainedSessionId === authorizationSessionId ||
      !isResultRecord(value)
    ) {
      return false;
    }
    if (value.status === "unavailable") {
      return isPersistentIssueRecoveryUnavailableResult(
        value,
        authorizationSessionId,
        params.selector,
      );
    }
    if (value.status === "not-found") {
      return isPersistentScopeNotFound(value, params.selector, authorizationSessionId);
    }
    if (
      !hasOnlyKeys(value, [
        "status",
        "authorization",
        "selector",
        "retainedScope",
        "limit",
        "issues",
        "nextCursor",
        "truncated",
      ]) ||
      !isRecoveryContext(
        value.authorization,
        value.selector,
        value.retainedScope,
        params.selector,
        authorizationSessionId,
      ) ||
      (value.status !== "empty" && value.status !== "found" && value.status !== "truncated") ||
      value.limit !== effectivePersistentIssueLimit(params) ||
      typeof value.truncated !== "boolean" ||
      !isPersistentIssueSummaryCollection(
        value.issues,
        value.retainedScope as EvidenceScope,
        value.limit,
        params,
      )
    ) {
      return false;
    }
    return matchesPageStatus(value as unknown as PersistentIssueListResult);
  } catch {
    return false;
  }
}

export function isGetPersistentIssueTraceResult(
  value: unknown,
  params: GetPersistentIssueTraceParams,
  authorizationSessionId: string,
): value is GetPersistentIssueTraceResult {
  try {
    if (
      !checkGetPersistentIssueTraceParamsConstraints(params) ||
      params.selector.retainedSessionId === authorizationSessionId ||
      !isResultRecord(value)
    ) {
      return false;
    }
    if (value.status === "unavailable") {
      return isPersistentIssueRecoveryUnavailableResult(
        value,
        authorizationSessionId,
        params.selector,
      );
    }
    if (value.status === "not-found") {
      return (
        hasOnlyKeys(value, ["status", "reason", "authorization", "selector", "issueId"]) &&
        (value.reason === "retained-scope-not-found" || value.reason === "issue-not-found") &&
        isAuthorization(value.authorization, authorizationSessionId) &&
        sameSelector(value.selector, params.selector) &&
        value.issueId === params.issueId
      );
    }
    return (
      value.status === "found" &&
      hasOnlyKeys(value, ["status", "authorization", "selector", "retainedScope", "trace"]) &&
      isRecoveryContext(
        value.authorization,
        value.selector,
        value.retainedScope,
        params.selector,
        authorizationSessionId,
      ) &&
      isIssueTrace(
        value.trace,
        value.retainedScope as EvidenceScope,
        effectivePersistentTraceLimit(params),
      ) &&
      value.trace.issue.id === params.issueId
    );
  } catch {
    return false;
  }
}

type ValidatedPersistentIssueRequest =
  | { ok: true; method: "get_persistent_issue_scopes"; params: GetPersistentIssueScopesParams }
  | { ok: true; method: "get_persistent_issues"; params: GetPersistentIssuesParams }
  | {
      ok: true;
      method: "get_persistent_issue_trace";
      params: GetPersistentIssueTraceParams;
    };

export function validatePersistentIssueRequest(
  request: RpcRequest,
): ValidatedPersistentIssueRequest | { ok: false; error: RpcError } {
  try {
    if (!isRpcRequest(request)) return invalidParamsResult("Request is not valid");
    if (!isPersistentIssueMethod(request.method)) {
      return {
        ok: false,
        error: {
          code: RPC_ERROR_CODES.methodNotFound,
          message: "Method is not a persistent Issue RPC",
        },
      };
    }
    if (!isCanonicalBoundedString(request.sessionId, MAX_IDENTIFIER_LENGTH)) {
      return invalidParamsResult("Persistent Issue RPC requires a current canonical sessionId");
    }
    const input = Object.hasOwn(request, "params") ? request.params : undefined;
    switch (request.method) {
      case RPC_METHODS.getPersistentIssueScopes:
        if (!isGetPersistentIssueScopesParams(input)) {
          return invalidParamsResult("Invalid persistent Issue scope params");
        }
        {
          const params = input as GetPersistentIssueScopesParams;
          return {
            ok: true,
            method: request.method,
            params: { ...params, limit: effectivePersistentScopeLimit(params) },
          };
        }
      case RPC_METHODS.getPersistentIssues:
        if (!isGetPersistentIssuesParams(input)) {
          return invalidParamsResult("Invalid persistent Issue list params");
        }
        {
          const params = input as GetPersistentIssuesParams;
          if (params.selector.retainedSessionId === request.sessionId) {
            return invalidParamsResult("Persistent Issue selector must not be the live session");
          }
          return {
            ok: true,
            method: request.method,
            params: { ...params, limit: effectivePersistentIssueLimit(params) },
          };
        }
      case RPC_METHODS.getPersistentIssueTrace:
        if (!isGetPersistentIssueTraceParams(input)) {
          return invalidParamsResult("Invalid persistent Issue trace params");
        }
        {
          const params = input as GetPersistentIssueTraceParams;
          if (params.selector.retainedSessionId === request.sessionId) {
            return invalidParamsResult("Persistent Issue selector must not be the live session");
          }
          return {
            ok: true,
            method: request.method,
            params: { ...params, limit: effectivePersistentTraceLimit(params) },
          };
        }
    }
  } catch {
    return invalidParamsResult("Invalid persistent Issue RPC request");
  }
}

function isPersistentIssueRecoveryUnavailableResult(
  value: Record<string, unknown>,
  authorizationSessionId: string,
  selector?: PersistentIssueScopeSelector,
): boolean {
  return (
    hasOnlyKeys(value, [
      "status",
      "code",
      "message",
      "authorization",
      ...(selector === undefined ? [] : ["selector"]),
    ]) &&
    value.status === "unavailable" &&
    typeof value.code === "string" &&
    PERSISTENT_ISSUE_UNAVAILABLE_CODE_SET.has(value.code) &&
    isCanonicalBoundedString(value.message, MAX_PERSISTENT_ISSUE_RECOVERY_MESSAGE_LENGTH) &&
    isAuthorization(value.authorization, authorizationSessionId) &&
    (selector === undefined || sameSelector(value.selector, selector))
  );
}

function isPersistentScopeNotFound(
  value: Record<string, unknown>,
  selector: PersistentIssueScopeSelector,
  authorizationSessionId: string,
): value is Record<string, unknown> & PersistentIssueScopeNotFoundResult {
  return (
    hasOnlyKeys(value, ["status", "reason", "authorization", "selector"]) &&
    value.status === "not-found" &&
    value.reason === "retained-scope-not-found" &&
    isAuthorization(value.authorization, authorizationSessionId) &&
    sameSelector(value.selector, selector)
  );
}

function isRecoveryContext(
  authorization: unknown,
  selector: unknown,
  retainedScope: unknown,
  expectedSelector: PersistentIssueScopeSelector,
  authorizationSessionId: string,
): authorization is EvidenceScope {
  return (
    isAuthorization(authorization, authorizationSessionId) &&
    sameSelector(selector, expectedSelector) &&
    isEvidenceScope(retainedScope, authorization.projectId, expectedSelector.retainedSessionId) &&
    retainedScope.sessionId !== authorization.sessionId
  );
}

function isAuthorization(value: unknown, sessionId: string): value is EvidenceScope {
  return isEvidenceScope(value, undefined, sessionId);
}

function sameSelector(value: unknown, expected: PersistentIssueScopeSelector): boolean {
  return (
    checkPersistentIssueScopeSelectorConstraints(value) && value.retainedSessionId === expected.retainedSessionId
  );
}

function isPersistentScopeCollection(
  value: unknown,
  authorization: EvidenceScope,
  limit: number,
): value is PersistentIssueScopeDescriptor[] {
  if (!Array.isArray(value) || !hasOnlyArrayDataProperties(value) || value.length > limit) {
    return false;
  }
  const sessionIds = new Set<string>();
  for (const descriptor of value) {
    if (!isPersistentIssueScopeDescriptor(descriptor, authorization)) return false;
    if (sessionIds.has(descriptor.scope.sessionId)) return false;
    sessionIds.add(descriptor.scope.sessionId);
  }
  return true;
}

function isPersistentIssueSummaryCollection(
  value: unknown,
  retainedScope: EvidenceScope,
  limit: number,
  params: GetPersistentIssuesParams,
): value is IssueSummary[] {
  if (!Array.isArray(value) || !hasOnlyArrayDataProperties(value) || value.length > limit) {
    return false;
  }
  const ids = new Set<string>();
  for (const issue of value) {
    if (!isIssueSummary(issue, retainedScope) || ids.has(issue.id)) return false;
    if (params.componentId !== undefined && issue.component?.id !== params.componentId)
      return false;
    if (params.status !== undefined && issue.status !== params.status) return false;
    if (params.severity !== undefined && issue.annotation?.severity !== params.severity)
      return false;
    ids.add(issue.id);
  }
  return true;
}

function isResultRecord(value: unknown): value is Record<string, unknown> {
  return isPlainRecord(value) && isJsonValue(value) && hasOnlyDataProperties(value);
}

function matchesPageStatus(value: {
  status: "empty" | "found" | "truncated";
  limit: number;
  truncated: boolean;
  nextCursor?: unknown;
  scopes?: unknown[];
  issues?: unknown[];
}): boolean {
  const records = value.scopes ?? value.issues ?? [];
  if (value.status === "empty") {
    return records.length === 0 && !value.truncated && !Object.hasOwn(value, "nextCursor");
  }
  if (value.status === "truncated") {
    return (
      records.length === value.limit &&
      value.truncated &&
      isCanonicalBoundedString(value.nextCursor, MAX_IDENTIFIER_LENGTH)
    );
  }
  return records.length > 0 && !value.truncated && !Object.hasOwn(value, "nextCursor");
}

function effectivePersistentScopeLimit(params: GetPersistentIssueScopesParams): number {
  return params.limit ?? DEFAULT_PERSISTENT_ISSUE_SCOPE_LIMIT;
}

function effectivePersistentIssueLimit(params: GetPersistentIssuesParams): number {
  return params.limit ?? DEFAULT_ISSUE_QUERY_LIMIT;
}

function effectivePersistentTraceLimit(params: GetPersistentIssueTraceParams): number {
  return params.limit ?? DEFAULT_ISSUE_TRACE_LIMIT;
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetPersistentIssueScopesParams(value: unknown): value is GetPersistentIssueScopesParams {
  try {return checkGetPersistentIssueScopesParamsConstraints(value) && GetPersistentIssueScopesParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isPersistentIssueScopeSelector(value: unknown): value is PersistentIssueScopeSelector {
  try {return checkPersistentIssueScopeSelectorConstraints(value) && PersistentIssueScopeSelectorSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetPersistentIssuesParams(value: unknown): value is GetPersistentIssuesParams {
  try {return checkGetPersistentIssuesParamsConstraints(value) && GetPersistentIssuesParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetPersistentIssueTraceParams(value: unknown): value is GetPersistentIssueTraceParams {
  try {return checkGetPersistentIssueTraceParamsConstraints(value) && GetPersistentIssueTraceParamsSchema.safeParse(value).success;} catch {return false;}
}
