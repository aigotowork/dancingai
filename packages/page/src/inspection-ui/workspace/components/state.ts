/** @aiPurpose Reduce the single component reading slice without broad Console or host reset policy. */
import type { ComponentAction, ComponentState } from "./model.js";
/** @aiPurpose Preserve the canonical component reading model.
 * @aiUsage Create a fresh slice for one admitted lifetime; reset it on withdrawal. */
export function createInitialComponentState(
  status: "idle" | "disconnected" = "idle",
): ComponentState {
  return {
    componentTree: { status },
    componentChildren: Object.freeze({}),
    componentChildrenTruncated: Object.freeze({}),
    componentChildrenCursor: Object.freeze({}),
    selectedComponentId: null,
    componentSummary: { status },
    componentSource: { status },
    componentState: { status },
  };
}
/** @aiPurpose Preserve the canonical component reading model.
 * @aiUsage Reduce typed component actions against the one authoritative slice; preserve untouched resource identities. */
export function reduceComponentState<S extends ComponentState>(
  state: S,
  action: ComponentAction,
): S {
  switch (action.type) {
    case "components.loading":
      return { ...state, ...createInitialComponentState(), componentTree: { status: "loading" } };
    case "components.failed":
      return {
        ...state,
        ...createInitialComponentState(),
        componentTree: { status: "error", failure: action.failure },
      };
    case "components.resolved": {
      const tree = Object.freeze({
        ...action.componentTree,
        roots: Object.freeze([...action.componentTree.roots]),
      });
      if (action.append) return { ...state, componentTree: { status: tree.roots.length ? "ready" : "empty", data: tree } };
      const selected =
        state.selectedComponentId !== null &&
        tree.roots.some((item) => item.id === state.selectedComponentId);
      return {
        ...state,
        ...(selected ? {} : createInitialComponentState()),
        componentTree: { status: tree.roots.length ? "ready" : "empty", data: tree },
        componentChildren: Object.freeze({}),
        componentChildrenTruncated: Object.freeze({}),
    componentChildrenCursor: Object.freeze({}),
      };
    }
    case "component.selection.changed":
      return action.componentId === state.selectedComponentId
        ? state
        : {
            ...state,
            componentChildren: Object.freeze(
              Object.fromEntries(
                Object.entries(state.componentChildren).filter(
                  ([, resource]) => resource.status !== "loading",
                ),
              ),
            ),
            selectedComponentId: action.componentId,
            componentSummary: { status: "idle" },
            componentSource: { status: "idle" },
            componentState: { status: "idle" },
          };
    case "component.children.loading":
      return {
        ...state,
        componentChildren: Object.freeze({
          ...state.componentChildren,
          [action.componentId]: { status: "loading" },
        }),
      };
    case "component.children.failed":
      return {
        ...state,
        componentChildren: Object.freeze({
          ...state.componentChildren,
          [action.componentId]: { status: "error", failure: action.failure },
        }),
      };
    case "component.children.resolved":
      return {
        ...state,
        componentChildren: Object.freeze({
          ...state.componentChildren,
          [action.componentId]: {
            status: action.children.length ? "ready" : "empty",
            data: Object.freeze([...action.children]),
          },
        }),
        componentChildrenCursor: Object.freeze({ ...state.componentChildrenCursor, [action.componentId]: action.nextCursor ?? null }),
        componentChildrenTruncated: Object.freeze({
          ...state.componentChildrenTruncated,
          [action.componentId]: action.truncated === true,
        }),
      };
    case "component.summary.loading":
      return { ...state, componentSummary: { status: "loading" } };
    case "component.summary.resolved":
      return { ...state, componentSummary: { status: "ready", data: action.component } };
    case "component.summary.failed":
      return { ...state, componentSummary: { status: "error", failure: action.failure } };
    case "component.source.loading":
      return { ...state, componentSource: { status: "loading" } };
    case "component.source.resolved":
      return { ...state, componentSource: { status: "ready", data: action.source } };
    case "component.source.failed":
      return { ...state, componentSource: { status: "error", failure: action.failure } };
    case "component.state.loading":
      return { ...state, componentState: { status: "loading" } };
    case "component.state.resolved":
      return { ...state, componentState: { status: "ready", data: action.result } };
    case "component.state.failed":
      return { ...state, componentState: { status: "error", failure: action.failure } };
    default:
      return state;
  }
}
