import type { Rect, VisualAnomaly, VisualContext, VisualTarget } from "@dancingai/inspection-contracts/values";
import type {
  OverlayAgent,
  OverlayAgentOptions,
  OverlayComponentHighlight,
  OverlayComponentPresentation,
  OverlayInteractionDelegate,
  OverlayMode,
  OverlayRegionGestureEvidence,
  OverlayReviewCancelReason,
  OverlayReviewErrorReason,
  OverlayReviewTransition,
  OverlaySelection,
  OverlaySelectionAssociation,
  OverlaySelectionGeometry,
  OverlaySelectionPoint,
  OverlayState,
  OverlayStateListener,
  OverlayVisualContextUnavailableReason,
} from "../contracts.js";
import { OverlayModeController } from "./overlay-mode-controller.js";

const DISPOSED_ERROR = "Overlay agent is disposed.";
const MAX_SELECTION_COORDINATE = 10_000_000;
const MAX_COMPONENT_ID_LENGTH = 512;
const MAX_HIGHLIGHT_BOXES = 32;
const MAX_HIGHLIGHT_LABEL_LENGTH = 160;

type OverlayCommitLayer = "hover" | "pinned" | "visual" | "region";
type OverlayCommitTarget =
  | { readonly kind: "hover" | "pinned"; readonly componentId: string }
  | { readonly kind: "visual"; readonly target: VisualTarget }
  | { readonly kind: "region-association"; readonly mode: "region-select" | "review" };

interface OverlayCommitToken {
  readonly epoch: number;
  readonly revision: number;
  readonly layer: OverlayCommitLayer;
  readonly target: OverlayCommitTarget;
}

/** Coordinates component-first interaction, presentation, and lifecycle ports. */
export class OverlayAgentController implements OverlayAgent {
  private readonly modeController = new OverlayModeController();
  private readonly delegate: OverlayInteractionDelegate;
  private readonly now: () => number;
  private disposed = false;
  private commitEpoch = 0;
  private readonly revisions: Record<OverlayCommitLayer, number> = {
    hover: 0,
    pinned: 0,
    visual: 0,
    region: 0,
  };
  private hoverComponentId: string | undefined;
  private hoverHighlight: OverlayComponentHighlight | undefined;
  private pinnedComponentId: string | undefined;
  private pinnedHighlight: OverlayComponentHighlight | undefined;
  private pinnedOwner: object | undefined;
  private interactionPinOwner = {};
  private visualTarget: VisualTarget | undefined;
  private visualContext: VisualContext | undefined;
  private lastReviewSelection: OverlaySelection | undefined;

  constructor(private readonly options: OverlayAgentOptions) {
    this.now = options.now ?? Date.now;
    this.delegate = {
      hoverComponent: (componentId) => {
        this.handleHover(componentId);
      },
      selectComponent: (componentId, point, reason) => {
        this.handleComponentSelection(componentId, point, reason);
      },
      selectRegion: (rect, evidence) => {
        this.handleRegionSelection(rect, evidence);
      },
      previewRegion: (rect) => {
        this.handleRegionPreview(rect);
      },
      cancel: (reason) => {
        this.cancelWithReason(reason ?? "explicit");
      },
      viewportChanged: () => {
        void this.refreshPresentation();
      },
    };
    options.interaction.setMode(this.modeController.getState().mode, this.delegate);
  }

  getState(): OverlayState {
    return this.modeController.getState();
  }
  subscribeState(listener: OverlayStateListener): () => void {
    return this.modeController.subscribe(listener);
  }

  enableInspectMode(): void {
    const replacedReview = isReviewMode(this.modeController.getState().mode);
    this.transition(() => this.modeController.enableInspectMode());
    if (replacedReview) this.emitReviewTransition("cancel", "mode-replaced");
  }
  disableInspectMode(): void {
    this.transition(() => this.modeController.disableInspectMode());
  }

