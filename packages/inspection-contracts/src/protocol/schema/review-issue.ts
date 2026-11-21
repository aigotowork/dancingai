import {InspectionAnnotationValueSchema} from '../../values/inspection-annotation.js';
import {checkGetPersistentIssueTraceParamsConstraints, checkGetPersistentIssuesParamsConstraints, checkPersistentIssueScopeSelectorConstraints, checkGetPersistentIssueScopesParamsConstraints} from "../issue/recovery.js";
import {checkGetRecentTimelineParamsConstraints, checkGetIssueTraceParamsConstraints, checkGetIssuesParamsConstraints} from "../issue/queries.js";
import {checkResolveIssueParamsConstraints, checkCreateReviewIssueParamsConstraints} from "../issue/commands.js";
import {checkDetectReviewAnomaliesParamsConstraints} from "../review/anomaly.js";
import {checkGetAuditRunParamsConstraints, checkRunComponentAuditParamsConstraints} from "../review/audit.js";
import {checkRunPageAuditParamsConstraints} from "../review/page-audit.js";
import {checkGetReviewContextParamsConstraints} from "../review/context.js";
import {checkGetIssueScreenshotParamsConstraints} from "../issue/screenshot.js";
import {checkGetIssueReferenceImageParamsConstraints} from "../issue/reference-images.js";
import {checkGetReviewIssueCapturePlanParamsConstraints} from "../review/capture-plan.js";
import {checkCaptureReviewPreviewParamsConstraints} from "../review/capture-preview.js";
import {checkPromoteIssueParamsConstraints} from "../review/promotion.js";
import {checkTimelineEventReferenceConstraints} from "../issue/timeline.js";
import {checkIssueTimelineEvidenceConstraints} from "../issue/evidence.js";
import {checkReviewPreviewFactConstraints, checkReviewPreviewFactsConstraints} from "../issue/preview-facts.js";
import {checkIssueSeverityConstraints, checkIssueAnnotationConstraints} from "../issue/correlation.js";
/** Native wire value schemas; public declarations infer their values from these definitions. */
import {z} from "zod";
import {ComponentSourceLocationSchema, ReviewSelectionEventPayloadSchema} from "./component.js";
import {AnomalyEvidenceSchema, AuditFindingSchema, AuditRunSchema, ComponentLocatorSchema, IssuePromotionRequestSchema, ReferenceImageDraftSchema, ReferenceImageSchema, ReviewContextProjectionSchema, ReviewPromotionOriginSchema, ReviewTaxonomySchema, ScreenshotRoleSchema, ScreenshotSamplingSchema} from "./shared.js";
import {CapturedEvidenceReferenceSchema, EvidenceAvailabilitySchema, EvidenceLimitationSchema, EvidenceRectSchema, EvidenceScopeSchema, IssueEvidenceScopeSchema} from "./evidence.js";

export const IssueSeveritySchema = z.union([z.literal("bug"), z.literal("suggestion"), z.literal("question")]).refine((value: unknown): boolean => checkIssueSeverityConstraints(value));

export const IssueAnnotationSchema = z.object({"content": z.string(), "severity": IssueSeveritySchema, "author": z.string().exactOptional()}).strict().refine((value: unknown): boolean => checkIssueAnnotationConstraints(value));

export const CreateReviewIssueParamsSchema = z.object({"clientMutationId": z.string(), "previewId": z.string().optional(), "selection": ReviewSelectionEventPayloadSchema, "annotation": IssueAnnotationSchema, "includeScreenshot": z.union([z.literal(false), z.literal(true)]).optional(), "referenceImages": z.array(ReferenceImageDraftSchema).readonly().optional()}).strict().refine((value: unknown): boolean => checkCreateReviewIssueParamsConstraints(value));

export const ReviewPreviewCoverageSchema = z.object({"partial": z.boolean(), "truncated": z.boolean(), "limitations": z.array(z.string())}).strict();

export const ReviewPreviewFactSchema = z.union([z.object({"status": z.literal("captured"), "capturedAt": z.number(), "value": z.json(), "coverage": ReviewPreviewCoverageSchema.optional()}).strict(), z.object({"status": z.literal("unavailable"), "reason": z.string(), "coverage": ReviewPreviewCoverageSchema.optional()}).strict()]).refine((value: unknown): boolean => checkReviewPreviewFactConstraints(value));

