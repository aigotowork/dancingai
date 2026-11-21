import type { SerializedValue } from "@dancingai/inspection-contracts/values";
import type { VisualSnapshot } from "../contracts.js";

/** Storage boundary for caller-created visual snapshots. */
export interface VisualSnapshotStore {
  get(id: string): VisualSnapshot | undefined;
  set(snapshot: VisualSnapshot): void;
  delete(id: string): boolean;
  clear(): void;
}

export type VisualSnapshotStorePort = VisualSnapshotStore;

/**
 * Caller-owned in-memory storage. Values are cloned on write/read so a later
 * mutation cannot silently change comparison evidence.
 */
export class InMemoryVisualSnapshotStore implements VisualSnapshotStore {
  readonly #snapshots = new Map<string, VisualSnapshot>();

  get(id: string): VisualSnapshot | undefined {
    const snapshot = this.#snapshots.get(id);
    return snapshot === undefined ? undefined : cloneSnapshot(snapshot);
  }

  set(snapshot: VisualSnapshot): void {
    validateSnapshotId(snapshot.id);
    this.#snapshots.set(snapshot.id, cloneSnapshot(snapshot));
  }

  delete(id: string): boolean {
    return this.#snapshots.delete(id);
  }

  clear(): void {
    this.#snapshots.clear();
  }
}

export function createVisualSnapshot(
  id: string,
  context: VisualSnapshot["context"],
  capturedAt = context.capturedAt,
): VisualSnapshot {
  validateSnapshotId(id);
  return {
    id,
    target: cloneTarget(context.target),
    context: cloneContext(context),
    capturedAt,
    ...(isContextTruncated(context) ? { truncated: true } : {}),
  };
}

function cloneSnapshot(snapshot: VisualSnapshot): VisualSnapshot {
  return {
    ...snapshot,
    target: cloneTarget(snapshot.target),
    context: cloneContext(snapshot.context),
    ...(snapshot.limitations === undefined ? {} : { limitations: [...snapshot.limitations] }),
  };
}

function cloneContext(context: VisualSnapshot["context"]): VisualSnapshot["context"] {
  return {
    ...context,
    target: cloneTarget(context.target),
    viewport: { ...context.viewport },
    ...(context.componentBox === undefined ? {} : { componentBox: { ...context.componentBox } }),
    ...(context.childBoxes === undefined
      ? {}
      : { childBoxes: context.childBoxes.map((box) => ({ ...box })) }),
    ...(context.domBoxes === undefined
      ? {}
      : { domBoxes: context.domBoxes.map((box) => ({ ...box })) }),
    ...(context.computedStyle === undefined ? {} : { computedStyle: { ...context.computedStyle } }),
    ...(context.styleSources === undefined
      ? {}
      : {
          styleSources: context.styleSources.map((source) => ({
            ...source,
            ...(source.declarations === undefined
              ? {}
              : { declarations: { ...source.declarations } }),
          })),
        }),
    ...(context.relations === undefined
      ? {}
      : { relations: context.relations.map((relation) => ({ ...relation })) }),
    ...(context.anomalies === undefined
      ? {}
      : {
          anomalies: context.anomalies.map((anomaly) => ({
            ...anomaly,
            elementIds: [...anomaly.elementIds],
            ...(anomaly.evidence === undefined
              ? {}
              : { evidence: cloneSerializedValue(anomaly.evidence) }),
            ...("limitations" in anomaly && Array.isArray(anomaly.limitations)
              ? { limitations: [...anomaly.limitations] }
              : {}),
          })),
        }),
    ...(context.screenshot === undefined ? {} : { screenshot: context.screenshot }),
  };
}

function cloneTarget(target: VisualSnapshot["target"]): VisualSnapshot["target"] {
  return target.type === "region" ? { type: "region", rect: { ...target.rect } } : { ...target };
}

function cloneSerializedValue(value: SerializedValue): SerializedValue {
  if (Array.isArray(value)) return value.map(cloneSerializedValue);
  if (typeof value === "object" && value !== null) {
    const output: Record<string, SerializedValue> = {};
    for (const [key, child] of Object.entries(value)) output[key] = cloneSerializedValue(child);
    return output;
  }
  return value;
}

function validateSnapshotId(id: string): void {
  if (
    typeof id !== "string" ||
    id.length === 0 ||
    id.length > 256 ||
    id.trim() !== id ||
    id.includes("\0")
  ) {
    throw new TypeError("Visual snapshot IDs must be bounded canonical text");
  }
}

function isContextTruncated(context: VisualSnapshot["context"]): boolean {
  return "truncated" in context && context.truncated === true;
}
