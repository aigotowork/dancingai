import type { SetInteractionControlParams, SetInteractionControlResult } from "@dancingai/inspection-contracts/protocol";
import { createId } from "@dancingai/inspection-contracts/values";
import type { ClientRuntimeReviewSessionLifecycle } from "../review/runtime-review-session-lifecycle.js";

export interface ClientInteractionControlLifecycle {
  apply(params: SetInteractionControlParams): SetInteractionControlResult;
  isCurrentLease(leaseId: string | undefined): boolean;
  releaseCurrent(): void;
  dispose(): void;
}

interface ActiveLease {
  readonly leaseId: string;
  readonly clientMutationId: string;
  readonly sessionEpoch: number;
  readonly ttlMs?: number;
  readonly expiresAt?: number;
}

/** Owns one opaque interaction lease for the current runtime session epoch. */
export function createClientInteractionControlLifecycle(
  sessions: ClientRuntimeReviewSessionLifecycle,
  onExpired?: () => unknown,
): ClientInteractionControlLifecycle {
  let active: ActiveLease | undefined;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const finiteMutations = new Set<string>();
  const unsubscribe = sessions.subscribe((snapshot) => {
    if (active !== undefined && active.sessionEpoch !== snapshot.epoch) releaseCurrent();
    finiteMutations.clear();
  });

  return { apply, isCurrentLease, releaseCurrent, dispose };

  function apply(params: SetInteractionControlParams): SetInteractionControlResult {
    if (disposed) {
      return params.action === "release"
        ? { status: "lease-lost", leaseId: params.leaseId }
        : { status: "controlled-elsewhere" };
    }
    const session = sessions.getSnapshot();
    if (session.sessionId === undefined || session.disposed) {
      return params.action === "release"
        ? { status: "lease-lost", leaseId: params.leaseId }
        : { status: "controlled-elsewhere" };
    }
    if (active !== undefined && active.sessionEpoch !== session.epoch) releaseCurrent();
    expire();
    if (params.action === "acquire") {
      if (active !== undefined) {
        return active.clientMutationId === params.clientMutationId && active.ttlMs === params.ttlMs
          ? { status: "acquired", leaseId: active.leaseId }
          : { status: "controlled-elsewhere" };
      }
      if (
        finiteMutations.has(params.clientMutationId) ||
        (params.ttlMs !== undefined && finiteMutations.size >= 256)
      )
        return { status: "controlled-elsewhere" };
      active = {
        leaseId: createId("interaction-lease"),
        clientMutationId: params.clientMutationId,
        sessionEpoch: session.epoch,
        ...(params.ttlMs === undefined
          ? {}
          : { ttlMs: params.ttlMs, expiresAt: Date.now() + params.ttlMs }),
      };
      if (params.ttlMs !== undefined) {
        finiteMutations.add(params.clientMutationId);
        const original = active;
        timer = setTimeout(() => expireLease(original), params.ttlMs);
      }
      return { status: "acquired", leaseId: active.leaseId };
    }
    if (active === undefined || active.leaseId !== params.leaseId) {
      return { status: "lease-lost", leaseId: params.leaseId };
    }
    const leaseId = active.leaseId;
    releaseCurrent();
    return { status: "released", leaseId };
  }

  function isCurrentLease(leaseId: string | undefined): boolean {
    expire();
    if (leaseId === undefined || disposed || active === undefined) return false;
    const session = sessions.getSnapshot();
    return (
      session.sessionId !== undefined &&
      !session.disposed &&
      active.sessionEpoch === session.epoch &&
      active.leaseId === leaseId
    );
  }

  function expire(): void {
    if (active?.expiresAt !== undefined && Date.now() >= active.expiresAt) expireLease(active);
  }
  function expireLease(original: ActiveLease): void {
    if (active !== original) return;
    releaseCurrent();
    try {
      onExpired?.();
    } catch {
      /* Lease authority is already withdrawn. */
    }
  }
  function releaseCurrent(): void {
    clearTimeout(timer);
    timer = undefined;
    active = undefined;
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    releaseCurrent();
    finiteMutations.clear();
    unsubscribe();
  }
}
