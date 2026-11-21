import {
  type EvidenceScope,
  isDetectReviewAnomaliesParams,
  isDetectReviewAnomaliesResult,
  isGetAuditRunParams,
  isGetAuditRunResult,
  isGetReviewContextParams,
  isGetReviewContextResult,
  isPromoteIssueParams,
  isPromoteIssueResult,
  isReviewMethod,
  isServerListSessionsResult,
  PROTOCOL_VERSION,
  type RpcMethodParams,
  type RpcMethodResult,
  type RpcRequest,
  validateReviewRequest,
} from "@dancingai/inspection-contracts/protocol";

const version: 6 = PROTOCOL_VERSION;
void version;

export function consumePublishedReviewScope(value: unknown, response: unknown, issueId: string) {
  if (!isServerListSessionsResult(value)) return false;
  const session = value.sessions[0];
  if (session === undefined) return false;
  const scope: EvidenceScope = { projectId: session.projectId, sessionId: session.id };
  return isGetReviewContextResult(response, { issueId }, scope);
}

/** Exercise built package values and aggregate types without source path aliases. */
export function consumeReviewContracts(value: unknown, request: RpcRequest, scope: EvidenceScope) {
  if (!isReviewMethod(request.method)) return false;
  const parsed = validateReviewRequest(request);
  if (!parsed.ok) return false;
  switch (parsed.method) {
    case "get_review_context": {
      const params: RpcMethodParams<typeof parsed.method> = parsed.params;
      if (!isGetReviewContextParams(params) || !isGetReviewContextResult(value, params, scope))
        return false;
      const result: RpcMethodResult<typeof parsed.method> = value;
      return result.status;
    }
    case "get_audit_run": {
      const params: RpcMethodParams<typeof parsed.method> = parsed.params;
      if (!isGetAuditRunParams(params) || !isGetAuditRunResult(value, params, scope)) return false;
      const result: RpcMethodResult<typeof parsed.method> = value;
      return result.status;
    }
    case "detect_review_anomalies": {
      const params: RpcMethodParams<typeof parsed.method> = parsed.params;
      if (
        !isDetectReviewAnomaliesParams(params) ||
        !isDetectReviewAnomaliesResult(value, params, scope)
      )
        return false;
      const result: RpcMethodResult<typeof parsed.method> = value;
      return result.status;
    }
    case "promote_issue": {
      const params: RpcMethodParams<typeof parsed.method> = parsed.params;
      if (!isPromoteIssueParams(params) || !isPromoteIssueResult(value, params, scope))
        return false;
      const result: RpcMethodResult<typeof parsed.method> = value;
      return result.status;
    }
  }
}
