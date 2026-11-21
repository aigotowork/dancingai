import type { Rect, VisualAnomaly, VisualContext, VisualTarget } from "@dancingai/inspection-contracts/values";

export type OverlayLifecycle = "active" | "disposed";

export type OverlayMode =
  | {
      readonly kind: "idle";
      readonly pointerPolicy: "pass-through";
    }
  | {
      readonly kind: "inspect";
      readonly pointerPolicy: "block";
    }
  | {
      readonly kind: "review";
      readonly pointerPolicy: "block";
    }
  | {
      readonly kind: "region-select";
      readonly pointerPolicy: "block";
      readonly returnMode: "review";
    };

export type OverlayState =
  | {
      readonly lifecycle: "active";
      readonly mode: OverlayMode;
    }
  | {
      readonly lifecycle: "disposed";
      readonly mode: Extract<OverlayMode, { kind: "idle" }>;
    };

export interface OverlayPoint {
  readonly x: number;
  readonly y: number;
}

export type OverlayViewportChange = "scroll" | "resize";

export type OverlayReviewCancelReason =
  | "explicit"
  | "escape"
  | "pointer-cancel"
  | "mode-replaced"
  | "session-loss";

export type OverlayReviewErrorReason =
  | "component-query-failed"
  | "region-query-failed"
  | "invalid-region"
  | "review-failed";

export type OverlayReviewTransition =
  | { readonly kind: "enter"; readonly at: number }
  | { readonly kind: "active"; readonly at: number }
  | {
      readonly kind: "complete";
      readonly at: number;
      readonly selection?: OverlaySelection;
    }
  | {
      readonly kind: "cancel";
      readonly at: number;
      readonly reason: OverlayReviewCancelReason;
    }
  | {
      readonly kind: "error";
      readonly at: number;
      readonly reason: OverlayReviewErrorReason;
    };

export interface OverlayComponentHighlight {
  readonly componentId: string;
  readonly boxes: readonly Readonly<Rect>[];
  readonly label?: string;
}

export type OverlaySelectionAssociation =
  | { readonly status: "associated"; readonly componentId: string }
  | {
      readonly status: "missing";
      readonly reason: "no-component" | "association-unavailable" | "query-failed";
    };

export type OverlaySelectionGeometry =
  | {
      readonly status: "available";
      readonly viewport: Readonly<Rect>;
      readonly page: Readonly<Rect>;
    }
  | {
      readonly status: "missing";
      readonly reason: "highlight-unavailable" | "invalid" | "query-failed";
    };

export interface OverlaySelectionPoint {
  readonly viewport: Readonly<OverlayPoint>;
  readonly page: Readonly<OverlayPoint>;
}

export interface OverlayRegionGestureEvidence {
  readonly selection: Readonly<Rect>;
  readonly pageSelection: Readonly<Rect>;
  readonly center: OverlaySelectionPoint;
}

export type OverlaySelection = OverlayComponentSelection | OverlayRegionSelection;

export interface OverlayComponentSelection {
  readonly kind: "component";
  readonly componentId?: string;
  readonly mode: "inspect" | "review";
  readonly box?: Readonly<Rect>;
  readonly pageBox?: Readonly<Rect>;
  readonly geometry: OverlaySelectionGeometry;
  readonly association: OverlaySelectionAssociation;
  readonly point?: OverlaySelectionPoint;
  readonly selectedAt: number;
}

export interface OverlayRegionSelection {
  readonly kind: "region";
  readonly rect: Readonly<Rect>;
  readonly pageRect: Readonly<Rect>;
  readonly coordinateSpace: "viewport";
  readonly mode: "review";
  readonly association: OverlaySelectionAssociation;
  readonly selectedAt: number;
}

/** Resolves browser implementation details into component-first overlay targets. */
export interface OverlayComponentQueryPort {
  componentAtPoint(point: OverlayPoint): Promise<string | undefined>;
  componentHighlight(componentId: string): Promise<OverlayComponentHighlight | undefined>;
}

