import type {
  LayoutRelation,
  Rect,
  VisualAnomaly,
  VisualBox,
  VisualContext,
} from "@dancingai/inspection-contracts/values";
import type {
  OverlayComponentHighlight,
  OverlaySurfacePort,
  OverlayVisualContextUnavailableReason,
} from "../contracts.js";
import {bindModalSurface} from '@dancingai/ui/dom';
import { COMPONENT_OUTLINE, INSPECTION_LAYERS } from "./presentation.js";

const MAX_ABSOLUTE_COORDINATE = 10_000_000;
const DISTANCE_TOLERANCE_PX = 1;

export const OVERLAY_VISUAL_LIMITS = Object.freeze({
  componentBoxes: 32,
  childBoxes: 128,
  domBoxes: 256,
  relations: 128,
  labelLength: 160,
});

export interface BrowserOverlaySurfaceOptions {
  readonly document?: Document;
  readonly window?: Window;
  readonly mount?: HTMLElement;
  readonly zIndex?: number;
}

/** Shadow-DOM overlay surface that never wraps or styles application content. */
export class BrowserOverlaySurface implements OverlaySurfacePort {
  readonly root: HTMLElement;
  private readonly layer: HTMLElement;
  private readonly window: Window | undefined;
  private readonly releaseModalSurface: () => void;
  private disposed = false;

  constructor(options: BrowserOverlaySurfaceOptions = {}) {
    const document = options.document ?? resolveDocument();
    const mount = options.mount ?? document.body ?? document.documentElement;
    const zIndex = normalizeZIndex(options.zIndex);

    this.window = options.window ?? document.defaultView ?? undefined;
    this.root = document.createElement("div");
    this.root.setAttribute("data-dancingai-overlay-root", "");
    this.root.setAttribute("aria-hidden", "true");
    this.root.style.cssText = hostStyle(zIndex);

    const renderRoot = this.root.attachShadow?.({ mode: "open" }) ?? this.root;
    this.layer = document.createElement("div");
    this.layer.setAttribute("data-dancingai-overlay-layer", "");
    this.layer.style.cssText = layerStyle();
    renderRoot.append(this.layer);
    mount.append(this.root);
    this.releaseModalSurface = bindModalSurface(this.root);
  }

  highlightComponent(highlight: OverlayComponentHighlight): void {
    this.assertActive();
    this.clearRegionStatus();
    this.clearVisualStatus();
    const items = highlight.boxes.slice(0, OVERLAY_VISUAL_LIMITS.componentBoxes).map(
      (box, index): BoxRenderItem => ({
        box,
        kind: "component",
        ...(index === 0 && highlight.label !== undefined ? { label: highlight.label } : {}),
        componentId: highlight.componentId,
      }),
    );
    this.replaceBoxes(items, false);
  }

  highlightVisualContext(context: VisualContext): void {
    this.assertActive();
    this.clearRegionStatus();
    if (!isValidViewport(context.viewport)) {
      this.showVisualContextUnavailable("invalid");
      return;
    }
    if (!matchesCurrentViewport(this.window, context.viewport)) {
      this.showVisualContextUnavailable("viewport-mismatch");
      return;
    }

    const items = visualItems(context);
    if (items.candidateCount === 0) {
      this.showVisualContextUnavailable("empty");
      return;
    }

    const result = this.replaceVisualContext(items.boxes, context.relations ?? []);
    if (result.boxCount === 0) {
      this.showVisualContextUnavailable("invalid");
      return;
    }

    const partial =
      items.truncated ||
      result.rejectedBoxCount > 0 ||
      result.distanceCount < result.distanceCandidateCount;
    this.layer.setAttribute("data-dancingai-visual-context-status", partial ? "partial" : "ready");
    this.layer.setAttribute("data-dancingai-rendered-box-count", String(result.boxCount));
    this.layer.setAttribute(
      "data-dancingai-rendered-measurement-count",
      String(result.boxCount + result.distanceCount),
    );
  }

