import {blockSelectionEvent as blockEvent, drainSelectionGesture, selectionActivationEvents} from '@dancingai/ui/dom';
import type { Rect } from "@dancingai/inspection-contracts/values";
import type {
  OverlayComponentQueryPort,
  OverlayInteractionDelegate,
  OverlayInteractionPort,
  OverlayMode,
  OverlayPoint,
  OverlayRegionGestureEvidence,
  OverlaySelectionPoint,
} from "../contracts.js";

const MAX_SELECTION_COORDINATE = 10_000_000;

interface ListenerTarget {
  addEventListener(type: string, listener: EventListener, options?: AddEventListenerOptions): void;
  removeEventListener(type: string, listener: EventListener, options?: EventListenerOptions): void;
}

interface ListenerRecord {
  readonly target: ListenerTarget;
  readonly type: string;
  readonly listener: EventListener;
  readonly options?: AddEventListenerOptions;
}

/**
 * @aiPurpose Configure browser event adaptation and optional host-owned tool UI exclusions.
 * @aiUsage Supply a current-root predicate through the browser facade; omitted exclusions preserve normal selection.
 */
export interface BrowserOverlayInteractionOptions {
  readonly query: OverlayComponentQueryPort;
  readonly hoverDelayMs?: number;
  readonly document?: Document;
  readonly window?: Window;
  readonly isToolUiTarget?: (target: EventTarget | null) => boolean;
}

