import {checkAdapterHealthFailureConstraints, checkAdapterCompatibilityEvidenceConstraints, checkAdapterHealthRecordConstraints, checkGetAdapterHealthParamsConstraints} from "../component/adapter-health.js";
import {checkReviewSelectionEventPayloadConstraints, checkSetReviewModeParamsConstraints, checkHighlightComponentParamsConstraints, checkSetInspectModeParamsConstraints} from "../component/overlay.js";
import {checkGetComponentStateParamsConstraints} from "../component/state.js";
import {checkSetInteractionControlParamsConstraints} from "../component/interaction-control.js";
import {checkGetComponentSourceParamsConstraints, checkGetComponentSummaryParamsConstraints, checkSearchComponentsParamsConstraints, checkDiveIntoComponentParamsConstraints, checkGetPageSnapshotParamsConstraints, checkComponentFlagsConstraints, checkComponentSourceLocationConstraints, checkComponentSummaryMetaConstraints, checkComponentSummaryConstraints} from "../component/query.js";
import {checkGetComponentAtPointParamsConstraints} from "../component/point.js";
import {checkComponentExplorationParamsConstraints} from "../component/exploration.js";
/** Native wire value schemas; public declarations infer their values from these definitions. */
import {z} from "zod";
import {feedbackPageAnchorSchema} from "../../context/contract/schema.js";
import {ComponentLocatorSchema, ComponentStateSnapshotSchema} from "./shared.js";
import {SerializedValueSchema} from "./serialized-value.js";
import {EvidenceLimitationSchema, EvidenceRectSchema} from "./evidence.js";

export const ComponentExplorationParamsSchema = z.union([z.object({"kind": z.literal("inventory"), "technical": z.union([z.literal(false), z.literal(true)]).optional()}).strict(), z.object({"kind": z.literal("summary"), "componentId": z.string()}).strict(), z.object({"kind": z.literal("detail"), "componentId": z.string()}).strict()]).refine((value: unknown): boolean => checkComponentExplorationParamsConstraints(value));

export const ComponentSummaryMetaSchema = z.object({"name": z.string().exactOptional(), "role": z.string().exactOptional(), "domain": z.string().exactOptional(), "tags": z.array(z.string()).exactOptional()}).strict().refine((value: unknown): boolean => checkComponentSummaryMetaConstraints(value));

export const ComponentSourceLocationSchema = z.object({"file": z.string(), "line": z.number(), "column": z.number().exactOptional()}).strict().refine((value: unknown): boolean => checkComponentSourceLocationConstraints(value));

export const ComponentFlagsSchema = z.object({"hasDebugMeta": z.union([z.literal(false), z.literal(true)]).exactOptional(), "hasState": z.union([z.literal(false), z.literal(true)]).exactOptional(), "hasOperations": z.union([z.literal(false), z.literal(true)]).exactOptional(), "hasError": z.union([z.literal(false), z.literal(true)]).exactOptional(), "hasNetwork": z.union([z.literal(false), z.literal(true)]).exactOptional(), "hasVisualWarning": z.union([z.literal(false), z.literal(true)]).exactOptional()}).strict().refine((value: unknown): boolean => checkComponentFlagsConstraints(value));

export const ComponentSummarySchema = z.object({"id": z.string(), "locator": ComponentLocatorSchema.exactOptional(), "useSiteId": z.string(), "displayName": z.string(), "parentId": z.string().exactOptional(), "childCount": z.number(), "meta": ComponentSummaryMetaSchema.exactOptional(), "source": ComponentSourceLocationSchema.exactOptional(), "flags": ComponentFlagsSchema, "lastSeenAt": z.number()}).strict().refine((value: unknown): boolean => checkComponentSummaryConstraints(value));

export const ComponentDetailLaneSerializedValueSchema = z.union([z.object({"status": z.literal("unavailable"), "reason": z.string()}).strict(), z.object({"status": z.literal("found"), "value": SerializedValueSchema}).strict()]);

export const ComponentRenderedRootSchema = z.object({"tag": z.string(), "role": z.string().optional(), "name": z.string().optional(), "description": z.string().optional(), "text": z.string()}).strict();

