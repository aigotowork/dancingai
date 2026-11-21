import {GetInspectionAnnotationParamsSchema, HandleInspectionAnnotationParamsSchema, ReplyInspectionAnnotationParamsSchema, InspectionAnnotationResultSchema, correlateInspectionAnnotation} from './issue/annotation.js';
import {
  isCancellableComponentInventoryParams,
  isCancellableComponentInventoryResult,
  isCancelComponentInventoryParams,
  isCancelComponentInventoryResult,
} from "./component/inventory-cancellation.js";
import {
  CancellableComponentInventoryParamsSchema,
  CancellableComponentInventoryResultSchema,
  CancelComponentInventoryParamsSchema,
  CancelComponentInventoryResultSchema,
} from "./schema/inventory-cancellation.js";
/** Authoritative executable RPC surface. Wire names retain their existing catalog identities. */

import type { ContractRouterClient } from "@orpc/contract";
import { z } from "zod";
import { isGetAdapterHealthParams, isGetAdapterHealthResult } from "./component/adapter-health.js";
import {
  isComponentExplorationParams,
  isComponentExplorationResult,
} from "./component/exploration.js";
import {
  isSetInteractionControlParams,
  isSetInteractionControlResult,
} from "./component/interaction-control.js";
import {
  isComponentInventoryObservationParams,
  isInventoryGeometryObservationV1,
} from "./component/inventory-observation.js";
import {
  isHighlightComponentParams,
  isHighlightComponentResult,
  isSetInspectModeParams,
  isSetInspectModeResult,
  isSetReviewModeParams,
  isSetReviewModeResult,
} from "./component/overlay.js";
import { isGetComponentAtPointParams, isGetComponentAtPointResult } from "./component/point.js";
import {
  isDiveIntoComponentParams,
  isDiveIntoComponentResult,
  isGetComponentSourceParams,
  isGetComponentSourceResult,
  isGetComponentSummaryParams,
  isGetComponentSummaryResult,
  isGetPageSnapshotParams,
  isGetPageSnapshotResult,
  isSearchComponentsParams,
  isSearchComponentsResult,
} from "./component/query.js";
import { isGetComponentStateParams, isGetComponentStateResult } from "./component/state.js";
import { inspectionNoParamsOperation, inspectionOperation } from "./contract/operation.js";
import { isCreateReviewIssueCaptureResult, isPromoteIssueCaptureResult } from "./issue/capture.js";
import {
  isCreateReviewIssueParams,
  isCreateReviewIssueResult,
  isResolveIssueParams,
  isResolveIssueResult,
} from "./issue/commands.js";
import {
  isGetIssuesParams,
  isGetIssuesResult,
  isGetIssueTraceParams,
  isGetIssueTraceResult,
  isGetRecentTimelineParams,
  isGetRecentTimelineResult,
} from "./issue/queries.js";
import {
  isGetPersistentIssueScopesParams,
  isGetPersistentIssueScopesResult,
  isGetPersistentIssuesParams,
  isGetPersistentIssuesResult,
  isGetPersistentIssueTraceParams,
  isGetPersistentIssueTraceResult,
} from "./issue/recovery.js";
import {
  isGetIssueReferenceImageParams,
  isGetIssueReferenceImageResult,
} from "./issue/reference-images.js";
import { isGetIssueScreenshotParams, isGetIssueScreenshotResult } from "./issue/screenshot.js";
import {
  isGetComponentOperationsParams,
  isGetComponentOperationsResult,
} from "./operation/discovery.js";
import {
  isGetRecentOperationTracesParams,
  isGetRecentOperationTracesResult,
} from "./operation/history.js";
import {
  isInvokeComponentOperationParams,
  isInvokeComponentOperationResult,
} from "./operation/invocation.js";
import { isDetectReviewAnomaliesParams, isDetectReviewAnomaliesResult } from "./review/anomaly.js";
import {
  isGetAuditRunParams,
  isGetAuditRunResult,
  isRunComponentAuditParams,
  isRunComponentAuditResult,
} from "./review/audit.js";
import {
  isGetReviewIssueCapturePlanParams,
  isGetReviewIssueCapturePlanResult,
} from "./review/capture-plan.js";
import {
  isCaptureReviewPreviewParams,
  isCaptureReviewPreviewResult,
} from "./review/capture-preview.js";
import { isGetReviewContextParams, isGetReviewContextResult } from "./review/context.js";
import { isRunPageAuditParams, isRunPageAuditResult } from "./review/page-audit.js";
import { isPromoteIssueParams, isPromoteIssueResult } from "./review/promotion.js";
import {
  ComponentExplorationParamsSchema,
  ComponentExplorationResultSchema,
  DiveIntoComponentParamsSchema,
  DiveIntoComponentResultSchema,
  GetAdapterHealthParamsSchema,
  GetAdapterHealthResultSchema,
  GetComponentAtPointParamsSchema,
  GetComponentAtPointResultSchema,
  GetComponentSourceParamsSchema,
  GetComponentSourceResultSchema,
  GetComponentStateParamsSchema,
  GetComponentStateResultSchema,
  GetComponentSummaryParamsSchema,
  GetComponentSummaryResultSchema,
  GetPageSnapshotParamsSchema,
  GetPageSnapshotResultSchema,
  HighlightComponentParamsSchema,
  HighlightComponentResultSchema,
  SearchComponentsParamsSchema,
  SearchComponentsResultSchema,
  SetInspectModeParamsSchema,
  SetInspectModeResultSchema,
  SetInteractionControlParamsSchema,
  SetInteractionControlResultSchema,
  SetReviewModeParamsSchema,
  SetReviewModeResultSchema,
} from "./schema/component.js";
import {
  ComponentInventoryObservationParamsSchema,
  InventoryGeometryObservationV1Schema,
} from "./schema/inventory-observation.js";
import {
  GetComponentOperationsParamsSchema,
  GetComponentOperationsResultSchema,
  GetRecentOperationTracesParamsSchema,
  GetRecentOperationTracesResultSchema,
  InvokeComponentOperationParamsSchema,
  InvokeComponentOperationResultSchema,
} from "./schema/operation.js";
import {
  CaptureReviewPreviewParamsSchema,
  CaptureReviewPreviewResultSchema,
  CreateReviewIssueCaptureResultSchema,
  CreateReviewIssueParamsSchema,
  CreateReviewIssueResultSchema,
  DetectReviewAnomaliesParamsSchema,
  DetectReviewAnomaliesResultSchema,
  GetAuditRunParamsSchema,
  GetAuditRunResultSchema,
  GetIssueReferenceImageParamsSchema,
  GetIssueReferenceImageResultSchema,
  GetIssueScreenshotParamsSchema,
  GetIssueScreenshotResultSchema,
  GetIssuesParamsSchema,
  GetIssuesResultSchema,
  GetIssueTraceParamsSchema,
  GetIssueTraceResultSchema,
  GetPersistentIssueScopesParamsSchema,
  GetPersistentIssueScopesResultSchema,
  GetPersistentIssuesParamsSchema,
  GetPersistentIssuesResultSchema,
  GetPersistentIssueTraceParamsSchema,
  GetPersistentIssueTraceResultSchema,
  GetRecentTimelineParamsSchema,
  GetRecentTimelineResultSchema,
  GetReviewContextParamsSchema,
  GetReviewContextResultSchema,
  GetReviewIssueCapturePlanParamsSchema,
  GetReviewIssueCapturePlanResultSchema,
  IssueSummarySchema,
  IssueTraceSchema,
  PromoteIssueCaptureResultSchema,
  PromoteIssueParamsSchema,
  PromoteIssueResultSchema,
  ResolveIssueParamsSchema,
  ResolveIssueResultSchema,
  RunComponentAuditParamsSchema,
  RunComponentAuditResultSchema,
  RunPageAuditParamsSchema,
  RunPageAuditResultSchema,
  TimelineEventSchema,
} from "./schema/review-issue.js";
import {
  AuthenticatedRuntimeSessionSchema,
  AuthenticateParamsSchema,
  AuthenticateResultSchema,
  ChangeProjectCredentialParamsSchema,
  CompleteReviewSessionParamsSchema,
  ConnectionTicketResultSchema,
  CreateProjectCredentialParamsSchema,
  CreateProjectParamsSchema,
  CreateReviewSessionParamsSchema,
  CredentialSecretResultSchema,
  DurableReviewSessionSchema,
  GetIssueAssetResultSchema,
  IssueAssetLocatorSchema,
  IssueAssetSelectorSchema,
  PersistIssueScreenshotParamsSchema,
  PersistIssueScreenshotResultSchema,
  ProjectCredentialSchema,
  ReadIssueAssetResultSchema,
  RemoveIssueAssetParamsSchema,
  RemoveIssueAssetResultSchema,
  ReviewHistoryParamsSchema,
  ReviewTraceParamsSchema,
  RotateProjectCredentialParamsSchema,
  SaasBindingSchema,
  SaasProjectSchema,
  SaasProjectSelectorSchema,
  SaasReviewSelectorSchema,
  SetProjectStatusParamsSchema,
} from "./schema/service.js";
import {
  ReadNetworkEvidenceParamsSchema,
  ReadNetworkEvidenceResultSchema,
} from "./schema/timeline.js";
import {
  DocumentAssociationChallengeSchema,
  ProveRuntimeDocumentResultSchema,
  RuntimeInfoSchema,
  RuntimeRegistrationSchema,
  RuntimeSessionSchema,
  ServerListSessionsResultSchema,
  ServerPingResultSchema,
  SetEventAssociationParamsSchema,
  SetEventAssociationResultSchema,
} from "./schema/transport.js";
import {
  CaptureVisualContextParamsSchema,
  CaptureVisualContextResultSchema,
  CompareVisualSnapshotsParamsSchema,
  CompareVisualSnapshotsResultSchema,
  CreateVisualSnapshotParamsSchema,
  CreateVisualSnapshotResultSchema,
  DetectVisualAnomaliesParamsSchema,
  DetectVisualAnomaliesResultSchema,
  GetComponentBoxParamsSchema,
  GetComponentBoxResultSchema,
  GetComputedStyleParamsSchema,
  GetComputedStyleResultSchema,
  GetStyleAttributionParamsSchema,
  GetStyleAttributionResultSchema,
  GetStyleSourcesParamsSchema,
  GetStyleSourcesResultSchema,
} from "./schema/visual.js";
import { isSaasParams, isSaasResult } from "./service/request.js";
import {
  isReadNetworkEvidenceParams,
  isReadNetworkEvidenceResult,
} from "./timeline/network-evidence-guards.js";
import { RPC_METHODS } from "./transport/catalog.js";
import {
  isProveRuntimeDocumentParams,
  isProveRuntimeDocumentResult,
} from "./transport/document-association.js";
import {
  isSetEventAssociationParams,
  isSetEventAssociationResult,
} from "./transport/event-association.js";
import {
  isRuntimeInfo,
  isRuntimeRegistration,
  isRuntimeSession,
  isServerListSessionsResult,
  isServerPingResult,
} from "./transport/foundation.js";
import { isDetectVisualAnomaliesParams, isDetectVisualAnomaliesResult } from "./visual/anomaly.js";
import {
  isCaptureVisualContextParams,
  isCaptureVisualContextResult,
  isGetComponentBoxParams,
  isGetComponentBoxResult,
  isGetComputedStyleParams,
  isGetComputedStyleResult,
  isGetStyleSourcesParams,
  isGetStyleSourcesResult,
} from "./visual/component.js";
import { isCompareVisualSnapshotsParams, isCompareVisualSnapshotsResult } from "./visual/diff.js";
import { isCreateVisualSnapshotParams, isCreateVisualSnapshotResult } from "./visual/snapshot.js";
import {
  isGetStyleAttributionParams,
  isGetStyleAttributionResult,
} from "./visual/style-attribution.js";

