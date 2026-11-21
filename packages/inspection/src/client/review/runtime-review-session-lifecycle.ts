export interface ClientRuntimeReviewSessionSnapshot {
  readonly epoch: number;
  readonly sessionId?: string;
  readonly disposed: boolean;
}

export interface ClientRuntimeReviewSessionLifecycle {
  getSnapshot(): ClientRuntimeReviewSessionSnapshot;
  subscribe(listener: (snapshot: ClientRuntimeReviewSessionSnapshot) => void): () => void;
  replace(sessionId: string | undefined): ClientRuntimeReviewSessionSnapshot;
  dispose(): void;
}

/** One installation-scoped authority for the current runtime session and its epoch. */
export function createClientRuntimeReviewSessionLifecycle(): ClientRuntimeReviewSessionLifecycle {
  const listeners = new Set<(snapshot: ClientRuntimeReviewSessionSnapshot) => void>();
  let epoch = 0;
  let sessionId: string | undefined;
  let disposed = false;

  return { getSnapshot, subscribe, replace, dispose };

  function getSnapshot(): ClientRuntimeReviewSessionSnapshot {
    return Object.freeze({ epoch, ...(sessionId === undefined ? {} : { sessionId }), disposed });
  }

  function subscribe(listener: (snapshot: ClientRuntimeReviewSessionSnapshot) => void): () => void {
    if (disposed) return () => undefined;
    listeners.add(listener);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      listeners.delete(listener);
    };
  }

  function replace(nextSessionId: string | undefined): ClientRuntimeReviewSessionSnapshot {
    if (disposed) return getSnapshot();
    const normalized = normalizeSessionId(nextSessionId);
    if (normalized === sessionId) return getSnapshot();
    sessionId = normalized;
    epoch = nextEpoch(epoch);
    return publish();
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    sessionId = undefined;
    epoch = nextEpoch(epoch);
    publish();
    listeners.clear();
  }

  function publish(): ClientRuntimeReviewSessionSnapshot {
    const snapshot = getSnapshot();
    for (const listener of [...listeners]) listener(snapshot);
    return snapshot;
  }
}

function normalizeSessionId(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const normalized = value.trim();
  return normalized.length === 0 ? undefined : normalized;
}

function nextEpoch(epoch: number): number {
  return epoch >= Number.MAX_SAFE_INTEGER ? 1 : epoch + 1;
}
