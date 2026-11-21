import {checkNetworkBodyCaptureConstraints} from "../timeline/network-body-guards.js";
/** Native wire value schemas; public declarations infer their values from these definitions. */
import {z} from "zod";
import {SerializedValueSchema} from "./serialized-value.js";

export const ComponentLocatorSchema = z.object({"version": z.literal(1), "path": z.array(z.string())}).strict();

export const OperationSourceSchema = z.union([z.literal("ref"), z.literal("class-instance"), z.literal("controlled-props"), z.literal("adapter"), z.literal("ui")]);

export const OperationSafetySchema = z.union([z.literal("read"), z.literal("local-state"), z.literal("network-read"), z.literal("mutation"), z.literal("dangerous")]);

export const OperationParameterSchemaSchema = z.object({"name": z.string(), "type": z.union([z.literal("string"), z.literal("number"), z.literal("boolean"), z.literal("object"), z.literal("unknown"), z.literal("array")]), "required": z.union([z.literal(false), z.literal(true)]).exactOptional(), "description": z.string().exactOptional()}).strict();

export const SourceLocationSchema = z.object({"file": z.string(), "line": z.number(), "column": z.number().exactOptional()}).strict();

export const ComponentOperationSchema = z.object({"id": z.string(), "componentId": z.string(), "name": z.string(), "source": OperationSourceSchema, "safety": OperationSafetySchema, "description": z.string().exactOptional(), "parameters": z.array(OperationParameterSchemaSchema).exactOptional(), "sourceLocation": SourceLocationSchema.exactOptional()}).strict();

export const NamedHookStateSchema = z.object({"index": z.number(), "name": z.string().optional(), "kind": z.union([z.literal("unknown"), z.literal("useState"), z.literal("useReducer"), z.literal("useMemo"), z.literal("useRef")]).optional(), "value": SerializedValueSchema, "source": SourceLocationSchema.optional()}).strict();

export const StateAdapterSnapshotSchema = z.object({"adapter": z.string(), "value": SerializedValueSchema, "capturedAt": z.number()}).strict();

export const ComponentStateSnapshotSchema = z.object({"componentId": z.string(), "hooks": z.array(NamedHookStateSchema).optional(), "relatedGlobalState": z.array(StateAdapterSnapshotSchema).optional(), "capturedAt": z.number()}).strict();

// Original reference bytes and metadata are borrowed immutable values, including in frozen submission intent.
export const ReferenceImageDraftSchema = z.object({"base64": z.string(), "id": z.string(), "role": z.literal("user-reference"), "name": z.string(), "mediaType": z.union([z.literal("image/png"), z.literal("image/jpeg"), z.literal("image/webp")]), "byteLength": z.number(), "width": z.number(), "height": z.number()}).strict().readonly();

export const ReferenceImageSchema = z.object({"id": z.string(), "role": z.literal("user-reference"), "name": z.string(), "mediaType": z.union([z.literal("image/png"), z.literal("image/jpeg"), z.literal("image/webp")]), "byteLength": z.number(), "width": z.number(), "height": z.number()}).strict().readonly();

export const ReviewScopeSchema = z.object({"projectId": z.string(), "sessionId": z.string()}).strict();

export const AuditSeveritySchema = z.union([z.literal("critical"), z.literal("serious"), z.literal("moderate"), z.literal("minor")]);

export const AuditFindingStatusSchema = z.union([z.literal("open"), z.literal("unreviewed"), z.literal("promoted"), z.literal("linked"), z.literal("dismissed"), z.literal("accepted_exception"), z.literal("false_positive")]);

// Review facts use omission-only optional fields, matching Shared and the JSON wire boundary.
export const ReviewSourceMetadataSchema = z.object({"file": z.string().exactOptional(), "line": z.number().exactOptional(), "column": z.number().exactOptional(), "componentName": z.string().exactOptional(), "selector": z.string().exactOptional(), "redacted": z.union([z.literal(false), z.literal(true)]).exactOptional()}).strict();

