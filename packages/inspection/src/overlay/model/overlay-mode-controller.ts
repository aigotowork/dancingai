import type { OverlayMode, OverlayState, OverlayStateListener } from "../contracts.js";

const IDLE_MODE = {
  kind: "idle",
  pointerPolicy: "pass-through",
} as const satisfies OverlayMode;

const INSPECT_MODE = {
  kind: "inspect",
  pointerPolicy: "block",
} as const satisfies OverlayMode;

const REVIEW_MODE = {
  kind: "review",
  pointerPolicy: "block",
} as const satisfies OverlayMode;

const REGION_SELECT_MODE = {
  kind: "region-select",
  pointerPolicy: "block",
  returnMode: "review",
} as const satisfies OverlayMode;

/**
 * Pure lifecycle and interaction-mode state machine. It deliberately has no DOM or
 * rendering behavior, so downstream implementations cannot mistake this boundary for
 * a working overlay surface.
 */
export class OverlayModeController {
  private state: OverlayState = {
    lifecycle: "active",
    mode: IDLE_MODE,
  };

  private readonly listeners = new Set<OverlayStateListener>();

  getState(): OverlayState {
    return this.state;
  }

  subscribe(listener: OverlayStateListener): () => void {
    this.assertActive();
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  enableInspectMode(): void {
    this.transitionTo(INSPECT_MODE);
  }

  disableInspectMode(): void {
    this.assertActive();
    if (this.state.mode.kind === "inspect") {
      this.setActiveMode(IDLE_MODE);
    }
  }

  enableReviewMode(): void {
    this.transitionTo(REVIEW_MODE);
  }

  disableReviewMode(): void {
    this.assertActive();
    if (this.state.mode.kind === "review" || this.state.mode.kind === "region-select") {
      this.setActiveMode(IDLE_MODE);
    }
  }

  startRegionSelect(): void {
    this.assertActive();
    if (this.state.mode.kind === "region-select") {
      return;
    }
    if (this.state.mode.kind !== "review") {
      throw new Error("Region selection can only start from Review mode.");
    }
    this.setActiveMode(REGION_SELECT_MODE);
  }

  finishRegionSelect(): void {
    this.assertActive();
    if (this.state.mode.kind !== "region-select") {
      throw new Error("No region selection is active.");
    }
    this.setActiveMode(REVIEW_MODE);
  }

  completeReview(): void {
    this.assertActive();
    if (this.state.mode.kind !== "review" && this.state.mode.kind !== "region-select") {
      throw new Error("No Review mode is active.");
    }
    this.setActiveMode(IDLE_MODE);
  }

  failReview(): void {
    this.completeReview();
  }

  cancel(): void {
    this.assertActive();
    switch (this.state.mode.kind) {
      case "idle":
        return;
      case "inspect":
      case "review":
      case "region-select":
        this.setActiveMode(IDLE_MODE);
    }
  }

  reset(): void {
    this.assertActive();
    if (this.state.mode.kind !== "idle") this.setActiveMode(IDLE_MODE);
  }

  dispose(): void {
    if (this.state.lifecycle === "disposed") {
      return;
    }

    this.state = {
      lifecycle: "disposed",
      mode: IDLE_MODE,
    };
    this.emit();
    this.listeners.clear();
  }

  private transitionTo(mode: OverlayMode): void {
    this.assertActive();
    if (this.state.mode.kind !== mode.kind) {
      this.setActiveMode(mode);
    }
  }

  private setActiveMode(mode: OverlayMode): void {
    this.state = {
      lifecycle: "active",
      mode,
    };
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private assertActive(): void {
    if (this.state.lifecycle === "disposed") {
      throw new Error("Overlay mode controller is disposed.");
    }
  }
}