export const ReviewPreviewFactsSchema = z.object({"state": ReviewPreviewFactSchema, "visual": ReviewPreviewFactSchema, "timeline": ReviewPreviewFactSchema}).strict().refine((value: unknown): boolean => checkReviewPreviewFactsConstraints(value));

export const IssueTypeSchema = z.union([z.literal("runtime_error"), z.literal("network_error"), z.literal("manual_review"), z.literal("state_anomaly"), z.literal("visual_anomaly")]);

export const IssueRecordTargetSchema = z.union([z.object({"type": z.literal("component"), "componentId": z.string()}).strict(), z.object({"type": z.literal("region"), "rect": EvidenceRectSchema, "componentId": z.string().optional()}).strict(), z.object({"type": z.literal("page"), "anchor": z.string()}).strict()]);

export const IssueComponentIdentitySchema = z.object({"id": z.string(), "locator": ComponentLocatorSchema.optional(), "useSiteId": z.string().optional(), "displayName": z.string(), "metaName": z.string().optional(), "source": ComponentSourceLocationSchema.optional()}).strict();

export const TimelineEventTypeSchema = z.union([z.literal("error"), z.literal("interaction"), z.literal("visual_anomaly"), z.literal("operation"), z.literal("state_snapshot"), z.literal("visual_snapshot"), z.literal("network"), z.literal("issue_created"), z.literal("issue_resolved"), z.literal("issue_reopened"), z.literal("visual_diff")]);

export const TimelineEventReferenceSchema = z.object({"id": z.string(), "type": TimelineEventTypeSchema, "occurredAt": z.number()}).strict().refine((value: unknown): boolean => checkTimelineEventReferenceConstraints(value));

export const IssueTimelineEvidenceSchema = z.union([z.object({"status": z.literal("unavailable"), "reason": z.string()}).strict(), z.object({"status": z.literal("error"), "code": z.string(), "message": z.string()}).strict(), z.object({"status": z.literal("not-requested")}).strict(), z.object({"status": z.literal("captured"), "capturedAt": z.number(), "references": z.array(TimelineEventReferenceSchema), "partial": z.boolean(), "truncated": z.boolean(), "limitations": z.array(EvidenceLimitationSchema)}).strict()]).refine((value: unknown): boolean => checkIssueTimelineEvidenceConstraints(value));

export const IssueEvidenceManifestSchema = z.object({"state": EvidenceAvailabilitySchema, "visual": EvidenceAvailabilitySchema, "screenshot": EvidenceAvailabilitySchema, "operation": EvidenceAvailabilitySchema, "browser": EvidenceAvailabilitySchema, "anomaly": EvidenceAvailabilitySchema, "diff": EvidenceAvailabilitySchema, "timeline": IssueTimelineEvidenceSchema, "limitations": z.array(EvidenceLimitationSchema)}).strict();

export const IssueResolutionSchema = z.union([z.object({"status": z.literal("open")}).strict(), z.object({"status": z.literal("resolved"), "resolvedAt": z.number(), "resolvedBy": z.string().optional(), "note": z.string().optional()}).strict()]);

export const IssueRecordSchema = z.object({"previewId": z.string().optional(), "previewFacts": ReviewPreviewFactsSchema.optional(), "referenceImages": z.array(ReferenceImageSchema).readonly().optional(), "auditSource": AuditFindingSchema.optional(), "id": z.string(), "revision": z.number(), "scope": IssueEvidenceScopeSchema, "type": IssueTypeSchema, "target": IssueRecordTargetSchema, "component": IssueComponentIdentitySchema.optional(), "annotation": IssueAnnotationSchema.optional(), "evidence": IssueEvidenceManifestSchema, "resolution": IssueResolutionSchema, "createdAt": z.number()}).strict();

export const TimelineEventSchema = z.object({"id": z.string(), "type": TimelineEventTypeSchema, "occurredAt": z.number(), "summary": z.string(), "componentId": z.string().optional(), "correlationId": z.string().optional(), "evidence": z.array(CapturedEvidenceReferenceSchema), "projectId": z.string(), "sessionId": z.string()}).strict();

