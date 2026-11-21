/** @aiPurpose Make current mutation admission, borrowed state and transport lifetimes explicit. */
import type { IssueRecord } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import type { IssueResolutionState } from "./model.js";

/** Host-validated current write authority. A history/Review read credential is not this grant. */
export interface IssueResolutionAdmission {
  /** Stable only for one admission lifetime; replace after withdrawal, reconnect or credential replacement. */
  readonly authority: object;
  readonly issue: Readonly<IssueRecord>;
}
export interface IssueResolutionOptions {
  readonly transport: Pick<DevtoolsTransport, "request">;
  /** Null denies mutation. Return only the currently displayed, canonical selected Issue. */
  readonly getAdmission: () => IssueResolutionAdmission | null;
  /** Report every authority/selection change synchronously, including withdrawal followed by restoration. */
  readonly subscribeHost: (listener: () => void) => () => void;
  readonly state: { get(): IssueResolutionState; set(state: IssueResolutionState): void };
  readonly nextMutationId: () => string;
  /** Re-read current facts after a known result, checking isCurrent before every continuation. Never replay. */
  readonly refreshCurrent: (isCurrent: () => boolean) => Promise<void>;
  /** Optional immediate canonical read update, invoked only while admission remains current. */
  readonly publishIssue?: (issue: Readonly<IssueRecord>) => void;
}
export interface IssueResolutionCommands {
  resolveIssue(issueId: string, resolved: boolean, note?: string): Promise<void>;
  /** Acknowledge uncertain delivery, not success; unavailable while the original request is outstanding. */
  acknowledgeIssueResolution(): void;
}
export interface IssueResolutionAction extends IssueResolutionCommands {
  /** Retains the recovery slot and does not close borrowed transport. */
  dispose(): void;
}
