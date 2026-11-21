/** @aiPurpose Own persisted page-tool opt-in and the current UI mount/interaction lifetime. */
import type { SetInteractionControlResult } from "@dancingai/inspection-contracts/protocol";
import type {
  ClientRuntimeReviewSessionLifecycle,
  ClientRuntimeReviewSessionSnapshot,
} from "../review/runtime-review-session-lifecycle.js";
import type { ClientInteractionControlLifecycle } from "./interaction-control-lifecycle.js";

export type ClientPageHostStatus = "waiting" | "ready" | "disposed";

export interface ClientPageHostSnapshot {
  readonly status: ClientPageHostStatus;
  readonly sessionEpoch: number;
  readonly sessionId?: string;
}

/** One same-Document, current-session presentation intent. Dispose is terminal. */
export interface ClientPageComponentPresentation {
  highlightComponent(componentId: string): Promise<void>;
  dispose(): void;
}

export interface ClientPageHostBridge {
  getSnapshot(): ClientPageHostSnapshot;
  subscribe(listener: (snapshot: ClientPageHostSnapshot) => void): () => void;
  acquireInteractionControl(clientMutationId: string): SetInteractionControlResult;
  releaseInteractionControl(leaseId: string): SetInteractionControlResult;
  /** Older hosts may omit this; absence never grants permission to clear shared highlights. */
  acquireComponentPresentation?(): ClientPageComponentPresentation | undefined;
}

/**
 * @aiPurpose Describe an owned page UI mount and its optional browser interaction boundary.
 * @aiUsage Return the tool-only host element so active Overlay selection leaves its controls usable.
 */
export interface ClientPageHostMount {
  readonly element?: HTMLElement;
  dispose(): void;
}

export interface OpenClientReviewPageHostOptions {
  /** Actual location.search; omitted uses the browser location and origin-local preference. */
  readonly search?: string;
  readonly mount: (bridge: ClientPageHostBridge) => ClientPageHostMount | undefined;
}

export interface ClientPageHostLease {
  close(): void;
  dispose(): void;
}

/**
 * @aiPurpose Own the current page mount and its tool interaction boundary.
 * @aiUsage Client composition injects ownsEventTarget into Overlay; it never grants component identity.
 */
export interface ClientPageHostLifecycle {
  openReviewHost(options: OpenClientReviewPageHostOptions): ClientPageHostLease | undefined;
  ownsEventTarget(target: EventTarget | null): boolean;
  dispose(): unknown;
}

export interface ClientPageHostLifecycleOptions {
  readonly onInteractionReleased?: () => unknown;
  readonly document?: Document;
  readonly acquireComponentPresentation?: (
    sessionId: string,
  ) => ClientPageComponentPresentation | undefined;
}

/**
 * @aiPurpose Apply explicit page-tool opt-in/out and read the origin-local preference.
 * @aiUsage Pass location.search unchanged; omit arguments for browser defaults, or pass null storage to disable persistence.
 * @aiBehavior dancingai=true/false writes dancingai.pageTools.enabled; false wins duplicates. Denied storage falls back to the explicit query, otherwise false. This grants no connection authority and does not close existing mounts.
 */
export function isClientReviewPageHostActivation(
  search?: string,
  storage?: Pick<Storage, "getItem" | "setItem"> | null,
): boolean {
  if (search === undefined) search = typeof window === "undefined" ? "" : window.location.search;
  const values = new URLSearchParams(
    search.startsWith("?") && !search.includes("#") ? search : "",
  ).getAll("dancingai");
  const explicit = values.includes("false") ? false : values.includes("true") ? true : undefined;
  try {
    const preference =
      storage === undefined
        ? typeof window === "undefined"
          ? undefined
          : window.localStorage
        : storage;
    if (explicit !== undefined) {
      preference?.setItem("dancingai.pageTools.enabled", String(explicit));
      return explicit;
    }
    return preference?.getItem("dancingai.pageTools.enabled") === "true";
  } catch {
    // Browser privacy policy, opaque origins and quota failure must not break the business page.
    return explicit ?? false;
  }
}

