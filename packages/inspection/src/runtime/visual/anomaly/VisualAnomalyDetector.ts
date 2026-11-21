import type { VisualBox, VisualContext } from "@dancingai/inspection-contracts/values";
import {
  type EvidenceVisualAnomaly,
  VISUAL_LIMITS,
  type VisualAnomalyDetectionResult,
  type VisualAnomalyOptions,
} from "../contracts.js";

const DETECTOR_ORDER = [
  "overflow",
  "clipping",
  "overlap",
  "click-blocked",
  "invisible",
  "zero-size",
] as const;

/** Evidence-only anomaly detector. It never resolves targets or touches browser APIs. */
export class EvidenceVisualAnomalyDetector {
  detectEvidence(
    context: VisualContext,
    options: VisualAnomalyOptions = {},
  ): VisualAnomalyDetectionResult {
    const maximum = normalizeLimit(options.maxAnomalies, VISUAL_LIMITS.maxAnomalies);
    if (maximum === 0) return { anomalies: [], limitations: ["anomaly-limit-zero"] };

    const selected = new Set(options.detectors ?? DETECTOR_ORDER);
    const boxes = selectBoxes(context);
    const anomalies: EvidenceVisualAnomaly[] = [];
    const limitations: string[] = [];
    if (boxes.length === 0) {
      return {
        anomalies: [],
        limitations: ["anomalies-require-child-or-dom-box-evidence"],
      };
    }

    if (selected.has("overflow")) detectOverflow(context, boxes, anomalies);
    if (selected.has("clipping")) detectClipping(context, boxes, anomalies, limitations);
    if (selected.has("overlap")) detectOverlap(boxes, anomalies);
    if (selected.has("click-blocked")) detectClickBlocked(context, boxes, anomalies, limitations);
    if (selected.has("invisible")) detectInvisible(context, boxes, anomalies);
    if (selected.has("zero-size")) detectZeroSize(boxes, anomalies);

    const ordered = anomalies.sort(compareAnomalies).slice(0, maximum);
    if (anomalies.length > maximum)
      limitations.push(`anomalies-truncated:${anomalies.length - maximum}`);
    return { anomalies: ordered, limitations: uniqueStrings(limitations) };
  }

  async detect(
    context: VisualContext,
    options: VisualAnomalyOptions = {},
  ): Promise<readonly EvidenceVisualAnomaly[]> {
    return this.detectEvidence(context, options).anomalies;
  }
}

export type VisualAnomalyDetector = EvidenceVisualAnomalyDetector;
export type VisualAnomalyDetectorPort = EvidenceVisualAnomalyDetector;
export type {
  EvidenceVisualAnomaly,
  VisualAnomalyConfidence,
  VisualAnomalyDetectionResult,
} from "../contracts.js";
export const BrowserVisualAnomalyDetector = EvidenceVisualAnomalyDetector;

function selectBoxes(context: VisualContext): VisualBox[] {
  const source =
    context.childBoxes !== undefined && context.childBoxes.length > 0
      ? context.childBoxes
      : (context.domBoxes ?? []);
  return source.filter((box) => Number.isFinite(box.x) && Number.isFinite(box.y));
}

function detectOverflow(
  context: VisualContext,
  boxes: readonly VisualBox[],
  anomalies: EvidenceVisualAnomaly[],
): void {
  const container = context.componentBox;
  if (container === undefined) return;
  for (const box of boxes) {
    const overflow = {
      left: Math.max(0, container.x - box.x),
      right: Math.max(0, box.x + box.width - (container.x + container.width)),
      top: Math.max(0, container.y - box.y),
      bottom: Math.max(0, box.y + box.height - (container.y + container.height)),
    };
    if (Object.values(overflow).some((value) => value > 0)) {
      anomalies.push(
        createAnomaly(
          "overflow",
          "warning",
          "medium",
          [box.id, container.id],
          `Measured box ${box.id} extends beyond container ${container.id}`,
          {
            targetId: box.id,
            containerId: container.id,
            overflow,
            source: "copied-geometry",
          },
          ["overflow evidence does not establish user-visible scroll behavior"],
        ),
      );
    }
  }
}

function detectClipping(
  context: VisualContext,
  boxes: readonly VisualBox[],
  anomalies: EvidenceVisualAnomaly[],
  limitations: string[],
): void {
  const container = context.componentBox;
  if (container === undefined) return;
  const overflow = `${context.computedStyle?.overflow ?? ""} ${context.computedStyle?.["overflow-x"] ?? ""} ${context.computedStyle?.["overflow-y"] ?? ""}`;
  const clipPath = context.computedStyle?.["clip-path"]?.trim().toLowerCase();
  const clipEnabled =
    /(?:hidden|clip|scroll|auto)/u.test(overflow) ||
    (clipPath !== undefined && clipPath !== "none");
  const candidates = boxes.filter((box) => isOutside(container, box));
  if (candidates.length === 0) return;
  if (!clipEnabled) {
    limitations.push("clipping-requires-overflow-or-clip-path-evidence");
    return;
  }
  for (const box of candidates) {
    anomalies.push(
      createAnomaly(
        "clipping",
        "warning",
        "high",
        [box.id, container.id],
        `Measured box ${box.id} is outside clipping container ${container.id}`,
        {
          targetId: box.id,
          containerId: container.id,
          overflow,
          source: "copied-geometry-and-style",
        },
        [],
      ),
    );
  }
}

