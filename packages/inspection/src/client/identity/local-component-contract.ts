/** Same-Document observation of the Client's original component producer. */
import type { ReactAssociationPort } from "../../runtime/react/index.js";
import type { ComponentIndexRecord } from "@dancingai/inspection-contracts/values";
import type { ComponentIdentityStatus } from "./identity-lifecycle.js";

export interface ClientLocalComponentsSnapshot {
  /** Pending captures and terminal/unavailable identities expose no records. */
  readonly status: "pending" | "ready" | "unavailable" | "revoked";
  readonly identityStatus: ComponentIdentityStatus;
  /** Lease-local revision changes on invalidation, publication and revocation. */
  readonly revision: number;
  readonly definitionGeneration?: number;
  readonly indexGeneration?: number;
  readonly capturedAt?: number;
  /** Detached copies of committed original producer records; source is a JSX use-site. */
  readonly records: readonly ComponentIndexRecord[];
}

/**
 * Read-only observation authority, independent of transport ready. This grants no
 * Overlay/Pick/input-control ownership, state/operation access or refresh authority.
 * DOM roots may only be used synchronously inside the callback (bounds, closest,
 * explicit reveal); callers must not retain them. A callback effect is not rolled
 * back if the result reports stale/released/disposed after the callback.
 */
export interface ClientLocalComponentsLease {
  readonly document: Document;
  getSnapshot(): ClientLocalComponentsSnapshot;
  /** No initial callback. Re-read after subscribing; terminal revocation notifies once. */
  subscribe(listener: () => void): () => void;
  resolveComponentFromElement: ReactAssociationPort["resolveComponentFromElement"];
  withComponentDomRoots: ReactAssociationPort["withComponentDomRoots"];
  /** Idempotent; revokes only this borrower, never releases the producer/provider. */
  dispose(): void;
}