  showVisualContextUnavailable(reason: OverlayVisualContextUnavailableReason): void {
    this.assertActive();
    this.clearRegionStatus();
    this.layer.replaceChildren();
    this.layer.setAttribute("data-dancingai-visual-context-status", reason);
    this.layer.setAttribute("data-dancingai-rendered-box-count", "0");
    this.layer.setAttribute("data-dancingai-rendered-measurement-count", "0");
  }

  showAnomalies(anomalies: readonly VisualAnomaly[]): void {
    this.assertActive();
    this.layer.setAttribute("data-dancingai-anomaly-count", String(anomalies.length));
  }

  showRegionSelection(rect: Readonly<Rect>): void {
    this.assertActive();
    this.clearVisualStatus();
    this.layer.setAttribute("data-dancingai-region-selection", "active");
    this.replaceBoxes([{ box: rect, kind: "region" }], true);
  }

  clear(): void {
    this.assertActive();
    this.layer.replaceChildren();
    this.layer.removeAttribute("data-dancingai-anomaly-count");
    this.clearRegionStatus();
    this.clearVisualStatus();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.layer.replaceChildren();
    this.releaseModalSurface();
    this.root.remove();
  }

  private replaceBoxes(items: readonly BoxRenderItem[], includeSize: boolean): void {
    const document = this.root.ownerDocument;
    const nodes: HTMLElement[] = [];
    for (const item of items) {
      const box = normalizeRect(item.box);
      if (box === undefined) continue;
      nodes.push(createBoxNode(document, item, box, includeSize));
    }
    this.layer.replaceChildren(...nodes);
  }

  private replaceVisualContext(
    items: readonly BoxRenderItem[],
    relations: readonly LayoutRelation[],
  ): VisualRenderResult {
    const document = this.root.ownerDocument;
    const nodes: HTMLElement[] = [];
    const boxesById = new Map<string, Rect>();
    let rejectedBoxCount = 0;
    let boxCount = 0;

    for (const item of items) {
      const box = normalizeRect(item.box);
      if (box === undefined) {
        rejectedBoxCount += 1;
        continue;
      }
      nodes.push(createBoxNode(document, item, box, true));
      boxCount += 1;
      if (
        item.visualBoxId !== undefined &&
        isBoundedBoxId(item.visualBoxId) &&
        !boxesById.has(item.visualBoxId)
      ) {
        boxesById.set(item.visualBoxId, box);
      } else if (item.visualBoxId !== undefined && !isBoundedBoxId(item.visualBoxId)) {
        rejectedBoxCount += 1;
      }
    }

    const boundedRelations = relations.slice(0, OVERLAY_VISUAL_LIMITS.relations);
    let distanceCandidateCount = 0;
    let distanceCount = 0;
    for (const relation of boundedRelations) {
      if (!isDistanceCandidate(relation)) continue;
      distanceCandidateCount += 1;
      const guide = distanceGuide(relation, boxesById);
      if (guide === undefined) continue;
      nodes.push(createDistanceNode(document, relation, guide));
      distanceCount += 1;
    }

    this.layer.replaceChildren(...nodes);
    return {
      boxCount,
      rejectedBoxCount,
      distanceCandidateCount,
      distanceCount,
    };
  }

  private clearVisualStatus(): void {
    this.layer.removeAttribute("data-dancingai-visual-context-status");
    this.layer.removeAttribute("data-dancingai-rendered-box-count");
    this.layer.removeAttribute("data-dancingai-rendered-measurement-count");
  }

  private clearRegionStatus(): void {
    this.layer.removeAttribute("data-dancingai-region-selection");
  }

  private assertActive(): void {
    if (this.disposed) throw new Error("Browser overlay surface is disposed.");
  }
}

interface BoxRenderItem {
  readonly box: Readonly<Rect>;
  readonly kind: "component" | "child" | "dom" | "region";
  readonly label?: string;
  readonly componentId?: string;
  readonly visualBoxId?: string;
  readonly visible?: boolean;
}

interface VisualItemSet {
  readonly boxes: readonly BoxRenderItem[];
  readonly candidateCount: number;
  readonly truncated: boolean;
}

interface VisualRenderResult {
  readonly boxCount: number;
  readonly rejectedBoxCount: number;
  readonly distanceCandidateCount: number;
  readonly distanceCount: number;
}