function detectOverlap(boxes: readonly VisualBox[], anomalies: EvidenceVisualAnomaly[]): void {
  for (let leftIndex = 0; leftIndex < boxes.length; leftIndex += 1) {
    const left = boxes[leftIndex];
    if (left === undefined) continue;
    for (let rightIndex = leftIndex + 1; rightIndex < boxes.length; rightIndex += 1) {
      const right = boxes[rightIndex];
      if (right === undefined || !left.visible || !right.visible) continue;
      const area = intersectionArea(left, right);
      if (area <= 0 || contains(left, right) || contains(right, left)) continue;
      anomalies.push(
        createAnomaly(
          "overlap",
          "warning",
          "high",
          [left.id, right.id],
          `Visible boxes ${left.id} and ${right.id} overlap`,
          {
            firstId: left.id,
            secondId: right.id,
            intersectionArea: area,
            source: "copied-geometry",
          },
          [],
        ),
      );
    }
  }
}

function detectClickBlocked(
  context: VisualContext,
  boxes: readonly VisualBox[],
  anomalies: EvidenceVisualAnomaly[],
  limitations: string[],
): void {
  const interactive = boxes.filter((box) => isInteractive(box.label));
  if (interactive.length === 0) {
    limitations.push("click-blocked-requires-interactive-label-evidence");
    return;
  }
  let candidate = false;
  for (const target of interactive) {
    for (const overlay of boxes) {
      if (overlay.id === target.id || !overlay.visible || !isPositiveArea(overlay)) continue;
      const area = intersectionArea(target, overlay);
      if (area <= 0) continue;
      candidate = true;
      anomalies.push(
        createAnomaly(
          "click-blocked",
          "warning",
          "low",
          [target.id, overlay.id],
          `Interactive box ${target.id} is geometrically covered by ${overlay.id}`,
          {
            targetId: target.id,
            overlayId: overlay.id,
            intersectionArea: area,
            ...(context.computedStyle?.["pointer-events"] === undefined
              ? {}
              : { pointerEvents: context.computedStyle["pointer-events"] }),
            source: "copied-geometry",
          },
          ["browser hit-testing and stacking order were not observed"],
        ),
      );
    }
  }
  if (!candidate) limitations.push("click-blocked-no-overlapping-overlay-evidence");
}

function detectInvisible(
  context: VisualContext,
  boxes: readonly VisualBox[],
  anomalies: EvidenceVisualAnomaly[],
): void {
  const candidates = [context.componentBox, ...boxes].filter(
    (box): box is VisualBox => box !== undefined && !box.visible && isPositiveArea(box),
  );
  for (const box of candidates) {
    anomalies.push(
      createAnomaly(
        "invisible",
        "warning",
        "high",
        [box.id],
        `Box ${box.id} has measurable geometry but is not visible`,
        {
          targetId: box.id,
          width: box.width,
          height: box.height,
          source: "copied-geometry-and-visibility-style",
        },
        [],
      ),
    );
  }
}

function detectZeroSize(boxes: readonly VisualBox[], anomalies: EvidenceVisualAnomaly[]): void {
  for (const box of boxes) {
    if (box.width > 0 && box.height > 0) continue;
    anomalies.push(
      createAnomaly(
        "zero-size",
        "warning",
        "high",
        [box.id],
        `Box ${box.id} has zero or negative visual area`,
        { targetId: box.id, width: box.width, height: box.height, source: "copied-geometry" },
        [],
      ),
    );
  }
}

function createAnomaly(
  type: EvidenceVisualAnomaly["type"],
  severity: EvidenceVisualAnomaly["severity"],
  confidence: EvidenceVisualAnomaly["confidence"],
  elementIds: readonly string[],
  message: string,
  evidence: NonNullable<EvidenceVisualAnomaly["evidence"]>,
  limitations: readonly string[],
): EvidenceVisualAnomaly {
  return {
    type,
    severity,
    confidence,
    limitations: [...limitations],
    message,
    elementIds: [...elementIds],
    evidence,
  };
}

function compareAnomalies(a: EvidenceVisualAnomaly, b: EvidenceVisualAnomaly): number {
  return (
    DETECTOR_ORDER.indexOf(a.type as (typeof DETECTOR_ORDER)[number]) -
      DETECTOR_ORDER.indexOf(b.type as (typeof DETECTOR_ORDER)[number]) ||
    a.elementIds.join("\u0000").localeCompare(b.elementIds.join("\u0000")) ||
    a.message.localeCompare(b.message)
  );
}

function isOutside(container: VisualBox, box: VisualBox): boolean {
  return (
    box.x < container.x ||
    box.y < container.y ||
    box.x + box.width > container.x + container.width ||
    box.y + box.height > container.y + container.height
  );
}

function intersectionArea(a: VisualBox, b: VisualBox): number {
  return (
    Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
  );
}

function contains(parent: VisualBox, child: VisualBox): boolean {
  return (
    child.x >= parent.x &&
    child.y >= parent.y &&
    child.x + child.width <= parent.x + parent.width &&
    child.y + child.height <= parent.y + parent.height
  );
}

function isPositiveArea(box: VisualBox): boolean {
  return box.width > 0 && box.height > 0;
}

function isInteractive(label: string | undefined): boolean {
  return (
    label !== undefined &&
    /(?:button|submit|link|input|select|textarea|checkbox|radio)/iu.test(label)
  );
}

function normalizeLimit(value: number | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(Math.floor(value), fallback));
}

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values)].sort();
}
