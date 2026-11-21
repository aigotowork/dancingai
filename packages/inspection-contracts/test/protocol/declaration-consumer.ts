import type { ComponentExplorationInventory } from "@dancingai/inspection/overlay";
import type {
  ComponentIndexUnavailableErrorData,
  ComponentSummaryMeta,
  CreateReviewIssueParams,
  EvidenceAvailability,
  FoundationNoParams,
  InspectionClient,
  IssueEvidenceScope,
  IssueRecord,
  IssueSummary,
  ComponentOperation as ProtocolComponentOperation,
  ComponentStateSnapshot as ProtocolComponentStateSnapshot,
  NamedHookState as ProtocolNamedHookState,
  OperationSafety as ProtocolOperationSafety,
  SerializedValue as ProtocolSerializedValue,
  RpcContractMethod,
  RpcMethodParams,
  RpcMethodResult,
  RuntimeRegistration,
  RuntimeSession,
  SaasResult,
} from "@dancingai/inspection-contracts/protocol";
import type { ComponentSearchQuery, PageSnapshotOptions } from "@dancingai/inspection/core";
import type {
  AnomalyEvidence,
  AuditFinding,
  DebugMeta,
  NetworkCapturePolicy,
  OperationParameterSchema,
  ReferenceImage,
  ReferenceImageDraft,
  ReviewContextProjection,
  ComponentOperation as SharedComponentOperation,
  ComponentStateSnapshot as SharedComponentStateSnapshot,
  NamedHookState as SharedNamedHookState,
  OperationSafety as SharedOperationSafety,
  SerializedValue as SharedSerializedValue,
  SourceLocation,
} from "@dancingai/inspection-contracts/values";

type Assert<T extends true> = T;
type IsAssignable<From, To> = [From] extends [To] ? true : false;
type IsEqual<Left, Right> = (<Value>() => Value extends Left ? 1 : 2) extends <
  Value,
>() => Value extends Right ? 1 : 2
  ? true
  : false;

type OfficialOutputs = import("@orpc/contract").InferContractRouterOutputs<
  typeof import("@dancingai/inspection-contracts/protocol").inspectionContract
>;
type OfficialInputs = import("@orpc/contract").InferContractRouterInputs<
  typeof import("@dancingai/inspection-contracts/protocol").inspectionContract
>;
type InputParams<I> = I extends { params: infer P } ? P : undefined;
export type NativeResultsMatchOfficialContractForEveryMethod = Assert<
  {
    [M in RpcContractMethod]: IsEqual<RpcMethodResult<M>, OfficialOutputs[M]>;
  }[RpcContractMethod] extends true
    ? true
    : false
>;
export type NativeParamsMatchOfficialContractForEveryMethod = Assert<
  {
    [M in RpcContractMethod]: IsEqual<RpcMethodParams<M>, InputParams<OfficialInputs[M]>>;
  }[RpcContractMethod] extends true
    ? true
    : false
>;

// An empty strict object has a string index signature; it must never infer params as never.
export type ListSessionsTakesNoParams = Assert<
  IsEqual<RpcMethodParams<"server.list_sessions">, undefined>
>;
export type PingTakesNoParams = Assert<IsEqual<RpcMethodParams<"server.ping">, undefined>>;
export type RuntimeInfoTakesNoParams = Assert<
  IsEqual<RpcMethodParams<"get_runtime_info">, undefined>
>;
export type NativeInventoryFitsBorrowedOverlay = Assert<
  IsAssignable<
    Extract<RpcMethodResult<"get_component_exploration">, { kind: "inventory" }>,
    ComponentExplorationInventory
  >
>;
export type ObservationEmbedsOriginalInventory = Assert<
  IsEqual<
    RpcMethodResult<"get_component_inventory_observation">["inventory"],
    Extract<RpcMethodResult<"get_component_exploration">, { kind: "inventory" }>
  >