export const ComponentDomDetailSchema = z.object({"feedbackAnchor": feedbackPageAnchorSchema.optional(), "roots": z.array(ComponentRenderedRootSchema), "truncated": z.boolean(), "gaps": z.array(z.string())}).strict();

export const ComponentDetailLaneComponentDomDetailSchema = z.union([z.object({"status": z.literal("unavailable"), "reason": z.string()}).strict(), z.object({"status": z.literal("found"), "value": ComponentDomDetailSchema}).strict()]);

export const ComponentDetailResultSchema = z.object({"kind": z.literal("detail"), "componentId": z.string(), "capturedAt": z.number(), "props": ComponentDetailLaneSerializedValueSchema, "dom": ComponentDetailLaneComponentDomDetailSchema}).strict();

export const ComponentExplorationResultSchema = z.union([z.object({"kind": z.literal("inventory"), "components": z.array(ComponentSummarySchema), "boxes": z.array(z.object({"componentId": z.string(), "box": z.object({"x": z.number(), "y": z.number(), "width": z.number(), "height": z.number()}).strict(), "basis": z.union([z.literal("component-dom"), z.literal("descendant-dom")]).exactOptional()}).strict()), "truncated": z.boolean()}).strict(), z.object({"kind": z.literal("summary"), "componentId": z.string(), "state": z.array(z.string()), "events": z.array(z.string())}).strict(), ComponentDetailResultSchema]);

export const GetPageSnapshotParamsSchema = z.object({"cursor": z.union([z.null(), z.string()]).exactOptional(), "depth": z.literal(1).exactOptional(), "limit": z.number().exactOptional()}).strict().refine((value: unknown): boolean => checkGetPageSnapshotParamsConstraints(value));

export const GetPageSnapshotResultSchema = z.object({"nextCursor": z.union([z.null(), z.string()]).optional(), "components": z.array(ComponentSummarySchema), "capturedAt": z.number(), "truncated": z.boolean()}).strict();

export const DiveIntoComponentParamsSchema = z.object({"cursor": z.union([z.null(), z.string()]).exactOptional(), "componentId": z.string(), "limit": z.number().exactOptional()}).strict().refine((value: unknown): boolean => checkDiveIntoComponentParamsConstraints(value));

export const DiveIntoComponentResultSchema = z.object({"nextCursor": z.union([z.null(), z.string()]).optional(), "componentId": z.string(), "children": z.array(ComponentSummarySchema), "truncated": z.boolean()}).strict();

export const SearchComponentsParamsSchema = z.object({"cursor": z.union([z.null(), z.string()]).exactOptional(), "text": z.string().min(1).max(256).regex(/\S/, "Search text must contain a non-whitespace character; omit text to search all components").describe("Non-blank search text, up to 256 characters. Omit to search all components.").exactOptional(), "hasState": z.union([z.literal(false), z.literal(true)]).exactOptional(), "hasOperations": z.union([z.literal(false), z.literal(true)]).exactOptional(), "hasVisualWarning": z.union([z.literal(false), z.literal(true)]).exactOptional(), "limit": z.number().exactOptional()}).strict().refine((value: unknown): boolean => checkSearchComponentsParamsConstraints(value));

export const SearchComponentsResultSchema = z.object({"nextCursor": z.union([z.null(), z.string()]).optional(), "components": z.array(ComponentSummarySchema), "truncated": z.boolean()}).strict();

export const GetComponentAtPointParamsSchema = z.object({"x": z.number(), "y": z.number()}).strict().refine((value: unknown): boolean => checkGetComponentAtPointParamsConstraints(value));

export const GetComponentAtPointResultSchema = z.object({"x": z.number(), "y": z.number(), "componentId": z.union([z.null(), z.string()])}).strict();

export const GetComponentSummaryParamsSchema = z.object({"componentId": z.string()}).strict().refine((value: unknown): boolean => checkGetComponentSummaryParamsConstraints(value));

export const GetComponentSummaryResultSchema = z.object({"component": ComponentSummarySchema}).strict();

