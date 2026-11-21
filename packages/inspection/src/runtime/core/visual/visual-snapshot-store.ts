import type { ComponentVisualContextValue } from "./component-visual-value.js";
import { cloneComponentVisualProviderValue } from "./component-visual-value.js";

export type ComponentVisualSnapshotStoreResult =
  | {
      readonly status: "found";
      readonly snapshotId: string;
      readonly value: ComponentVisualContextValue;
    }
  | { readonly status: "not-found"; readonly snapshotId: string };

/** Bounded immutable FIFO storage for complete visual-context captures only. */
export class VisualSnapshotStore {
  readonly #limit: number;
  readonly #snapshots = new Map<string, ComponentVisualContextValue>();

  constructor(limit: number) {
    this.#limit = limit;
  }

  append(snapshotId: string, value: ComponentVisualContextValue): void {
    if (this.#snapshots.has(snapshotId)) throw new Error("Duplicate visual snapshot id");
    this.#snapshots.set(
      snapshotId,
      cloneComponentVisualProviderValue(value) as ComponentVisualContextValue,
    );
    while (this.#snapshots.size > this.#limit) {
      const oldest = this.#snapshots.keys().next().value;
      if (oldest === undefined) break;
      this.#snapshots.delete(oldest);
    }
  }

  has(snapshotId: string): boolean {
    return this.#snapshots.has(snapshotId);
  }

  get(snapshotId: string): ComponentVisualSnapshotStoreResult {
    const value = this.#snapshots.get(snapshotId);
    return value === undefined
      ? { status: "not-found", snapshotId }
      : {
          status: "found",
          snapshotId,
          value: cloneComponentVisualProviderValue(value) as ComponentVisualContextValue,
        };
  }
}
