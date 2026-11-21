import { describe, expect, it, vi } from "vitest";
import { OverlayModeController } from "../../src/overlay/model/overlay-mode-controller.js";

describe("OverlayModeController", () => {
  it("keeps idle transparent and explicit inspect blocking", () => {
    const controller = new OverlayModeController();

    expect(controller.getState()).toEqual({
      lifecycle: "active",
      mode: { kind: "idle", pointerPolicy: "pass-through" },
    });

    controller.enableInspectMode();

    expect(controller.getState().mode).toEqual({
      kind: "inspect",
      pointerPolicy: "block",
    });
  });

  it("limits blocking region selection to Review mode", () => {
    const controller = new OverlayModeController();

    expect(() => controller.startRegionSelect()).toThrowError(
      "Region selection can only start from Review mode.",
    );

    controller.enableReviewMode();
    expect(controller.getState().mode).toEqual({
      kind: "review",
      pointerPolicy: "block",
    });

    controller.startRegionSelect();
    expect(controller.getState().mode).toEqual({
      kind: "region-select",
      pointerPolicy: "block",
      returnMode: "review",
    });

    controller.cancel();
    expect(controller.getState().mode.kind).toBe("idle");
  });

  it("makes Review completion, failure, and reset terminal pass-through transitions", () => {
    const controller = new OverlayModeController();

    controller.enableReviewMode();
    controller.completeReview();
    expect(controller.getState().mode.kind).toBe("idle");

    controller.enableReviewMode();
    controller.failReview();
    expect(controller.getState().mode.kind).toBe("idle");

    controller.enableInspectMode();
    controller.reset();
    expect(controller.getState().mode.kind).toBe("idle");
    expect(() => controller.completeReview()).toThrowError("No Review mode is active.");
  });

  it("publishes transitions and terminates subscriptions on disposal", () => {
    const controller = new OverlayModeController();
    const listener = vi.fn();
    controller.subscribe(listener);

    controller.enableInspectMode();
    controller.dispose();
    controller.dispose();

    expect(listener).toHaveBeenCalledTimes(2);
    expect(controller.getState()).toEqual({
      lifecycle: "disposed",
      mode: { kind: "idle", pointerPolicy: "pass-through" },
    });
    expect(() => controller.enableInspectMode()).toThrowError(
      "Overlay mode controller is disposed.",
    );
  });
});