  enableReviewMode(): void {
    const entering = !isReviewMode(this.modeController.getState().mode);
    this.transition(() => this.modeController.enableReviewMode());
    if (entering) {
      this.lastReviewSelection = undefined;
      this.emitReviewTransition("enter");
      this.emitReviewTransition("active");
    }
  }
  disableReviewMode(): void {
    const active = isReviewMode(this.modeController.getState().mode);
    this.transition(() => this.modeController.disableReviewMode());
    if (active) this.emitReviewTransition("cancel", "explicit");
  }
  startRegionSelect(): void {
    this.transition(() => this.modeController.startRegionSelect());
  }
  cancel(): void {
    this.cancelWithReason("explicit");
  }

  completeReview(): void {
    this.transition(() => this.modeController.completeReview());
    this.emitReviewTransition("complete", this.lastReviewSelection);
    this.lastReviewSelection = undefined;
  }
  failReview(reason: OverlayReviewErrorReason = "review-failed"): void {
    this.transition(() => this.modeController.failReview());
    this.emitReviewTransition("error", reason);
    this.lastReviewSelection = undefined;
  }
  reset(): void {
    const activeReview = isReviewMode(this.modeController.getState().mode);
    this.transition(() => this.modeController.reset());
    this.clearPresentation();
    if (activeReview) this.emitReviewTransition("cancel", "session-loss");
    this.lastReviewSelection = undefined;
  }

  releaseInteraction(): void {
    const activeReview = isReviewMode(this.modeController.getState().mode);
    const releasedOwner = this.interactionPinOwner;
    this.interactionPinOwner = {};
    this.transition(() => this.modeController.reset(), "input");
    this.releasePinnedOwner(releasedOwner);
    if (activeReview) this.emitReviewTransition("cancel", "session-loss");
    this.lastReviewSelection = undefined;
  }

  async highlightComponent(componentId: string): Promise<void> {
    await this.highlightForOwner(componentId, undefined);
  }

  acquireComponentPresentation(): OverlayComponentPresentation {
    this.assertActive();
    const owner = {};
    let released = false;
    return {
      highlightComponent: async (componentId) => {
        if (released) throw new Error("Component presentation is disposed.");
        await this.highlightForOwner(componentId, owner);
      },
      dispose: () => {
        if (released) return;
        released = true;
        this.releasePinnedOwner(owner);
      },
    };
  }

  private releasePinnedOwner(owner: object): void {
    if (this.disposed || this.pinnedOwner !== owner) return;
    this.pinnedOwner = undefined;
    this.pinnedComponentId = undefined;
    this.pinnedHighlight = undefined;
    this.nextRevision("pinned");
    this.renderBasePresentation();
  }

  private async highlightForOwner(componentId: string, owner: object | undefined): Promise<void> {
    this.assertActive();
    this.invalidateCommitEpoch();
    const token = this.beginCommit("pinned", { kind: "pinned", componentId });
    this.visualTarget = undefined;
    this.visualContext = undefined;
    this.pinnedOwner = owner;
    this.pinnedComponentId = componentId;
    this.pinnedHighlight = undefined;
    this.clearHover();
    if (!this.canCommit(token)) return;
    this.options.surface.clear();
    if (!this.canCommit(token)) return;
    try {
      const result = await this.options.query.componentHighlight(componentId);
      this.commitComponentHighlight(token, componentId, result);
    } catch {
      this.commitComponentHighlight(token, componentId, undefined);
    }
  }

  highlightVisualContext(context: VisualContext): void {
    this.assertActive();
    this.invalidateCommitEpoch();
    const target = copyVisualTarget(context.target);
    this.beginCommit("visual", { kind: "visual", target });
    this.clearHover();
    this.pinnedComponentId = undefined;
    this.pinnedHighlight = undefined;
    this.pinnedOwner = undefined;
    this.visualTarget = target;
    this.visualContext = context;
    this.options.surface.highlightVisualContext(context);
  }
  showAnomalies(anomalies: readonly VisualAnomaly[]): void {
    this.assertActive();
    this.options.surface.showAnomalies(anomalies);
  }
  clear(): void {
    this.assertActive();
    this.clearPresentation();
  }

