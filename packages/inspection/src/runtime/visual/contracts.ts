import type {
  LayoutRelation,
  VisualAnomaly,
  VisualBox,
  VisualContext,
  VisualTarget,
} from "@dancingai/inspection-contracts/values";
import type {
  ScreenshotCaptureOutcome,
  ScreenshotCaptureSelection,
  ScreenshotTargetScopeV1,
} from "./screenshot/ScreenshotBoundary.js";

/** Hard payload and traversal limits owned by the visual runtime boundary. */
export const VISUAL_LIMITS = {
  maxRoots: 16,
  maxBoxes: 64,
  maxCssProperties: 32,
  maxStyleSources: 32,
  maxSourceDeclarations: 24,
  maxAnomalies: 16,
  maxRelations: 32,
  maxTextLength: 96,
  maxCssValueLength: 512,
  /** Matches Runtime Core's canonical snapshot/box identifier ceiling. */
  maxSnapshotIdLength: 256,
} as const;

/** A bounded, request-owned subset of visual evidence to collect. */
export interface CaptureVisualContextOptions {
  /** Screenshot-only geometry across rendered descendants; does not widen style/operation ownership. */
  readonly componentScope?: "rendered-descendants";
  /** Request cancellation; checked before, during, and after a root borrow. */
  readonly signal?: AbortSignal;
  readonly includeScreenshot?: boolean;
  /** Caller-owned revision/freshness facts for the copied Screenshot anchor. */
  readonly screenshotCapture?: ScreenshotCaptureSelection;
  readonly includeComputedStyle?: boolean;
  readonly includeStyleSources?: boolean;
  readonly includeRelations?: boolean;
  readonly includeAnomalies?: boolean;
  readonly detectors?: readonly VisualAnomaly["type"][];
  readonly maxBoxes?: number;
  readonly maxCssProperties?: number;
  readonly maxStyleSources?: number;
  readonly maxRelations?: number;
  readonly maxAnomalies?: number;
  readonly includeChildren?: boolean;
  readonly includeDom?: boolean;
}

/** Limits and selectors for one computed-style request. */
export interface ComputedStyleOptions {
  readonly signal?: AbortSignal;
  readonly properties?: readonly string[];
  readonly includeCustomProperties?: boolean;
  readonly maxProperties?: number;
}

/** Selects evidenced style-source information without requiring source guessing. */
export interface StyleSourceOptions {
  readonly signal?: AbortSignal;
  readonly properties?: readonly string[];
  readonly maxSources?: number;
}

/** Optional source evidence metadata added by runtime-visual implementations. */
export type StyleSourceProvenance = "evidenced" | "unresolved";

export type VisualStyleSourceReason =
  | "no-matching-rule"
  | "stylesheet-unavailable"
  | "computed-style-unavailable";

/** Core-compatible copied provenance evidence; no CSSOM object crosses this type. */
export type VisualStyleSource =
  | {
      readonly type: "inline";
      readonly provenance: "evidenced";
      readonly declarations: Record<string, string>;
    }
  | {
      readonly type: "class" | "stylesheet";
      readonly provenance: "evidenced";
      readonly selector: string;
      readonly declarations: Record<string, string>;
    }
  | {
      readonly type: "unknown";
      readonly provenance: "unresolved";
      readonly reason: VisualStyleSourceReason;
      readonly declarations?: Record<string, string>;
    };

/** Selects bounded, evidence-producing anomaly detectors for one request. */
export interface VisualAnomalyOptions {
  readonly detectors?: readonly VisualAnomaly["type"][];
  readonly maxAnomalies?: number;
}

export type VisualAnomalyConfidence = "high" | "medium" | "low";

/** A warning backed by copied geometry/style evidence, never by a live DOM handle. */
export type EvidenceVisualAnomaly = VisualAnomaly & {
  readonly confidence: VisualAnomalyConfidence;
  readonly limitations: readonly string[];
  readonly evidence: NonNullable<VisualAnomaly["evidence"]>;
};

export interface VisualAnomalyDetectionResult {
  readonly anomalies: readonly EvidenceVisualAnomaly[];
  readonly limitations: readonly string[];
}

/** Selects which boxes a visual collector may return for a target. */
export interface VisualBoxOptions {
  readonly signal?: AbortSignal;
  readonly includeChildren?: boolean;
  readonly includeDom?: boolean;
  readonly maxBoxes?: number;
}

/** The only identity-to-DOM capability runtime-visual receives. */
export interface VisualTargetResolver {
  resolve(target: VisualTarget): readonly Element[];
  resolveComponent(componentId: string): readonly Element[];
  resolveElement(elementId: string): Element | undefined;
}