export const IssueCaptureReceiptSchema = z.object({"annotation": InspectionAnnotationValueSchema.optional(), "clientMutationId": z.string(), "events": z.array(TimelineEventSchema), "lifecycle": TimelineEventSchema}).strict();

export const IssueServiceUnavailableCodeSchema = z.union([z.literal("collection-invalidated"), z.literal("preview-unavailable"), z.literal("session-unavailable"), z.literal("session-mismatch"), z.literal("disposed")]);

export const IssueServiceUnavailableResultSchema = z.object({"status": z.literal("unavailable"), "code": IssueServiceUnavailableCodeSchema, "message": z.string(), "projectId": z.string(), "sessionId": z.string()}).strict();

export const CreateReviewIssueCaptureResultSchema = z.union([z.object({"result": z.object({"status": z.literal("created"), "issue": IssueRecordSchema}).strict(), "receipt": IssueCaptureReceiptSchema}).strict(), z.object({"result": z.object({"status": z.literal("existing"), "issue": IssueRecordSchema}).strict(), "receipt": IssueCaptureReceiptSchema}).strict(), z.object({"result": z.object({"status": z.literal("not-found"), "componentId": z.string(), "projectId": z.string(), "sessionId": z.string()}).strict()}).strict(), z.object({"result": IssueServiceUnavailableResultSchema}).strict()]);

export const PromoteIssueParamsSchema = z.object({"requestId": z.string(), "origin": ReviewPromotionOriginSchema, "findingId": z.string(), "runId": z.string().optional(), "taxonomy": ReviewTaxonomySchema, "issueType": z.union([z.literal("manual_review"), z.literal("state_anomaly"), z.literal("visual_anomaly")]), "explicit": z.literal(true), "requestedAt": z.number()}).strict().refine((value: unknown): boolean => checkPromoteIssueParamsConstraints(value));

export const ReviewUnavailableReasonSchema = z.union([z.literal("session-unavailable"), z.literal("disposed"), z.literal("provider-unavailable"), z.literal("stale-generation"), z.literal("collection-failed"), z.literal("projection-unavailable")]);

export const PromoteIssueCaptureResultSchema = z.union([z.object({"result": z.object({"status": z.union([z.literal("created"), z.literal("existing")]), "issue": IssueRecordSchema, "promotion": IssuePromotionRequestSchema}).strict(), "receipt": IssueCaptureReceiptSchema}).strict(), z.object({"result": z.object({"status": z.literal("not-found"), "promotion": IssuePromotionRequestSchema, "projectId": z.string(), "sessionId": z.string()}).strict()}).strict(), z.object({"result": z.object({"status": z.literal("unavailable"), "reason": ReviewUnavailableReasonSchema, "projectId": z.string(), "sessionId": z.string(), "promotion": IssuePromotionRequestSchema}).strict()}).strict()]);

export const CreateReviewIssueResultSchema = z.union([z.object({"status": z.literal("created"), "issue": IssueRecordSchema}).strict(), z.object({"status": z.literal("existing"), "issue": IssueRecordSchema}).strict(), z.object({"status": z.literal("not-found"), "componentId": z.string(), "projectId": z.string(), "sessionId": z.string()}).strict(), IssueServiceUnavailableResultSchema]);

export const CaptureReviewPreviewParamsSchema = z.object({"selection": ReviewSelectionEventPayloadSchema, "includeScreenshot": z.union([z.literal(false), z.literal(true)]).optional(), "screenshotRoles": z.array(z.enum(["component", "parent", "page"])).min(1).max(3).optional()}).strict().refine((value: unknown): boolean => checkCaptureReviewPreviewParamsConstraints(value));

export const ReviewPreviewScreenshotSchema = z.union([z.object({"role": ScreenshotRoleSchema, "status": z.literal("captured"), "mimeType": z.union([z.literal("image/png"), z.literal("image/webp")]), "width": z.number(), "height": z.number(), "base64": z.string(), "capturedAt": z.number(), "sampling": ScreenshotSamplingSchema.optional(), "sourceComponentId": z.string().optional()}).strict(), z.object({"role": ScreenshotRoleSchema, "status": z.literal("unavailable"), "reason": z.string()}).strict()]);