  private clearPresentation(): void {
    this.invalidateCommitEpoch();
    this.hoverComponentId = undefined;
    this.hoverHighlight = undefined;
    this.pinnedComponentId = undefined;
    this.pinnedHighlight = undefined;
    this.pinnedOwner = undefined;
    this.visualTarget = undefined;
    this.visualContext = undefined;
    this.options.surface.clear();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.invalidateCommitEpoch();
    this.hoverComponentId = undefined;
    this.hoverHighlight = undefined;
    this.pinnedComponentId = undefined;
    this.pinnedHighlight = undefined;
    this.pinnedOwner = undefined;
    this.visualTarget = undefined;
    this.visualContext = undefined;
    this.lastReviewSelection = undefined;
    try {
      this.options.interaction.dispose();
    } finally {
      try {
        this.options.surface.dispose();
      } finally {
        this.modeController.dispose();
      }
    }
  }

  private transition(action: () => void, boundary: "all" | "input" = "all"): void {
    this.assertActive();
    const previousKind = this.modeController.getState().mode.kind;
    action();
    const state = this.modeController.getState();
    const mode = state.mode;
    if (previousKind === mode.kind) return;
    if (boundary === "input") {
      // Releasing input cannot revoke an independent programmatic query. Input
      // work has its own layer revisions and the released gesture owner below.
      this.nextRevision("hover");
      this.nextRevision("region");
    } else {
      this.invalidateCommitEpoch();
    }
    this.hoverComponentId = undefined;
    this.hoverHighlight = undefined;
    this.options.onHover?.(undefined);
    if (boundary === "input" && (this.disposed || this.modeController.getState() !== state)) return;
    this.options.interaction.setMode(mode, this.delegate);
    if (boundary === "input" && (this.disposed || this.modeController.getState() !== state)) return;
    this.renderBasePresentation();
  }
  private cancelWithReason(reason: OverlayReviewCancelReason): void {
    const activeReview = isReviewMode(this.modeController.getState().mode);
    this.transition(() => this.modeController.cancel());
    if (activeReview) {
      this.emitReviewTransition("cancel", reason);
      this.lastReviewSelection = undefined;
    }
  }

  private handleHover(componentId: string | undefined): void {
    if (this.disposed || !acceptsComponentInteraction(this.modeController.getState().mode)) return;
    const requestedComponentId = copyComponentId(componentId);
    this.hoverComponentId = requestedComponentId;
    this.hoverHighlight = undefined;
    this.options.onHover?.(requestedComponentId);
    if (requestedComponentId === undefined) {
      this.nextRevision("hover");
      this.renderBasePresentation();
      return;
    }
    const token = this.beginCommit("hover", {
      kind: "hover",
      componentId: requestedComponentId,
    });
    void this.options.query
      .componentHighlight(requestedComponentId)
      .then((result) => {
        this.commitComponentHighlight(token, requestedComponentId, result);
      })
      .catch(() => this.commitComponentHighlight(token, requestedComponentId, undefined));
  }
  private handleComponentSelection(
    componentId: string | undefined,
    point?: Readonly<OverlaySelectionPoint>,
    missingReason: Extract<
      OverlaySelectionAssociation,
      { status: "missing" }
    >["reason"] = "no-component",
  ): void {
    if (this.disposed) return;
    const mode = this.modeController.getState().mode;
    if (!acceptsComponentInteraction(mode)) return;
    const selectedAt = boundedNow(this.now);
    const copiedPoint = copySelectionPoint(point);
    const associatedComponentId = copyComponentId(componentId);
    const cachedHighlight =
      associatedComponentId !== undefined && this.hoverComponentId === associatedComponentId
        ? copyComponentHighlight(associatedComponentId, this.hoverHighlight)
        : undefined;
    this.invalidateCommitEpoch();
    this.clearHover();
    const association: OverlaySelectionAssociation =
      associatedComponentId === undefined
        ? {
            status: "missing",
            reason: componentId === undefined ? missingReason : "association-unavailable",
          }
        : { status: "associated", componentId: associatedComponentId };
    const geometry = selectionGeometry(cachedHighlight?.boxes[0], copiedPoint);
    const selection: OverlaySelection = {
      kind: "component",
      mode: mode.kind,
      association,
      geometry,
      ...(associatedComponentId === undefined ? {} : { componentId: associatedComponentId }),
      ...(copiedPoint === undefined ? {} : { point: copiedPoint }),
      ...(geometry.status === "missing" ? {} : { box: geometry.viewport, pageBox: geometry.page }),
      selectedAt,
    };
    this.visualTarget = undefined;
    this.visualContext = undefined;
    this.pinnedComponentId = associatedComponentId;
    this.pinnedOwner = this.interactionPinOwner;
    this.pinnedHighlight = cachedHighlight;
    const token =
      associatedComponentId === undefined
        ? undefined
        : this.beginCommit("pinned", {
            kind: "pinned",
            componentId: associatedComponentId,
          });
    if (mode.kind === "review") this.lastReviewSelection = cloneSelection(selection);
    const published = this.publishSelection(selection);
    if (!published && mode.kind === "review") {
      this.failReview("review-failed");
      return;
    }
    if (associatedComponentId === undefined) {
      this.options.surface.clear();
      if (missingReason === "query-failed" && mode.kind === "review") {
        this.failReview("component-query-failed");
      }
      return;
    }
    if (token === undefined) return;
    void this.options.query
      .componentHighlight(associatedComponentId)
      .then((result) => this.commitComponentHighlight(token, associatedComponentId, result))
      .catch(() => this.commitComponentHighlight(token, associatedComponentId, undefined));
  }