/** UI-neutral owner for the optional persisted page-host lifecycle. */
export function createClientPageHostLifecycle(
  sessions: ClientRuntimeReviewSessionLifecycle,
  interactions: ClientInteractionControlLifecycle,
  lifecycleOptions: ClientPageHostLifecycleOptions = {},
): ClientPageHostLifecycle {
  let activeListeners: Set<(snapshot: ClientPageHostSnapshot) => void> | undefined;
  let disposed = false;
  let activeHost: ClientPageHostLease | undefined;
  let mount: ClientPageHostMount | undefined;
  let ownedLeaseId: string | undefined;
  let activePresentations: Set<ClientPageComponentPresentation> | undefined;
  let snapshot = projectSession(sessions.getSnapshot());
  let pendingMount: { cancel(): void } | undefined;
  const unsubscribeSession = sessions.subscribe(() => {
    revokePresentations(activePresentations);
    if (ownedLeaseId !== undefined) {
      interactions.apply({ action: "release", leaseId: ownedLeaseId });
      ownedLeaseId = undefined;
    }
    snapshot = projectSession(sessions.getSnapshot());
    publish();
  });

  return { openReviewHost, ownsEventTarget, dispose };

  function ownsEventTarget(target: EventTarget | null): boolean {
    const element = mount?.element;
    if (disposed || element === undefined || !element.isConnected) return false;
    if (target === element) return true;
    const Node = element.ownerDocument.defaultView?.Node;
    return Node !== undefined && target instanceof Node && element.contains(target);
  }

  function openReviewHost(
    options: OpenClientReviewPageHostOptions,
  ): ClientPageHostLease | undefined {
    if (disposed) throw new Error("Cannot open a disposed Client page host");
    if (!isClientReviewPageHostActivation(options.search)) {
      return undefined;
    }
    if (typeof options.mount !== "function")
      throw new TypeError("Page host mount must be callable");
    if (activeHost !== undefined) return activeHost;
    let active = true;
    const hostListeners = new Set<(snapshot: ClientPageHostSnapshot) => void>();
    const presentations = new Set<ClientPageComponentPresentation>();
    activePresentations = presentations;
    activeListeners = hostListeners;
    const bridge = createBridge(() => active, hostListeners);
    const lease: ClientPageHostLease = { close, dispose: close };
    activeHost = lease;
    try {
      const document = lifecycleOptions.document ?? globalThis.document;
      if (document !== undefined && document.body === null) {
        const listener = () => {
          pendingMount = undefined;
          if (!active || disposed) return;
          const mounted = options.mount(bridge);
          if (mounted !== undefined && typeof mounted.dispose !== "function") {
            close();
            throw new TypeError("Page host mount must return a disposable lease");
          }
          mount = mounted ?? undefined;
        };
        document.addEventListener("DOMContentLoaded", listener, { once: true });
        pendingMount = {
          cancel() {
            document.removeEventListener("DOMContentLoaded", listener);
          },
        };
      } else {
        const mounted = options.mount(bridge);
        if (mounted !== undefined && typeof mounted.dispose !== "function") {
          throw new TypeError("Page host mount must return a disposable lease");
        }
        mount = mounted ?? undefined;
      }
      return lease;
    } catch (error) {
      try {
        close();
      } catch {
        // Preserve the mount contract failure after rolling back owned state.
      }
      throw error;
    }

    function close(): void {
      if (!active) return;
      active = false;
      pendingMount?.cancel();
      pendingMount = undefined;
      let firstError = revokePresentations(presentations);
      if (activePresentations === presentations) activePresentations = undefined;
      if (ownedLeaseId !== undefined) {
        try {
          interactions.apply({ action: "release", leaseId: ownedLeaseId });
        } catch (error) {
          firstError ??= error;
        }
        ownedLeaseId = undefined;
        try {
          const resetError = lifecycleOptions.onInteractionReleased?.();
          firstError ??= resetError;
        } catch (error) {
          firstError ??= error;
        }
      }
      const currentMount = mount;
      mount = undefined;
      activeHost = undefined;
      hostListeners.clear();
      if (activeListeners === hostListeners) activeListeners = undefined;
      try {
        currentMount?.dispose();
      } catch (error) {
        firstError ??= error;
      }
      if (firstError !== undefined) throw firstError;
    }

    function createBridge(
      isActive: () => boolean,
      listeners: Set<(snapshot: ClientPageHostSnapshot) => void>,
    ): ClientPageHostBridge {
      return {
        ...(lifecycleOptions.acquireComponentPresentation === undefined
          ? {}
          : {
              acquireComponentPresentation,
            }),
        getSnapshot() {
          return isActive()
            ? snapshot
            : { status: "disposed", sessionEpoch: snapshot.sessionEpoch };
        },
        subscribe(listener) {
          if (disposed || !isActive()) return () => undefined;
          listeners.add(listener);
          let subscribed = true;
          return () => {
            if (!subscribed) return;
            subscribed = false;
            listeners.delete(listener);
          };
        },
        acquireInteractionControl(clientMutationId) {
          if (disposed || !isActive() || snapshot.status !== "ready") {
            return { status: "controlled-elsewhere" };
          }
          const result = interactions.apply({ action: "acquire", clientMutationId });
          if (result.status === "acquired") ownedLeaseId = result.leaseId;
          return result;
        },
        releaseInteractionControl(leaseId) {
          if (disposed || !isActive() || ownedLeaseId !== leaseId) {
            return { status: "lease-lost", leaseId };
          }
          const result = interactions.apply({ action: "release", leaseId });
          ownedLeaseId = undefined;
          const resetError = lifecycleOptions.onInteractionReleased?.();
          if (resetError !== undefined) throw resetError;
          return result;
        },
      };

      function acquireComponentPresentation(): ClientPageComponentPresentation | undefined {
        if (disposed || !isActive() || snapshot.status !== "ready") return undefined;
        const session = snapshot;
        const current = () => {
          const original = sessions.getSnapshot();
          return (
            !disposed &&
            isActive() &&
            snapshot.status === "ready" &&
            snapshot.sessionEpoch === session.sessionEpoch &&
            snapshot.sessionId === session.sessionId &&
            !original.disposed &&
            original.epoch === session.sessionEpoch &&
            original.sessionId === session.sessionId
          );
        };
        if (!current() || session.sessionId === undefined) return undefined;
        const borrowed = lifecycleOptions.acquireComponentPresentation?.(session.sessionId);
        if (borrowed === undefined) return undefined;
        if (!current()) {
          borrowed.dispose();
          return undefined;
        }
        let active = true;
        const presentation: ClientPageComponentPresentation = {
          async highlightComponent(componentId) {
            if (!active || !current())
              throw new Error("Page component presentation is unavailable");
            await borrowed.highlightComponent(componentId);
            if (!active || !current()) throw new Error("Page component presentation was withdrawn");
          },
          dispose() {
            if (!active) return;
            active = false;
            presentations.delete(presentation);
            borrowed.dispose();
          },
        };
        presentations.add(presentation);
        return presentation;
      }
    }
  }

  function dispose(): unknown {
    if (disposed) return undefined;
    disposed = true;
    unsubscribeSession();
    let firstError: unknown;
    try {
      activeHost?.close();
    } catch (error) {
      firstError = error;
    }
    activeHost = undefined;
    mount = undefined;
    activeListeners?.clear();
    activeListeners = undefined;
    snapshot = { status: "disposed", sessionEpoch: snapshot.sessionEpoch + 1 };
    return firstError;
  }

  function publish(): void {
    for (const listener of [...(activeListeners ?? [])]) listener(snapshot);
  }

  function revokePresentations(
    presentations: Set<ClientPageComponentPresentation> | undefined,
  ): unknown {
    let firstError: unknown;
    for (const presentation of [...(presentations ?? [])]) {
      try {
        presentation.dispose();
      } catch (error) {
        firstError ??= error;
      }
    }
    return firstError;
  }
}

function projectSession(session: ClientRuntimeReviewSessionSnapshot): ClientPageHostSnapshot {
  if (session.disposed) return { status: "disposed", sessionEpoch: session.epoch };
  return {
    status: session.sessionId === undefined ? "waiting" : "ready",
    sessionEpoch: session.epoch,
    ...(session.sessionId === undefined ? {} : { sessionId: session.sessionId }),
  };
}