>;
export type ObservationNativeResultMatchesMethod = Assert<
  IsEqual<
    RpcMethodResult<"get_component_inventory_observation">,
    import("@dancingai/inspection-contracts/protocol").InventoryGeometryObservationV1
  >
>;
export type ObservationParamsRemainExplicit = Assert<
  IsEqual<
    RpcMethodParams<"get_component_inventory_observation">,
    import("@dancingai/inspection-contracts/protocol").ComponentInventoryObservationParams
  >
>;
export type NativeSnapshotParamsFitProvider = Assert<
  IsAssignable<RpcMethodParams<"get_page_snapshot">, PageSnapshotOptions>
>;
export type NativeSearchParamsFitProvider = Assert<
  IsAssignable<RpcMethodParams<"search_components">, ComponentSearchQuery>
>;
export type NativeNetworkPolicyKeepsBorrowedOwnership = Assert<
  IsEqual<
    import("zod").output<typeof import("@dancingai/inspection-contracts/protocol").NetworkCapturePolicySchema>,
    NetworkCapturePolicy
  >
>;

/** Generic history helpers retain the common native page fields across method subsets. */
export function readSaasPageBounds<
  M extends
    | "server.list_review_sessions"
    | "server.get_review_issues"
    | "server.get_review_timeline",
>(page: SaasResult<M>) {
  return {
    count: page.items.length,
    snapshotAt: page.snapshotAt,
    nextCursor: page.nextCursor,
    cursor: page.cursor,
    limitations: page.limitations,
  };
}

export type ComponentMetaPreservesSharedOmission = Assert<IsEqual<ComponentSummaryMeta, DebugMeta>>;
export type NativeAuditPreservesSharedOmission = Assert<
  IsAssignable<
    Extract<
      RpcMethodResult<"get_audit_run">,
      { status: "found" | "empty" | "truncated" }
    >["findings"][number],
    AuditFinding
  >
>;
export type NativeAnomalyPreservesSharedOmission = Assert<
  IsAssignable<
    Extract<
      RpcMethodResult<"detect_review_anomalies">,
      { status: "found" | "empty" | "truncated" }
    >["anomalies"][number],
    AnomalyEvidence
  >
>;
export type HistoryCursorPreservesOmission = Assert<
  IsAssignable<
    Extract<
      RpcMethodResult<"get_persistent_issue_scopes">,
      { status: "found" | "empty" | "truncated" }
    >,
    { nextCursor?: string }
  >
>;

type DiscoveredOperation = Extract<
  RpcMethodResult<"get_component_operations">,
  { status: "found" | "empty" | "truncated" }
>["operations"][number];

export type NativeOperationPreservesSharedOmission = Assert<
  IsEqual<DiscoveredOperation, SharedComponentOperation>
>;
export type NativeOperationParameterPreservesSharedOmission = Assert<
  IsEqual<NonNullable<DiscoveredOperation["parameters"]>[number], OperationParameterSchema>
>;
export type NativeOperationSourcePreservesSharedOmission = Assert<
  IsEqual<NonNullable<DiscoveredOperation["sourceLocation"]>, SourceLocation>
>;

export type NativeReviewContextPreservesSharedOmission = Assert<
  IsAssignable<
    Extract<
      RpcMethodResult<"get_review_context">,
      { status: "found" | "empty" | "truncated" }
    >["context"],
    ReviewContextProjection
  >
>;

// Frozen submission intent and retained Issue values keep the original Shared ownership contract.
export type ReviewInputAcceptsFrozenReferences = Assert<
  IsEqual<NonNullable<CreateReviewIssueParams["referenceImages"]>, readonly ReferenceImageDraft[]>
>;
export type ReviewCallerAcceptsFrozenReferences = Assert<
  IsEqual<
    NonNullable<
      Parameters<InspectionClient["create_review_issue"]>[0]["params"]["referenceImages"]
    >,
    readonly ReferenceImageDraft[]
  >
>;
export type IssueRecordBorrowsReferences = Assert<
  IsEqual<NonNullable<IssueRecord["referenceImages"]>, readonly ReferenceImage[]>