export const GetComponentSourceParamsSchema = z.object({"componentId": z.string()}).strict().refine((value: unknown): boolean => checkGetComponentSourceParamsConstraints(value));

export const GetComponentSourceResultSchema = z.object({"componentId": z.string(), "source": z.union([z.null(), ComponentSourceLocationSchema])}).strict();

export const SetInspectModeParamsSchema = z.object({"enabled": z.boolean(), "interactionLeaseId": z.string().optional()}).strict().refine((value: unknown): boolean => checkSetInspectModeParamsConstraints(value));

export const SetInspectModeResultSchema = z.object({"enabled": z.boolean(), "interactionLeaseId": z.string().optional()}).strict();

export const HighlightComponentParamsSchema = z.object({"componentId": z.string()}).strict().refine((value: unknown): boolean => checkHighlightComponentParamsConstraints(value));

export const HighlightComponentResultSchema = z.object({"componentId": z.string()}).strict();

export const SetReviewModeParamsSchema = z.object({"enabled": z.boolean(), "selectionMode": z.union([z.literal("component"), z.literal("region"), z.literal("component-or-region")]).optional(), "interactionLeaseId": z.string().optional()}).strict().refine((value: unknown): boolean => checkSetReviewModeParamsConstraints(value));

export const ReviewSelectionModeSchema = z.union([z.literal("component"), z.literal("region"), z.literal("component-or-region")]);

export const SetReviewModeResultSchema = z.object({"enabled": z.boolean(), "selectionMode": ReviewSelectionModeSchema, "interactionLeaseId": z.string().optional()}).strict();

export const SetInteractionControlParamsSchema = z.union([z.object({"action": z.literal("acquire"), "clientMutationId": z.string(), "ttlMs": z.number().optional()}).strict(), z.object({"action": z.literal("release"), "leaseId": z.string()}).strict()]).refine((value: unknown): boolean => checkSetInteractionControlParamsConstraints(value));

export const SetInteractionControlResultSchema = z.union([z.object({"status": z.literal("acquired"), "leaseId": z.string()}).strict(), z.object({"status": z.literal("controlled-elsewhere")}).strict(), z.object({"status": z.literal("released"), "leaseId": z.string()}).strict(), z.object({"status": z.literal("lease-lost"), "leaseId": z.string()}).strict()]);

export const GetComponentStateParamsSchema = z.object({"componentId": z.string()}).strict().refine((value: unknown): boolean => checkGetComponentStateParamsConstraints(value));

export const ComponentStateAdapterFailureCodeSchema = z.union([z.literal("aborted"), z.literal("collector-failed"), z.literal("invalid-snapshot")]);

export const ComponentStateAdapterFailureSchema = z.object({"adapterId": z.string(), "code": ComponentStateAdapterFailureCodeSchema, "message": z.string()}).strict();

export const ComponentStateFoundResultSchema = z.object({"status": z.literal("found"), "componentId": z.string(), "snapshot": ComponentStateSnapshotSchema, "cacheStatus": z.union([z.literal("hit"), z.literal("miss")]), "adapterErrors": z.array(ComponentStateAdapterFailureSchema)}).strict();

export const ComponentStateNotFoundResultSchema = z.object({"status": z.literal("not-found"), "componentId": z.string()}).strict();

export const ComponentStateUnavailableResultSchema = z.object({"status": z.literal("unavailable"), "componentId": z.string(), "reason": z.literal("collector-not-registered")}).strict();

export const ComponentStateFailureCodeSchema = z.union([z.literal("invalid-component-id"), z.literal("collection-invalidated"), z.literal("collector-failed"), z.literal("invalid-snapshot")]);

export const ComponentStateFailureSchema = z.object({"code": ComponentStateFailureCodeSchema, "message": z.string(), "providerStatus": z.string().optional(), "providerReason": z.string().optional(), "providerDetail": z.string().optional()}).strict();

export const ComponentStateErrorResultSchema = z.object({"status": z.literal("error"), "componentId": z.string(), "error": ComponentStateFailureSchema}).strict();