interface DistanceGuide {
  readonly rect: Rect;
  readonly orientation: "horizontal" | "vertical";
  readonly label: string;
}

function visualItems(context: VisualContext): VisualItemSet {
  const boxes: BoxRenderItem[] = [];
  if (context.componentBox !== undefined) boxes.push(visualItem(context.componentBox, "component"));

  const childBoxes = context.childBoxes ?? [];
  const domBoxes = context.domBoxes ?? [];
  for (const box of childBoxes.slice(0, OVERLAY_VISUAL_LIMITS.childBoxes)) {
    boxes.push(visualItem(box, "child"));
  }
  for (const box of domBoxes.slice(0, OVERLAY_VISUAL_LIMITS.domBoxes)) {
    boxes.push(visualItem(box, "dom"));
  }

  return {
    boxes,
    candidateCount:
      (context.componentBox === undefined ? 0 : 1) + childBoxes.length + domBoxes.length,
    truncated:
      childBoxes.length > OVERLAY_VISUAL_LIMITS.childBoxes ||
      domBoxes.length > OVERLAY_VISUAL_LIMITS.domBoxes ||
      (context.relations?.length ?? 0) > OVERLAY_VISUAL_LIMITS.relations,
  };
}

function visualItem(box: VisualBox, kind: BoxRenderItem["kind"]): BoxRenderItem {
  return {
    box,
    kind,
    visualBoxId: box.id,
    visible: box.visible,
    ...(box.label === undefined ? {} : { label: box.label }),
  };
}

function createBoxNode(
  document: Document,
  item: BoxRenderItem,
  box: Rect,
  includeSize: boolean,
): HTMLElement {
  const node = document.createElement("div");
  node.setAttribute("data-dancingai-overlay-box", item.kind);
  if (item.componentId !== undefined) {
    node.setAttribute("data-dancingai-component-id", item.componentId);
  }
  if (item.visualBoxId !== undefined && isBoundedBoxId(item.visualBoxId)) {
    node.setAttribute("data-dancingai-visual-box-id", item.visualBoxId);
  }
  if (item.visible !== undefined) {
    node.setAttribute("data-dancingai-visual-box-visible", String(item.visible));
  }
  node.style.cssText = boxStyle(box, item.kind, item.visible ?? true);

  if (item.label !== undefined && item.label.length > 0) {
    const label = document.createElement("span");
    label.setAttribute("data-dancingai-overlay-label", "");
    label.style.cssText = labelStyle(item.kind, box, document.defaultView);
    label.textContent = item.label.slice(0, OVERLAY_VISUAL_LIMITS.labelLength);
    node.append(label);
  }
  if (includeSize) {
    const size = document.createElement("span");
    size.setAttribute("data-dancingai-overlay-measurement", "size");
    size.style.cssText = sizeLabelStyle();
    size.textContent = `${formatNumber(box.width)} x ${formatNumber(box.height)}`;
    node.append(size);
  }
  return node;
}

function createDistanceNode(
  document: Document,
  relation: LayoutRelation,
  guide: DistanceGuide,
): HTMLElement {
  const node = document.createElement("div");
  node.setAttribute("data-dancingai-overlay-measurement", "distance");
  node.setAttribute("data-dancingai-relation-type", relation.type);
  node.setAttribute("data-dancingai-relation-from", relation.from);
  node.setAttribute("data-dancingai-relation-to", relation.to);
  node.style.cssText = distanceStyle(guide.rect, guide.orientation);

  const label = document.createElement("span");
  label.style.cssText = distanceLabelStyle();
  label.textContent = guide.label;
  node.append(label);
  return node;
}

function distanceGuide(
  relation: LayoutRelation,
  boxesById: ReadonlyMap<string, Rect>,
): DistanceGuide | undefined {
  const distance = relation.distance;
  if (!isBoundedPositiveNumber(distance)) return undefined;
  const from = boxesById.get(relation.from);
  const to = boxesById.get(relation.to);
  if (from === undefined || to === undefined) return undefined;

  switch (relation.type) {
    case "above":
      return verticalGuide(from, to, distance);
    case "below":
      return verticalGuide(to, from, distance);
    case "left":
      return horizontalGuide(from, to, distance);
    case "right":
      return horizontalGuide(to, from, distance);
    case "contains":
    case "overlaps":
    case "aligned":
      return undefined;
  }
}