  private handleRegionPreview(rect: Readonly<Rect> | undefined): void {
    if (this.disposed || this.modeController.getState().mode.kind !== "region-select") return;
    const preview = copyRect(rect);
    if (preview === undefined) {
      this.renderBasePresentation();
      return;
    }
    this.options.surface.showRegionSelection?.(preview);
  }
  private handleRegionSelection(
    rect: Readonly<Rect>,
    evidence?: Readonly<OverlayRegionGestureEvidence>,
  ): void {
    if (this.disposed || this.modeController.getState().mode.kind !== "region-select") return;
    const viewportRect = copyRect(rect);
    const pageRect = copyRect(evidence?.pageSelection ?? rect);
    if (
      viewportRect === undefined ||
      pageRect === undefined ||
      viewportRect.width !== pageRect.width ||
      viewportRect.height !== pageRect.height
    ) {
      this.failReview("invalid-region");
      return;
    }
    this.handleRegionPreview(undefined);
    void this.resolveRegionSelection(viewportRect, pageRect, copySelectionPoint(evidence?.center));
  }

  private async resolveRegionSelection(
    rect: Rect,
    pageRect: Rect,
    center: OverlaySelectionPoint | undefined,
  ): Promise<void> {
    const token = this.beginCommit("region", {
      kind: "region-association",
      mode: "region-select",
    });
    let association: OverlaySelectionAssociation = {
      status: "missing",
      reason: "association-unavailable",
    };
    let queryFailed = false;
    if (center !== undefined) {
      try {
        const componentId = copyComponentId(
          await this.options.query.componentAtPoint({ ...center.viewport }),
        );
        association =
          componentId === undefined
            ? { status: "missing", reason: "no-component" }
            : { status: "associated", componentId };
      } catch {
        association = { status: "missing", reason: "query-failed" };
        queryFailed = true;
      }
    }
    if (!this.canCommit(token) || this.modeController.getState().mode.kind !== "region-select") {
      return;
    }
    this.transition(() => this.modeController.finishRegionSelect());
    const publicationToken = this.beginCommit("region", {
      kind: "region-association",
      mode: "review",
    });
    if (!this.canCommit(publicationToken)) return;
    const selection: OverlaySelection = {
      kind: "region",
      rect: { ...rect },
      pageRect: { ...pageRect },
      coordinateSpace: "viewport",
      mode: "review",
      association,
      selectedAt: boundedNow(this.now),
    };
    this.lastReviewSelection = cloneSelection(selection);
    const published = this.publishSelection(selection);
    if (!published) {
      this.failReview("review-failed");
      return;
    }
    if (queryFailed) this.failReview("region-query-failed");
  }

