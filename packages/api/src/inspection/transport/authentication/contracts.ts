import type { ConnectionTicketResult, SaasBinding, SaasMethod } from "@dancingai/inspection-contracts/protocol";

/** Independently approved browser client scope; never derived from a ticket reply. */
export type DevtoolsClientBinding = Readonly<
  Extract<SaasBinding, { role: "client" }> & { origin: string }
>;

export interface DevtoolsTicketRequest {
  readonly binding: DevtoolsClientBinding;
  readonly signal: AbortSignal;
}

/** Trusted embedding supplies a fresh in-memory one-use ticket per connection attempt. */
export interface DevtoolsAuthenticationOptions {
  readonly binding: DevtoolsClientBinding;
  /** Explicit private HTTP/WS development, supplied by the admitted host. */
  readonly allowLanHttp?: boolean;
  readonly acquireTicket: (request: DevtoolsTicketRequest) => Promise<ConnectionTicketResult>;
}

/** Historical snapshots confer no authority: read the current connected snapshot before use. */
export interface DevtoolsAuthenticatedAuthority {
  readonly generation: number;
  readonly binding: DevtoolsClientBinding;
  readonly authenticatedAt: number;
  readonly expiresAt: number;
  readonly methods: readonly SaasMethod[];
}

export type DevtoolsAuthenticationFailureReason =
  | "invalid-ticket"
  | "ticket-acquisition"
  | "invalid-response"
  | "deadline"
  | "expired"
  | "rejected";