function verticalGuide(upper: Rect, lower: Rect, distance: number): DistanceGuide | undefined {
  const start = upper.y + upper.height;
  const end = lower.y;
  const actual = end - start;
  const overlapStart = Math.max(upper.x, lower.x);
  const overlapEnd = Math.min(upper.x + upper.width, lower.x + lower.width);
  if (actual <= 0 || overlapEnd <= overlapStart || !approximatelyEqual(actual, distance)) {
    return undefined;
  }
  return {
    rect: { x: (overlapStart + overlapEnd) / 2, y: start, width: 1, height: actual },
    orientation: "vertical",
    label: formatNumber(distance),
  };
}

function horizontalGuide(left: Rect, right: Rect, distance: number): DistanceGuide | undefined {
  const start = left.x + left.width;
  const end = right.x;
  const actual = end - start;
  const overlapStart = Math.max(left.y, right.y);
  const overlapEnd = Math.min(left.y + left.height, right.y + right.height);
  if (actual <= 0 || overlapEnd <= overlapStart || !approximatelyEqual(actual, distance)) {
    return undefined;
  }
  return {
    rect: { x: start, y: (overlapStart + overlapEnd) / 2, width: actual, height: 1 },
    orientation: "horizontal",
    label: formatNumber(distance),
  };
}

function isDistanceCandidate(relation: LayoutRelation): boolean {
  return (
    (relation.type === "above" ||
      relation.type === "below" ||
      relation.type === "left" ||
      relation.type === "right") &&
    isBoundedPositiveNumber(relation.distance)
  );
}

function isBoundedPositiveNumber(value: number | undefined): value is number {
  return (
    value !== undefined && Number.isFinite(value) && value > 0 && value <= MAX_ABSOLUTE_COORDINATE
  );
}

function isBoundedBoxId(value: string): boolean {
  return value.length > 0 && value.length <= 256 && value.trim() === value;
}

function approximatelyEqual(left: number, right: number): boolean {
  return Math.abs(left - right) <= DISTANCE_TOLERANCE_PX;
}

function isValidViewport(viewport: VisualContext["viewport"]): boolean {
  return (
    Number.isFinite(viewport.width) &&
    viewport.width > 0 &&
    viewport.width <= MAX_ABSOLUTE_COORDINATE &&
    Number.isFinite(viewport.height) &&
    viewport.height > 0 &&
    viewport.height <= MAX_ABSOLUTE_COORDINATE &&
    Number.isFinite(viewport.deviceScaleFactor) &&
    viewport.deviceScaleFactor > 0 &&
    viewport.deviceScaleFactor <= 16
  );
}

function matchesCurrentViewport(
  window: Window | undefined,
  viewport: VisualContext["viewport"],
): boolean {
  if (window === undefined) return true;
  const width = window.innerWidth;
  const height = window.innerHeight;
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
    return true;
  }
  return width === viewport.width && height === viewport.height;
}

function resolveDocument(): Document {
  if (typeof document === "undefined") {
    throw new Error("Browser overlay surface requires a document.");
  }
  return document;
}

function normalizeZIndex(value: number | undefined): number {
  return Number.isSafeInteger(value) && value !== undefined ? value : INSPECTION_LAYERS.highlight;
}

