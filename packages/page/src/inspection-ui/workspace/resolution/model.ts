/** @aiPurpose Preserve one explicit Issue resolution attempt independently of current read selection. */
import type { EvidenceScope, ResolveIssueParams, ResolveIssueResult } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsFailure } from "../model.js";

export interface IssueResolutionAttempt {
  readonly scope: Readonly<EvidenceScope>;
  readonly params: Readonly<ResolveIssueParams>;
}
export interface IssueResolutionState {
  readonly status: "idle" | "saving" | "saved" | "error" | "unknown";
  readonly issueId: string | null;
  readonly attempt: IssueResolutionAttempt | null;
  /** Waiting is independent of effect knowledge; replacement may interrupt publication before I/O settles. */
  readonly pending: boolean;
  readonly result: Readonly<ResolveIssueResult> | null;
  readonly failure: DevtoolsFailure | null;
}
/**
 * @aiPurpose Create an empty action slot.
 * @aiUsage Use separately from read-only reader state when composing mutation.
 */
export function createInitialIssueResolution(): IssueResolutionState {
  return { status: "idle", issueId: null, attempt: null, pending: false, result: null, failure: null };
}
/**
 * @aiPurpose Fence current presentation without dropping uncertain effects.
 * @aiUsage Apply during host selection/session/reset boundaries.
 */
export function interruptIssueResolution(state: IssueResolutionState): IssueResolutionState {
  if (state.status === "unknown") return state;
  if (state.status !== "saving") return createInitialIssueResolution();
  return {
    ...state, status: "unknown", result: null,
    failure: { code: "RESOLUTION_INTERRUPTED", message: "Selection or authority changed while saving; the original outcome is unknown.", source: "transport" },
  };
}