export type VisualCaptureErrorCode =
  | "target-not-found"
  | "invalid-target"
  | "document-unavailable"
  | "viewport-unavailable"
  | "aborted"
  | "association-not-found"
  | "association-unavailable"
  | "association-unsupported"
  | "association-stale"
  | "association-released"
  | "association-disposed"
  | "association-error"
  | "style-source-unavailable";

export class VisualCaptureError extends Error {
  readonly code: VisualCaptureErrorCode;
  readonly target?: VisualTarget;
  readonly reason?: string;
  readonly detail?: string;

  constructor(
    code: VisualCaptureErrorCode,
    target?: VisualTarget,
    details: { readonly reason?: string; readonly detail?: string } = {},
  ) {
    super(
      target === undefined
        ? `Unable to capture visual context: ${code}`
        : `Unable to capture visual context: ${code} (${target.type})`,
    );
    this.name = "VisualCaptureError";
    this.code = code;
    if (details.reason !== undefined) this.reason = details.reason;
    if (details.detail !== undefined) this.detail = details.detail;
    if (target !== undefined) this.target = target;
  }
}

/** The viewport metadata associated with a captured visual context. */
export type VisualViewport = VisualContext["viewport"];

/** Copied Runtime Visual context with local provenance and analyzer evidence. */
export type CapturedVisualContext = Omit<
  VisualContext,
  "styleSources" | "relations" | "anomalies"
> & {
  styleSources?: VisualStyleSource[];
  relations?: LayoutRelation[];
  anomalies?: EvidenceVisualAnomaly[];
  /** True when the root/box ceiling prevented a complete component capture. */
  truncated: boolean;
  /** Non-verdict limitations reported by evidence analyzers. */
  limitations?: readonly string[];
  /** Structured optional-lane result; bytes appear in `screenshot` only when captured. */
  screenshotOutcome?: ScreenshotCaptureOutcome;
  /** Local copied geometry proof, never a DOM handle or persisted host authority. */
  screenshotScope?: ScreenshotTargetScopeV1;
};

/** A stored, immutable-in-contract visual capture. */
export interface VisualSnapshot {
  readonly id: string;
  readonly target: VisualTarget;
  readonly context: VisualContext;
  readonly capturedAt: number;
  /** Explicitly records bounded root/box incompleteness at the visual boundary. */
  readonly truncated?: boolean;
  readonly limitations?: readonly string[];
}

export interface VisualBoxChange {
  readonly id: string;
  readonly before?: VisualBox;
  readonly after?: VisualBox;
}

export interface VisualStyleChange {
  readonly property: string;
  readonly before?: string;
  readonly after?: string;
}

export interface VisualAnomalyChange {
  readonly type: VisualAnomaly["type"];
  readonly before: readonly VisualAnomaly[];
  readonly after: readonly VisualAnomaly[];
}

export interface VisualSnapshotComparison {
  readonly beforeSnapshotId: string;
  readonly afterSnapshotId: string;
  readonly compatible: boolean;
  readonly changed: boolean;
  readonly metrics: {
    readonly changedBoxCount: number;
    readonly changedStyleCount: number;
    readonly addedAnomalyCount: number;
    readonly removedAnomalyCount: number;
    readonly screenshotChanged: boolean;
  };
  readonly boxChanges: readonly VisualBoxChange[];
  readonly styleChanges: readonly VisualStyleChange[];
  readonly anomalyChanges: readonly VisualAnomalyChange[];
  readonly limitations: readonly string[];
}

/** Explicitly evidenced layout analysis is optional and request-driven. */
export interface LayoutRelationAnalyzer {
  analyze(
    context: VisualContext,
    options?: VisualRelationOptions,
  ): Promise<readonly LayoutRelation[]>;
  analyzeEvidence?(
    context: VisualContext,
    options?: VisualRelationOptions,
  ):
    | { readonly relations: readonly LayoutRelation[]; readonly limitations: readonly string[] }
    | Promise<{
        readonly relations: readonly LayoutRelation[];
        readonly limitations: readonly string[];
      }>;
}

export interface VisualRelationOptions {
  readonly maxRelations?: number;
}

export interface VisualAnomalyDetector {
  detect(
    context: VisualContext,
    options?: VisualAnomalyOptions,
  ): Promise<readonly EvidenceVisualAnomaly[]>;
  detectEvidence?(
    context: VisualContext,
    options?: VisualAnomalyOptions,
  ): VisualAnomalyDetectionResult | Promise<VisualAnomalyDetectionResult>;
}

/** Style provenance is a separate lazy port so unresolved evidence stays explicit. */
export interface StyleSourceResolver {
  /** Required synchronous seam for use inside a borrowed-root callback. */
  resolveSync(element: Element, options?: StyleSourceOptions): readonly VisualStyleSource[];
  /** Optional compatibility wrapper; it must not defer live DOM/CSSOM reads. */
  resolve?(element: Element, options?: StyleSourceOptions): Promise<readonly VisualStyleSource[]>;
}
