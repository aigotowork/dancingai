import type { Rect } from "@dancingai/inspection-contracts/values";

/** @aiPurpose Borrow neutral index facts, never DOM/Fiber identity. @aiUsage Supply the original mounted graph, including ancestors omitted from drawing. */
export interface ExplorationComponent {
  readonly id: string;
  readonly displayName: string;
  readonly parentId?: string;
  readonly childCount: number;
  readonly source?: { readonly file: string; readonly line: number };
  readonly meta?: { readonly role?: string; readonly domain?: string };
}
export interface ComponentExplorationInventory {
  readonly components: readonly ExplorationComponent[];
  readonly boxes: readonly {
    readonly componentId: string;
    readonly box: Readonly<Rect>;
    readonly basis?: "component-dom" | "descendant-dom";
  }[];
  readonly truncated: boolean;
}
export interface ComponentHoverSummary {
  readonly componentId: string;
  readonly state: readonly string[];
  readonly events: readonly string[];
}

/** Internal surface facts; provider identity/provenance is never inferred from labels. */
export interface ExplorationNode {
  readonly id: string;
  readonly parentId?: string;
  readonly label: string;
  /** Supplied identity for page paint; full label stays in local disclosure. */
  readonly shortLabel?: string;
  readonly semantic: boolean;
  readonly source?: { readonly file: string; readonly line: number };
}
export interface ExplorationInventory {
  readonly nodes: readonly ExplorationNode[];
  readonly boxes: readonly { readonly nodeId: string; readonly box: Readonly<Rect> }[];
  readonly truncated: boolean;
  readonly basis: "dom-derived" | "runtime" | "runtime-observation" | "scene-object";
  readonly gaps: readonly string[];
  readonly observation?: ComponentGeometryObservation;
}

/** Minimum supplied facts for presentation, not a wire schema or a currentness assertion.
 * The original object, including every additional interval/outcome/coverage field, is retained.
 */
export interface ComponentGeometryObservation {
  readonly semantics: "association-before-geometry/v1";
  readonly inventory: ComponentExplorationInventory;
  readonly observation: {
    readonly startedAt: number;
    readonly durationMs: number;
    readonly groups: readonly unknown[];
  };
  readonly geometry: {
    readonly outcomes: readonly { readonly componentId: string; readonly status: string }[];
  };
  readonly coverage: {
    readonly unobservedComponents: number;
    readonly incompleteGroups: number;
  };
}