>;
export type IssueSummaryBorrowsReferences = Assert<
  IsEqual<NonNullable<IssueSummary["referenceImages"]>, readonly ReferenceImage[]>
>;

export type RuntimeSessionPublishesRequiredProject = Assert<
  IsEqual<RuntimeSession["projectId"], string>
>;
export type RuntimeRegistrationCannotChooseProject = Assert<
  IsEqual<Extract<keyof RuntimeRegistration, "projectId" | "scope">, never>
>;

export type UnavailableWithoutReasonIsAccepted = Assert<
  IsAssignable<
    { capability: "component-index"; status: "unsupported" },
    ComponentIndexUnavailableErrorData
  >
>;
export type UnavailableWithReasonIsAccepted = Assert<
  IsAssignable<
    { capability: "component-index"; status: "failed"; reason: "provider-failed" },
    ComponentIndexUnavailableErrorData
  >
>;

export type DeclarationConsumerContract = {
  pingParams: RpcMethodParams<"server.ping">;
  pingResult: RpcMethodResult<"server.ping">;
  listSessionsParams: RpcMethodParams<"server.list_sessions">;
  listSessionsResult: RpcMethodResult<"server.list_sessions">;
  registerParams: RpcMethodParams<"runtime.register">;
  registerResult: RpcMethodResult<"runtime.register">;
  runtimeInfoParams: RpcMethodParams<"get_runtime_info">;
  runtimeInfoResult: RpcMethodResult<"get_runtime_info">;
  eventAssociationParams: RpcMethodParams<"server.set_event_association">;
  eventAssociationResult: RpcMethodResult<"server.set_event_association">;
  params: RpcMethodParams<"invoke_component_operation">;
  result: RpcMethodResult<"invoke_component_operation">;
  stateParams: RpcMethodParams<"get_component_state">;
  stateResult: RpcMethodResult<"get_component_state">;
  reviewModeParams: RpcMethodParams<"overlay.set_review_mode">;
  reviewModeResult: RpcMethodResult<"overlay.set_review_mode">;
  interactionControlParams: RpcMethodParams<"overlay.set_interaction_control">;
  interactionControlResult: RpcMethodResult<"overlay.set_interaction_control">;
  createIssueParams: RpcMethodParams<"create_review_issue">;
  createIssueResult: RpcMethodResult<"create_review_issue">;
  capturePlanParams: RpcMethodParams<"get_review_issue_capture_plan">;
  capturePlanResult: RpcMethodResult<"get_review_issue_capture_plan">;
  issueScreenshotParams: RpcMethodParams<"get_issue_screenshot">;
  issueScreenshotResult: RpcMethodResult<"get_issue_screenshot">;
  styleAttributionParams: RpcMethodParams<"get_style_attribution">;
  styleAttributionResult: RpcMethodResult<"get_style_attribution">;
  issueListParams: RpcMethodParams<"get_issues">;
  issueListResult: RpcMethodResult<"get_issues">;
  issueTraceParams: RpcMethodParams<"get_issue_trace">;
  issueTraceResult: RpcMethodResult<"get_issue_trace">;
  resolutionParams: RpcMethodParams<"resolve_issue">;
  resolutionResult: RpcMethodResult<"resolve_issue">;
  timelineParams: RpcMethodParams<"get_recent_timeline">;
  timelineResult: RpcMethodResult<"get_recent_timeline">;
  persistentScopesParams: RpcMethodParams<"get_persistent_issue_scopes">;
  persistentScopesResult: RpcMethodResult<"get_persistent_issue_scopes">;
  persistentIssuesParams: RpcMethodParams<"get_persistent_issues">;
  persistentIssuesResult: RpcMethodResult<"get_persistent_issues">;
  persistentTraceParams: RpcMethodParams<"get_persistent_issue_trace">;
  persistentTraceResult: RpcMethodResult<"get_persistent_issue_trace">;
  anomalyParams: RpcMethodParams<"detect_visual_anomalies">;
  anomalyResult: RpcMethodResult<"detect_visual_anomalies">;
  snapshotParams: RpcMethodParams<"create_visual_snapshot">;
  snapshotResult: RpcMethodResult<"create_visual_snapshot">;
  diffParams: RpcMethodParams<"compare_visual_snapshot">;
  diffResult: RpcMethodResult<"compare_visual_snapshot">;
  adapterHealthParams: RpcMethodParams<"get_adapter_health">;
  adapterHealthResult: RpcMethodResult<"get_adapter_health">;
  reviewContextParams: RpcMethodParams<"get_review_context">;
  reviewContextResult: RpcMethodResult<"get_review_context">;
  auditRunParams: RpcMethodParams<"get_audit_run">;
  auditRunResult: RpcMethodResult<"get_audit_run">;
  reviewAnomalyParams: RpcMethodParams<"detect_review_anomalies">;
  reviewAnomalyResult: RpcMethodResult<"detect_review_anomalies">;
  promotionParams: RpcMethodParams<"promote_issue">;
  promotionResult: RpcMethodResult<"promote_issue">;
};