export const ReviewCapturePreviewSchema = z.object({"id": z.string(), "scope": IssueEvidenceScopeSchema, "selection": ReviewSelectionEventPayloadSchema, "capturedAt": z.number(), "expiresAt": z.number(), "facts": ReviewPreviewFactsSchema, "screenshots": z.array(ReviewPreviewScreenshotSchema)}).strict();

export const CaptureReviewPreviewResultSchema = z.union([z.object({"status": z.literal("captured"), "preview": ReviewCapturePreviewSchema}).strict(), z.object({"status": z.literal("unavailable"), "reason": z.union([z.literal("runtime-not-ready"), z.literal("target-unavailable"), z.literal("capture-invalidated"), z.literal("capacity-exhausted"), z.literal("capture-failed")]), "projectId": z.string(), "sessionId": z.string()}).strict()]);

export const GetReviewIssueCapturePlanParamsSchema = z.object({"selection": ReviewSelectionEventPayloadSchema, "includeScreenshot": z.union([z.literal(false), z.literal(true)]).optional()}).strict().refine((value: unknown): boolean => checkGetReviewIssueCapturePlanParamsConstraints(value));

export const IssueEvidenceLaneIntentSchema = z.union([z.literal("not-requested"), z.literal("requested")]);

export const IssueEvidenceLaneReadinessSchema = z.union([z.literal("unavailable"), z.literal("unknown"), z.literal("ready")]);

export const IssueEvidenceLaneSemanticsSchema = z.union([z.literal("snapshot"), z.literal("recent-terminal-history"), z.literal("causal-history"), z.literal("derived-history")]);

export const IssueEvidenceLanePlanSchema = z.object({"intent": IssueEvidenceLaneIntentSchema, "readiness": IssueEvidenceLaneReadinessSchema, "semantics": IssueEvidenceLaneSemanticsSchema, "reason": z.string().optional()}).strict();

export const ReviewIssueCapturePlanSchema = z.object({"policyRevision": z.literal("review-issue-capture/v1"), "evaluatedAt": z.number(), "target": z.object({"selectionKind": z.union([z.literal("component"), z.literal("region"), z.literal("page")]), "componentId": z.string().optional()}).strict(), "lanes": z.object({"visual": IssueEvidenceLanePlanSchema, "browser": IssueEvidenceLanePlanSchema, "screenshot": IssueEvidenceLanePlanSchema, "operation": IssueEvidenceLanePlanSchema, "state": IssueEvidenceLanePlanSchema, "anomaly": IssueEvidenceLanePlanSchema, "diff": IssueEvidenceLanePlanSchema, "timeline": IssueEvidenceLanePlanSchema}).strict(), "history": z.object({"mode": z.literal("causal-default"), "anchor": z.literal("capture-start"), "lookbackMs": z.literal(120000), "scope": z.union([z.literal("selected-component"), z.literal("current-page")]), "limit": z.number()}).strict()}).strict();

export const GetReviewIssueCapturePlanResultSchema = z.union([z.object({"status": z.literal("available"), "plan": ReviewIssueCapturePlanSchema}).strict(), z.object({"status": z.literal("unavailable"), "reason": z.union([z.literal("runtime-not-ready"), z.literal("planner-not-installed")])}).strict()]);

export const GetIssueReferenceImageParamsSchema = z.object({"issueId": z.string(), "referenceId": z.string(), "expectedRevision": z.number()}).strict().refine((value: unknown): boolean => checkGetIssueReferenceImageParamsConstraints(value));

export const GetIssueReferenceImageResultSchema = z.union([z.object({"issueId": z.string(), "referenceId": z.string(), "expectedRevision": z.number(), "projectId": z.string(), "sessionId": z.string(), "status": z.literal("found"), "image": ReferenceImageDraftSchema}).strict(), z.object({"issueId": z.string(), "referenceId": z.string(), "expectedRevision": z.number(), "projectId": z.string(), "sessionId": z.string(), "status": z.literal("not-found")}).strict(), z.object({"issueId": z.string(), "referenceId": z.string(), "expectedRevision": z.number(), "projectId": z.string(), "sessionId": z.string(), "status": z.literal("conflict"), "actualRevision": z.number()}).strict(), z.object({"issueId": z.string(), "referenceId": z.string(), "expectedRevision": z.number(), "projectId": z.string(), "sessionId": z.string(), "status": z.literal("unavailable"), "reason": z.union([z.literal("session-unavailable"), z.literal("artifact-unavailable")])}).strict()]);

