/** @aiPurpose Define the optional application-selected Review page host without selecting its UI. */
import type { ClientPageHostBridge, ClientPageHostMount } from "@dancingai/inspection/client";
import type { ConnectionTicketResult, IssueRecord } from "@dancingai/inspection-contracts/protocol";
import type { TrustedClientBinding } from "../trusted-host/client-broker.js";

/** @aiPurpose Supply local connection location and the Client-owned close operation.
 * @aiUsage Closing releases interaction ownership before disposing the returned mount. */
export interface ReviewPageHostOptions {
  readonly serverUrl?: string;
  readonly reconnectOnDisconnect?: boolean;
  /** Exact admitted Client endpoint for registered local projects. */
  readonly inspectionClientUrl?: string;
  /** Pure saved-Issue text and locator; the reader requires its own Server access. */
  readonly formatIssueHandoff?: (issue: IssueRecord) => string;
  /** Structurally matches the independent Client transport's public authentication port. */
  readonly authentication?: {
    readonly binding: TrustedClientBinding;
    readonly allowLanHttp?: boolean;
    readonly acquireTicket: (request: {readonly binding: TrustedClientBinding; readonly signal: AbortSignal}) => Promise<ConnectionTicketResult>;
  };
  readonly closeHost: () => void;
}

/** @aiPurpose Mount an optional development-only page control after exact Client activation.
 * @aiUsage Default-export this synchronous function from reviewPageHostEntry; Client owns its returned mount. */
export type ReviewPageHostMount = (
  bridge: ClientPageHostBridge,
  options: ReviewPageHostOptions,
) => (ClientPageHostMount & { open?(): void }) | undefined;
