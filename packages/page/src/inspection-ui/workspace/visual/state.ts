/** @aiPurpose Apply visual evidence actions without acquiring resources. */
import { createInitialVisualState, type VisualAction, type VisualState } from "./model.js";

/** @aiPurpose Preserve independent evidence and snapshot/diff transitions. @aiUsage Hosts compose this reducer around their own authority boundaries. */
export function reduceVisualState<S extends VisualState>(state: S, action: VisualAction): S {
  switch (action.type) {
    case "visual.loading":
      return {
        ...state,
        visual: {
          context: { status: "loading" },
          box: { status: "loading" },
          computedStyle: { status: "loading" },
          styleSources: { status: "loading" },
          styleAttribution: { status: "loading" },
        },
      };
    case "visual.context.resolved":
      return {
        ...state,
        visual: { ...state.visual, context: { status: "ready", data: action.result } },
      };
    case "visual.context.failed":
      return {
        ...state,
        visual: { ...state.visual, context: { status: "error", failure: action.failure } },
      };
    case "visual.box.resolved":
      return {
        ...state,
        visual: { ...state.visual, box: { status: "ready", data: action.result } },
      };
    case "visual.box.failed":
      return {
        ...state,
        visual: { ...state.visual, box: { status: "error", failure: action.failure } },
      };
    case "visual.computed-style.resolved":
      return {
        ...state,
        visual: { ...state.visual, computedStyle: { status: "ready", data: action.result } },
      };
    case "visual.computed-style.failed":
      return {
        ...state,
        visual: {
          ...state.visual,
          computedStyle: { status: "error", failure: action.failure },
        },
      };
    case "visual.style-sources.resolved":
      return {
        ...state,
        visual: { ...state.visual, styleSources: { status: "ready", data: action.result } },
      };
    case "visual.style-sources.failed":
      return {
        ...state,
        visual: {
          ...state.visual,
          styleSources: { status: "error", failure: action.failure },
        },
      };
    case "visual.style-attribution.resolved":
      return {
        ...state,
        visual: { ...state.visual, styleAttribution: { status: "ready", data: action.result } },
      };
    case "visual.style-attribution.failed":
      return {
        ...state,
        visual: {
          ...state.visual,
          styleAttribution: { status: "error", failure: action.failure },
        },
      };
    case "anomalies.loading":
      return { ...state, anomalies: { resource: { status: "loading" } } };
    case "anomalies.resolved":
      return {
        ...state,
        anomalies: {
          resource: {
            status: action.result.anomalies.length === 0 ? "empty" : "ready",
            data: action.result,
          },
        },
      };
    case "anomalies.failed":
      return { ...state, anomalies: { resource: { status: "error", failure: action.failure } } };
    case "visual-comparison.snapshot.loading":
      return {
        ...state,
        visualComparison: {
          ...state.visualComparison,
          [action.slot]: { status: "loading" },
          diff: { status: "idle" },
        },
      };
    case "visual-comparison.snapshot.resolved":
      return {
        ...state,
        visualComparison: {
          ...state.visualComparison,
          [action.slot]: { status: "ready", data: action.result },
          diff: { status: "idle" },
        },
      };
    case "visual-comparison.snapshot.failed":
      return {
        ...state,
        visualComparison: {
          ...state.visualComparison,
          [action.slot]: { status: "error", failure: action.failure },
          diff: { status: "idle" },
        },
      };
    case "visual-comparison.diff.loading":
      return {
        ...state,
        visualComparison: { ...state.visualComparison, diff: { status: "loading" } },
      };
    case "visual-comparison.diff.resolved":
      return {
        ...state,
        visualComparison: {
          ...state.visualComparison,
          diff: { status: "ready", data: action.result },
        },
      };
    case "visual-comparison.diff.failed":
      return {
        ...state,
        visualComparison: {
          ...state.visualComparison,
          diff: { status: "error", failure: action.failure },
        },
      };
    default:
      return state;
  }
}

/** @aiPurpose Revoke unavailable and pending evidence on a readiness publication. @aiUsage Apply with host runtime-info replacement before publishing the new snapshot. */
export function retainVisualCapabilities<S extends VisualState>(
  state: S,
  capabilities: readonly string[],
): S {
  const initial = createInitialVisualState();
  const visual = capabilities.includes("visual-context") ? { ...state.visual } : initial.visual;
  if (capabilities.includes("visual-context")) {
    for (const key of Object.keys(visual) as Array<keyof typeof visual>)
      if (visual[key].status === "loading") Object.assign(visual, { [key]: { status: "idle" } });
  }
  const anomalies =
    capabilities.includes("visual-anomalies") && state.anomalies.resource.status !== "loading"
      ? state.anomalies
      : initial.anomalies;
  const visualComparison = capabilities.includes("visual-comparison")
    ? { ...state.visualComparison }
    : initial.visualComparison;
  for (const key of ["before", "after", "diff"] as const)
    if (visualComparison[key].status === "loading")
      Object.assign(visualComparison, { [key]: { status: "idle" } });
  return { ...state, visual, anomalies, visualComparison };
}
