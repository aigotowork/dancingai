import type { HistoryAdmission, HistoryReadPort } from "./contracts.js";
import { createIssueHistoryFeature } from "./feature.js";
import { createInitialIssueHistory } from "./state.js";
/** One admitted lifetime. Host disposes on replacement; the reader owns no borrowed connection/provider. */
export function createIssueHistoryReader<A extends HistoryAdmission>(options: {
  authorization: A;
  reads: HistoryReadPort<A>;
}) {
  const authorization = Object.freeze({ ...options.authorization }) as A;
  let disposed = false,
    state = createInitialIssueHistory<A>();
  const listeners = new Set<() => void>();
  const assertActive = () => {
    if (disposed) throw new Error("History reader is disposed");
  };
  const commands = createIssueHistoryFeature({
    reads: options.reads,
    getHistory: () => state,
    setHistory(next) {
      if (!disposed) {
        state = next;
        for (const listener of listeners) listener();
      }
    },
    getAuthorization: () => (disposed ? null : authorization),
    isDisposed: () => disposed,
    assertActive,
  });
  return {
    getState: () => state,
    commands,
    authorization,
    subscribe(listener: () => void) {
      assertActive();
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      state = createInitialIssueHistory<A>("disconnected");
      for (const listener of listeners) listener();
      listeners.clear();
    },
  };
}