export const ReviewTaxonomyDomainSchema = z.union([z.literal("visual"), z.literal("layout"), z.literal("interaction"), z.literal("content"), z.literal("logic"), z.literal("accessibility"), z.literal("performance"), z.literal("reliability"), z.literal("discoverability"), z.literal("general")]);

export const ReviewFindingSourceSchema = z.union([z.literal("manual"), z.literal("browser"), z.literal("audit"), z.literal("audit_promotion"), z.literal("visual-anomaly"), z.literal("api"), z.literal("auto_console"), z.literal("auto_network"), z.literal("auto_render"), z.literal("auto_interaction"), z.literal("auto_layout")]);

export const ReviewTaxonomySchema = z.object({"domain": ReviewTaxonomyDomainSchema, "source": ReviewFindingSourceSchema, "category": z.string().exactOptional(), "severity": z.union([z.literal("bug"), z.literal("suggestion"), z.literal("question"), z.literal("critical"), z.literal("serious"), z.literal("moderate"), z.literal("minor")]).exactOptional(), "tags": z.array(z.string()).exactOptional()}).strict();

export const AuditFindingSchema = z.object({"id": z.string(), "runId": z.string(), "scope": ReviewScopeSchema, "category": z.string(), "ruleId": z.string(), "severity": AuditSeveritySchema, "title": z.string(), "description": z.string(), "status": AuditFindingStatusSchema, "target": z.union([z.object({"type": z.literal("component"), "componentId": z.string()}).strict(), z.object({"type": z.literal("selector"), "selector": z.string()}).strict(), z.object({"type": z.literal("page"), "anchor": z.string()}).strict()]).exactOptional(), "source": ReviewSourceMetadataSchema.exactOptional(), "taxonomy": ReviewTaxonomySchema.exactOptional(), "metadata": z.record(z.string(), z.json()).exactOptional(), "promotedIssueId": z.string().exactOptional(), "observedAt": z.number()}).strict();

export const ScreenshotComponentBasisSchema = z.object({"kind": z.literal("rendered-descendant-dom"), "rootCount": z.number()}).strict();

export const RectSchema = z.object({"x": z.number(), "y": z.number(), "width": z.number(), "height": z.number()}).strict();

export const ScreenshotSamplingSchema = z.object({"kind": z.enum(["component-viewport-intersection", "component-full"]), "basis": ScreenshotComponentBasisSchema.optional(), "componentRect": RectSchema, "rect": RectSchema, "viewport": z.object({"width": z.number(), "height": z.number(), "deviceScaleFactor": z.number()}).strict()}).strict();

export const ReviewPromotionOriginSchema = z.union([z.literal("manual"), z.literal("audit"), z.literal("visual-anomaly")]);

export const IssuePromotionRequestSchema = z.object({"requestId": z.string(), "scope": ReviewScopeSchema, "origin": ReviewPromotionOriginSchema, "findingId": z.string(), "runId": z.string().optional(), "taxonomy": ReviewTaxonomySchema, "issueType": z.union([z.literal("manual_review"), z.literal("state_anomaly"), z.literal("visual_anomaly")]), "explicit": z.literal(true), "requestedAt": z.number()}).strict();

export const ScreenshotRoleSchema = z.union([z.literal("component"), z.literal("page"), z.literal("parent")]);

export const ReviewContextSectionSchema = z.object({"key": z.string(), "title": z.string(), "content": z.string(), "truncated": z.union([z.literal(false), z.literal(true)]).exactOptional()}).strict();

export const ReviewContextProjectionSchema = z.object({"version": z.literal(1), "scope": ReviewScopeSchema, "issueId": z.string(), "title": z.string(), "summary": z.string().exactOptional(), "source": ReviewSourceMetadataSchema.exactOptional(), "taxonomy": ReviewTaxonomySchema.exactOptional(), "sections": z.array(ReviewContextSectionSchema), "limitations": z.array(z.string()), "generatedAt": z.number(), "truncated": z.boolean()}).strict();

export const AuditRunStatusSchema = z.union([z.literal("failed"), z.literal("completed"), z.literal("superseded"), z.literal("archived")]);