export const GetIssueScreenshotParamsSchema = z.object({"issueId": z.string(), "referenceId": z.string()}).strict().refine((value: unknown): boolean => checkGetIssueScreenshotParamsConstraints(value));

export const GetIssueScreenshotResultSchema = z.union([z.object({"status": z.literal("found"), "issueId": z.string(), "referenceId": z.string(), "projectId": z.string(), "sessionId": z.string(), "mimeType": z.union([z.literal("image/png"), z.literal("image/webp")]), "width": z.number(), "height": z.number(), "base64": z.string(), "capturedAt": z.number(), "sampling": ScreenshotSamplingSchema.optional(), "role": z.union([z.literal("component"), z.literal("page"), z.literal("parent")]).optional(), "sourceComponentId": z.string().optional()}).strict(), z.object({"status": z.literal("not-found"), "issueId": z.string(), "referenceId": z.string(), "projectId": z.string(), "sessionId": z.string()}).strict(), z.object({"status": z.literal("unavailable"), "reason": z.union([z.literal("session-unavailable"), z.literal("artifact-unavailable")]), "issueId": z.string(), "referenceId": z.string(), "projectId": z.string(), "sessionId": z.string()}).strict()]);

export const GetReviewContextParamsSchema = z.object({"issueId": z.string()}).strict().refine((value: unknown): boolean => checkGetReviewContextParamsConstraints(value));

export const GetReviewContextResultSchema = z.union([z.object({"status": z.union([z.literal("truncated"), z.literal("found"), z.literal("empty")]), "context": ReviewContextProjectionSchema}).strict(), z.object({"status": z.literal("not-found"), "issueId": z.string(), "projectId": z.string(), "sessionId": z.string()}).strict(), z.object({"status": z.literal("unavailable"), "reason": ReviewUnavailableReasonSchema, "projectId": z.string(), "sessionId": z.string(), "issueId": z.string()}).strict()]);

export const RunComponentAuditParamsSchema = z.object({"componentId": z.string(), "requestId": z.string(), "explicit": z.literal(true), "maxFindings": z.number().optional()}).strict().refine((value: unknown): boolean => checkRunComponentAuditParamsConstraints(value));

export const RunComponentAuditSuccessSchema = z.object({"status": z.union([z.literal("existing"), z.literal("completed")]), "run": AuditRunSchema, "truncated": z.boolean(), "limitations": z.array(z.string()), "componentId": z.string(), "requestId": z.string(), "maxFindings": z.number(), "projectId": z.string(), "sessionId": z.string()}).strict();

export const AuditTriggerUnavailableReasonSchema = z.union([z.literal("session-unavailable"), z.literal("disposed"), z.literal("provider-unavailable"), z.literal("stale-generation"), z.literal("collection-failed"), z.literal("projection-unavailable"), z.literal("capacity")]);

export const RunComponentAuditResultSchema = z.union([RunComponentAuditSuccessSchema, z.object({"status": z.union([z.literal("conflict"), z.literal("not-found")]), "componentId": z.string(), "requestId": z.string(), "maxFindings": z.number(), "projectId": z.string(), "sessionId": z.string()}).strict(), z.object({"status": z.literal("expired"), "reason": z.union([z.literal("ttl"), z.literal("evicted"), z.literal("session-replaced")]), "componentId": z.string(), "requestId": z.string(), "maxFindings": z.number(), "projectId": z.string(), "sessionId": z.string()}).strict(), z.object({"status": z.literal("unavailable"), "reason": AuditTriggerUnavailableReasonSchema, "componentId": z.string(), "requestId": z.string(), "maxFindings": z.number(), "projectId": z.string(), "sessionId": z.string()}).strict()]);

export const RunPageAuditParamsSchema = z.object({"requestId": z.string(), "explicit": z.literal(true), "maxFindings": z.number().optional()}).strict().refine((value: unknown): boolean => checkRunPageAuditParamsConstraints(value));

