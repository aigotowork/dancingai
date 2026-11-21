import { isCanonicalBoundedString, MAX_IDENTIFIER_LENGTH } from "../internal/validation.js";
import { RPC_ERROR_CODES, RPC_METHODS } from "../transport/catalog.js";
import { isRpcRequest, type RpcRequest } from "../transport/envelope.js";
import { invalidParamsResult, type RpcError } from "../transport/errors.js";
import {
  type CreateReviewIssueParams,
  isCreateReviewIssueParams,
  isResolveIssueParams,
  type ResolveIssueParams,
} from "./commands.js";
import {
  type GetIssuesParams,
  type GetIssueTraceParams,
  type GetRecentTimelineParams,
  isGetIssuesParams,
  isGetIssueTraceParams,
  isGetRecentTimelineParams,
  normalizeGetIssuesParams,
  normalizeIssueTraceParams,
  normalizeTimelineParams,
} from "./queries.js";

export type IssueMethod =
  | "create_review_issue"
  | "get_issues"
  | "get_issue_trace"
  | "resolve_issue"
  | "get_recent_timeline";

export type ValidatedIssueRequest =
  | { ok: true; method: "create_review_issue"; params: CreateReviewIssueParams }
  | { ok: true; method: "get_issues"; params: GetIssuesParams }
  | { ok: true; method: "get_issue_trace"; params: GetIssueTraceParams }
  | { ok: true; method: "resolve_issue"; params: ResolveIssueParams }
  | { ok: true; method: "get_recent_timeline"; params: GetRecentTimelineParams };

const ISSUE_METHOD_SET: ReadonlySet<string> = new Set([
  RPC_METHODS.createReviewIssue,
  RPC_METHODS.getIssues,
  RPC_METHODS.getIssueTrace,
  RPC_METHODS.resolveIssue,
  RPC_METHODS.getRecentTimeline,
]);

export function isIssueMethod(value: unknown): value is IssueMethod {
  return typeof value === "string" && ISSUE_METHOD_SET.has(value);
}

export function validateIssueRequest(
  request: RpcRequest,
): ValidatedIssueRequest | { ok: false; error: RpcError } {
  try {
    if (!isRpcRequest(request)) return invalidParamsResult("Request is not valid");
    if (!isIssueMethod(request.method)) {
      return {
        ok: false,
        error: { code: RPC_ERROR_CODES.methodNotFound, message: "Method is not an Issue RPC" },
      };
    }
    if (!isCanonicalBoundedString(request.sessionId, MAX_IDENTIFIER_LENGTH)) {
      return invalidParamsResult("Issue RPC requires a canonical sessionId");
    }
    const input = Object.hasOwn(request, "params") ? request.params : undefined;
    switch (request.method) {
      case RPC_METHODS.createReviewIssue:
        if (!isCreateReviewIssueParams(input)) {
          return invalidParamsResult("Invalid review Issue params");
        }
        return { ok: true, method: request.method, params: input };
      case RPC_METHODS.getIssues:
        if (!isGetIssuesParams(input)) return invalidParamsResult("Invalid Issue list params");
        return { ok: true, method: request.method, params: normalizeGetIssuesParams(input) };
      case RPC_METHODS.getIssueTrace:
        if (!isGetIssueTraceParams(input)) return invalidParamsResult("Invalid Issue trace params");
        return { ok: true, method: request.method, params: normalizeIssueTraceParams(input) };
      case RPC_METHODS.resolveIssue:
        if (!isResolveIssueParams(input)) {
          return invalidParamsResult("Invalid Issue resolution params");
        }
        return { ok: true, method: request.method, params: input };
      case RPC_METHODS.getRecentTimeline:
        if (!isGetRecentTimelineParams(input)) {
          return invalidParamsResult("Invalid recent timeline params");
        }
        return { ok: true, method: request.method, params: normalizeTimelineParams(input) };
    }
  } catch {
    return invalidParamsResult("Invalid Issue RPC request");
  }
}