  private async refreshPresentation(): Promise<void> {
    if (this.disposed) return;
    if (this.visualTarget !== undefined) {
      await this.refreshVisualContext(this.visualTarget);
      return;
    }
    if (this.hoverComponentId !== undefined) {
      await this.refreshComponentHighlight(this.hoverComponentId);
      return;
    }
    if (this.pinnedComponentId !== undefined) {
      await this.refreshComponentHighlight(this.pinnedComponentId);
    }
  }
  private async refreshComponentHighlight(componentId: string): Promise<void> {
    const layer = this.hoverComponentId === componentId ? "hover" : "pinned";
    const token = this.beginCommit(layer, { kind: layer, componentId });
    this.options.surface.clear();
    try {
      const result = await this.options.query.componentHighlight(componentId);
      this.commitComponentHighlight(token, componentId, result);
    } catch {
      this.commitComponentHighlight(token, componentId, undefined);
    }
  }

  private async refreshVisualContext(target: VisualTarget): Promise<void> {
    const token = this.beginCommit("visual", {
      kind: "visual",
      target: copyVisualTarget(target),
    });
    this.visualContext = undefined;
    const query = this.options.visualContextQuery;
    if (query === undefined) {
      if (this.canCommit(token)) this.showVisualContextUnavailable("refresh-unsupported");
      return;
    }
    if (!this.canCommit(token)) return;
    this.showVisualContextUnavailable("refreshing");
    let context: VisualContext | undefined;
    try {
      context = await query.visualContext(copyVisualTarget(target));
    } catch {
      if (this.canCommit(token)) this.showVisualContextUnavailable("capture-failed");
      return;
    }
    if (!this.canCommit(token)) return;
    if (context === undefined) {
      this.showVisualContextUnavailable("missing");
      return;
    }
    if (!sameVisualTarget(context.target, target)) {
      this.showVisualContextUnavailable("target-mismatch");
      return;
    }
    this.visualContext = context;
    this.options.surface.highlightVisualContext(context);
  }

  private renderBasePresentation(): void {
    if (this.disposed) return;
    if (this.hoverHighlight !== undefined) {
      this.options.surface.highlightComponent(this.hoverHighlight);
      return;
    }
    if (this.visualTarget !== undefined) {
      if (this.visualContext !== undefined) {
        this.options.surface.highlightVisualContext(this.visualContext);
      }
      return;
    }
    if (this.pinnedHighlight === undefined) this.options.surface.clear();
    else this.options.surface.highlightComponent(this.pinnedHighlight);
  }

  private showVisualContextUnavailable(reason: OverlayVisualContextUnavailableReason): void {
    const showUnavailable = this.options.surface.showVisualContextUnavailable;
    if (showUnavailable === undefined) this.options.surface.clear();
    else showUnavailable.call(this.options.surface, reason);
  }
  private publishSelection(selection: OverlaySelection): boolean {
    const callback = this.options.onSelection;
    if (callback === undefined) return true;
    try {
      callback(cloneSelection(selection));
      return true;
    } catch {
      return false;
    }
  }
  private emitReviewTransition(
    kind: OverlayReviewTransition["kind"],
    detail?: OverlaySelection | OverlayReviewCancelReason | OverlayReviewErrorReason,
  ): void {
    const callback = this.options.onReviewTransition;
    if (callback === undefined) return;
    const at = boundedNow(this.now);
    let transition: OverlayReviewTransition;
    switch (kind) {
      case "enter":
      case "active":
        transition = { kind, at };
        break;
      case "complete":
        transition = {
          kind,
          at,
          ...(typeof detail === "object" ? { selection: cloneSelection(detail) } : {}),
        };
        break;
      case "cancel":
        transition = {
          kind,
          at,
          reason: typeof detail === "string" ? (detail as OverlayReviewCancelReason) : "explicit",
        };
        break;
      case "error":
        transition = {
          kind,
          at,
          reason:
            typeof detail === "string" ? (detail as OverlayReviewErrorReason) : "review-failed",
        };
    }
    try {
      callback(transition);
    } catch {
      // Consumer notification failures cannot leave page interception active.
    }
  }

