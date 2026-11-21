/** Public exploration entry; implementation stays colocated under exploration/. */
export {createExplorationSurface} from './exploration/browser.js';

export {
  createBrowserComponentExploration,
  createBrowserComponentObservationExploration,
  createBrowserStructureExploration,
} from "./exploration/adapters.js";
export type {
  ComponentExplorationInventory,
  ComponentGeometryObservation,
  ComponentHoverSummary,
  ExplorationComponent,
} from "./exploration/contracts.js";
export { projectExplorationComponents } from "./exploration/hierarchy.js";