export const PageAuditBasisSchema = z.object({"rulesetId": z.string(), "documentId": z.string(), "url": z.string(), "registryGeneration": z.number(), "definitionGeneration": z.number(), "viewportWidth": z.number(), "viewportHeight": z.number(), "maxFindings": z.number()}).strict();

export const AuditRunSchema = z.object({"id": z.string(), "scope": ReviewScopeSchema, "status": AuditRunStatusSchema, "startedAt": z.number(), "finishedAt": z.number().optional(), "findingCount": z.number(), "truncated": z.boolean(), "limitations": z.array(z.string()), "page": PageAuditBasisSchema.optional()}).strict();

export const ReviewAnomalyTypeSchema = z.union([z.literal("overflow"), z.literal("clipping"), z.literal("overlap"), z.literal("click-blocked"), z.literal("invisible"), z.literal("zero-size"), z.literal("alignment"), z.literal("spacing"), z.literal("responsive"), z.literal("contrast")]);

export const ReviewAnomalySeveritySchema = z.union([z.literal("error"), z.literal("suggestion"), z.literal("warning")]);

export const ReviewAnomalyConfidenceSchema = z.union([z.literal("high"), z.literal("medium"), z.literal("low")]);

export const AuditTargetSchema = z.union([z.object({"type": z.literal("component"), "componentId": z.string()}).strict(), z.object({"type": z.literal("selector"), "selector": z.string()}).strict(), z.object({"type": z.literal("page"), "anchor": z.string()}).strict()]);

export const AnomalyMeasurementSchema = z.object({"name": z.string(), "value": z.number(), "unit": z.string().exactOptional()}).strict();

export const AnomalyEvidenceSchema = z.object({"id": z.string(), "scope": ReviewScopeSchema, "type": ReviewAnomalyTypeSchema, "severity": ReviewAnomalySeveritySchema, "confidence": ReviewAnomalyConfidenceSchema, "message": z.string(), "target": AuditTargetSchema, "measurements": z.array(AnomalyMeasurementSchema), "limitations": z.array(z.string()), "observedAt": z.number()}).strict();

export const NetworkCapturePolicySchema = z.object({"version": z.literal(1), "request": z.boolean(), "response": z.boolean(), "maxBodyBytes": z.number(), "maxTotalBytes": z.number(), "maxConcurrentReads": z.number(), "timeoutMs": z.number(), "urlIncludes": z.array(z.string()).readonly(), "methods": z.array(z.string()).readonly()}).strict().readonly();

export const NetworkBodyResultSchema = z.object({"state": z.union([z.literal("truncated"), z.literal("unavailable"), z.literal("empty"), z.literal("failed"), z.literal("complete"), z.literal("disabled"), z.literal("pending")]), "startedAt": z.number(), "finishedAt": z.number().optional(), "capturedBytes": z.number(), "totalBytes": z.number().optional(), "mediaType": z.string().optional(), "text": z.string().optional(), "reason": z.string().optional()}).strict();

export const NetworkBodyCaptureSchema = z.object({"policy": NetworkCapturePolicySchema, "requestId": z.string(), "phase": z.union([z.literal("summary"), z.literal("complete")]), "request": NetworkBodyResultSchema, "response": NetworkBodyResultSchema}).strict().refine((value: unknown): boolean => checkNetworkBodyCaptureConstraints(value));

export const NetworkTransportSchema = z.union([z.literal("fetch"), z.literal("xhr")]);

export const NetworkOutcomeSchema = z.union([z.literal("aborted"), z.literal("succeeded"), z.literal("failed")]);

export const NetworkRecordSchema = z.object({"id": z.string(), "bodyCapture": NetworkBodyCaptureSchema.optional(), "transport": NetworkTransportSchema, "method": z.string(), "url": z.string(), "outcome": NetworkOutcomeSchema, "startedAt": z.number(), "finishedAt": z.number().optional(), "durationMs": z.number().optional(), "status": z.number().optional(), "statusText": z.string().optional(), "componentId": z.string().optional(), "errorMessage": z.string().optional()}).strict();
