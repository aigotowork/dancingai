import {
  type AuditTriggerUnavailableReason,
  DOCUMENT_ASSOCIATION_BRIDGE_VERSION,
  DOCUMENT_ASSOCIATION_MESSAGES,
  type DocumentAssociationBridgeMessage,
  type EvidenceScope,
  isDocumentAssociationBridgeMessage,
  isDocumentAssociationChallengeCurrent,
  isProveRuntimeDocumentResult,
  isRunComponentAuditParams,
  isRunComponentAuditResult,
  RPC_METHODS,
  type RpcMethodParams,
  type RpcMethodResult,
  type RpcRequest,
  type RunComponentAuditParams,
  type RunComponentAuditResult,
  type RunComponentAuditSuccess,
  validateProveRuntimeDocumentRequest,
  validateReviewRequest,
} from "@dancingai/inspection-contracts/protocol";

const params: RpcMethodParams<"prove_runtime_document"> = {
  challengeId: "0123456789abcdef0123456789abcdef",
  issuedAt: 1000,
};
const message: DocumentAssociationBridgeMessage = {
  type: DOCUMENT_ASSOCIATION_MESSAGES.challenge,
  version: DOCUMENT_ASSOCIATION_BRIDGE_VERSION,
  ...params,
};

export function consumeDocumentProof(value: unknown, request: RpcRequest, scope: EvidenceScope) {
  if (!isDocumentAssociationBridgeMessage(message)) return false;
  const validated = validateProveRuntimeDocumentRequest(request);
  if (!validated.ok || !isDocumentAssociationChallengeCurrent(validated.params, 1000)) return false;
  if (!isProveRuntimeDocumentResult(value, validated.params, scope)) return false;
  const result: RpcMethodResult<"prove_runtime_document"> = value;
  return result.status;
}

const auditParams: RunComponentAuditParams = {
  componentId: "component:one",
  requestId: "audit:one",
  explicit: true,
};
const typedAuditParams: RpcMethodParams<"run_component_audit"> = auditParams;

export function consumeAuditTrigger(value: unknown, request: RpcRequest, scope: EvidenceScope) {
  if (!isRunComponentAuditParams(typedAuditParams)) return false;
  const validated = validateReviewRequest(request);
  if (!validated.ok || validated.method !== RPC_METHODS.runComponentAudit) return false;
  const maxFindings: number = validated.params.maxFindings;
  if (!isRunComponentAuditResult(value, validated.params, scope)) return false;
  const result: RpcMethodResult<"run_component_audit"> = value;
  const publicResult: RunComponentAuditResult = result;
  if (publicResult.status === "completed" || publicResult.status === "existing") {
    const success: RunComponentAuditSuccess = publicResult;
    return { runId: success.run.id, maxFindings };
  }
  const capacity: AuditTriggerUnavailableReason = "capacity";
  return publicResult.status === "unavailable" && publicResult.reason === capacity;
}