import {StateSourcesParamsSchema, StateSourcesResultSchema, GlobalStateParamsSchema, GlobalStateResultSchema, LayoutRelationsParamsSchema, LayoutRelationsResultSchema} from './state-layout.js';
export const inspectionContract = {
  [RPC_METHODS.getInspectionAnnotation]: inspectionOperation({params: GetInspectionAnnotationParamsSchema, result: InspectionAnnotationResultSchema, session: 'required', correlate: (value, params, context) => correlateInspectionAnnotation(value, params.issueId, context), meta: {title: 'getInspectionAnnotation', effect: 'read', idempotent: true, permissions: ['history:read'], cli: {inputField: 'params'}}}),
  [RPC_METHODS.handleInspectionAnnotation]: inspectionOperation({params: HandleInspectionAnnotationParamsSchema, result: InspectionAnnotationResultSchema, session: 'required', correlate: (value, params, context) => correlateInspectionAnnotation(value, params.issueId, context), meta: {title: 'handleInspectionAnnotation', effect: 'write', idempotent: false, permissions: ['issue:write'], cli: {inputField: 'params'}}}),
  [RPC_METHODS.replyInspectionAnnotation]: inspectionOperation({params: ReplyInspectionAnnotationParamsSchema, result: InspectionAnnotationResultSchema, session: 'required', correlate: (value, params, context) => correlateInspectionAnnotation(value, params.issueId, context), meta: {title: 'replyInspectionAnnotation', effect: 'write', idempotent: false, permissions: ['issue:write'], cli: {inputField: 'params'}}}),
  [RPC_METHODS.getStateSources]: inspectionOperation({params: StateSourcesParamsSchema, result: StateSourcesResultSchema, session: 'required', correlate: (value, _params, context) => StateSourcesResultSchema.safeParse(value).success && (value as {sessionId: string}).sessionId === context.sessionId && (context.projectId === undefined || (value as {projectId: string}).projectId === context.projectId), meta: {description: 'List explicitly registered Zustand stores and Query clients with source identity and context generation; never inspect arbitrary globals', effect: 'read', idempotent: true, permissions: ['runtime:inspect'], cli: {}}}),
  [RPC_METHODS.getGlobalState]: inspectionOperation({params: GlobalStateParamsSchema, result: GlobalStateResultSchema, session: 'required', correlate: (value, params, context) => {const parsed = GlobalStateResultSchema.safeParse(value); return parsed.success && parsed.data.sessionId === context.sessionId && (context.projectId === undefined || parsed.data.projectId === context.projectId) && parsed.data.sourceId === params.sourceId && parsed.data.generation === params.generation;}, meta: {description: 'Read one explicitly registered state source at its discovered generation as a bounded serialized snapshot; no actions or fetchers run', effect: 'read', idempotent: true, permissions: ['runtime:inspect'], cli: {}}}),
  [RPC_METHODS.getLayoutRelations]: inspectionOperation({params: LayoutRelationsParamsSchema, result: LayoutRelationsResultSchema, session: 'required', correlate: (value, params, context) => {const parsed = LayoutRelationsResultSchema.safeParse(value); return parsed.success && parsed.data.sessionId === context.sessionId && (context.projectId === undefined || parsed.data.projectId === context.projectId) && JSON.stringify(parsed.data.target) === JSON.stringify(params.target) && parsed.data.boxes.length <= (params.maxBoxes ?? 64) + 1 && parsed.data.relations.length <= (params.maxRelations ?? 128);}, meta: {description: 'Read copied geometry and deterministic layout relations from one original visual capture, with CSS viewport coordinates and explicit limits', effect: 'read', idempotent: true, permissions: ['runtime:inspect'], cli: {}}}),
  [RPC_METHODS.getComponentInventoryObservation]: inspectionOperation({
    params: ComponentInventoryObservationParamsSchema,
    result: InventoryGeometryObservationV1Schema,
    session: "required",
    validateParams: isComponentInventoryObservationParams,
    correlate: (value, params): boolean => isInventoryGeometryObservationV1(value, params),
    meta: {
      title: "Observe inventory candidate geometry",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      cli: { inputField: "params" },
      projectionNotes: [
        {
          direction: "output",
          path: "",
          message:
            "Explicit capability required. Correlate observationId; copied association precedes geometry. Candidate positions do not prove current ownership or authorize effects. Limits, intervals, outcomes and coverage require executable refinements.",
        },
      ],
    },
  }),
  [RPC_METHODS.getCancellableComponentInventory]: inspectionOperation({
    params: CancellableComponentInventoryParamsSchema,
    result: CancellableComponentInventoryResultSchema,
    session: "required",
    validateParams: isCancellableComponentInventoryParams,
    correlate: (value): boolean => isCancellableComponentInventoryResult(value),
    meta: {
      title: "Read caller-owned cancellable inventory",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.cancelComponentInventory]: inspectionOperation({
    params: CancelComponentInventoryParamsSchema,
    result: CancelComponentInventoryResultSchema,
    session: "required",
    validateParams: isCancelComponentInventoryParams,
    correlate: (value, params): boolean => isCancelComponentInventoryResult(value, params),
    meta: {
      title: "Request cancellation of own inventory",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      cli: { inputField: "params" },
      projectionNotes: [{
        direction: "output",
        path: "status",
        message: "requested confirms cancellation intent only, never handler settlement or rollback. not-pending reveals no other caller's work.",
      }],
    },
  }),
  [RPC_METHODS.getComponentExploration]: inspectionOperation({
    params: ComponentExplorationParamsSchema,
    result: ComponentExplorationResultSchema,
    session: "required",
    validateParams: isComponentExplorationParams,
    correlate: (value, params, context): boolean => isComponentExplorationResult(value, params),
    meta: {
      title: "get component exploration",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.serverPing]: inspectionNoParamsOperation({
    result: ServerPingResultSchema,
    session: "forbidden",
    correlate: (value, params, context): boolean => isServerPingResult(value),
    meta: {
      title: "server ping",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: {},
    },
  }),
  [RPC_METHODS.serverListSessions]: inspectionNoParamsOperation({
    result: ServerListSessionsResultSchema,
    session: "forbidden",
    correlate: (value, params, context): boolean => isServerListSessionsResult(value),
    meta: {
      title: "server list sessions",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: {},
    },
  }),
  [RPC_METHODS.runtimeRegister]: inspectionOperation({
    params: RuntimeRegistrationSchema,
    result: RuntimeSessionSchema,
    session: "forbidden",
    validateParams: isRuntimeRegistration,
    correlate: (value, params, context): boolean => isRuntimeSession(value),
    meta: {
      title: "runtime register",
      effect: "write",
      idempotent: false,
      permissions: ["runtime:attach"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: false,
    },
  }),
  [RPC_METHODS.getRuntimeInfo]: inspectionNoParamsOperation({
    result: RuntimeInfoSchema,
    session: "required",
    correlate: (value, params, context): boolean => isRuntimeInfo(value),
    meta: {
      title: "get runtime info",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { command: ["runtime", "info"], arguments: [{ field: "sessionId", positional: true }] },
    },
  }),
  [RPC_METHODS.serverSetEventAssociation]: inspectionOperation({
    params: SetEventAssociationParamsSchema,
    result: SetEventAssociationResultSchema,
    session: "forbidden",
    validateParams: isSetEventAssociationParams,
    correlate: (value, params, context): boolean => isSetEventAssociationResult(value, params),
    meta: {
      title: "server set event association",
      effect: "write",
      idempotent: false,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getPageSnapshot]: inspectionOperation({
    params: GetPageSnapshotParamsSchema,
    result: GetPageSnapshotResultSchema,
    session: "required",
    validateParams: isGetPageSnapshotParams,
    correlate: (value, params, context): boolean => isGetPageSnapshotResult(value, params),
    meta: {
      title: "get page snapshot",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: {
        command: ["runtime", "snapshot"],
        inputField: "params",
        arguments: [{ field: "sessionId", positional: true }],
      },
    },
  }),
  [RPC_METHODS.diveIntoComponent]: inspectionOperation({
    params: DiveIntoComponentParamsSchema,
    result: DiveIntoComponentResultSchema,
    session: "required",
    validateParams: isDiveIntoComponentParams,
    correlate: (value, params, context): boolean => isDiveIntoComponentResult(value, params),
    meta: {
      title: "dive into component",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.searchComponents]: inspectionOperation({
    params: SearchComponentsParamsSchema,
    result: SearchComponentsResultSchema,
    session: "required",
    validateParams: isSearchComponentsParams,
    correlate: (value, params, context): boolean => isSearchComponentsResult(value, params),
    meta: {
      title: "search components",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: {
        command: ["runtime", "search"],
        inputField: "params",
        arguments: [{ field: "sessionId", positional: true }],
      },
    },
  }),
  [RPC_METHODS.getComponentAtPoint]: inspectionOperation({
    params: GetComponentAtPointParamsSchema,
    result: GetComponentAtPointResultSchema,
    session: "required",
    validateParams: isGetComponentAtPointParams,
    correlate: (value, params, context): boolean => isGetComponentAtPointResult(value, params),
    meta: {
      title: "get component at point",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getComponentSummary]: inspectionOperation({
    params: GetComponentSummaryParamsSchema,
    result: GetComponentSummaryResultSchema,
    session: "required",
    validateParams: isGetComponentSummaryParams,
    correlate: (value, params, context): boolean => isGetComponentSummaryResult(value, params),
    meta: {
      title: "get component summary",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getComponentSource]: inspectionOperation({
    params: GetComponentSourceParamsSchema,
    result: GetComponentSourceResultSchema,
    session: "required",
    validateParams: isGetComponentSourceParams,
    correlate: (value, params, context): boolean => isGetComponentSourceResult(value, params),
    meta: {
      title: "get component source",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.overlaySetInspectMode]: inspectionOperation({
    params: SetInspectModeParamsSchema,
    result: SetInspectModeResultSchema,
    session: "required",
    validateParams: isSetInspectModeParams,
    correlate: (value, params, context): boolean => isSetInspectModeResult(value, params),
    meta: {
      title: "overlay set inspect mode",
      effect: "write",
      idempotent: false,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.overlayHighlightComponent]: inspectionOperation({
    params: HighlightComponentParamsSchema,
    result: HighlightComponentResultSchema,
    session: "required",
    validateParams: isHighlightComponentParams,
    correlate: (value, params, context): boolean => isHighlightComponentResult(value, params),
    meta: {
      title: "overlay highlight component",
      effect: "write",
      idempotent: false,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.overlaySetReviewMode]: inspectionOperation({
    params: SetReviewModeParamsSchema,
    result: SetReviewModeResultSchema,
    session: "required",
    validateParams: isSetReviewModeParams,
    correlate: (value, params, context): boolean => isSetReviewModeResult(value, params),
    meta: {
      title: "overlay set review mode",
      effect: "write",
      idempotent: false,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.overlaySetInteractionControl]: inspectionOperation({
    params: SetInteractionControlParamsSchema,
    result: SetInteractionControlResultSchema,
    session: "required",
    validateParams: isSetInteractionControlParams,
    correlate: (value, params, context): boolean => isSetInteractionControlResult(value, params),
    meta: {
      title: "overlay set interaction control",
      effect: "write",
      idempotent: false,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getComponentBox]: inspectionOperation({
    params: GetComponentBoxParamsSchema,
    result: GetComponentBoxResultSchema,
    session: "required",
    validateParams: isGetComponentBoxParams,
    correlate: (value, params, context): boolean => isGetComponentBoxResult(value, params),
    meta: {
      title: "get component box",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.captureVisualContext]: inspectionOperation({
    params: CaptureVisualContextParamsSchema,
    result: CaptureVisualContextResultSchema,
    session: "required",
    validateParams: isCaptureVisualContextParams,
    correlate: (value, params, context): boolean => isCaptureVisualContextResult(value, params),
    meta: {
      title: "capture visual context",
      effect: "write",
      idempotent: false,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getComputedStyle]: inspectionOperation({
    params: GetComputedStyleParamsSchema,
    result: GetComputedStyleResultSchema,
    session: "required",
    validateParams: isGetComputedStyleParams,
    correlate: (value, params, context): boolean => isGetComputedStyleResult(value, params),
    meta: {
      title: "get computed style",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getStyleSources]: inspectionOperation({
    params: GetStyleSourcesParamsSchema,
    result: GetStyleSourcesResultSchema,
    session: "required",
    validateParams: isGetStyleSourcesParams,
    correlate: (value, params, context): boolean => isGetStyleSourcesResult(value, params),
    meta: {
      title: "get style sources",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getStyleAttribution]: inspectionOperation({
    params: GetStyleAttributionParamsSchema,
    result: GetStyleAttributionResultSchema,
    session: "required",
    validateParams: isGetStyleAttributionParams,
    correlate: (value, params, context): boolean => isGetStyleAttributionResult(value, params),
    meta: {
      title: "get style attribution",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getComponentOperations]: inspectionOperation({
    params: GetComponentOperationsParamsSchema,
    result: GetComponentOperationsResultSchema,
    session: "required",
    validateParams: isGetComponentOperationsParams,
    correlate: (value, params, context): boolean => isGetComponentOperationsResult(value, params),
    meta: {
      title: "get component operations",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: {
        command: ["runtime", "operations"],
        inputField: "params",
        arguments: [
          { field: "sessionId", positional: true },
          { field: "params.componentId", positional: true },
        ],
      },
    },
  }),
  [RPC_METHODS.invokeComponentOperation]: inspectionOperation({
    params: InvokeComponentOperationParamsSchema,
    result: InvokeComponentOperationResultSchema,
    session: "required",
    validateParams: isInvokeComponentOperationParams,
    correlate: (value, params, context): boolean => isInvokeComponentOperationResult(value, params),
    meta: {
      title: "invoke component operation",
      effect: "write",
      idempotent: false,
      permissions: ["runtime:operate"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: {
        command: ["runtime", "invoke"],
        inputField: "params",
        arguments: [
          { field: "sessionId", positional: true },
          { field: "params.componentId", positional: true },
        ],
      },
      destructive: true,
    },
  }),
  [RPC_METHODS.getRecentOperationTraces]: inspectionOperation({
    params: GetRecentOperationTracesParamsSchema,
    result: GetRecentOperationTracesResultSchema,
    session: "required",
    validateParams: isGetRecentOperationTracesParams,
    correlate: (value, params, context): boolean => isGetRecentOperationTracesResult(value, params),
    meta: {
      title: "get recent operation traces",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: {
        command: ["runtime", "traces"],
        inputField: "params",
        arguments: [
          { field: "sessionId", positional: true },
          { field: "params.componentId", positional: true },
        ],
      },
    },
  }),
  [RPC_METHODS.getComponentState]: inspectionOperation({
    params: GetComponentStateParamsSchema,
    result: GetComponentStateResultSchema,
    session: "required",
    validateParams: isGetComponentStateParams,
    correlate: (value, params, context): boolean => isGetComponentStateResult(value, params),
    meta: {
      title: "get component state",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: {
        command: ["runtime", "state"],
        inputField: "params",
        arguments: [
          { field: "sessionId", positional: true },
          { field: "params.componentId", positional: true },
        ],
      },
    },
  }),
  [RPC_METHODS.createReviewIssueCapture]: inspectionOperation({
    params: CreateReviewIssueParamsSchema,
    result: CreateReviewIssueCaptureResultSchema,
    session: "required",
    validateParams: isCreateReviewIssueParams,
    correlate: (value, params, context): boolean =>
      context.projectId !== undefined &&
      context.sessionId !== undefined &&
      isCreateReviewIssueCaptureResult(value, params, {
        projectId: context.projectId,
        sessionId: context.sessionId,
      }),
    meta: {
      title: "create review issue capture",
      effect: "write",
      idempotent: false,
      permissions: ["runtime:operate"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.promoteIssueCapture]: inspectionOperation({
    params: PromoteIssueParamsSchema,
    result: PromoteIssueCaptureResultSchema,
    session: "required",
    validateParams: isPromoteIssueParams,
    correlate: (value, params, context): boolean =>
      context.projectId !== undefined &&
      context.sessionId !== undefined &&
      isPromoteIssueCaptureResult(value, params, {
        projectId: context.projectId,
        sessionId: context.sessionId,
      }),
    meta: {
      title: "promote issue capture",
      effect: "write",
      idempotent: false,
      permissions: ["runtime:operate"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.createReviewIssue]: inspectionOperation({
    params: CreateReviewIssueParamsSchema,
    result: CreateReviewIssueResultSchema,
    session: "required",
    validateParams: isCreateReviewIssueParams,
    correlate: (value, params, context): boolean =>
      context.sessionId !== undefined &&
      isCreateReviewIssueResult(value, params, context.sessionId),
    meta: {
      title: "create review issue",
      effect: "write",
      idempotent: false,
      permissions: ["issue:write"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.captureReviewPreview]: inspectionOperation({
    params: CaptureReviewPreviewParamsSchema,
    result: CaptureReviewPreviewResultSchema,
    session: "required",
    validateParams: isCaptureReviewPreviewParams,
    correlate: (value, params, context): boolean =>
      context.projectId !== undefined &&
      context.sessionId !== undefined &&
      isCaptureReviewPreviewResult(value, params, {
        projectId: context.projectId,
        sessionId: context.sessionId,
      }),
    meta: {
      title: "capture review preview",
      effect: "write",
      idempotent: false,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getReviewIssueCapturePlan]: inspectionOperation({
    params: GetReviewIssueCapturePlanParamsSchema,
    result: GetReviewIssueCapturePlanResultSchema,
    session: "required",
    validateParams: isGetReviewIssueCapturePlanParams,
    correlate: (value, params, context): boolean =>
      isGetReviewIssueCapturePlanResult(value, params),
    meta: {
      title: "get review issue capture plan",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getIssueReferenceImage]: inspectionOperation({
    params: GetIssueReferenceImageParamsSchema,
    result: GetIssueReferenceImageResultSchema,
    session: "required",
    validateParams: isGetIssueReferenceImageParams,
    correlate: (value, params, context): boolean =>
      context.sessionId !== undefined &&
      isGetIssueReferenceImageResult(value, params, context.sessionId),
    meta: {
      title: "get issue reference image",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getIssueScreenshot]: inspectionOperation({
    params: GetIssueScreenshotParamsSchema,
    result: GetIssueScreenshotResultSchema,
    session: "required",
    validateParams: isGetIssueScreenshotParams,
    correlate: (value, params, context): boolean =>
      context.sessionId !== undefined &&
      isGetIssueScreenshotResult(value, params, context.sessionId),
    meta: {
      title: "get issue screenshot",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getReviewContext]: inspectionOperation({
    params: GetReviewContextParamsSchema,
    result: GetReviewContextResultSchema,
    session: "required",
    validateParams: isGetReviewContextParams,
    correlate: (value, params, context): boolean =>
      context.projectId !== undefined &&
      context.sessionId !== undefined &&
      isGetReviewContextResult(value, params, {
        projectId: context.projectId,
        sessionId: context.sessionId,
      }),
    meta: {
      title: "get review context",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.runComponentAudit]: inspectionOperation({
    params: RunComponentAuditParamsSchema,
    result: RunComponentAuditResultSchema,
    session: "required",
    validateParams: isRunComponentAuditParams,
    correlate: (value, params, context): boolean =>
      context.projectId !== undefined &&
      context.sessionId !== undefined &&
      isRunComponentAuditResult(value, params, {
        projectId: context.projectId,
        sessionId: context.sessionId,
      }),
    meta: {
      title: "run component audit",
      effect: "write",
      idempotent: false,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.runPageAudit]: inspectionOperation({
    params: RunPageAuditParamsSchema,
    result: RunPageAuditResultSchema,
    session: "required",
    validateParams: isRunPageAuditParams,
    correlate: (value, params, context): boolean =>
      context.projectId !== undefined &&
      context.sessionId !== undefined &&
      isRunPageAuditResult(value, params, {
        projectId: context.projectId,
        sessionId: context.sessionId,
      }),
    meta: {
      title: "run page audit",
      effect: "write",
      idempotent: false,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.proveRuntimeDocument]: inspectionOperation({
    params: DocumentAssociationChallengeSchema,
    result: ProveRuntimeDocumentResultSchema,
    session: "required",
    validateParams: isProveRuntimeDocumentParams,
    correlate: (value, params, context): boolean =>
      context.projectId !== undefined &&
      context.sessionId !== undefined &&
      isProveRuntimeDocumentResult(value, params, {
        projectId: context.projectId,
        sessionId: context.sessionId,
      }),
    meta: {
      title: "prove runtime document",
      effect: "write",
      idempotent: false,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getAuditRun]: inspectionOperation({
    params: GetAuditRunParamsSchema,
    result: GetAuditRunResultSchema,
    session: "required",
    validateParams: isGetAuditRunParams,
    correlate: (value, params, context): boolean =>
      context.projectId !== undefined &&
      context.sessionId !== undefined &&
      isGetAuditRunResult(value, params, {
        projectId: context.projectId,
        sessionId: context.sessionId,
      }),
    meta: {
      title: "get audit run",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.detectReviewAnomalies]: inspectionOperation({
    params: DetectReviewAnomaliesParamsSchema,
    result: DetectReviewAnomaliesResultSchema,
    session: "required",
    validateParams: isDetectReviewAnomaliesParams,
    correlate: (value, params, context): boolean =>
      context.projectId !== undefined &&
      context.sessionId !== undefined &&
      isDetectReviewAnomaliesResult(value, params, {
        projectId: context.projectId,
        sessionId: context.sessionId,
      }),
    meta: {
      title: "detect review anomalies",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.promoteIssue]: inspectionOperation({
    params: PromoteIssueParamsSchema,
    result: PromoteIssueResultSchema,
    session: "required",
    validateParams: isPromoteIssueParams,
    correlate: (value, params, context): boolean =>
      context.projectId !== undefined &&
      context.sessionId !== undefined &&
      isPromoteIssueResult(value, params, {
        projectId: context.projectId,
        sessionId: context.sessionId,
      }),
    meta: {
      title: "promote issue",
      effect: "write",
      idempotent: false,
      permissions: ["issue:write"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getIssues]: inspectionOperation({
    params: GetIssuesParamsSchema,
    result: GetIssuesResultSchema,
    session: "required",
    validateParams: isGetIssuesParams,
    correlate: (value, params, context): boolean =>
      context.sessionId !== undefined && isGetIssuesResult(value, params, context.sessionId),
    meta: {
      title: "get issues",
      effect: "read",
      idempotent: true,
      permissions: ["history:read"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getIssueTrace]: inspectionOperation({
    params: GetIssueTraceParamsSchema,
    result: GetIssueTraceResultSchema,
    session: "required",
    validateParams: isGetIssueTraceParams,
    correlate: (value, params, context): boolean =>
      context.sessionId !== undefined && isGetIssueTraceResult(value, params, context.sessionId),
    meta: {
      title: "get issue trace",
      effect: "read",
      idempotent: true,
      permissions: ["history:read"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.resolveIssue]: inspectionOperation({
    params: ResolveIssueParamsSchema,
    result: ResolveIssueResultSchema,
    session: "required",
    validateParams: isResolveIssueParams,
    correlate: (value, params, context): boolean =>
      context.sessionId !== undefined && isResolveIssueResult(value, params, context.sessionId),
    meta: {
      title: "resolve issue",
      effect: "write",
      idempotent: false,
      permissions: ["issue:write"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getRecentTimeline]: inspectionOperation({
    params: GetRecentTimelineParamsSchema,
    result: GetRecentTimelineResultSchema,
    session: "required",
    validateParams: isGetRecentTimelineParams,
    correlate: (value, params, context): boolean =>
      context.sessionId !== undefined &&
      isGetRecentTimelineResult(value, params, context.sessionId),
    meta: {
      title: "get recent timeline",
      effect: "read",
      idempotent: true,
      permissions: ["history:read"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.readNetworkEvidence]: inspectionOperation({
    params: ReadNetworkEvidenceParamsSchema,
    result: ReadNetworkEvidenceResultSchema,
    session: "required",
    validateParams: isReadNetworkEvidenceParams,
    correlate: (value, params, context): boolean =>
      context.projectId !== undefined &&
      context.sessionId !== undefined &&
      isReadNetworkEvidenceResult(value, params, {
        projectId: context.projectId,
        sessionId: context.sessionId,
      }),
    meta: {
      title: "read network evidence",
      effect: "write",
      idempotent: false,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getPersistentIssueScopes]: inspectionOperation({
    params: GetPersistentIssueScopesParamsSchema,
    result: GetPersistentIssueScopesResultSchema,
    session: "required",
    validateParams: isGetPersistentIssueScopesParams,
    correlate: (value, params, context): boolean =>
      context.sessionId !== undefined &&
      isGetPersistentIssueScopesResult(value, params, context.sessionId),
    meta: {
      title: "get persistent issue scopes",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:operate"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getPersistentIssues]: inspectionOperation({
    params: GetPersistentIssuesParamsSchema,
    result: GetPersistentIssuesResultSchema,
    session: "required",
    validateParams: isGetPersistentIssuesParams,
    correlate: (value, params, context): boolean =>
      context.sessionId !== undefined &&
      isGetPersistentIssuesResult(value, params, context.sessionId),
    meta: {
      title: "get persistent issues",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:operate"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getPersistentIssueTrace]: inspectionOperation({
    params: GetPersistentIssueTraceParamsSchema,
    result: GetPersistentIssueTraceResultSchema,
    session: "required",
    validateParams: isGetPersistentIssueTraceParams,
    correlate: (value, params, context): boolean =>
      context.sessionId !== undefined &&
      isGetPersistentIssueTraceResult(value, params, context.sessionId),
    meta: {
      title: "get persistent issue trace",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:operate"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.detectVisualAnomalies]: inspectionOperation({
    params: DetectVisualAnomaliesParamsSchema,
    result: DetectVisualAnomaliesResultSchema,
    session: "required",
    validateParams: isDetectVisualAnomaliesParams,
    correlate: (value, params, context): boolean =>
      context.sessionId !== undefined &&
      isDetectVisualAnomaliesResult(value, params, context.sessionId),
    meta: {
      title: "detect visual anomalies",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.createVisualSnapshot]: inspectionOperation({
    params: CreateVisualSnapshotParamsSchema,
    result: CreateVisualSnapshotResultSchema,
    session: "required",
    validateParams: isCreateVisualSnapshotParams,
    correlate: (value, params, context): boolean =>
      context.sessionId !== undefined &&
      isCreateVisualSnapshotResult(value, params, context.sessionId),
    meta: {
      title: "create visual snapshot",
      effect: "write",
      idempotent: false,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.compareVisualSnapshot]: inspectionOperation({
    params: CompareVisualSnapshotsParamsSchema,
    result: CompareVisualSnapshotsResultSchema,
    session: "required",
    validateParams: isCompareVisualSnapshotsParams,
    correlate: (value, params, context): boolean =>
      context.sessionId !== undefined &&
      isCompareVisualSnapshotsResult(value, params, context.sessionId),
    meta: {
      title: "compare visual snapshot",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getAdapterHealth]: inspectionOperation({
    params: GetAdapterHealthParamsSchema,
    result: GetAdapterHealthResultSchema,
    session: "required",
    validateParams: isGetAdapterHealthParams,
    correlate: (value, params, context): boolean =>
      context.sessionId !== undefined && isGetAdapterHealthResult(value, params, context.sessionId),
    meta: {
      title: "get adapter health",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.issueConnectionTicket]: inspectionOperation({
    params: SaasBindingSchema,
    result: ConnectionTicketResultSchema,
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.issueConnectionTicket, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.issueConnectionTicket, value, params, context),
    meta: {
      title: "server issue connection ticket",
      effect: "write",
      idempotent: false,
      permissions: [],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: false,
    },
  }),
  [RPC_METHODS.authenticate]: inspectionOperation({
    params: AuthenticateParamsSchema,
    result: AuthenticateResultSchema,
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.authenticate, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.authenticate, value, params, context),
    meta: {
      title: "server authenticate",
      effect: "write",
      idempotent: false,
      permissions: [],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: false,
    },
  }),
  [RPC_METHODS.registerAuthenticatedRuntime]: inspectionOperation({
    params: RuntimeRegistrationSchema,
    result: AuthenticatedRuntimeSessionSchema,
    session: "forbidden",
    validateParams: (value): boolean =>
      isSaasParams(RPC_METHODS.registerAuthenticatedRuntime, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.registerAuthenticatedRuntime, value, params, context),
    meta: {
      title: "runtime register authenticated",
      effect: "write",
      idempotent: false,
      permissions: ["runtime:attach"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: false,
    },
  }),
  [RPC_METHODS.listAuthenticatedSessions]: inspectionOperation({
    params: z.record(z.string(), z.never()),
    result: z.object({ sessions: z.array(AuthenticatedRuntimeSessionSchema) }).strict(),
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.listAuthenticatedSessions, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.listAuthenticatedSessions, value, params, context),
    meta: {
      title: "server list authenticated sessions",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:inspect"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.createProject]: inspectionOperation({
    params: CreateProjectParamsSchema,
    result: z.object({ mutationId: z.string(), project: SaasProjectSchema }).strict(),
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.createProject, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.createProject, value, params, context),
    meta: {
      title: "server create project",
      effect: "write",
      idempotent: false,
      permissions: ["project:admin"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
      requestIdentity: "params.mutationId",
    },
  }),
  [RPC_METHODS.getProject]: inspectionOperation({
    params: SaasProjectSelectorSchema,
    result: z.object({ project: SaasProjectSchema }).strict(),
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.getProject, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.getProject, value, params, context),
    meta: {
      title: "server get project",
      effect: "read",
      idempotent: true,
      permissions: ["runtime:operate"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.setProjectStatus]: inspectionOperation({
    params: SetProjectStatusParamsSchema,
    result: z.object({ mutationId: z.string(), project: SaasProjectSchema }).strict(),
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.setProjectStatus, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.setProjectStatus, value, params, context),
    meta: {
      title: "server set project status",
      effect: "write",
      idempotent: false,
      permissions: ["project:admin"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
      requestIdentity: "params.mutationId",
    },
  }),
  [RPC_METHODS.getProjectCredential]: inspectionOperation({
    params: z.object({ projectId: z.string(), credentialId: z.string() }).strict(),
    result: z.object({ credential: ProjectCredentialSchema }).strict(),
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.getProjectCredential, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.getProjectCredential, value, params, context),
    meta: {
      title: "server get project credential",
      effect: "read",
      idempotent: true,
      permissions: ["project:admin"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.listProjectCredentials]: inspectionOperation({
    params: z
      .object({ projectId: z.string(), limit: z.number(), cursor: z.string().exactOptional() })
      .strict(),
    result: z
      .object({
        projectId: z.string(),
        items: z.array(ProjectCredentialSchema),
        snapshotAt: z.number(),
        nextCursor: z.string().exactOptional(),
        limitations: z.array(z.string()),
        limit: z.number(),
        cursor: z.string().exactOptional(),
      })
      .strict(),
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.listProjectCredentials, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.listProjectCredentials, value, params, context),
    meta: {
      title: "server list project credentials",
      effect: "read",
      idempotent: true,
      permissions: ["project:admin"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getCredentialIssuance]: inspectionOperation({
    params: z.object({ projectId: z.string(), issuanceId: z.string() }).strict(),
    result: z.object({ issuanceId: z.string(), credential: ProjectCredentialSchema }).strict(),
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.getCredentialIssuance, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.getCredentialIssuance, value, params, context),
    meta: {
      title: "server get credential issuance",
      effect: "read",
      idempotent: true,
      permissions: ["project:admin"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.createProjectCredential]: inspectionOperation({
    params: CreateProjectCredentialParamsSchema,
    result: CredentialSecretResultSchema,
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.createProjectCredential, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.createProjectCredential, value, params, context),
    meta: {
      title: "server create project credential",
      effect: "write",
      idempotent: false,
      permissions: ["project:admin"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
      requestIdentity: "params.issuanceId",
    },
  }),
  [RPC_METHODS.rotateProjectCredential]: inspectionOperation({
    params: RotateProjectCredentialParamsSchema,
    result: CredentialSecretResultSchema,
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.rotateProjectCredential, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.rotateProjectCredential, value, params, context),
    meta: {
      title: "server rotate project credential",
      effect: "write",
      idempotent: false,
      permissions: ["project:admin"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
      requestIdentity: "params.issuanceId",
    },
  }),
  [RPC_METHODS.revokeProjectCredential]: inspectionOperation({
    params: ChangeProjectCredentialParamsSchema,
    result: z.object({ mutationId: z.string(), credential: ProjectCredentialSchema }).strict(),
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.revokeProjectCredential, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.revokeProjectCredential, value, params, context),
    meta: {
      title: "server revoke project credential",
      effect: "write",
      idempotent: false,
      permissions: ["project:admin"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
      requestIdentity: "params.mutationId",
    },
  }),
  [RPC_METHODS.createReviewSession]: inspectionOperation({
    params: CreateReviewSessionParamsSchema,
    result: z.object({ mutationId: z.string(), review: DurableReviewSessionSchema }).strict(),
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.createReviewSession, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.createReviewSession, value, params, context),
    meta: {
      title: "server create review session",
      effect: "write",
      idempotent: false,
      permissions: ["review:write"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
      requestIdentity: "params.mutationId",
    },
  }),
  [RPC_METHODS.listReviewSessions]: inspectionOperation({
    params: z
      .object({ projectId: z.string(), limit: z.number(), cursor: z.string().exactOptional() })
      .strict(),
    result: z
      .object({
        projectId: z.string(),
        items: z.array(DurableReviewSessionSchema),
        snapshotAt: z.number(),
        nextCursor: z.string().exactOptional(),
        limitations: z.array(z.string()),
        limit: z.number(),
        cursor: z.string().exactOptional(),
      })
      .strict(),
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.listReviewSessions, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.listReviewSessions, value, params, context),
    meta: {
      title: "server list review sessions",
      effect: "read",
      idempotent: true,
      permissions: ["history:read"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getReviewSession]: inspectionOperation({
    params: SaasReviewSelectorSchema,
    result: z.object({ review: DurableReviewSessionSchema }).strict(),
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.getReviewSession, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.getReviewSession, value, params, context),
    meta: {
      title: "server get review session",
      effect: "read",
      idempotent: true,
      permissions: ["history:read"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.completeReviewSession]: inspectionOperation({
    params: CompleteReviewSessionParamsSchema,
    result: z.object({ mutationId: z.string(), review: DurableReviewSessionSchema }).strict(),
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.completeReviewSession, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.completeReviewSession, value, params, context),
    meta: {
      title: "server complete review session",
      effect: "write",
      idempotent: false,
      permissions: ["review:write"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
      requestIdentity: "params.mutationId",
    },
  }),
  [RPC_METHODS.getReviewIssues]: inspectionOperation({
    params: ReviewHistoryParamsSchema,
    result: z
      .object({
        reviewSessionId: z.string(),
        projectId: z.string(),
        items: z.array(IssueSummarySchema),
        snapshotAt: z.number(),
        nextCursor: z.string().exactOptional(),
        limitations: z.array(z.string()),
        limit: z.number(),
        cursor: z.string().exactOptional(),
      })
      .strict(),
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.getReviewIssues, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.getReviewIssues, value, params, context),
    meta: {
      title: "server get review issues",
      effect: "read",
      idempotent: true,
      permissions: ["history:read"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getReviewTrace]: inspectionOperation({
    params: ReviewTraceParamsSchema,
    result: z
      .object({
        reviewSessionId: z.string(),
        projectId: z.string(),
        runtimeSessionId: z.string(),
        issueId: z.string(),
        trace: IssueTraceSchema,
      })
      .strict(),
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.getReviewTrace, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.getReviewTrace, value, params, context),
    meta: {
      title: "server get review trace",
      effect: "read",
      idempotent: true,
      permissions: ["history:read"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.getReviewTimeline]: inspectionOperation({
    params: ReviewHistoryParamsSchema,
    result: z
      .object({
        reviewSessionId: z.string(),
        projectId: z.string(),
        items: z.array(TimelineEventSchema),
        snapshotAt: z.number(),
        nextCursor: z.string().exactOptional(),
        limitations: z.array(z.string()),
        limit: z.number(),
        cursor: z.string().exactOptional(),
      })
      .strict(),
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.getReviewTimeline, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.getReviewTimeline, value, params, context),
    meta: {
      title: "server get review timeline",
      effect: "read",
      idempotent: true,
      permissions: ["history:read"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.persistIssueScreenshot]: inspectionOperation({
    params: PersistIssueScreenshotParamsSchema,
    result: PersistIssueScreenshotResultSchema,
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.persistIssueScreenshot, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.persistIssueScreenshot, value, params, context),
    meta: {
      title: "server persist issue screenshot",
      effect: "write",
      idempotent: false,
      permissions: ["issue:write"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
      requestIdentity: "params.mutationId",
    },
  }),
  [RPC_METHODS.getIssueAsset]: inspectionOperation({
    params: IssueAssetLocatorSchema,
    result: GetIssueAssetResultSchema,
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.getIssueAsset, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.getIssueAsset, value, params, context),
    meta: {
      title: "server get issue asset",
      effect: "read",
      idempotent: true,
      permissions: ["history:read"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.readIssueAsset]: inspectionOperation({
    params: IssueAssetSelectorSchema,
    result: ReadIssueAssetResultSchema,
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.readIssueAsset, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.readIssueAsset, value, params, context),
    meta: {
      title: "server read issue asset",
      effect: "read",
      idempotent: true,
      permissions: ["history:read"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
    },
  }),
  [RPC_METHODS.removeIssueAsset]: inspectionOperation({
    params: RemoveIssueAssetParamsSchema,
    result: RemoveIssueAssetResultSchema,
    session: "forbidden",
    validateParams: (value): boolean => isSaasParams(RPC_METHODS.removeIssueAsset, value),
    correlate: (value, params, context): boolean =>
      isSaasResult(RPC_METHODS.removeIssueAsset, value, params, context),
    meta: {
      title: "server remove issue asset",
      effect: "write",
      idempotent: false,
      permissions: ["issue:write"],
      projectionNotes: [
        {
          direction: "input",
          path: "params",
          message:
            "Executable refinements enforce existing finite budgets, canonical identifiers and professional operation rules.",
        },
        {
          direction: "output",
          path: "",
          message:
            "Accept only results correlated to original params and trusted session/project/binding; correlation runs in the caller binding.",
        },
      ],
      cli: { inputField: "params" },
      requestIdentity: "params.mutationId",
    },
  }),
};

export type InspectionClient = ContractRouterClient<typeof inspectionContract>;
export type RpcContractMethod = keyof typeof inspectionContract;
// Index native schemas directly so generic method subsets retain their common fields.
type Inputs = {
  [M in RpcContractMethod]: z.input<
    NonNullable<(typeof inspectionContract)[M]["~orpc"]["inputSchema"]>
  >;
};
type Outputs = {
  [M in RpcContractMethod]: z.output<
    NonNullable<(typeof inspectionContract)[M]["~orpc"]["outputSchema"]>
  >;
};
type MethodParams<I> = I extends { params: infer P } ? P : undefined;
export type RpcMethodContractMap = {
  [M in RpcContractMethod]: { params: MethodParams<Inputs[M]>; result: Outputs[M] };
};
export type RpcMethodParams<M extends RpcContractMethod> = RpcMethodContractMap[M]["params"];
export type RpcMethodResult<M extends RpcContractMethod> = RpcMethodContractMap[M]["result"];
/** Catalog reservation is not implementation support or Runtime advertisement. */
export const INSPECTION_RESERVED_METHODS = Object.values(RPC_METHODS).filter(
  (method) => !Object.hasOwn(inspectionContract, method),
);
export const INSPECTION_CONTRACT_METHODS = Object.keys(inspectionContract) as RpcContractMethod[];
export function isInspectionContractMethod(method: unknown): method is RpcContractMethod {
  return typeof method === "string" && Object.hasOwn(inspectionContract, method);
}
