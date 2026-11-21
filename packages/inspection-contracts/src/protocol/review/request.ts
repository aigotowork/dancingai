import { isCanonicalBoundedString, MAX_IDENTIFIER_LENGTH } from "../internal/validation.js";
import { RPC_ERROR_CODES, RPC_METHODS } from "../transport/catalog.js";
import { isRpcRequest, type RpcRequest } from "../transport/envelope.js";
import { invalidParamsResult, type RpcError } from "../transport/errors.js";
import { type DetectReviewAnomaliesParams, isDetectReviewAnomaliesParams } from "./anomaly.js";
import {
  DEFAULT_AUDIT_FINDING_LIMIT,
  type GetAuditRunParams,
  isGetAuditRunParams,
  isRunComponentAuditParams,
  type RunComponentAuditParams,
} from "./audit.js";
import { type GetReviewContextParams, isGetReviewContextParams } from "./context.js";
import { isPromoteIssueParams, type PromoteIssueParams } from "./promotion.js";
import { isRunPageAuditParams, type RunPageAuditParams } from "./page-audit.js";

export type ReviewMethod =
  | "get_review_context"
  | "run_component_audit"
  | "run_page_audit"
  | "get_audit_run"
  | "detect_review_anomalies"
  | "promote_issue";

export type ReviewRequestValidation =
  | { ok: true; method: "run_page_audit"; params: RunPageAuditParams & { maxFindings: number } }
  | { ok: true; method: "get_review_context"; params: GetReviewContextParams }
  | {
      ok: true;
      method: "run_component_audit";
      params: RunComponentAuditParams & { maxFindings: number };
    }
  | { ok: true; method: "get_audit_run"; params: GetAuditRunParams & { limit: number } }
  | {
      ok: true;
      method: "detect_review_anomalies";
      params: DetectReviewAnomaliesParams & { limit: number };
    }
  | { ok: true; method: "promote_issue"; params: PromoteIssueParams }
  | { ok: false; error: RpcError };

export function isReviewMethod(value: unknown): value is ReviewMethod {
  return (
    value === RPC_METHODS.getReviewContext ||
    value === RPC_METHODS.runComponentAudit ||
    value === RPC_METHODS.runPageAudit ||
    value === RPC_METHODS.getAuditRun ||
    value === RPC_METHODS.detectReviewAnomalies ||
    value === RPC_METHODS.promoteIssue
  );
}

export function validateReviewRequest(request: RpcRequest): ReviewRequestValidation {
  try {
    if (!isRpcRequest(request)) return invalidParamsResult("Request is not valid");
    if (!isReviewMethod(request.method)) {
      return {
        ok: false,
        error: {
          code: RPC_ERROR_CODES.methodNotFound,
          message: "Method is not a Review request",
        },
      };
    }
    if (!isCanonicalBoundedString(request.sessionId, MAX_IDENTIFIER_LENGTH))
      return invalidParamsResult("Review RPC requires a canonical sessionId");
    const input: unknown = request.params;
    switch (request.method) {
      case RPC_METHODS.runPageAudit:
        if (isRunPageAuditParams(input)) return { ok: true, method: request.method, params: { ...input, maxFindings: input.maxFindings ?? DEFAULT_AUDIT_FINDING_LIMIT } };
        break;
      case RPC_METHODS.getReviewContext:
        if (isGetReviewContextParams(input))
          return { ok: true, method: request.method, params: input };
        break;
      case RPC_METHODS.getAuditRun:
        if (isGetAuditRunParams(input)) {
          return {
            ok: true,
            method: request.method,
            params: { ...input, limit: input.limit ?? DEFAULT_AUDIT_FINDING_LIMIT },
          };
        }
        break;
      case RPC_METHODS.runComponentAudit:
        if (isRunComponentAuditParams(input)) {
          return {
            ok: true,
            method: request.method,
            params: {
              ...input,
              maxFindings: input.maxFindings ?? DEFAULT_AUDIT_FINDING_LIMIT,
            },
          };
        }
        break;
      case RPC_METHODS.detectReviewAnomalies:
        if (isDetectReviewAnomaliesParams(input)) {
          return {
            ok: true,
            method: request.method,
            params: { ...input, limit: input.limit ?? DEFAULT_AUDIT_FINDING_LIMIT },
          };
        }
        break;
      case RPC_METHODS.promoteIssue:
        if (isPromoteIssueParams(input)) return { ok: true, method: request.method, params: input };
    }
    return invalidParamsResult("Invalid Review params");
  } catch {
    return invalidParamsResult("Invalid Review request");
  }
}
