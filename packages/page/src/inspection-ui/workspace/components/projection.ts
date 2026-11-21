/** @aiPurpose Project current loaded component identity and read resources for public consumers. */

import type { ComponentWorkspaceState } from "./contracts.js";
import type { ComponentState, DevtoolsComponentSummary } from "./model.js";
/** @aiPurpose Preserve the canonical component reading model.
 * @aiUsage Resolve only the selected summary or loaded roots/children; a URL ID is insufficient. */
export function findComponent(
  state: ComponentState,
  id: string | null,
): DevtoolsComponentSummary | null {
  if (id === null) return null;
  if (state.componentSummary.status === "ready" && state.componentSummary.data.id === id) {
    return state.componentSummary.data;
  }
  if (state.componentTree.status === "ready" || state.componentTree.status === "empty") {
    const root = state.componentTree.data.roots.find((component) => component.id === id);
    if (root !== undefined) return root;
  }
  for (const resource of Object.values(state.componentChildren)) {
    if (resource.status !== "ready" && resource.status !== "empty") continue;
    const child = resource.data.find((component) => component.id === id);
    if (child !== undefined) return child;
  }
  return null;
}

/** @aiPurpose Preserve the canonical component reading model.
 * @aiUsage Derive view facts from the admitted state without starting requests. */
export function projectComponentWorkspace(state: ComponentWorkspaceState) {
  const tree =
    state.componentTree.status === "ready" || state.componentTree.status === "empty"
      ? state.componentTree.data
      : null;
  return {
    selectedComponentId: state.selectedComponentId,
    selectedComponent: findComponent(state, state.selectedComponentId),
    componentTree: {
      status: state.componentTree.status,
      roots: tree?.roots ?? [],
      capturedAt: tree?.capturedAt ?? null,
      truncated: tree?.truncated ?? false,
      failure: state.componentTree.status === "error" ? state.componentTree.failure : null,
    },
    componentSource: {
      status: state.componentSource.status,
      source: state.componentSource.status === "ready" ? state.componentSource.data : null,
      failure: state.componentSource.status === "error" ? state.componentSource.failure : null,
    },
    componentState: { resource: state.componentState },
    capabilities: [
      {
        id: "hook-state",
        status:
          state.connection.status === "connected" &&
          state.runtimeInfo.status === "ready" &&
          state.runtimeInfo.data.capabilities.includes("hook-state")
            ? "available"
            : "runtime-unsupported",
      },
    ] as readonly { readonly id: string; readonly status: string }[],
  };
}
export type ComponentWorkspaceView = ReturnType<typeof projectComponentWorkspace>;
