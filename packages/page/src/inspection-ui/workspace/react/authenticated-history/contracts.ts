/** @aiPurpose Define the shared authenticated Review scene inputs without broad Console state. */
import type {
  ReviewHistoryCommands,
  ReviewHistoryConnection,
  ReviewHistoryState,
} from "../../authenticated-history/contracts.js";

export type ReviewHistoryPresentationCommands = {
  readonly [K in keyof ReviewHistoryCommands]: (
    ...args: Parameters<ReviewHistoryCommands[K]>
  ) => void;
};
export interface ReviewHistoryWorkspaceProps {
  readonly connection: ReviewHistoryConnection;
  readonly history: ReviewHistoryState;
  readonly commands: ReviewHistoryPresentationCommands;
  readonly narrow: boolean;
  readonly active: boolean;
}
