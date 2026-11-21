import type { LayoutRelation, VisualBox, VisualContext } from "@dancingai/inspection-contracts/values";
import { VISUAL_LIMITS, type VisualRelationOptions } from "../contracts.js";

export interface LayoutRelationAnalysisResult {
  readonly relations: readonly LayoutRelation[];
  readonly limitations: readonly string[];
}

/**
 * Computes deterministic relations from copied boxes. It deliberately does not
 * resolve a target or read a browser API; callers must provide one capture's
 * neutral evidence.
 */
export class EvidenceLayoutRelationAnalyzer {
  analyzeEvidence(
    context: VisualContext,
    options: VisualRelationOptions = {},
  ): LayoutRelationAnalysisResult {
    const boxes = selectRelationBoxes(context);
    const maximum = normalizeLimit(options.maxRelations, VISUAL_LIMITS.maxRelations);
    if (maximum === 0) return { relations: [], limitations: ["relation-limit-zero"] };
    if (boxes.length === 0) {
      return {
        relations: [],
        limitations: ["relations-require-child-or-dom-box-evidence"],
      };
    }

    const relations: LayoutRelation[] = [];
    const component = context.componentBox;
    if (component !== undefined) {
      for (const box of boxes) {
        if (contains(component, box) && box.id !== component.id) {
          relations.push({ from: component.id, to: box.id, type: "contains" });
        }
      }
    }

    for (let leftIndex = 0; leftIndex < boxes.length; leftIndex += 1) {
      const left = boxes[leftIndex];
      if (left === undefined) continue;
      for (let rightIndex = leftIndex + 1; rightIndex < boxes.length; rightIndex += 1) {
        const right = boxes[rightIndex];
        if (right === undefined) continue;
        relations.push(...pairRelations(left, right));
      }
    }

    relations.sort(compareRelations);
    return {
      relations: relations.slice(0, maximum),
      limitations:
        relations.length > maximum ? [`relations-truncated:${relations.length - maximum}`] : [],
    };
  }

  async analyze(
    context: VisualContext,
    options: VisualRelationOptions = {},
  ): Promise<readonly LayoutRelation[]> {
    return (await this.analyzeEvidence(context, options)).relations;
  }
}

export const BrowserLayoutRelationAnalyzer = EvidenceLayoutRelationAnalyzer;

function selectRelationBoxes(context: VisualContext): VisualBox[] {
  const source =
    context.childBoxes !== undefined && context.childBoxes.length > 0
      ? context.childBoxes
      : (context.domBoxes ?? []);
  return source
    .filter((box) => isFiniteBox(box))
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id));
}

function pairRelations(from: VisualBox, to: VisualBox): LayoutRelation[] {
  if (contains(from, to)) return [{ from: from.id, to: to.id, type: "contains" }];
  if (contains(to, from)) return [{ from: to.id, to: from.id, type: "contains" }];

  const relations: LayoutRelation[] = [];
  const intersection = intersectionArea(from, to);
  if (intersection > 0) {
    relations.push({ from: from.id, to: to.id, type: "overlaps", delta: intersection });
  }

  const horizontalOverlap = overlapLength(from.x, from.x + from.width, to.x, to.x + to.width);
  const verticalOverlap = overlapLength(from.y, from.y + from.height, to.y, to.y + to.height);
  if (horizontalOverlap > 0) {
    if (from.y + from.height <= to.y) {
      relations.push({
        from: from.id,
        to: to.id,
        type: "above",
        distance: Math.max(0, to.y - (from.y + from.height)),
      });
      relations.push({
        from: to.id,
        to: from.id,
        type: "below",
        distance: Math.max(0, to.y - (from.y + from.height)),
      });
    } else if (to.y + to.height <= from.y) {
      relations.push({
        from: to.id,
        to: from.id,
        type: "above",
        distance: Math.max(0, from.y - (to.y + to.height)),
      });
      relations.push({
        from: from.id,
        to: to.id,
        type: "below",
        distance: Math.max(0, from.y - (to.y + to.height)),
      });
    }
  }
  if (verticalOverlap > 0) {
    if (from.x + from.width <= to.x) {
      relations.push({
        from: from.id,
        to: to.id,
        type: "left",
        distance: Math.max(0, to.x - (from.x + from.width)),
      });
      relations.push({
        from: to.id,
        to: from.id,
        type: "right",
        distance: Math.max(0, to.x - (from.x + from.width)),
      });
    } else if (to.x + to.width <= from.x) {
      relations.push({
        from: to.id,
        to: from.id,
        type: "left",
        distance: Math.max(0, from.x - (to.x + to.width)),
      });
      relations.push({
        from: from.id,
        to: to.id,
        type: "right",
        distance: Math.max(0, from.x - (to.x + to.width)),
      });
    }
  }

  const alignmentDelta = alignedDelta(from, to);
  if (alignmentDelta !== undefined) {
    relations.push({ from: from.id, to: to.id, type: "aligned", delta: alignmentDelta });
  }
  return relations;
}

function alignedDelta(a: VisualBox, b: VisualBox): number | undefined {
  const deltas = [
    Math.abs(a.x - b.x),
    Math.abs(a.x + a.width - (b.x + b.width)),
    Math.abs(a.x + a.width / 2 - (b.x + b.width / 2)),
    Math.abs(a.y - b.y),
    Math.abs(a.y + a.height - (b.y + b.height)),
    Math.abs(a.y + a.height / 2 - (b.y + b.height / 2)),
  ];
  const delta = Math.min(...deltas);
  return delta <= 1 ? delta : undefined;
}

function contains(parent: VisualBox, child: VisualBox): boolean {
  return (
    child.x >= parent.x &&
    child.y >= parent.y &&
    child.x + child.width <= parent.x + parent.width &&
    child.y + child.height <= parent.y + parent.height
  );
}

function intersectionArea(a: VisualBox, b: VisualBox): number {
  return (
    overlapLength(a.x, a.x + a.width, b.x, b.x + b.width) *
    overlapLength(a.y, a.y + a.height, b.y, b.y + b.height)
  );
}

function overlapLength(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}

function isFiniteBox(box: VisualBox): boolean {
  return (
    Number.isFinite(box.x) &&
    Number.isFinite(box.y) &&
    Number.isFinite(box.width) &&
    Number.isFinite(box.height) &&
    box.width >= 0 &&
    box.height >= 0
  );
}

function compareRelations(a: LayoutRelation, b: LayoutRelation): number {
  return (
    a.from.localeCompare(b.from) ||
    a.to.localeCompare(b.to) ||
    a.type.localeCompare(b.type) ||
    (a.distance ?? 0) - (b.distance ?? 0) ||
    (a.delta ?? 0) - (b.delta ?? 0)
  );
}

function normalizeLimit(value: number | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(Math.floor(value), fallback));
}
