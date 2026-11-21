/** @aiPurpose Expose admitted component visual evidence and before/after comparison, independent of applications. */
export { createVisualFeature } from "./commands.js";
export { createVisualWorkspace, projectVisualView } from "./workspace.js";
export type { VisualWorkspace, VisualWorkspaceOptions } from "./workspace.js";
export type {
  VisualCommands,
  VisualContext,
  VisualWorkspaceState,
  VisualView,
  VisualCapability,
  VisualChannel,
} from "./contracts.js";
export {
  createInitialVisualState,
  emptyVisualState,
  emptyAnomalyState,
  emptyVisualComparisonState,
} from "./model.js";
export type {
  VisualState,
  VisualAction,
  DevtoolsVisualState,
  DevtoolsAnomalyState,
  DevtoolsVisualComparisonState,
} from "./model.js";
export { reduceVisualState, retainVisualCapabilities } from "./state.js";
