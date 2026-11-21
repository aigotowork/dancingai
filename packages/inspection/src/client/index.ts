/** @aiPurpose Expose the inspected-page Runtime composition and deliberate host contracts. */
export {
  type ClientConsoleErrorRead,
  DEFAULT_CONSOLE_ERROR_LIMIT,
  MAX_CONSOLE_ERROR_LIMIT,
  CLIENT_CONSOLE_ERROR_OWNER_EVENT,
} from "./evidence/console-error-reader.js";
export {
  createConsoleContextReader,
  type ClientConsoleContextReader,
} from "./evidence/console-context-reader.js";
export {
  validateLocalProjectConnection,
  LocalProjectConnectionError,
  localProjectDiagnostic,
} from "./connection/local-project-contract.js";
export type {
  LocalProjectIdentity,
  LocalProjectConnection,
  LocalProjectConnectionOptions,
  LocalProjectStatus,
  LocalProjectDiagnostic,
  LocalProjectFailureCode,
} from "./connection/local-project-contract.js";
export type {
  RuntimeVisualAnomalyResult,
  ScreenshotCaptureCorrelationV1,
  ScreenshotHostViewportV1,
  ScreenshotTargetScopeV1,
} from "../runtime/visual/index.js";
export {
  createRuntimeAnomalyAdapter,
  RuntimeAnomalyAdapter,
} from "../runtime/visual/index.js";
export type {
  ClientRuntimeAuthenticationOptions,
  ClientRuntimeBinding,
  ClientRuntimeTicketRequest,
} from "./client-install-options.js";
export type {
  ClientStyleHintDiagnostic,
  ClientStyleHintSnapshot,
  ClientStyleHintSource,
} from "./evidence/style-hint-lifecycle.js";
export type {
  ComponentIdentityDiagnostic,
  ComponentIdentityInitialOutcome,
  ComponentIdentityStatus,
  DebugDefinitionSource,
} from "./identity/identity-lifecycle.js";
export {
  type DebugToolsInstance,
  type InstallDebugToolsOptions,
  installDebugTools,
  getActiveDebugTools,
  type InstalledDebugToolsInstance,
} from "./install-debug-tools.js";
export { getDancingaiNamespace, type DancingaiNamespace } from "./dancingai-namespace.js";
export type {
  ClientComponentAccess,
  ClientComponentRecordRead,
  ClientComponentStateRead,
  ClientComponentOperationsRead,
  ClientComponentOperationCall,
  ClientComponentOperationSelector,
  ClientComponentInvokeOptions,
} from "./automation/component-access.js";
export type {
  ClientLocalComponentsLease,
  ClientLocalComponentsSnapshot,
} from "./identity/local-component-contract.js";
export type {
  ClientComponentAutomationLease,
  ComponentAutomationAuthority,
  ComponentAutomationTarget,
  ComponentAutomationTargetInput,
  ComponentAutomationIdTarget,
  ComponentAutomationSemanticTarget,
  ComponentAutomationHandle,
  ComponentAutomationResolution,
  ComponentAutomationUnavailable,
  ComponentAutomationOperation,
  ComponentAutomationDiscovery,
  ComponentAutomationInvocation,
} from "./automation/component-automation-contract.js";
export {
  type ClientPageHostBridge,
  type ClientPageComponentPresentation,
  type ClientPageHostLease,
  type ClientPageHostMount,
  type ClientPageHostSnapshot,
  type ClientPageHostStatus,
  isClientReviewPageHostActivation,
  type OpenClientReviewPageHostOptions,
} from "./page/page-host-lifecycle.js";
export {
  type ClientAdapterContext,
  type ClientAdapterContextAuthority,
  type ClientAdapterContextRegistration,
  type ClientAdapterContextSnapshot,
  type ClientAdapterContextSource,
  createClientAdapterContextAuthority,
} from "./providers/adapter-context-lifecycle.js";
export type {
  ClientAuditRunProvider,
  ClientAuditRunProviderRequest,
  ClientAuditRunProviderResult,
  ClientIssuePromotionProvider,
  ClientIssuePromotionProviderRequest,
  ClientIssuePromotionProviderResult,
} from "./review/providers.js";
export type { RetainedAuditCollection } from "./review/retained-source-lifecycle.js";
export type {
  ClientScreenshotHostAuthoritySnapshotV1,
  ClientScreenshotHostAuthoritySource,
  ClientScreenshotHostRegistration,
  ClientScreenshotHostSupportManifestV1,
  ScreenshotHostBindingV1,
  ScreenshotHostUnavailableReason,
  ScreenshotSupportDisposition,
} from "./screenshot/screenshot-host-contract.js";
export {
  type ClientScreenshotProvider,
  type ClientScreenshotProviderAuthority,
  type ClientScreenshotProviderRegistration,
  type ClientScreenshotProviderSnapshot,
  type ClientScreenshotProviderSource,
  createClientScreenshotProviderAuthority,
} from "./screenshot/screenshot-provider-authority.js";
export type {
  ClientScreenshotProviderReadinessSnapshot,
  ClientScreenshotProviderReadinessStatus,
} from "./screenshot/screenshot-provider-lifecycle.js";