export type GatewayPromotionHasNoCallerScope = Assert<
  IsEqual<
    Extract<keyof RpcMethodParams<"promote_issue">, "scope" | "projectId" | "sessionId">,
    never
  >
>;
export type GatewayPromotionRequiresExplicitConsent = Assert<
  IsEqual<RpcMethodParams<"promote_issue">["explicit"], true>
>;
export type GatewayReviewPreservesCoreOutcomes = Assert<
  IsEqual<
    RpcMethodResult<"get_review_context">["status"],
    "empty" | "found" | "truncated" | "not-found" | "unavailable"
  >
>;

export type FoundationNoParamsIsUndefined = Assert<IsEqual<FoundationNoParams, undefined>>;

export type EvidenceOutcomesRemainLossless = Assert<
  IsEqual<EvidenceAvailability["status"], "captured" | "unavailable" | "error" | "not-requested">
>;
export type Phase7CreateParamsHaveNoProjectId = Assert<
  IsEqual<"projectId" extends keyof RpcMethodParams<"create_review_issue"> ? true : false, false>
>;
export type RuntimeReviewCapturePlanParamsHaveNoProjectId = Assert<
  IsEqual<
    "projectId" extends keyof RpcMethodParams<"get_review_issue_capture_plan"> ? true : false,
    false
  >
>;
export type RuntimeReviewCapturePlanScreenshotOptIn = Assert<
  IsEqual<
    RpcMethodParams<"get_review_issue_capture_plan">["includeScreenshot"],
    boolean | undefined
  >
>;
export type RuntimeReviewScreenshotParamsHaveNoProjectId = Assert<
  IsEqual<"projectId" extends keyof RpcMethodParams<"get_issue_screenshot"> ? true : false, false>
>;
export type RuntimeReviewStyleParamsHaveNoProjectId = Assert<
  IsEqual<"projectId" extends keyof RpcMethodParams<"get_style_attribution"> ? true : false, false>
>;
export type RuntimeReviewScreenshotOptInIsOptional = Assert<
  IsEqual<
    undefined extends RpcMethodParams<"create_review_issue">["includeScreenshot"] ? true : false,
    true
  >
>;
export type Phase7ListParamsHaveNoProjectId = Assert<
  IsEqual<"projectId" extends keyof RpcMethodParams<"get_issues"> ? true : false, false>
>;
export type Phase7TraceParamsHaveNoProjectId = Assert<
  IsEqual<"projectId" extends keyof RpcMethodParams<"get_issue_trace"> ? true : false, false>
>;
export type Phase7ResolutionParamsHaveNoProjectId = Assert<
  IsEqual<"projectId" extends keyof RpcMethodParams<"resolve_issue"> ? true : false, false>