/** Refreshes supplied visual evidence after a layout-affecting viewport event. */
export interface OverlayVisualContextQueryPort {
  visualContext(target: VisualTarget): Promise<VisualContext | undefined>;
}

export type OverlayVisualContextUnavailableReason =
  | "empty"
  | "invalid"
  | "viewport-mismatch"
  | "refreshing"
  | "refresh-unsupported"
  | "missing"
  | "target-mismatch"
  | "capture-failed";

/** Receives observed gestures from a browser-specific event driver. */
export interface OverlayInteractionDelegate {
  hoverComponent(componentId: string | undefined): void;
  selectComponent(
    componentId: string | undefined,
    point?: Readonly<OverlaySelectionPoint>,
    reason?: Extract<OverlaySelectionAssociation, { status: "missing" }>["reason"],
  ): void;
  selectRegion(rect: Readonly<Rect>, evidence?: Readonly<OverlayRegionGestureEvidence>): void;
  previewRegion?(rect: Readonly<Rect> | undefined): void;
  cancel(reason?: OverlayReviewCancelReason): void;
  viewportChanged?(change: OverlayViewportChange): void;
}

/** Owns listener installation and removal, but not component resolution or drawing. */
export interface OverlayInteractionPort {
  setMode(mode: OverlayMode, delegate: OverlayInteractionDelegate): void;
  dispose(): void;
}

/** Owns real overlay-root drawing. No default or placeholder surface is provided. */
export interface OverlaySurfacePort {
  highlightComponent(highlight: OverlayComponentHighlight): void;
  highlightVisualContext(context: VisualContext): void;
  showRegionSelection?(rect: Readonly<Rect>): void;
  showVisualContextUnavailable?(reason: OverlayVisualContextUnavailableReason): void;
  showAnomalies(anomalies: readonly VisualAnomaly[]): void;
  clear(): void;
  dispose(): void;
}

export type OverlayStateListener = (state: OverlayState) => void;

export interface OverlayAgentOptions {
  readonly query: OverlayComponentQueryPort;
  readonly visualContextQuery?: OverlayVisualContextQueryPort;
  readonly interaction: OverlayInteractionPort;
  readonly surface: OverlaySurfacePort;
  readonly now?: () => number;
  readonly onHover?: (componentId: string | undefined) => void;
  readonly onSelection?: (selection: OverlaySelection) => void;
  readonly onReviewTransition?: (transition: OverlayReviewTransition) => void;
}

/** One cancellable presentation intent; disposal never withdraws a replacement owner. */
export interface OverlayComponentPresentation {
  highlightComponent(componentId: string): Promise<void>;
  dispose(): void;
}

/**
 * Stable page-overlay boundary. Browser rendering and hit-testing arrive through the
 * required ports; the foundation package intentionally has no simulated surface.
 */
export interface OverlayAgent {
  getState(): OverlayState;
  subscribeState(listener: OverlayStateListener): () => void;

  enableInspectMode(): void;
  disableInspectMode(): void;
  enableReviewMode(): void;
  disableReviewMode(): void;
  startRegionSelect(): void;
  cancel(): void;
  completeReview(): void;
  failReview(reason?: OverlayReviewErrorReason): void;
  /** Restores idle/pass-through state at a connection or session boundary. */
  reset(): void;
  /** End an input lease without withdrawing another programmatic presentation owner. */
  releaseInteraction?(): void;

  highlightComponent(componentId: string): Promise<void>;
  /** Optional for older adapters. Each new user intent acquires its own resource. */
  acquireComponentPresentation?(): OverlayComponentPresentation;
  highlightVisualContext(context: VisualContext): void;
  showAnomalies(anomalies: readonly VisualAnomaly[]): void;
  clear(): void;
  dispose(): void;
}