/** Capture-phase browser driver with interaction blocking scoped to explicit selection modes. */
export class BrowserOverlayInteraction implements OverlayInteractionPort {
  private readonly document: Document;
  private readonly window: Window;
  private readonly listeners: ListenerRecord[] = [];
  private readonly transientListeners: ListenerRecord[] = [];
  private delegate: OverlayInteractionDelegate | undefined;
  private disposed = false;
  private modeRevision = 0;
  private hoverRevision = 0;
  private selectionRevision = 0;
  private hoverTimer: ReturnType<typeof setTimeout> | undefined;
  private hoverLookup: Promise<void> | undefined;
  private pendingHover:
    | {
        readonly point: OverlayPoint;
        readonly modeRevision: number;
        readonly hoverRevision: number;
        readonly readyAt: number;
      }
    | undefined;
  private regionStart: OverlayPoint | undefined;
  private transientTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly options: BrowserOverlayInteractionOptions) {
    this.document = options.document ?? resolveDocument();
    this.window = options.window ?? this.document.defaultView ?? resolveWindow();
  }

  setMode(mode: OverlayMode, delegate: OverlayInteractionDelegate): void {
    this.assertActive();
    this.removeListeners();
    this.modeRevision += 1;
    this.hoverRevision += 1;
    this.selectionRevision += 1;
    this.pendingHover = undefined;
    clearTimeout(this.hoverTimer);
    this.regionStart = undefined;
    this.delegate = delegate;

    this.listen(this.document, "scroll", () => { this.cancelHover(); delegate.viewportChanged?.("scroll"); }, {
      capture: true,
      passive: true,
    });
    this.listen(this.window, "resize", () => { this.cancelHover(); delegate.viewportChanged?.("resize"); }, {
      passive: true,
    });

    switch (mode.kind) {
      case "idle":
        return;
      case "inspect":
        this.installComponentListeners(true);
        return;
      case "review":
        this.installComponentListeners(true);
        return;
      case "region-select":
        this.installRegionListeners();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.modeRevision += 1;
    this.hoverRevision += 1;
    this.selectionRevision += 1;
    this.pendingHover = undefined;
    clearTimeout(this.hoverTimer);
    this.regionStart = undefined;
    this.delegate = undefined;
    this.removeListeners();
    this.removeTransientListeners();
  }

  private installComponentListeners(blockBusinessPointer: boolean): void {
    this.listen(
      this.document,
      "pointermove",
      (event) => {
        const point = eventPoint(event);
        if (point !== undefined) this.queueHover(point);
      },
      { capture: true, passive: true },
    );

    let pressed: {id: number; point: OverlayPoint} | undefined;
    const select = (event: Event) => {
      const point = eventPoint(event);
      if (point === undefined) return;
      const target = event.composedPath?.().find(node => node instanceof this.document.defaultView!.Element);
      if (target) drainSelectionGesture(this.window, event as MouseEvent, target as Element,
        candidate => this.options.isToolUiTarget?.(candidate.target) === true);
      void this.resolveSelection(point);
    };
    this.listen(this.document, "click", event => {
      if (blockBusinessPointer) blockEvent(event);
      if (!blockBusinessPointer && 'detail' in event) return;
    }, {capture: true});

    if (blockBusinessPointer) {
      this.listen(this.document, "pointerdown", event => {
        if (this.options.isToolUiTarget?.(event.target) === true) return;
        blockEvent(event);
        const pointer = event as PointerEvent, point = eventPoint(pointer);
        if (point && pointer.button === 0 && pointer.isPrimary !== false) pressed = {id: pointer.pointerId, point};
      }, {capture: true});
      this.listen(this.document, "pointerup", event => {
        if (this.options.isToolUiTarget?.(event.target) === true) return;
        blockEvent(event);
        const pointer = event as PointerEvent, point = eventPoint(pointer);
        if (!pressed || pointer.pointerId !== pressed.id) return;
        const start = pressed.point;
        pressed = undefined;
        if (point && Math.hypot(point.x - start.x, point.y - start.y) <= 6) select(event);
      }, {capture: true});
      this.listen(this.document, "pointercancel", event => {blockEvent(event); pressed = undefined;}, {capture: true});
      for (const type of selectionActivationEvents) this.listen(this.document, type, blockEvent, {capture: true, passive: false});
    }
    this.listen(this.document, "pointerleave", () => this.cancelHover(), { capture: true });
    this.installEscapeListener();
  }

  private installRegionListeners(): void {
    this.listen(
      this.document,
      "pointerdown",
      (event) => {
        blockEvent(event);
        this.regionStart = eventPoint(event);
        this.delegate?.previewRegion?.(undefined);
      },
      { capture: true },
    );
    this.listen(
      this.document,
      "pointermove",
      (event) => {
        blockEvent(event);
        const start = this.regionStart;
        const end = eventPoint(event);
        if (start !== undefined && end !== undefined) {
          this.delegate?.previewRegion?.(toRect(start, end));
        }
      },
      { capture: true },
    );
    this.listen(
      this.document,
      "pointerup",
      (event) => {
        blockEvent(event);
        const end = eventPoint(event);
        const start = this.regionStart;
        this.regionStart = undefined;
        this.delegate?.previewRegion?.(undefined);
        if (start !== undefined && end !== undefined) {
          const rect = toRect(start, end);
          this.installTrailingClickBlocker();
          this.delegate?.selectRegion(rect, regionEvidence(rect, this.window));
        }
      },
      { capture: true },
    );
    this.listen(
      this.document,
      "pointercancel",
      (event) => {
        blockEvent(event);
        this.regionStart = undefined;
        this.delegate?.previewRegion?.(undefined);
        this.delegate?.cancel("pointer-cancel");
      },
      { capture: true },
    );
    this.listen(this.document, "click", blockEvent, { capture: true });
    for (const type of selectionActivationEvents) this.listen(this.document, type, blockEvent, {capture: true, passive: false});
    this.installEscapeListener();
  }

  private installEscapeListener(): void {
    this.listen(
      this.document,
      "keydown",
      (event) => {
        if (!("key" in event) || event.key !== "Escape") return;
        blockEvent(event);
        this.delegate?.cancel("escape");
      },
      { capture: true },
    );
  }

  private queueHover(point: OverlayPoint): void {
    this.pendingHover = {
      point: { ...point },
      modeRevision: this.modeRevision,
      hoverRevision: ++this.hoverRevision,
      readyAt: Date.now() + (this.options.hoverDelayMs ?? 0),
    };
    clearTimeout(this.hoverTimer);
    if (this.options.hoverDelayMs) this.delegate?.hoverComponent(undefined);
    this.startHoverLookup();
  }

  private cancelHover(): void {
    this.hoverRevision++; this.pendingHover = undefined; clearTimeout(this.hoverTimer);
    this.delegate?.hoverComponent(undefined);
  }

  /** Keeps at most one association lookup active and one newest point queued. */
  private startHoverLookup(): void {
    if (this.hoverLookup !== undefined || this.pendingHover === undefined) return;
    const remaining = this.pendingHover.readyAt - Date.now();
    if (remaining > 0) {
      this.hoverTimer = setTimeout(() => this.startHoverLookup(), remaining);
      return;
    }
    const pending = this.pendingHover;
    this.pendingHover = undefined;
    const lookup = this.resolveHover(pending);
    this.hoverLookup = lookup;
    void lookup.finally(() => {
      if (this.hoverLookup !== lookup) return;
      this.hoverLookup = undefined;
      this.startHoverLookup();
    });
  }

  private async resolveHover(input: {
    readonly point: OverlayPoint;
    readonly modeRevision: number;
    readonly hoverRevision: number;
  }): Promise<void> {
    let componentId: string | undefined;
    try {
      componentId = await this.options.query.componentAtPoint(input.point);
    } catch {
      componentId = undefined;
    }
    if (!this.isCurrentMode(input.modeRevision) || input.hoverRevision !== this.hoverRevision) {
      return;
    }
    this.delegate?.hoverComponent(componentId);
  }

  private async resolveSelection(point: OverlayPoint): Promise<void> {
    const modeRevision = this.modeRevision;
    const selectionRevision = ++this.selectionRevision;
    let componentId: string | undefined;
    let missingReason: "no-component" | "query-failed" | undefined;
    try {
      componentId = await this.options.query.componentAtPoint(point);
    } catch {
      missingReason = "query-failed";
    }
    if (!this.isCurrentMode(modeRevision) || selectionRevision !== this.selectionRevision) {
      return;
    }
    this.delegate?.selectComponent(
      componentId,
      selectionPoint(point, this.window),
      componentId === undefined ? (missingReason ?? "no-component") : undefined,
    );
  }

  private installTrailingClickBlocker(): void {
    this.removeTransientListeners();
    const listener: EventListener = (event) => {
      blockEvent(event);
      this.removeTransientListeners();
    };
    this.listenInto(this.transientListeners, this.document, "click", listener, {
      capture: true,
    });
    this.transientTimer = setTimeout(() => {
      this.removeTransientListeners();
    }, 0);
  }

  private isCurrentMode(revision: number): boolean {
    return !this.disposed && revision === this.modeRevision;
  }

  private listen(
    target: ListenerTarget,
    type: string,
    listener: EventListener,
    options?: AddEventListenerOptions,
  ): void {
    this.listenInto(this.listeners, target, type, listener, options);
  }

  private listenInto(
    records: ListenerRecord[],
    target: ListenerTarget,
    type: string,
    listener: EventListener,
    options?: AddEventListenerOptions,
  ): void {
    const scopedListener: EventListener = (event) => {
      const isEscape = type === "keydown" && "key" in event && event.key === "Escape";
      if (!isEscape && this.options.isToolUiTarget?.(event.target) === true) {
        if (type === "pointermove") this.cancelHover();
        if ((type === "pointerup" || type === "pointercancel") && this.regionStart !== undefined) {
          this.regionStart = undefined;
          this.delegate?.previewRegion?.(undefined);
        }
        return;
      }
      listener(event);
    };
    target.addEventListener(type, scopedListener, options);
    records.push({
      target,
      type,
      listener: scopedListener,
      ...(options === undefined ? {} : { options }),
    });
  }

  private removeListeners(): void {
    for (const { target, type, listener, options } of this.listeners.splice(0)) {
      target.removeEventListener(type, listener, options);
    }
  }

  private removeTransientListeners(): void {
    if (this.transientTimer !== undefined) {
      clearTimeout(this.transientTimer);
      this.transientTimer = undefined;
    }
    for (const { target, type, listener, options } of this.transientListeners.splice(0)) {
      target.removeEventListener(type, listener, options);
    }
  }

  private assertActive(): void {
    if (this.disposed) throw new Error("Browser overlay interaction is disposed.");
  }
}

