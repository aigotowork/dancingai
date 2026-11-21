import type { IssueTrace } from "@dancingai/inspection-contracts/protocol";
import type { ReactNode } from "react";
import type {
  HistoryAdmission,
  IssueHistoryCommands,
  IssueHistoryState,
} from "../../history/contracts.js";
export type HistoryPresentationCommands = {
  [K in keyof IssueHistoryCommands]: (...args: Parameters<IssueHistoryCommands[K]>) => void;
};
/** Read-only scene. A host continuation receives only the validated original trace. */
export interface IssueHistoryWorkspaceProps {
  /** Optional task-oriented layout; original hosts retain the default scene. */
  readonly presentation?: 'default' | 'workbench';
  readonly authorization: HistoryAdmission | null;
  readonly history: IssueHistoryState<HistoryAdmission>;
  readonly commands: HistoryPresentationCommands;
  readonly narrow: boolean;
  readonly active: boolean;
  readonly originalRuntimeConnected?: boolean;
  readonly continuation?: (trace: IssueTrace) => ReactNode;
}
