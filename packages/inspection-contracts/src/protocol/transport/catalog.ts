import { z } from "zod";
export const PROTOCOL_VERSION = 6 as const;

export const CONNECTION_ROLES = {
  runtime: "runtime",
  client: "client",
} as const;

export const connectionRoleSchema = z.enum(Object.values(CONNECTION_ROLES));
export type ConnectionRole = z.infer<typeof connectionRoleSchema>;

export const RPC_METHODS = {
  issueConnectionTicket: "server.issue_connection_ticket",
  authenticate: "server.authenticate",
  registerAuthenticatedRuntime: "runtime.register_authenticated",
  listAuthenticatedSessions: "server.list_authenticated_sessions",
  createProject: "server.create_project",
  getProject: "server.get_project",
  setProjectStatus: "server.set_project_status",
  getProjectCredential: "server.get_project_credential",
  listProjectCredentials: "server.list_project_credentials",
  getCredentialIssuance: "server.get_credential_issuance",
  createProjectCredential: "server.create_project_credential",
  rotateProjectCredential: "server.rotate_project_credential",
  revokeProjectCredential: "server.revoke_project_credential",
  createReviewSession: "server.create_review_session",
  listReviewSessions: "server.list_review_sessions",
  getReviewSession: "server.get_review_session",
  completeReviewSession: "server.complete_review_session",
  getReviewIssues: "server.get_review_issues",
  getReviewTrace: "server.get_review_trace",
  getReviewTimeline: "server.get_review_timeline",
  persistIssueScreenshot: "server.persist_issue_screenshot",
  getIssueAsset: "server.get_issue_asset",
  readIssueAsset: "server.read_issue_asset",
  removeIssueAsset: "server.remove_issue_asset",
  serverPing: "server.ping",
  serverListSessions: "server.list_sessions",
  serverSetEventAssociation: "server.set_event_association",
  runtimeRegister: "runtime.register",
  getRuntimeInfo: "get_runtime_info",
  proveRuntimeDocument: "prove_runtime_document",
  getPageSnapshot: "get_page_snapshot",
  diveIntoComponent: "dive_into_component",
  searchComponents: "search_components",
  getComponentExploration: "get_component_exploration",
  getCancellableComponentInventory: "get_cancellable_component_inventory",
  cancelComponentInventory: "cancel_component_inventory",
  getComponentInventoryObservation: "get_component_inventory_observation",
  getComponentAtPoint: "get_component_at_point",
  getComponentSummary: "get_component_summary",
  getComponentSource: "get_component_source",
  overlaySetInspectMode: "overlay.set_inspect_mode",
  overlayHighlightComponent: "overlay.highlight_component",
  overlaySetReviewMode: "overlay.set_review_mode",
  overlaySetInteractionControl: "overlay.set_interaction_control",
  getComponentState: "get_component_state",
  getStateSources: "get_state_sources",
  getGlobalState: "get_global_state",
  getComponentOperations: "get_component_operations",
  invokeComponentOperation: "invoke_component_operation",
  getRecentOperationTraces: "get_recent_operation_traces",
  getComponentBox: "get_component_box",
  captureVisualContext: "capture_visual_context",
  getComputedStyle: "get_computed_style",
  getStyleSources: "get_style_sources",
  getStyleAttribution: "get_style_attribution",
  getLayoutRelations: "get_layout_relations",
  detectVisualAnomalies: "detect_visual_anomalies",
  createVisualSnapshot: "create_visual_snapshot",
  compareVisualSnapshot: "compare_visual_snapshot",
  getRecentTimeline: "get_recent_timeline",
  readNetworkEvidence: "read_network_evidence",
  getIssues: "get_issues",
  getIssueTrace: "get_issue_trace",
  getInspectionAnnotation: "get_inspection_annotation",
  handleInspectionAnnotation: "handle_inspection_annotation",
  replyInspectionAnnotation: "reply_inspection_annotation",
  createReviewIssue: "create_review_issue",
  createReviewIssueCapture: "create_review_issue_capture",
  promoteIssueCapture: "promote_issue_capture",
  captureReviewPreview: "capture_review_preview",
  getReviewIssueCapturePlan: "get_review_issue_capture_plan",
  getIssueScreenshot: "get_issue_screenshot",
  getIssueReferenceImage: "get_issue_reference_image",
  getReviewContext: "get_review_context",
  runComponentAudit: "run_component_audit",
  runPageAudit: "run_page_audit",
  getAuditRun: "get_audit_run",
  detectReviewAnomalies: "detect_review_anomalies",
  promoteIssue: "promote_issue",
  resolveIssue: "resolve_issue",
  getPersistentIssueScopes: "get_persistent_issue_scopes",
  getPersistentIssues: "get_persistent_issues",
  getPersistentIssueTrace: "get_persistent_issue_trace",
  getAdapterHealth: "get_adapter_health",
} as const;

