import {
  type EvidenceScope,
  validateReadNetworkEvidenceRequest,
  isReadNetworkEvidenceResult,
  isCaptureReviewPreviewParams,
  isCaptureReviewPreviewResult,
  isCreateReviewIssueCaptureResult,
  isCreateReviewIssueParams,
  isDetectReviewAnomaliesResult,
  isGetAuditRunResult,
  isGetIssueReferenceImageParams,
  isGetIssueReferenceImageResult,
  isGetIssueScreenshotParams,
  isGetIssueScreenshotResult,
  isGetReviewContextResult,
  isGetReviewIssueCapturePlanParams,
  isGetReviewIssueCapturePlanResult,
  isJsonValue,
  isPromoteIssueCaptureResult,
  isPromoteIssueParams,
  isPromoteIssueResult,
  isProveRuntimeDocumentResult,
  isReviewMethod,
  isRunPageAuditResult,
  RPC_METHODS,
  type RpcError,
  type RpcRequest,
  validateProveRuntimeDocumentRequest,
  validateReviewRequest,
} from "@dancingai/inspection-contracts/protocol";

export type RuntimeReviewPreparation =
  | { ok: true; request: RpcRequest }
  | { ok: false; error: RpcError };

/** Applies Protocol-owned review guards before the relay allocates a pending forward. */
export function prepareRuntimeReviewRequest(request: RpcRequest): RuntimeReviewPreparation {
  if (request.method === RPC_METHODS.readNetworkEvidence) {
    const validated = validateReadNetworkEvidenceRequest(request);
    return validated.ok ? { ok: true, request: structuredClone(request) } : validated;
  }
  if (
    request.method === RPC_METHODS.createReviewIssueCapture ||
    request.method === RPC_METHODS.promoteIssueCapture
  ) {
    const valid =
      request.method === RPC_METHODS.createReviewIssueCapture
        ? isCreateReviewIssueParams(request.params)
        : isPromoteIssueParams(request.params);
    return valid
      ? { ok: true, request: structuredClone(request) }
      : { ok: false, error: { code: "INVALID_PARAMS", message: "Invalid Issue capture params" } };
  }
  if (request.method === RPC_METHODS.proveRuntimeDocument) {
    const validated = validateProveRuntimeDocumentRequest(request);
    if (!validated.ok) return validated;
    const params = structuredClone(validated.params);
    if (!isJsonValue(params)) {
      return {
        ok: false,
        error: { code: "INVALID_PARAMS", message: "Document proof params must be JSON-safe" },
      };
    }
    return { ok: true, request: { ...request, params } };
  }
  if (isReviewMethod(request.method)) {
    const validated = validateReviewRequest(request);
    if (!validated.ok) return validated;
    const params = structuredClone(validated.params);
    if (!isJsonValue(params)) {
      return {
        ok: false,
        error: { code: "INVALID_PARAMS", message: "Review params must be JSON-safe" },
      };
    }
    return { ok: true, request: { ...request, params } };
  }
  if (
    (request.method === RPC_METHODS.captureReviewPreview && !isCaptureReviewPreviewParams(request.params)) ||
    (request.method === RPC_METHODS.getReviewIssueCapturePlan &&
      !isGetReviewIssueCapturePlanParams(request.params)) ||
    (request.method === RPC_METHODS.getIssueReferenceImage && !isGetIssueReferenceImageParams(request.params)) ||
    (request.method === RPC_METHODS.getIssueScreenshot &&
      !isGetIssueScreenshotParams(request.params))
  ) {
    return { ok: false, error: { code: "INVALID_PARAMS", message: "Invalid review params" } };
  }
  return { ok: true, request };
}

/** Validates runtime review output using only the relay-supplied live scope. */
export function validateRuntimeReviewResult(
  request: RpcRequest,
  result: unknown,
  scope: EvidenceScope,
): RpcError | undefined {
  if (request.method === RPC_METHODS.readNetworkEvidence) {
    const validated = validateReadNetworkEvidenceRequest(request);
    return validated.ok && isReadNetworkEvidenceResult(result, validated.params, scope) ? undefined : invalidResult();
  }
  if (request.method === RPC_METHODS.createReviewIssueCapture) {
    return isCreateReviewIssueParams(request.params) &&
      isCreateReviewIssueCaptureResult(result, request.params, scope)
      ? undefined
      : invalidResult();
  }
  if (request.method === RPC_METHODS.promoteIssueCapture) {
    return isPromoteIssueParams(request.params) &&
      isPromoteIssueCaptureResult(result, request.params, scope)
      ? undefined
      : invalidResult();
  }
  if (request.method === RPC_METHODS.proveRuntimeDocument) {
    const validated = validateProveRuntimeDocumentRequest(request);
    if (!validated.ok || !isProveRuntimeDocumentResult(result, validated.params, scope)) {
      return invalidResult();
    }
    return undefined;
  }
  let valid = true;
  if (isReviewMethod(request.method)) {
    const validated = validateReviewRequest(request);
    if (!validated.ok) return invalidResult();
    switch (validated.method) {
      case RPC_METHODS.runPageAudit:
        valid = isRunPageAuditResult(result, validated.params, scope);
        break;
      case RPC_METHODS.getReviewContext:
        valid = isGetReviewContextResult(result, validated.params, scope);
        break;
      case RPC_METHODS.getAuditRun:
        valid = isGetAuditRunResult(result, validated.params, scope);
        break;
      case RPC_METHODS.detectReviewAnomalies:
        valid = isDetectReviewAnomaliesResult(result, validated.params, scope);
        break;
      case RPC_METHODS.promoteIssue:
        valid = isPromoteIssueResult(result, validated.params, scope);
        break;
    }
  } else if (request.method === RPC_METHODS.captureReviewPreview) {
    valid = isCaptureReviewPreviewParams(request.params) && isCaptureReviewPreviewResult(result, request.params, scope);
  } else if (request.method === RPC_METHODS.getReviewIssueCapturePlan) {
    valid =
      isGetReviewIssueCapturePlanParams(request.params) &&
      isGetReviewIssueCapturePlanResult(result, request.params);
  } else if (request.method === RPC_METHODS.getIssueReferenceImage) {
    valid = isGetIssueReferenceImageParams(request.params) && isGetIssueReferenceImageResult(result, request.params, scope.sessionId) && result.projectId === scope.projectId;
  } else if (request.method === RPC_METHODS.getIssueScreenshot) {
    valid =
      isGetIssueScreenshotParams(request.params) &&
      isGetIssueScreenshotResult(result, request.params, scope.sessionId) &&
      result.projectId === scope.projectId;
  }
  return valid ? undefined : invalidResult();
}

function invalidResult(): RpcError {
  return {
    code: "INTERNAL_ERROR",
    message: "Runtime returned an invalid or out-of-scope review result",
  };
}
