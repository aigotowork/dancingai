/** @aiPurpose Expose the headless page task and its required host/transport contracts. */
export type {
  PageInspectionConnection,
  PageInspectionController,
  PageInspectionControllerOptions,
  PageInspectionControlState,
  PageInspectionDraft,
  PageInspectionFrozenInput,
  PageInspectionHostBridge,
  PageInspectionHostSnapshot,
  PageInspectionHostStatus,
  PageInspectionNavigationIntent,
  PageInspectionPhase,
  PageInspectionReadState,
  PageInspectionRequest,
  PageInspectionSelectionMode,
  PageInspectionSnapshot,
  PageInspectionTask,
  PageInspectionTransport,
} from "./contracts.js";
export { createPageInspectionController } from "./controller.js";