>;
export type Phase7TimelineParamsHaveNoProjectId = Assert<
  IsEqual<"projectId" extends keyof RpcMethodParams<"get_recent_timeline"> ? true : false, false>
>;
export type PortableIssueScopeCarriesRoute = Assert<
  IsEqual<"route" extends keyof IssueEvidenceScope ? true : false, true>
>;
export type PersistentDiscoveryParamsHaveNoProjectId = Assert<
  IsEqual<
    "projectId" extends keyof RpcMethodParams<"get_persistent_issue_scopes"> ? true : false,
    false
  >
>;
export type PersistentListParamsHaveNoProjectId = Assert<
  IsEqual<"projectId" extends keyof RpcMethodParams<"get_persistent_issues"> ? true : false, false>
>;

export type ProtocolOperationIsCanonical = Assert<
  IsAssignable<ProtocolComponentOperation, SharedComponentOperation>
>;
export type SharedOperationIsReExported = Assert<
  IsAssignable<SharedComponentOperation, ProtocolComponentOperation>
>;
export type ProtocolSerializedValueIsCanonical = Assert<
  IsAssignable<ProtocolSerializedValue, SharedSerializedValue>
>;
export type SharedSerializedValueIsReExported = Assert<
  IsAssignable<SharedSerializedValue, ProtocolSerializedValue>
>;
export type ProtocolSafetyIsCanonical = Assert<
  IsAssignable<ProtocolOperationSafety, SharedOperationSafety>
>;
export type SharedSafetyIsReExported = Assert<
  IsAssignable<SharedOperationSafety, ProtocolOperationSafety>
>;
export type ProtocolStateSnapshotIsCanonical = Assert<
  IsAssignable<ProtocolComponentStateSnapshot, SharedComponentStateSnapshot>
>;
export type SharedStateSnapshotIsReExported = Assert<
  IsAssignable<SharedComponentStateSnapshot, ProtocolComponentStateSnapshot>
>;
export type ProtocolNamedHookIsCanonical = Assert<
  IsAssignable<ProtocolNamedHookState, SharedNamedHookState>
>;
export type SharedNamedHookIsReExported = Assert<
  IsAssignable<SharedNamedHookState, ProtocolNamedHookState>
>;

type CreateReceipt = Assert<
  IsEqual<
    RpcMethodResult<"create_review_issue_capture">,
    import("@dancingai/inspection-contracts/protocol").CreateReviewIssueCaptureResult
  >
>;
type PromoteReceipt = Assert<
  IsEqual<
    RpcMethodResult<"promote_issue_capture">,
    import("@dancingai/inspection-contracts/protocol").PromoteIssueCaptureResult
  >
>;
type CaptureParams = Assert<
  IsEqual<RpcMethodParams<"create_review_issue_capture">, RpcMethodParams<"create_review_issue">>
>;
export type IssueReceiptDeclarationAssertions = [CreateReceipt, PromoteReceipt, CaptureParams];

const componentPointParams: RpcMethodParams<"get_component_at_point"> = { x: 4, y: 8 };
const componentPointResult: RpcMethodResult<"get_component_at_point"> = {
  ...componentPointParams,
  componentId: null,
};
void componentPointResult;

// Bounded network evidence is deliberately available through the public package root.
import {
  isReadNetworkEvidenceResult,
  RPC_METHODS as networkMethods,
  type ReadNetworkEvidenceParams,
  type ReadNetworkEvidenceResult,
} from "@dancingai/inspection-contracts/protocol";

const networkParams: ReadNetworkEvidenceParams = { scope: { type: "page" }, limit: 50 };
const networkMethod: "read_network_evidence" = networkMethods.readNetworkEvidence;
const networkResult: ReadNetworkEvidenceResult = {
  status: "unavailable",
  projectId: "p",
  sessionId: "s",
  reason: "source-changed",
};
void [
  networkMethod,
  isReadNetworkEvidenceResult(networkResult, networkParams, { projectId: "p", sessionId: "s" }),
];