export const RPC_EVENTS = {
  runtimePresence: "runtime.presence",
  runtimeCancelRequest: "runtime.cancel_request",
  componentSelected: "component_selected",
  reviewSelection: "review_selection",
} as const;

export const rpcEventNameSchema = z.enum(Object.values(RPC_EVENTS));
export type RpcEventName = z.infer<typeof rpcEventNameSchema>;
export const rpcMethodSchema = z.enum(Object.values(RPC_METHODS));
export type RpcMethod = z.infer<typeof rpcMethodSchema>;

export const RPC_ERROR_CODES = {
  authenticationFailed: "AUTHENTICATION_FAILED",
  authorizationDenied: "AUTHORIZATION_DENIED",
  scopedResourceNotFound: "SCOPED_RESOURCE_NOT_FOUND",
  mutationConflict: "MUTATION_CONFLICT",
  resourceLimit: "RESOURCE_LIMIT",
  serviceUnavailable: "SERVICE_UNAVAILABLE",
  outcomeUnknown: "OUTCOME_UNKNOWN",
  unsupportedProfile: "UNSUPPORTED_PROFILE",
  invalidMessage: "INVALID_MESSAGE",
  methodNotFound: "METHOD_NOT_FOUND",
  invalidParams: "INVALID_PARAMS",
  sessionNotFound: "SESSION_NOT_FOUND",
  runtimeNotRegistered: "RUNTIME_NOT_REGISTERED",
  requestTimeout: "REQUEST_TIMEOUT",
  connectionClosed: "CONNECTION_CLOSED",
  internalError: "INTERNAL_ERROR",
  componentNotFound: "COMPONENT_NOT_FOUND",
  componentIndexNotReady: "COMPONENT_INDEX_NOT_READY",
  componentIndexUnavailable: "COMPONENT_INDEX_UNAVAILABLE",
} as const;

export const rpcErrorCodeSchema = z.enum(Object.values(RPC_ERROR_CODES));
export type RpcErrorCode = z.infer<typeof rpcErrorCodeSchema>;

export function isRpcMethod(value: unknown): value is RpcMethod {
  return rpcMethodSchema.safeParse(value).success;
}
export function isRpcErrorCode(value: unknown): value is RpcErrorCode {
  return rpcErrorCodeSchema.safeParse(value).success;
}
export function isConnectionRole(value: unknown): value is ConnectionRole {
  return connectionRoleSchema.safeParse(value).success;
}

/** Server/client-side supported SaaS methods; runtime advertisement remains separate. */
export const SAAS_CLIENT_METHODS = [
  RPC_METHODS.listAuthenticatedSessions,
  RPC_METHODS.createProject,
  RPC_METHODS.getProject,
  RPC_METHODS.setProjectStatus,
  RPC_METHODS.getProjectCredential,
  RPC_METHODS.listProjectCredentials,
  RPC_METHODS.getCredentialIssuance,
  RPC_METHODS.createProjectCredential,
  RPC_METHODS.rotateProjectCredential,
  RPC_METHODS.revokeProjectCredential,
  RPC_METHODS.createReviewSession,
  RPC_METHODS.listReviewSessions,
  RPC_METHODS.getReviewSession,
  RPC_METHODS.completeReviewSession,
  RPC_METHODS.getReviewIssues,
  RPC_METHODS.getReviewTrace,
  RPC_METHODS.getReviewTimeline,
  RPC_METHODS.persistIssueScreenshot,
  RPC_METHODS.getIssueAsset,
  RPC_METHODS.readIssueAsset,
  RPC_METHODS.removeIssueAsset,
] as const;
