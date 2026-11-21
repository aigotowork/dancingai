/** @aiPurpose Own the bounded visual evidence state and canonical result transitions. */
import type {
  CaptureVisualContextResult,
  GetComponentBoxResult,
  GetComputedStyleResult,
  GetStyleSourcesResult,
  GetStyleAttributionResult,
  DetectVisualAnomaliesResult,
  CreateVisualSnapshotResult,
  CompareVisualSnapshotsResult,
} from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsResource, DevtoolsFailure } from "../model.js";
export interface DevtoolsVisualState {
  readonly context: DevtoolsResource<Readonly<CaptureVisualContextResult>>;
  readonly box: DevtoolsResource<Readonly<GetComponentBoxResult>>;
  readonly computedStyle: DevtoolsResource<Readonly<GetComputedStyleResult>>;
  readonly styleSources: DevtoolsResource<Readonly<GetStyleSourcesResult>>;
  readonly styleAttribution: DevtoolsResource<Readonly<GetStyleAttributionResult>>;
}

export interface DevtoolsAnomalyState {
  readonly resource: DevtoolsResource<Readonly<DetectVisualAnomaliesResult>>;
}

export interface DevtoolsVisualComparisonState {
  readonly before: DevtoolsResource<Readonly<CreateVisualSnapshotResult>>;
  readonly after: DevtoolsResource<Readonly<CreateVisualSnapshotResult>>;
  readonly diff: DevtoolsResource<Readonly<CompareVisualSnapshotsResult>>;
}

export interface VisualState {
  readonly visual: DevtoolsVisualState;
  readonly anomalies: DevtoolsAnomalyState;
  readonly visualComparison: DevtoolsVisualComparisonState;
}
export type VisualAction =
  | { readonly type: "visual.loading" }
  | {
      readonly type: "visual.context.resolved";
      readonly result: Readonly<CaptureVisualContextResult>;
    }
  | { readonly type: "visual.context.failed"; readonly failure: DevtoolsFailure }
  | {
      readonly type: "visual.box.resolved";
      readonly result: Readonly<GetComponentBoxResult>;
    }
  | { readonly type: "visual.box.failed"; readonly failure: DevtoolsFailure }
  | {
      readonly type: "visual.computed-style.resolved";
      readonly result: Readonly<GetComputedStyleResult>;
    }
  | { readonly type: "visual.computed-style.failed"; readonly failure: DevtoolsFailure }
  | {
      readonly type: "visual.style-sources.resolved";
      readonly result: Readonly<GetStyleSourcesResult>;
    }
  | { readonly type: "visual.style-sources.failed"; readonly failure: DevtoolsFailure }
  | {
      readonly type: "visual.style-attribution.resolved";
      readonly result: Readonly<GetStyleAttributionResult>;
    }
  | { readonly type: "visual.style-attribution.failed"; readonly failure: DevtoolsFailure }
  | { readonly type: "anomalies.loading" }
  | { readonly type: "anomalies.resolved"; readonly result: Readonly<DetectVisualAnomaliesResult> }
  | { readonly type: "anomalies.failed"; readonly failure: DevtoolsFailure }
  | { readonly type: "visual-comparison.snapshot.loading"; readonly slot: "before" | "after" }
  | {
      readonly type: "visual-comparison.snapshot.resolved";
      readonly slot: "before" | "after";
      readonly result: Readonly<CreateVisualSnapshotResult>;
    }
  | {
      readonly type: "visual-comparison.snapshot.failed";
      readonly slot: "before" | "after";
      readonly failure: DevtoolsFailure;
    }
  | { readonly type: "visual-comparison.diff.loading" }
  | {
      readonly type: "visual-comparison.diff.resolved";
      readonly result: Readonly<CompareVisualSnapshotsResult>;
    }
  | { readonly type: "visual-comparison.diff.failed"; readonly failure: DevtoolsFailure };

/** @aiPurpose Reset owned evidence. @aiUsage Called on admitted target or lifetime replacement. */
export function emptyVisualState(status: "idle" | "disconnected"): DevtoolsVisualState {
  return {
    context: { status },
    box: { status },
    computedStyle: { status },
    styleSources: { status },
    styleAttribution: { status },
  };
}

/** @aiPurpose Reset owned evidence. @aiUsage Called on admitted target or lifetime replacement. */
export function emptyAnomalyState(status: "idle" | "disconnected"): DevtoolsAnomalyState {
  return { resource: { status } };
}

/** @aiPurpose Reset owned evidence. @aiUsage Called on admitted target or lifetime replacement. */
export function emptyVisualComparisonState(
  status: "idle" | "disconnected",
): DevtoolsVisualComparisonState {
  return { before: { status }, after: { status }, diff: { status } };
}

/** @aiPurpose Initialize the feature's independent evidence slots. @aiUsage Construction and reset never issue RPCs. */
export function createInitialVisualState(status: "idle" | "disconnected" = "idle"): VisualState {
  return {
    visual: emptyVisualState(status),
    anomalies: emptyAnomalyState(status),
    visualComparison: emptyVisualComparisonState(status),
  };
}
