export type { BrowserOverlayAgentOptions } from "./browser/browser-overlay-agent.js";
export { createBrowserOverlayAgent } from "./browser/browser-overlay-agent.js";
export { INSPECTION_LAYERS } from "./browser/presentation.js";
export type {
  OverlayAgent,
  OverlayComponentHighlight,
  OverlayComponentPresentation,
  OverlayComponentQueryPort,
  OverlayComponentSelection,
  OverlayLifecycle,
  OverlayMode,
  OverlayPoint,
  OverlayRegionGestureEvidence,
  OverlayRegionSelection,
  OverlayReviewCancelReason,
  OverlayReviewErrorReason,
  OverlayReviewTransition,
  OverlaySelection,
  OverlaySelectionAssociation,
  OverlaySelectionGeometry,
  OverlaySelectionPoint,
  OverlayState,
  OverlayStateListener,
  OverlayViewportChange,
  OverlayVisualContextQueryPort,
  OverlayVisualContextUnavailableReason,
} from "./contracts.js";
export { createBrowserCssWorkspace } from "./css-workspace/browser.js";
export type {
  BrowserCssWorkspace,
  BrowserCssWorkspaceOptions,
  CssWorkspaceGroup,
  CssWorkspaceObservation,
  CssWorkspacePreview,
  CssWorkspaceRow,
  CssWorkspaceTarget,
  CssWorkspaceTheme,
  CssWorkspaceThemePreview,
} from "./css-workspace/contracts.js";
export type {
  ComponentExplorationInventory,
  ComponentGeometryObservation,
  ComponentHoverSummary,
  ExplorationComponent,
} from "./exploration.js";
export {
  createExplorationSurface,
  createBrowserComponentExploration,
  createBrowserComponentObservationExploration,
  createBrowserStructureExploration,
  projectExplorationComponents,
} from "./exploration.js";
export { createBrowserHtmlInspectionDetails } from "./html-details/browser.js";
export type {
  BrowserHtmlInspectionDetails,
  BrowserHtmlInspectionDetailsOptions,
} from "./html-details/contracts.js";

export {createStructurePreview} from './exploration/structure-preview.js';