export const RunPageAuditResultSchema = z.union([z.object({"requestId": z.string(), "status": z.union([z.literal("existing"), z.literal("completed")]), "run": AuditRunSchema, "truncated": z.boolean(), "limitations": z.array(z.string()), "maxFindings": z.number(), "projectId": z.string(), "sessionId": z.string()}).strict(), z.object({"requestId": z.string(), "status": z.union([z.literal("conflict"), z.literal("not-found")]), "maxFindings": z.number(), "projectId": z.string(), "sessionId": z.string()}).strict(), z.object({"requestId": z.string(), "status": z.literal("expired"), "maxFindings": z.number(), "projectId": z.string(), "sessionId": z.string(), "reason": z.union([z.literal("ttl"), z.literal("evicted"), z.literal("session-replaced")])}).strict(), z.object({"requestId": z.string(), "status": z.literal("unavailable"), "maxFindings": z.number(), "projectId": z.string(), "sessionId": z.string(), "reason": AuditTriggerUnavailableReasonSchema}).strict()]);

export const GetAuditRunParamsSchema = z.object({"runId": z.string(), "limit": z.number().optional()}).strict().refine((value: unknown): boolean => checkGetAuditRunParamsConstraints(value));

export const AuditRunListResultSchema = z.object({"status": z.union([z.literal("truncated"), z.literal("found"), z.literal("empty")]), "run": AuditRunSchema, "findings": z.array(AuditFindingSchema), "limit": z.number(), "truncated": z.boolean(), "limitations": z.array(z.string()), "projectId": z.string(), "sessionId": z.string()}).strict();

export const GetAuditRunResultSchema = z.union([AuditRunListResultSchema, z.object({"status": z.literal("not-found"), "runId": z.string(), "limit": z.number(), "projectId": z.string(), "sessionId": z.string()}).strict(), z.object({"status": z.literal("unavailable"), "reason": ReviewUnavailableReasonSchema, "projectId": z.string(), "sessionId": z.string(), "runId": z.string(), "limit": z.number()}).strict()]);

export const DetectReviewAnomaliesParamsSchema = z.object({"componentId": z.string(), "limit": z.number().optional()}).strict().refine((value: unknown): boolean => checkDetectReviewAnomaliesParamsConstraints(value));

export const ReviewAnomalyListResultSchema = z.object({"status": z.union([z.literal("truncated"), z.literal("found"), z.literal("empty")]), "componentId": z.string(), "anomalies": z.array(AnomalyEvidenceSchema), "limit": z.number(), "truncated": z.boolean(), "limitations": z.array(z.string()), "projectId": z.string(), "sessionId": z.string()}).strict();

export const DetectReviewAnomaliesResultSchema = z.union([ReviewAnomalyListResultSchema, z.object({"status": z.literal("unavailable"), "reason": ReviewUnavailableReasonSchema, "projectId": z.string(), "sessionId": z.string(), "componentId": z.string(), "limit": z.number()}).strict()]);

export const PromoteIssueResultSchema = z.union([z.object({"status": z.union([z.literal("created"), z.literal("existing")]), "issue": IssueRecordSchema, "promotion": IssuePromotionRequestSchema}).strict(), z.object({"status": z.literal("not-found"), "promotion": IssuePromotionRequestSchema, "projectId": z.string(), "sessionId": z.string()}).strict(), z.object({"status": z.literal("unavailable"), "reason": ReviewUnavailableReasonSchema, "projectId": z.string(), "sessionId": z.string(), "promotion": IssuePromotionRequestSchema}).strict()]);

export const GetIssuesParamsSchema = z.object({"componentId": z.string().optional(), "status": z.union([z.literal("open"), z.literal("resolved")]).optional(), "severity": z.union([z.literal("bug"), z.literal("suggestion"), z.literal("question")]).optional(), "cursor": z.string().optional(), "limit": z.number().optional()}).strict().refine((value: unknown): boolean => checkGetIssuesParamsConstraints(value));

export const IssueStatusSchema = z.union([z.literal("open"), z.literal("resolved")]);

