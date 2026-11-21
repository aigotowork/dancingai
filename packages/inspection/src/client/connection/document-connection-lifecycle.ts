import type { DebugToolsInstance } from "../client-install-options.js";

/** Internal connection ownership shared by legacy and authenticated composition. */
export interface ClientConnectionOwner extends DebugToolsInstance {
  suspendConnection(): void;
}

export interface ClientDocumentConnectionLifecycle {
  readonly ready: DebugToolsInstance["ready"];
  reconnect(): DebugToolsInstance["ready"];
  dispose(): void;
}

/** Owns persisted document suspension/restoration; the connection owner retains replacement policy. */
export function createClientDocumentConnectionLifecycle(
  owner: ClientConnectionOwner,
  window: Window | undefined = globalThis.window,
): ClientDocumentConnectionLifecycle {
  let suspended = false;
  let disposed = false;
  let restorationFailure: DebugToolsInstance["ready"] | undefined;
  const canObserve =
    typeof window?.addEventListener === "function" &&
    typeof window?.removeEventListener === "function";
  if (canObserve) {
    try {
      window.addEventListener("pagehide", pagehide);
      window.addEventListener("pageshow", pageshow);
    } catch (error) {
      dispose();
      throw error;
    }
  }
  return {
    get ready() {
      return restorationFailure ?? owner.ready;
    },
    reconnect,
    dispose,
  };

  function reconnect(): DebugToolsInstance["ready"] {
    if (disposed) throw new Error("Cannot reconnect disposed debug tools");
    if (suspended) {
      const ready = Promise.reject(new Error("Cannot reconnect suspended debug tools"));
      void ready.catch(() => undefined);
      return ready;
    }
    restorationFailure = undefined;
    return owner.reconnect();
  }

  function pagehide(event: PageTransitionEvent): void {
    if (disposed || suspended || !event.persisted) return;
    suspended = true;
    try {
      owner.suspendConnection();
    } catch {
      // Owner cleanup attempts every release; restore uses its normal replacement boundary.
    }
  }

  function pageshow(event: PageTransitionEvent): void {
    if (disposed || !suspended || !event.persisted) return;
    suspended = false;
    restorationFailure = undefined;
    try {
      // One attempt per persisted cycle. The owner's current ready preserves rejection.
      void owner.reconnect().catch(() => undefined);
    } catch (error) {
      // Expose synchronous construction/cleanup failure through the public current ready too.
      restorationFailure = Promise.reject(error);
      void restorationFailure.catch(() => undefined);
    }
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    if (!canObserve) return;
    try {
      window.removeEventListener("pagehide", pagehide);
    } finally {
      window.removeEventListener("pageshow", pageshow);
    }
  }
}