  private clearHover(): void {
    const hadHover = this.hoverComponentId !== undefined;
    this.nextRevision("hover");
    this.hoverComponentId = undefined;
    this.hoverHighlight = undefined;
    if (hadHover) this.options.onHover?.(undefined);
  }
  private invalidateCommitEpoch(): void {
    this.commitEpoch += 1;
  }
  private nextRevision(layer: OverlayCommitLayer): number {
    return ++this.revisions[layer];
  }
  private beginCommit(layer: OverlayCommitLayer, target: OverlayCommitTarget): OverlayCommitToken {
    return { epoch: this.commitEpoch, revision: this.nextRevision(layer), layer, target };
  }
  private canCommit(token: OverlayCommitToken): boolean {
    if (
      this.disposed ||
      token.epoch !== this.commitEpoch ||
      token.revision !== this.revisions[token.layer]
    ) {
      return false;
    }
    switch (token.target.kind) {
      case "hover":
        return this.hoverComponentId === token.target.componentId;
      case "pinned":
        return this.pinnedComponentId === token.target.componentId;
      case "visual":
        return (
          this.visualTarget !== undefined &&
          sameVisualTarget(this.visualTarget, token.target.target)
        );
      case "region-association":
        return this.modeController.getState().mode.kind === token.target.mode;
    }
  }
  private commitComponentHighlight(
    token: OverlayCommitToken,
    requestedComponentId: string,
    result: OverlayComponentHighlight | undefined,
  ): void {
    if (token.target.kind === "pinned") {
      this.commitPinnedHighlight(token, requestedComponentId, result);
      return;
    }
    if (!this.canCommit(token)) return;
    const highlight = copyComponentHighlight(requestedComponentId, result);
    if (!this.canCommit(token)) return;
    if (token.target.kind === "hover") {
      this.hoverHighlight = highlight;
      if (highlight === undefined) this.renderBasePresentation();
      else this.options.surface.highlightComponent(highlight);
      return;
    }
  }