export const IssueSummarySchema = z.object({"referenceImages": z.array(ReferenceImageSchema).readonly().optional(), "id": z.string(), "revision": z.number(), "scope": IssueEvidenceScopeSchema, "type": IssueTypeSchema, "target": IssueRecordTargetSchema, "component": IssueComponentIdentitySchema.optional(), "annotation": IssueAnnotationSchema.optional(), "status": IssueStatusSchema, "evidenceStatus": z.union([z.literal("unavailable"), z.literal("complete"), z.literal("partial")]), "createdAt": z.number(), "resolvedAt": z.number().optional()}).strict();

export const IssueListResultSchema = z.object({"status": z.union([z.literal("truncated"), z.literal("found"), z.literal("empty")]), "limit": z.number(), "issues": z.array(IssueSummarySchema), "nextCursor": z.string().exactOptional(), "truncated": z.boolean(), "projectId": z.string(), "sessionId": z.string()}).strict();

export const GetIssuesResultSchema = z.union([IssueServiceUnavailableResultSchema, IssueListResultSchema]);

export const GetIssueTraceParamsSchema = z.object({"issueId": z.string(), "limit": z.number().optional()}).strict().refine((value: unknown): boolean => checkGetIssueTraceParamsConstraints(value));

export const IssueTraceSchema = z.object({"issue": IssueRecordSchema, "events": z.array(TimelineEventSchema), "partial": z.boolean(), "truncated": z.boolean(), "limitations": z.array(EvidenceLimitationSchema)}).strict();

export const IssueIdentifiedUnavailableResultSchema = z.object({"issueId": z.string(), "status": z.literal("unavailable"), "code": IssueServiceUnavailableCodeSchema, "message": z.string(), "projectId": z.string(), "sessionId": z.string()}).strict();

export const GetIssueTraceResultSchema = z.union([z.object({"status": z.literal("found"), "trace": IssueTraceSchema}).strict(), z.object({"status": z.literal("not-found"), "issueId": z.string(), "projectId": z.string(), "sessionId": z.string()}).strict(), IssueIdentifiedUnavailableResultSchema]);

export const ResolveIssueParamsSchema = z.object({"issueId": z.string(), "clientMutationId": z.string(), "expectedRevision": z.number(), "action": z.union([z.literal("resolve"), z.literal("reopen")]), "note": z.string().optional(), "author": z.string().optional()}).strict().refine((value: unknown): boolean => checkResolveIssueParamsConstraints(value));

export const ResolveIssueResultSchema = z.union([IssueIdentifiedUnavailableResultSchema, z.object({"status": z.literal("updated"), "issue": IssueRecordSchema}).strict(), z.object({"status": z.literal("unchanged"), "reason": z.union([z.literal("already-resolved"), z.literal("already-open")]), "issue": IssueRecordSchema}).strict(), z.object({"status": z.literal("not-found"), "issueId": z.string(), "projectId": z.string(), "sessionId": z.string()}).strict(), z.object({"status": z.literal("conflict"), "reason": z.literal("stale-resolution"), "issueId": z.string(), "currentRevision": z.number(), "projectId": z.string(), "sessionId": z.string()}).strict()]);

export const GetRecentTimelineParamsSchema = z.object({"componentId": z.string().optional(), "types": z.array(TimelineEventTypeSchema).optional(), "before": z.number().optional(), "limit": z.number().optional()}).strict().refine((value: unknown): boolean => checkGetRecentTimelineParamsConstraints(value));

export const RecentTimelineResultSchema = z.object({"status": z.union([z.literal("truncated"), z.literal("found"), z.literal("empty")]), "limit": z.number(), "events": z.array(TimelineEventSchema), "partial": z.boolean(), "truncated": z.boolean(), "limitations": z.array(EvidenceLimitationSchema), "projectId": z.string(), "sessionId": z.string()}).strict();

export const GetRecentTimelineResultSchema = z.union([IssueServiceUnavailableResultSchema, RecentTimelineResultSchema]);

export const GetPersistentIssueScopesParamsSchema = z.object({"cursor": z.string().optional(), "limit": z.number().optional()}).strict().refine((value: unknown): boolean => checkGetPersistentIssueScopesParamsConstraints(value));

