export {
  type AnomalyConfidence,
  type AnomalyEvidence,
  type AnomalyMeasurement,
  type AnomalySeverity,
  isAnomalyEvidence,
  isAnomalyEvidenceCollection,
  isAnomalyMeasurement,
  type ReviewAnomalyConfidence,
  type ReviewAnomalySeverity,
  type ReviewAnomalyType,
  type VisualAnomalyEvidence,
} from "./contracts/anomaly.js";
export {
  type AuditFinding,
  type AuditFindingRecord,
  type AuditFindingStatus,
  type AuditRun,
  type AuditRunRecord,
  type AuditRunStatus,
  type AuditRunSummary,
  type AuditSeverity,
  type AuditTarget,
  type PageAuditBasis,
  isPageAuditBasis,
  isAuditFinding,
  isAuditRun,
  isAuditTarget,
  MAX_AUDIT_FINDINGS,
  MAX_AUDIT_LIMITATIONS,
} from "./contracts/audit.js";
export type {
  BrowserErrorSource,
  ErrorRecord,
  InteractionRecord,
  InteractionTargetSummary,
  InteractionType,
  NetworkBodyCapture,
  NetworkBodyResult,
  NetworkCapturePolicy,
  NetworkOutcome,
  NetworkRecord,
  NetworkTransport,
} from "./contracts/browser-evidence.js";
export type {
  ComponentFlags,
  ComponentIndexRecord,
  ComponentInstanceId,
  ComponentUseSiteId,
  DebugDefinitionSnapshot,
  DebugMeta,
  DebugUseSiteDefinition,
  SourceLocation,
} from "./contracts/component-identity.js";
export { compactOpaqueId, expandOpaqueId } from "./compact-identity.js";
export { isComponentLocator, type ComponentLocator } from "./component-locator.js";
export type { IssueType } from "./contracts/issue.js";
export { REFERENCE_IMAGE_LIMITS, isReferenceImage, isReferenceImages, isReferenceImageDrafts, referenceImageMetadata, type ReferenceImage, type ReferenceImageDraft } from "./contracts/reference-images.js";
export {
  type ExplicitIssuePromotion,
  type IssuePromotionRequest,
  isIssuePromotionRequest,
  type ReviewPromotionOrigin,
} from "./contracts/issue-promotion.js";
export type {
  ComponentOperation,
  OperationParameterSchema,
  OperationSafety,
  OperationSource,
} from "./contracts/operation.js";
export {
  type IssueTaxonomy,
  isReviewContextProjection,
  isReviewContextSection,
  isReviewScope,
  isReviewSourceMetadata,
  isReviewTaxonomy,
  MAX_REVIEW_CONTEXT_LIMITATIONS,
  MAX_REVIEW_CONTEXT_SECTIONS,
  type ReviewContext,
  type ReviewContextProjection,
  type ReviewContextSection,
  type ReviewFindingSource,
  type ReviewScope,
  type ReviewSourceMetadata,
  type ReviewTaxonomy,
  type ReviewTaxonomyDomain,
  type SourceMetadata,
  type TaxonomyMetadata,
} from "./contracts/review.js";
export {
  hasOnlyReviewKeys,
  hasReviewDataProperties,
  isBoundedString,
  isReviewFiniteNumber,
  isReviewIdentifier,
  isReviewInteger,
  isReviewLimit,
  isReviewNumber,
  isReviewPlainRecord,
  isReviewString,
  isReviewStringCollection,
  isSafeReviewJson,
  MAX_REVIEW_IDENTIFIER_LENGTH,
  MAX_REVIEW_ITEMS,
  MAX_REVIEW_JSON_DEPTH,
  MAX_REVIEW_JSON_VALUES,
  MAX_REVIEW_LIMITATIONS,
  MAX_REVIEW_METADATA_KEYS,
  MAX_REVIEW_SOURCE_FILE_LENGTH,
  MAX_REVIEW_STRING_LENGTH,
  MAX_REVIEW_TAG_LENGTH,
  MAX_REVIEW_TAGS,
} from "./contracts/review-validation.js";
export type {
  SerializedMarker,
  SerializedRecord,
  SerializedValue,
} from "./contracts/serialized-value.js";
export type {
  ComponentStateSnapshot,
  NamedHookState,
  StateAdapterSnapshot,
} from "./contracts/state.js";
export type { TimelineRecord, TimelineRecordType } from "./contracts/timeline.js";
export type {
  LayoutRelation,
  Rect,
  StyleSource,
  VisualAnomaly,
  VisualBox,
  VisualContext,
  VisualTarget,
} from "./contracts/visual-evidence.js";
export { createId } from "./create-id.js";
export { type SafeSerializeOptions, safeSerialize } from "./safe-serialize.js";

export { type ScreenshotSampling, type ScreenshotComponentBasis, isScreenshotSampling, isScreenshotComponentBasis } from "./contracts/screenshot.js";

export type { ScreenshotRole } from "./contracts/screenshot.js";

export {InspectionReplyRequestSchema, InspectionHandlingRequestSchema, InspectionAnnotationValueSchema, captureInspectionAnnotation, InspectionAnnotationAggregate, inspectionOpinion, inspectionResolution} from './inspection-annotation.js';
export type {InspectionAnnotation, InspectionOpinion, InspectionHandlingRequest, InspectionHandlingResult, InspectionReplyRequest, InspectionReplyResult} from './inspection-annotation.js';