function resolveDocument(): Document {
  if (typeof document === "undefined") {
    throw new Error("Browser overlay interaction requires a document.");
  }
  return document;
}

function resolveWindow(): Window {
  if (typeof window === "undefined") {
    throw new Error("Browser overlay interaction requires a window.");
  }
  return window;
}

function eventPoint(event: Event): OverlayPoint | undefined {
  if (!("clientX" in event) || !("clientY" in event)) return undefined;
  const x = event.clientX;
  const y = event.clientY;
  return typeof x === "number" &&
    isBoundedCoordinate(x) &&
    typeof y === "number" &&
    isBoundedCoordinate(y)
    ? { x, y }
    : undefined;
}

function selectionPoint(point: OverlayPoint, window: Window): OverlaySelectionPoint {
  const offset = scrollOffset(window);
  return {
    viewport: { ...point },
    page: {
      x: boundedSum(point.x, offset.x),
      y: boundedSum(point.y, offset.y),
    },
  };
}

function regionEvidence(rect: Rect, window: Window): OverlayRegionGestureEvidence {
  const offset = scrollOffset(window);
  const selection = { ...rect };
  const pageSelection = {
    x: boundedSum(rect.x, offset.x),
    y: boundedSum(rect.y, offset.y),
    width: rect.width,
    height: rect.height,
  };
  const centerViewport = {
    x: boundedSum(rect.x, rect.width / 2),
    y: boundedSum(rect.y, rect.height / 2),
  };
  return {
    selection,
    pageSelection,
    center: selectionPoint(centerViewport, window),
  };
}

function scrollOffset(window: Window): OverlayPoint {
  const x = isBoundedCoordinate(window.scrollX) ? window.scrollX : 0;
  const y = isBoundedCoordinate(window.scrollY) ? window.scrollY : 0;
  return { x, y };
}

function boundedSum(left: number, right: number): number {
  const value = left + right;
  return isBoundedCoordinate(value) ? value : left;
}

function isBoundedCoordinate(value: number): boolean {
  return Number.isFinite(value) && Math.abs(value) <= MAX_SELECTION_COORDINATE;
}

function toRect(start: OverlayPoint, end: OverlayPoint): Rect {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  };
}