export const PersistentIssueScopeSelectorSchema = z.object({"retainedSessionId": z.string()}).strict().refine((value: unknown): boolean => checkPersistentIssueScopeSelectorConstraints(value));

export const PersistentIssueScopeDescriptorSchema = z.object({"selector": PersistentIssueScopeSelectorSchema, "scope": EvidenceScopeSchema, "issueCount": z.number(), "oldestIssueAt": z.number(), "newestIssueAt": z.number()}).strict();

export const PersistentIssueScopeListResultSchema = z.object({"status": z.union([z.literal("truncated"), z.literal("found"), z.literal("empty")]), "authorization": EvidenceScopeSchema, "limit": z.number(), "scopes": z.array(PersistentIssueScopeDescriptorSchema), "nextCursor": z.string().exactOptional(), "truncated": z.boolean()}).strict();

export const PersistentIssueRecoveryUnavailableCodeSchema = z.union([z.literal("persistent-storage-disabled"), z.literal("persistent-recovery-unavailable")]);

export const PersistentIssueRecoveryUnavailableResultSchema = z.object({"status": z.literal("unavailable"), "code": PersistentIssueRecoveryUnavailableCodeSchema, "message": z.string(), "authorization": EvidenceScopeSchema}).strict();

export const GetPersistentIssueScopesResultSchema = z.union([PersistentIssueScopeListResultSchema, PersistentIssueRecoveryUnavailableResultSchema]);

export const GetPersistentIssuesParamsSchema = z.object({"selector": PersistentIssueScopeSelectorSchema, "componentId": z.string().optional(), "status": z.union([z.literal("open"), z.literal("resolved")]).optional(), "severity": z.union([z.literal("bug"), z.literal("suggestion"), z.literal("question")]).optional(), "cursor": z.string().optional(), "limit": z.number().optional()}).strict().refine((value: unknown): boolean => checkGetPersistentIssuesParamsConstraints(value));

export const PersistentIssueListResultSchema = z.object({"status": z.union([z.literal("truncated"), z.literal("found"), z.literal("empty")]), "authorization": EvidenceScopeSchema, "selector": PersistentIssueScopeSelectorSchema, "retainedScope": EvidenceScopeSchema, "limit": z.number(), "issues": z.array(IssueSummarySchema), "nextCursor": z.string().exactOptional(), "truncated": z.boolean()}).strict();

export const PersistentIssueScopeNotFoundResultSchema = z.object({"status": z.literal("not-found"), "reason": z.literal("retained-scope-not-found"), "authorization": EvidenceScopeSchema, "selector": PersistentIssueScopeSelectorSchema}).strict();

export const PersistentIssueSelectedRecoveryUnavailableResultSchema = z.object({"selector": PersistentIssueScopeSelectorSchema, "status": z.literal("unavailable"), "code": PersistentIssueRecoveryUnavailableCodeSchema, "message": z.string(), "authorization": EvidenceScopeSchema}).strict();

export const GetPersistentIssuesResultSchema = z.union([PersistentIssueListResultSchema, PersistentIssueScopeNotFoundResultSchema, PersistentIssueSelectedRecoveryUnavailableResultSchema]);

export const GetPersistentIssueTraceParamsSchema = z.object({"selector": PersistentIssueScopeSelectorSchema, "issueId": z.string(), "limit": z.number().optional()}).strict().refine((value: unknown): boolean => checkGetPersistentIssueTraceParamsConstraints(value));

export const PersistentIssueTraceFoundResultSchema = z.object({"status": z.literal("found"), "authorization": EvidenceScopeSchema, "selector": PersistentIssueScopeSelectorSchema, "retainedScope": EvidenceScopeSchema, "trace": IssueTraceSchema}).strict();

export const PersistentIssueTraceNotFoundResultSchema = z.object({"status": z.literal("not-found"), "reason": z.union([z.literal("retained-scope-not-found"), z.literal("issue-not-found")]), "authorization": EvidenceScopeSchema, "selector": PersistentIssueScopeSelectorSchema, "issueId": z.string()}).strict();

export const GetPersistentIssueTraceResultSchema = z.union([PersistentIssueSelectedRecoveryUnavailableResultSchema, PersistentIssueTraceFoundResultSchema, PersistentIssueTraceNotFoundResultSchema]);