  private commitPinnedHighlight(
    token: OverlayCommitToken,
    requestedComponentId: string,
    result: OverlayComponentHighlight | undefined,
  ): void {
    if (!this.canCommit(token)) return;
    const highlight = copyComponentHighlight(requestedComponentId, result);
    if (!this.canCommit(token)) return;
    this.pinnedHighlight = highlight;
    if (this.hoverComponentId === undefined) this.renderBasePresentation();
  }
  private assertActive(): void {
    if (this.disposed) throw new Error(DISPOSED_ERROR);
  }
}
export function createOverlayAgent(options: OverlayAgentOptions): OverlayAgent {
  return new OverlayAgentController(options);
}
function acceptsComponentInteraction(
  mode: OverlayMode,
): mode is Extract<OverlayMode, { kind: "inspect" | "review" }> {
  return mode.kind === "inspect" || mode.kind === "review";
}
function isReviewMode(mode: OverlayMode): boolean {
  return mode.kind === "review" || mode.kind === "region-select";
}
function boundedNow(now: () => number): number {
  try {
    const value = now();
    return Number.isSafeInteger(value) && value >= 0 ? value : Date.now();
  } catch {
    return Date.now();
  }
}
function copyComponentId(value: string | undefined): string | undefined {
  return value !== undefined &&
    value.length > 0 &&
    value.length <= MAX_COMPONENT_ID_LENGTH &&
    value.trim() === value
    ? value
    : undefined;
}
function copyComponentHighlight(
  requestedComponentId: string,
  value: OverlayComponentHighlight | undefined,
): OverlayComponentHighlight | undefined {
  if (
    value === undefined ||
    value.componentId !== requestedComponentId ||
    copyComponentId(value.componentId) === undefined
  ) {
    return undefined;
  }
  const boxes = value.boxes
    .slice(0, MAX_HIGHLIGHT_BOXES)
    .map((box) => copyRect(box))
    .filter((box): box is Rect => box !== undefined);
  if (boxes.length === 0) return undefined;
  const label =
    value.label !== undefined && value.label.length > 0
      ? value.label.slice(0, MAX_HIGHLIGHT_LABEL_LENGTH)
      : undefined;
  return {
    componentId: value.componentId,
    boxes,
    ...(label === undefined ? {} : { label }),
  };
}
function copyRect(value: Readonly<Rect> | undefined): Rect | undefined {
  if (
    value === undefined ||
    !isBoundedCoordinate(value.x) ||
    !isBoundedCoordinate(value.y) ||
    !Number.isFinite(value.width) ||
    value.width <= 0 ||
    value.width > MAX_SELECTION_COORDINATE ||
    !Number.isFinite(value.height) ||
    value.height <= 0 ||
    value.height > MAX_SELECTION_COORDINATE
  ) {
    return undefined;
  }
  return { x: value.x, y: value.y, width: value.width, height: value.height };
}
function copySelectionPoint(
  value: Readonly<OverlaySelectionPoint> | undefined,
): OverlaySelectionPoint | undefined {
  if (
    value === undefined ||
    !isBoundedCoordinate(value.viewport.x) ||
    !isBoundedCoordinate(value.viewport.y) ||
    !isBoundedCoordinate(value.page.x) ||
    !isBoundedCoordinate(value.page.y)
  ) {
    return undefined;
  }
  return {
    viewport: { x: value.viewport.x, y: value.viewport.y },
    page: { x: value.page.x, y: value.page.y },
  };
}
function selectionGeometry(
  box: Readonly<Rect> | undefined,
  point: OverlaySelectionPoint | undefined,
): OverlaySelectionGeometry {
  const viewport = copyRect(box);
  if (viewport === undefined) {
    return { status: "missing", reason: box === undefined ? "highlight-unavailable" : "invalid" };
  }
  if (point === undefined) return { status: "missing", reason: "highlight-unavailable" };
  const page = copyRect({
    x: viewport.x + (point.page.x - point.viewport.x),
    y: viewport.y + (point.page.y - point.viewport.y),
    width: viewport.width,
    height: viewport.height,
  });
  return page === undefined
    ? { status: "missing", reason: "invalid" }
    : { status: "available", viewport, page };
}
function cloneSelection(selection: OverlaySelection): OverlaySelection {
  if (selection.kind === "region") {
    return {
      kind: "region",
      rect: { ...selection.rect },
      pageRect: { ...selection.pageRect },
      coordinateSpace: "viewport",
      mode: "review",
      association: cloneAssociation(selection.association),
      selectedAt: selection.selectedAt,
    };
  }
  const geometry: OverlaySelectionGeometry =
    selection.geometry.status === "available"
      ? {
          status: "available",
          viewport: { ...selection.geometry.viewport },
          page: { ...selection.geometry.page },
        }
      : { ...selection.geometry };
  return {
    kind: "component",
    mode: selection.mode,
    association: cloneAssociation(selection.association),
    geometry,
    ...(selection.componentId === undefined ? {} : { componentId: selection.componentId }),
    ...(selection.box === undefined ? {} : { box: { ...selection.box } }),
    ...(selection.pageBox === undefined ? {} : { pageBox: { ...selection.pageBox } }),
    ...(selection.point === undefined
      ? {}
      : {
          point: {
            viewport: { ...selection.point.viewport },
            page: { ...selection.point.page },
          },
        }),
    selectedAt: selection.selectedAt,
  };
}
function cloneAssociation(association: OverlaySelectionAssociation): OverlaySelectionAssociation {
  return { ...association };
}
function isBoundedCoordinate(value: number): boolean {
  return Number.isFinite(value) && Math.abs(value) <= MAX_SELECTION_COORDINATE;
}
function copyVisualTarget(target: VisualTarget): VisualTarget {
  switch (target.type) {
    case "component":
      return { type: "component", componentId: target.componentId };
    case "element":
      return { type: "element", elementId: target.elementId };
    case "region":
      return { type: "region", rect: { ...target.rect } };
  }
}
function sameVisualTarget(left: VisualTarget, right: VisualTarget): boolean {
  if (left.type !== right.type) return false;
  switch (left.type) {
    case "component":
      return right.type === "component" && left.componentId === right.componentId;
    case "element":
      return right.type === "element" && left.elementId === right.elementId;
    case "region":
      return right.type === "region" && sameRect(left.rect, right.rect);
  }
}
function sameRect(left: Readonly<Rect>, right: Readonly<Rect>): boolean {
  return (
    left.x === right.x &&
    left.y === right.y &&
    left.width === right.width &&
    left.height === right.height
  );
}
