export type {
  LayoutRelation,
  Rect,
  ScreenshotSampling,
  StyleSource,
  VisualAnomaly,
  VisualBox,
  VisualContext,
  VisualTarget,
} from "@dancingai/inspection-contracts/values";
export type { RuntimeVisualAnomalyResult } from "./anomaly/RuntimeAnomalyAdapter.js";
export {
  createRuntimeAnomalyAdapter,
  normalizeVisualAnomalyResult,
  RuntimeAnomalyAdapter,
} from "./anomaly/RuntimeAnomalyAdapter.js";
export type {
  EvidenceVisualAnomaly,
  VisualAnomalyConfidence,
  VisualAnomalyDetectionResult,
  VisualAnomalyDetector,
  VisualAnomalyDetectorPort,
} from "./anomaly/VisualAnomalyDetector.js";
export {
  BrowserVisualAnomalyDetector,
  EvidenceVisualAnomalyDetector,
} from "./anomaly/VisualAnomalyDetector.js";
export type {
  VisualContextCollector,
  VisualContextCollectorPort,
} from "./capture/VisualContextCollector.js";
export {
  BrowserVisualContextCollector,
  createVisualContextCollector,
  DomVisualContextCollector,
  type DomVisualContextCollectorOptions,
  RequestVisualContextCollector,
} from "./capture/VisualContextCollector.js";
export type {
  ComponentRootBorrower,
  VisualDomRootBorrower,
  VisualRootBorrower,
  VisualRootBorrowResult,
  VisualRootVisit,
  VisualRootVisitSummary,
} from "./capture/VisualRootBorrower.js";
export { borrowComponentRoots } from "./capture/VisualRootBorrower.js";
export type {
  CaptureVisualContextOptions,
  ComputedStyleOptions,
  LayoutRelationAnalyzer,
  StyleSourceOptions,
  StyleSourceProvenance,
  StyleSourceResolver,
  VisualAnomalyChange,
  VisualAnomalyOptions,
  VisualBoxChange,
  VisualBoxOptions,
  VisualCaptureErrorCode,
  VisualRelationOptions,
  VisualSnapshot,
  VisualSnapshotComparison,
  VisualStyleChange,
  VisualStyleSource,
  VisualStyleSourceReason,
  VisualTargetResolver,
  VisualViewport,
} from "./contracts.js";
export {
  VISUAL_LIMITS,
  VisualCaptureError,
} from "./contracts.js";
export type { VisualDiffService, VisualDiffServicePort } from "./diff/VisualDiffService.js";
export { DeterministicVisualDiffService } from "./diff/VisualDiffService.js";
export type {
  VisualSnapshotStore,
  VisualSnapshotStorePort,
} from "./diff/VisualSnapshotStore.js";
export {
  createVisualSnapshot,
  InMemoryVisualSnapshotStore,
} from "./diff/VisualSnapshotStore.js";
export type { LayoutRelationAnalysisResult } from "./relation/LayoutRelationAnalyzer.js";
export {
  BrowserLayoutRelationAnalyzer,
  EvidenceLayoutRelationAnalyzer,
} from "./relation/LayoutRelationAnalyzer.js";
export type {
  ScreenshotAnchorFreshnessCheck,
  ScreenshotArtifactDraft,
  ScreenshotBoundaryOptions,
  ScreenshotCaptureAnchor,
  ScreenshotCaptureCorrelationV1,
  ScreenshotCaptureErrorCode,
  ScreenshotCaptureOutcome,
  ScreenshotCaptureRequest,
  ScreenshotCaptureSelection,
  ScreenshotHostViewportV1,
  ScreenshotMimeType,
  ScreenshotProvider,
  ScreenshotProviderOutcome,
  ScreenshotTargetScopeV1,
} from "./screenshot/ScreenshotBoundary.js";
export {
  captureScreenshot,
  SCREENSHOT_LIMITS,
} from "./screenshot/ScreenshotBoundary.js";
export type {
  ComputedStyleCollector,
  ComputedStyleCollectorPort,
} from "./style/ComputedStyleCollector.js";
export {
  BrowserComputedStyleCollector,
  CURATED_COMPUTED_STYLE_PROPERTIES,
  CuratedComputedStyleCollector,
  createComputedStyleCollector,
  DEFAULT_COMPUTED_STYLE_PROPERTIES,
} from "./style/ComputedStyleCollector.js";
export {
  assembleStyleAttribution,
  styleEvidenceStampsEqual,
} from "./style/StyleAttributionAssembler.js";
export type {
  CopiedAdapterAttributionFailure,
  CopiedAdapterStyleAttribution,
  CopiedRuntimeStyleSource,
  CopiedUnresolvedStyleEvidence,
  GeneratedStyleSourceHint,
  StyleAttributionAssemblyInput,
  StyleAttributionAssemblyOutcome,
  StyleAttributionResult,
  StyleAttributionSource,
  StyleEvidenceLimitation,
  StyleEvidenceStamp,
  StylePropertyAttribution,
  UnresolvedStyleGroup,
  UnresolvedStyleReason,
} from "./style/StyleAttributionContracts.js";
export { STYLE_ATTRIBUTION_LIMITS } from "./style/StyleAttributionContracts.js";
export {
  BrowserStyleSourceResolver,
  createStyleSourceResolver,
  EvidencedStyleSourceResolver,
  type EvidencedStyleSourceResolverOptions,
  type StyleSourceResolverPort,
  styleSourceProvenance,
} from "./style/StyleSourceResolver.js";