function normalizeRect(rect: Readonly<Rect>): Rect | undefined {
  if (
    !Number.isFinite(rect.x) ||
    !Number.isFinite(rect.y) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width <= 0 ||
    rect.height <= 0 ||
    Math.abs(rect.x) > MAX_ABSOLUTE_COORDINATE ||
    Math.abs(rect.y) > MAX_ABSOLUTE_COORDINATE ||
    rect.width > MAX_ABSOLUTE_COORDINATE ||
    rect.height > MAX_ABSOLUTE_COORDINATE
  ) {
    return undefined;
  }
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function hostStyle(zIndex: number): string {
  return `all: initial !important; position: fixed !important; inset: 0 !important; display: block !important; width: auto !important; height: auto !important; margin: 0 !important; padding: 0 !important; border: 0 !important; overflow: hidden !important; pointer-events: none !important; contain: strict !important; z-index: ${zIndex} !important;`;
}

function layerStyle(): string {
  return "all: initial; position: absolute; inset: 0; display: block; width: auto; height: auto; overflow: hidden; pointer-events: none; contain: strict;";
}

function boxStyle(box: Rect, kind: BoxRenderItem["kind"], visible: boolean): string {
  const colors =
    kind === "component"
      ? { border: COMPONENT_OUTLINE.color, fill: COMPONENT_OUTLINE.fill }
      : kind === "child"
        ? { border: "#00a870", fill: "rgba(0, 168, 112, 0.08)" }
        : kind === "dom"
          ? { border: "#d99a00", fill: "rgba(217, 154, 0, 0.08)" }
          : { border: "#d14343", fill: "rgba(209, 67, 67, 0.08)" };
  const borderStyle = kind === "region" || !visible ? "dashed" : "solid";
  const opacity = visible ? "1" : "0.65";
  return `all: initial; position: fixed; left: 0; top: 0; display: block; box-sizing: border-box; width: ${box.width}px; height: ${box.height}px; transform: translate3d(${box.x}px, ${box.y}px, 0); border: ${COMPONENT_OUTLINE.width}px ${borderStyle} ${colors.border}; background: ${colors.fill}; opacity: ${opacity}; pointer-events: none;`;
}

function labelStyle(kind: BoxRenderItem["kind"], box: Rect, view: Window | null): string {
  const background =
    kind === "component"
      ? "#1677ff"
      : kind === "child"
        ? "#00865a"
        : kind === "dom"
          ? "#a66f00"
          : "#b42318";
  const x = Math.max(0, box.x);
  const y = Math.max(0, Math.min(box.y + COMPONENT_OUTLINE.width - COMPONENT_OUTLINE.labelHeight,
    (view?.innerHeight ?? Infinity) - COMPONENT_OUTLINE.labelHeight));
  const visible = !view || box.x < view.innerWidth && box.y < view.innerHeight && box.x + box.width > 0 && box.y + box.height > 0;
  return `all: initial; position: absolute; left: ${x - box.x - COMPONENT_OUTLINE.width}px; top: ${y - box.y - COMPONENT_OUTLINE.width}px; display: ${visible ? "block" : "none"}; box-sizing: border-box; max-width: min(320px, calc(100vw - ${x}px)); padding: 2px 5px; overflow: hidden; color: #ffffff; background: ${background}; font: 500 11px/16px ui-monospace, SFMono-Regular, Menlo, monospace; text-overflow: ellipsis; white-space: nowrap; pointer-events: none;`;
}

function sizeLabelStyle(): string {
  return "all: initial; position: absolute; right: -2px; top: 100%; display: block; box-sizing: border-box; padding: 1px 4px; color: #5c3b00; background: #fff4cc; border: 1px solid #d99a00; font: 500 10px/14px ui-monospace, SFMono-Regular, Menlo, monospace; white-space: nowrap; pointer-events: none;";
}

function distanceStyle(rect: Rect, orientation: DistanceGuide["orientation"]): string {
  const axisBorder = orientation === "vertical" ? "border-left" : "border-top";
  return `all: initial; position: fixed; left: 0; top: 0; display: block; box-sizing: border-box; width: ${rect.width}px; height: ${rect.height}px; transform: translate3d(${rect.x}px, ${rect.y}px, 0); ${axisBorder}: 1px dashed #d14343; pointer-events: none;`;
}

function distanceLabelStyle(): string {
  return "all: initial; position: absolute; left: 50%; top: 50%; display: block; transform: translate(-50%, -50%); padding: 1px 4px; color: #ffffff; background: #b42318; font: 500 10px/14px ui-monospace, SFMono-Regular, Menlo, monospace; white-space: nowrap; pointer-events: none;";
}