export const GetComponentStateResultSchema = z.union([ComponentStateFoundResultSchema, ComponentStateNotFoundResultSchema, ComponentStateUnavailableResultSchema, ComponentStateErrorResultSchema]);

export const ReviewSelectionEventPayloadSchema = z.object({"selectionId": z.string(), "target": z.union([z.object({"type": z.literal("component"), "componentId": z.string()}).strict(), z.object({"type": z.literal("region"), "rect": EvidenceRectSchema, "componentId": z.string().optional()}).strict(), z.object({"type": z.literal("page"), "anchor": z.string(), "componentId": z.never().optional()}).strict()]), "selectedAt": z.number()}).strict().refine((value: unknown): boolean => checkReviewSelectionEventPayloadConstraints(value));

export const GetAdapterHealthParamsSchema = z.object({"kind": z.union([z.literal("component"), z.literal("state"), z.literal("style")]).optional(), "adapterIds": z.array(z.string()).optional(), "limit": z.number().optional()}).strict().refine((value: unknown): boolean => checkGetAdapterHealthParamsConstraints(value));

export const AdapterKindSchema = z.union([z.literal("component"), z.literal("state"), z.literal("style")]);

export const AdapterHealthStatusSchema = z.union([z.literal("aborted"), z.literal("failed"), z.literal("disposed"), z.literal("healthy"), z.literal("degraded"), z.literal("timed-out")]);

export const AdapterCompatibilityStatusSchema = z.union([z.literal("unknown"), z.literal("incompatible"), z.literal("supported")]);

export const AdapterCompatibilityEvidenceSchema = z.object({"packageName": z.string(), "declaredRange": z.string(), "detectedVersion": z.string().optional(), "status": AdapterCompatibilityStatusSchema}).strict().refine((value: unknown): boolean => checkAdapterCompatibilityEvidenceConstraints(value));

export const AdapterFailureStageSchema = z.union([z.literal("lookup"), z.literal("load"), z.literal("detect"), z.literal("execute")]);

export const AdapterFailureCodeSchema = z.union([z.literal("ADAPTER_NOT_FOUND"), z.literal("ADAPTER_KIND_MISMATCH"), z.literal("ADAPTER_LOAD_FAILED"), z.literal("INVALID_ADAPTER"), z.literal("ADAPTER_DETECTION_FAILED"), z.literal("ADAPTER_EXECUTION_FAILED"), z.literal("ADAPTER_INVALID_CONTEXT"), z.literal("ADAPTER_ABORTED"), z.literal("ADAPTER_TIMED_OUT"), z.literal("ADAPTER_DISPOSED"), z.literal("ADAPTER_VERSION_UNSUPPORTED"), z.literal("ADAPTER_INVALID_RESULT")]);

export const AdapterHealthFailureSchema = z.object({"stage": AdapterFailureStageSchema, "code": AdapterFailureCodeSchema, "message": z.string(), "durationMs": z.number().optional(), "occurredAt": z.number().optional()}).strict().refine((value: unknown): boolean => checkAdapterHealthFailureConstraints(value));

export const AdapterHealthRecordSchema = z.object({"adapterId": z.string(), "name": z.string(), "kind": AdapterKindSchema, "status": AdapterHealthStatusSchema, "compatibility": z.array(AdapterCompatibilityEvidenceSchema), "limitations": z.array(EvidenceLimitationSchema), "calls": z.number(), "successes": z.number(), "failures": z.number(), "consecutiveFailures": z.number(), "lastFailure": AdapterHealthFailureSchema.optional(), "lastDurationMs": z.number().optional(), "lastCheckedAt": z.number().optional()}).strict().refine((value: unknown): boolean => checkAdapterHealthRecordConstraints(value));

export const GetAdapterHealthResultSchema = z.object({"status": z.union([z.literal("truncated"), z.literal("found"), z.literal("empty")]), "limit": z.number(), "adapters": z.array(AdapterHealthRecordSchema), "truncated": z.boolean(), "projectId": z.string(), "sessionId": z.string()}).strict();
