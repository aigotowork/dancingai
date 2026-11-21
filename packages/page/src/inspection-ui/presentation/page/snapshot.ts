import type {
  PageInspectionController,
  PageInspectionSnapshot,
} from "../../control/index.js";
import { useSyncExternalStore } from "react";
export interface PageControlSnapshotAdapter {
  getSnapshot(): PageInspectionSnapshot;
  subscribe(listener: () => void): () => void;
  dispose(): void;
}

/** Caches the controller's allocating compatibility snapshot between publications. */
export function createPageControlSnapshotAdapter(
  controller: PageInspectionController,
): PageControlSnapshotAdapter {
  let snapshot = controller.getSnapshot();
  let disposed = false;
  const listeners = new Set<() => void>();
  const unsubscribe = controller.subscribe(() => {
    if (disposed) return;
    snapshot = controller.getSnapshot();
    for (const listener of [...listeners]) listener();
  });

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      if (disposed) return () => undefined;
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe();
      listeners.clear();
    },
  };
}

export function usePageControlSnapshot(
  adapter: PageControlSnapshotAdapter,
): PageInspectionSnapshot {
  return useSyncExternalStore(adapter.subscribe, adapter.getSnapshot, adapter.getSnapshot);
}
