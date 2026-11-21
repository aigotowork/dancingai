/** @aiPurpose Define one admitted investigation lifetime over existing component and operation features. */
import type {
  ComponentReadCommands,
  ComponentWorkspaceReaderOptions,
  ComponentWorkspaceState,
  ComponentWorkspaceView,
} from "../components/index.js";
import type {
  DevtoolsOperationExecution,
  OperationCommands,
  OperationView,
} from "../operations/index.js";

export type InvestigationOptions = ComponentWorkspaceReaderOptions;

/** Original attempt facts survive selection replacement. They are not durable receipts or replay authority. */
export interface InvestigationOperationRecord {
  readonly sessionId: string;
  readonly componentId: string;
  readonly componentLabel: string;
  readonly operationLabel: string;
  readonly execution: Exclude<
    DevtoolsOperationExecution,
    { readonly status: "idle" | "confirming" }
  >;
}

export interface InvestigationSnapshot {
  readonly available: boolean;
  readonly targetAvailable: boolean;
  readonly components: ComponentWorkspaceState;
  readonly componentView: ComponentWorkspaceView;
  readonly operationView: OperationView;
  readonly activity: readonly InvestigationOperationRecord[];
}

export interface InspectionInvestigation {
  readonly components: ComponentReadCommands;
  readonly operations: OperationCommands;
  getSnapshot(): InvestigationSnapshot;
  subscribe(listener: () => void): () => void;
  /** Revoke before a Document/mount/connection/admission replacement, then create a fresh binding. */
  dispose(): void;
}
