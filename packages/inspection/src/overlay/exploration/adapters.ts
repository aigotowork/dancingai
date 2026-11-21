import type { InspectionStructure } from "@dancingai/inspection-contracts/context";
import { createExplorationSurface } from "./browser.js";
import type {
  ComponentExplorationInventory,
  ComponentGeometryObservation,
  ComponentHoverSummary,
} from "./contracts.js";
import { projectExplorationComponents } from "./hierarchy.js";
import { observationInventory } from "./observation.js";

interface ExplorationOptions {
  document: Document;
  /** Borrow an Inspection panel container; the explorer removes only its own section. */
  container?: HTMLElement;
  /** Optional host-owned compact toolbar slot; selection/navigation state stays mounted. */
  compactContainer?: HTMLElement;
  /** Toolbar corner; defaults to right for component and left for neutral structure. */
  placement?: "left" | "right";
  /** Host-owned viewport paint stacking level; place below the tool panels. */
  overlayZIndex?: number;
  isToolUiTarget?: (target: EventTarget | null) => boolean;
  /** Exact provider association for body hover; merged overview rectangles are not hit targets. */
  resolveNodeAtPoint?(point: { x: number; y: number }): Promise<string | undefined>;
  initialTechnical?: boolean;
  initialFocusId?: string;
  /** Host-confirmed selection, independent from the browsing root. */
  selectedId?: string;
  /** The host paints current selected roots. Fresh exploration starts with overview
   * strokes off; the structure control enables them explicitly. Observation remains
   * a separate opt-in presentation and does not inherit current authority. */
  selectedHighlight?: "host" | "surface";
  onSelect?(nodeId: string): void;
  /** Host owns scrolling/highlight through its admitted provider. */
  onLocate?(nodeId: string): void;
  onFocus?(nodeId: string | undefined): void;
  onReference?(nodeId: string): void;
  cancel(): void;
}

/** Opt-in candidate positions. The host validates its own envelope and owns fresh interactions. */
export function createBrowserComponentObservationExploration<
  T extends ComponentGeometryObservation,
>(
  options: ExplorationOptions & {
    readObservation(technical: boolean): Promise<T>;
    /** Accepted after the surface commit; errors and lifecycle withdrawal emit undefined. */
    onObservationChange?(value: T | undefined): void;
    readSummary(componentId: string): Promise<ComponentHoverSummary>;
    browse?(): void;
  },
) {
  const surface = createExplorationSurface({
    ...options,
    observationMode: true,
    onObservationChange(value) {
      options.onObservationChange?.(value as T | undefined);
    },
    async readInventory(technical) {
      return observationInventory(await options.readObservation(technical));
    },
    async readSummary(id) {
      const summary = await options.readSummary(id);
      return { nodeId: summary.componentId, state: summary.state, events: summary.events };
    },
  });
  return {
    ...surface,
    /** Only the currently accepted inventory; disable, replacement or disposal withdraws it. */
    getObservation(): T | undefined {
      return surface.getObservation() as T | undefined;
    },
  };
}

/** Existing Runtime facade; source-boundary policy stays outside the neutral surface. */
export function createBrowserComponentExploration(
  options: ExplorationOptions & {
    readInventory(technical: boolean): Promise<ComponentExplorationInventory>;
    readSummary(componentId: string): Promise<ComponentHoverSummary>;
    browse?(): void;
  },
) {
  return createExplorationSurface({
    ...options,
    async readInventory(technical) {
      const inventory = await options.readInventory(technical);
      const semantic = new Set(
        projectExplorationComponents(inventory.components).map((node) => node.id),
      );
      return {
        basis: "runtime",
        gaps: [],
        truncated: inventory.truncated,
        nodes: inventory.components.map((node) => ({
          id: node.id,
          ...(node.parentId ? { parentId: node.parentId } : {}),
          label: node.displayName,
          ...(node.source ? { source: node.source } : {}),
          semantic: semantic.has(node.id),
        })),
        boxes: inventory.boxes.map((item) => ({ nodeId: item.componentId, box: item.box })),
      };
    },
    async readSummary(id) {
      const summary = await options.readSummary(id);
      return { nodeId: summary.componentId, state: summary.state, events: summary.events };
    },
  });
}

/** Consume Inspection's neutral structure. The provider owns semantic classification. */
export function createBrowserStructureExploration(
  options: ExplorationOptions & {
    /** Supply a complete bounded hierarchy using provider-supported depth; surface depth is independent. */
    readStructure(technical: boolean): Promise<InspectionStructure>;
  },
) {
  return createExplorationSurface({
    ...options,
    terminology: "node",
    async readInventory(technical) {
      const structure = await options.readStructure(technical);
      if (structure.nodes.some((node) => node.provenance !== structure.basis))
        throw new Error("Structure provenance mismatch.");
      return {
        basis: structure.basis,
        gaps: structure.gaps,
        truncated: structure.truncated,
        nodes: structure.nodes.map((node) => ({
          id: node.id,
          ...(node.parentId ? { parentId: node.parentId } : {}),
          label: node.label,
          ...(structure.basis === "dom-derived"
            ? {
                shortLabel: node.tag
                  ? `<${node.tag}>`
                  : (/^<[^>]+>/.exec(node.label)?.[0] ?? "HTML"),
              }
            : {}),
          ...(node.source ? { source: node.source } : {}),
          semantic: true,
        })),
        boxes: structure.nodes.flatMap((node) =>
          node.box ? [{ nodeId: node.id, box: node.box }] : [],
        ),
      };
    },
  });
}
