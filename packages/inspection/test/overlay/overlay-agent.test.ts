import type { VisualContext } from "@dancingai/inspection-contracts/values";
import { describe, expect, it, vi } from "vitest";
import type {
  OverlayComponentHighlight,
  OverlayInteractionDelegate,
  OverlayInteractionPort,
  OverlaySurfacePort,
} from "../../src/overlay/contracts.js";
import * as publicOverlay from "../../src/overlay/index.js";
import { createOverlayAgent } from "../../src/overlay/model/overlay-agent.js";

const CHECKOUT_HIGHLIGHT: OverlayComponentHighlight = {
  componentId: "component-checkout",
  boxes: [{ x: 10, y: 20, width: 120, height: 40 }],
  label: "CheckoutPanel",
};

describe("OverlayAgentController", () => {
  it("keeps the runtime root limited to public browser factories, shared layers and neutral projection", () => {
    expect(Object.keys(publicOverlay)).toEqual([
      "createBrowserCssWorkspace",
      "createBrowserHtmlInspectionDetails",
      "createBrowserOverlayAgent",
      "INSPECTION_LAYERS",
      "createBrowserComponentExploration",
      "createBrowserStructureExploration",
      "projectExplorationComponents",
    ]);
  });

  it("turns hover and click gestures into component highlights and selection evidence", async () => {
    const fixture = createFixture();
    const onHover = vi.fn();
    const onSelection = vi.fn();
    const agent = createOverlayAgent({
      query: fixture.query,
      interaction: fixture.interaction,
      surface: fixture.surface,
      now: () => 123,
      onHover,
      onSelection,
    });

    agent.enableInspectMode();
    fixture.delegate().hoverComponent("component-checkout");
    await vi.waitFor(() => {
      expect(fixture.surface.highlightComponent).toHaveBeenCalledWith(CHECKOUT_HIGHLIGHT);
    });

    fixture.delegate().selectComponent("component-checkout", {
      viewport: { x: 20, y: 30 },
      page: { x: 120, y: 230 },
    });
    await vi.waitFor(() => {
      expect(onSelection).toHaveBeenCalledWith({
        kind: "component",
        componentId: "component-checkout",
        mode: "inspect",
        box: CHECKOUT_HIGHLIGHT.boxes[0],
        pageBox: { x: 110, y: 220, width: 120, height: 40 },
        geometry: {
          status: "available",
          viewport: CHECKOUT_HIGHLIGHT.boxes[0],
          page: { x: 110, y: 220, width: 120, height: 40 },
        },
        association: { status: "associated", componentId: "component-checkout" },
        point: {
          viewport: { x: 20, y: 30 },
          page: { x: 120, y: 230 },
        },
        selectedAt: 123,
      });
    });

    fixture.delegate().hoverComponent(undefined);
    expect(onHover).toHaveBeenLastCalledWith(undefined);
    expect(fixture.surface.highlightComponent).toHaveBeenLastCalledWith(CHECKOUT_HIGHLIGHT);

    fixture.delegate().viewportChanged?.("scroll");
    await vi.waitFor(() => {
      expect(fixture.query.componentHighlight).toHaveBeenCalledTimes(3);
    });
    agent.dispose();
  });

  it("drops stale hover rendering without dropping a committed click selection", async () => {
    const firstHover = deferred<OverlayComponentHighlight | undefined>();
    const selection = deferred<OverlayComponentHighlight | undefined>();
    const latestHover = deferred<OverlayComponentHighlight | undefined>();
    const fixture = createFixture(
      vi
        .fn()
        .mockImplementationOnce(() => firstHover.promise)
        .mockImplementationOnce(() => selection.promise)
        .mockImplementationOnce(() => latestHover.promise),
    );
    const onSelection = vi.fn();
    const agent = createOverlayAgent({
      query: fixture.query,
      interaction: fixture.interaction,
      surface: fixture.surface,
      onSelection,
    });
    agent.enableInspectMode();

    fixture.delegate().hoverComponent("component-old");
    fixture.delegate().selectComponent("component-checkout");
    expect(onSelection).toHaveBeenCalledTimes(1);
    fixture.delegate().hoverComponent("component-new");

    selection.resolve(CHECKOUT_HIGHLIGHT);
    await Promise.resolve();
    expect(fixture.surface.highlightComponent).not.toHaveBeenCalled();

    const newHighlight = { ...CHECKOUT_HIGHLIGHT, componentId: "component-new" };
    latestHover.resolve(newHighlight);
    await vi.waitFor(() => {
      expect(fixture.surface.highlightComponent).toHaveBeenCalledWith(newHighlight);
    });

    firstHover.resolve({ ...CHECKOUT_HIGHLIGHT, componentId: "component-old" });
    await Promise.resolve();
    expect(fixture.surface.highlightComponent).toHaveBeenCalledTimes(1);
    agent.dispose();
  });

  it("blocks a late selection highlight after a programmatic target replacement", async () => {
    const selection = deferred<OverlayComponentHighlight | undefined>();
    const programmatic = deferred<OverlayComponentHighlight | undefined>();
    const fixture = createFixture(
      vi
        .fn()
        .mockImplementationOnce(() => selection.promise)
        .mockImplementationOnce(() => programmatic.promise),
    );
    const agent = createOverlayAgent({
      query: fixture.query,
      interaction: fixture.interaction,
      surface: fixture.surface,
    });
    agent.enableInspectMode();

    fixture.delegate().selectComponent("component-old");
    const replacement = agent.highlightComponent("component-new");
    programmatic.resolve({
      componentId: "component-new",
      boxes: [{ x: 20, y: 30, width: 80, height: 24 }],
    });
    await replacement;
    selection.resolve({
      componentId: "component-old",
      boxes: [{ x: 1, y: 2, width: 40, height: 16 }],
    });
    await Promise.resolve();

    expect(fixture.surface.highlightComponent).toHaveBeenCalledTimes(1);
    expect(fixture.surface.highlightComponent).toHaveBeenLastCalledWith({
      componentId: "component-new",
      boxes: [{ x: 20, y: 30, width: 80, height: 24 }],
    });
    agent.dispose();
  });

  it("publishes region evidence and disposes pending work exactly once", async () => {
    const pending = deferred<OverlayComponentHighlight | undefined>();
    const fixture = createFixture(vi.fn(() => pending.promise));
    const onSelection = vi.fn();
    const agent = createOverlayAgent({
      query: fixture.query,
      interaction: fixture.interaction,
      surface: fixture.surface,
      now: () => 456,
      onSelection,
    });
    const listener = vi.fn();
    agent.subscribeState(listener);

    agent.enableReviewMode();
    agent.startRegionSelect();
    fixture.query.componentAtPoint.mockResolvedValue("component-region");
    fixture.delegate().selectRegion(
      { x: 5, y: 6, width: 30, height: 40 },
      {
        selection: { x: 5, y: 6, width: 30, height: 40 },
        pageSelection: { x: 105, y: 206, width: 30, height: 40 },
        center: {
          viewport: { x: 20, y: 26 },
          page: { x: 120, y: 226 },
        },
      },
    );
    await vi.waitFor(() => {
      expect(onSelection).toHaveBeenCalledWith({
        kind: "region",
        rect: { x: 5, y: 6, width: 30, height: 40 },
        pageRect: { x: 105, y: 206, width: 30, height: 40 },
        coordinateSpace: "viewport",
        mode: "review",
        association: { status: "associated", componentId: "component-region" },
        selectedAt: 456,
      });
    });
    expect(agent.getState().mode.kind).toBe("review");

    const highlightPromise = agent.highlightComponent("component-checkout");
    agent.dispose();
    agent.dispose();
    pending.resolve(CHECKOUT_HIGHLIGHT);
    await highlightPromise;

    expect(fixture.interaction.dispose).toHaveBeenCalledTimes(1);
    expect(fixture.surface.dispose).toHaveBeenCalledTimes(1);
    expect(fixture.surface.highlightComponent).not.toHaveBeenCalled();
    expect(listener).toHaveBeenLastCalledWith({
      lifecycle: "disposed",
      mode: { kind: "idle", pointerPolicy: "pass-through" },
    });
    expect(() => agent.enableInspectMode()).toThrowError("Overlay agent is disposed.");
  });

  it("publishes explicit Review transitions and restores pass-through on terminal paths", async () => {
    const fixture = createFixture();
    const onSelection = vi.fn();
    const onReviewTransition = vi.fn();
    const agent = createOverlayAgent({
      query: fixture.query,
      interaction: fixture.interaction,
      surface: fixture.surface,
      now: () => 789,
      onSelection,
      onReviewTransition,
    });

    agent.enableReviewMode();
    fixture.delegate().hoverComponent("component-checkout");
    await vi.waitFor(() => {
      expect(fixture.surface.highlightComponent).toHaveBeenCalledWith(CHECKOUT_HIGHLIGHT);
    });
    fixture.delegate().selectComponent("component-checkout", {
      viewport: { x: 20, y: 30 },
      page: { x: 120, y: 230 },
    });
    agent.completeReview();

    expect(agent.getState().mode).toEqual({ kind: "idle", pointerPolicy: "pass-through" });
    expect(onReviewTransition.mock.calls.map(([transition]) => transition.kind)).toEqual([
      "enter",
      "active",
      "complete",
    ]);
    expect(onReviewTransition).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: "complete",
        at: 789,
        selection: expect.objectContaining({
          kind: "component",
          association: { status: "associated", componentId: "component-checkout" },
        }),
      }),
    );

    agent.enableReviewMode();
    agent.reset();
    expect(agent.getState().mode.kind).toBe("idle");
    expect(onReviewTransition).toHaveBeenLastCalledWith({
      kind: "cancel",
      at: 789,
      reason: "session-loss",
    });
    expect(fixture.surface.clear).toHaveBeenCalled();

    agent.enableReviewMode();
    agent.failReview("review-failed");
    expect(agent.getState().mode.kind).toBe("idle");
    expect(onReviewTransition).toHaveBeenLastCalledWith({
      kind: "error",
      at: 789,
      reason: "review-failed",
    });
    agent.dispose();
  });

  it("keeps missing association explicit and fails a Review query closed", () => {
    const fixture = createFixture();
    const onSelection = vi.fn();
    const onReviewTransition = vi.fn();
    const agent = createOverlayAgent({
      query: fixture.query,
      interaction: fixture.interaction,
      surface: fixture.surface,
      now: () => 900,
      onSelection,
      onReviewTransition,
    });

    agent.enableReviewMode();
    fixture
      .delegate()
      .selectComponent(
        undefined,
        { viewport: { x: 4, y: 5 }, page: { x: 104, y: 205 } },
        "no-component",
      );
    expect(onSelection).toHaveBeenLastCalledWith({
      kind: "component",
      mode: "review",
      association: { status: "missing", reason: "no-component" },
      geometry: { status: "missing", reason: "highlight-unavailable" },
      point: { viewport: { x: 4, y: 5 }, page: { x: 104, y: 205 } },
      selectedAt: 900,
    });
    expect(agent.getState().mode.kind).toBe("review");

    fixture
      .delegate()
      .selectComponent(
        undefined,
        { viewport: { x: 6, y: 7 }, page: { x: 106, y: 207 } },
        "query-failed",
      );
    expect(agent.getState().mode.kind).toBe("idle");
    expect(onReviewTransition).toHaveBeenLastCalledWith({
      kind: "error",
      at: 900,
      reason: "component-query-failed",
    });
    agent.dispose();
  });

  it("rejects mismatched or failed component highlights without retaining stale boxes", async () => {
    const mismatch = { ...CHECKOUT_HIGHLIGHT, componentId: "component-other" };
    const componentHighlight = vi
      .fn()
      .mockResolvedValueOnce(CHECKOUT_HIGHLIGHT)
      .mockResolvedValueOnce(mismatch)
      .mockRejectedValueOnce(new Error("refresh failed"));
    const fixture = createFixture(componentHighlight);
    const agent = createOverlayAgent({
      query: fixture.query,
      interaction: fixture.interaction,
      surface: fixture.surface,
    });

    await agent.highlightComponent("component-checkout");
    expect(fixture.surface.highlightComponent).toHaveBeenCalledTimes(1);
    await agent.highlightComponent("component-checkout");
    expect(fixture.surface.highlightComponent).toHaveBeenCalledTimes(1);
    expect(fixture.surface.clear).toHaveBeenCalled();

    fixture.delegate().viewportChanged?.("scroll");
    await vi.waitFor(() => {
      expect(componentHighlight).toHaveBeenCalledTimes(3);
    });
    expect(fixture.surface.highlightComponent).toHaveBeenCalledTimes(1);
    agent.dispose();
  });

  it("clears stale visual layers and renders only the newest viewport refresh", async () => {
    const first = deferred<VisualContext | undefined>();
    const second = deferred<VisualContext | undefined>();
    const fixture = createFixture();
    const visualContextQuery = {
      visualContext: vi
        .fn()
        .mockImplementationOnce(() => first.promise)
        .mockImplementationOnce(() => second.promise),
    };
    const agent = createOverlayAgent({
      query: fixture.query,
      visualContextQuery,
      interaction: fixture.interaction,
      surface: fixture.surface,
    });
    const initial = visualContext(101, 10);
    const stale = visualContext(102, 20);
    const current = visualContext(103, 30);

    agent.highlightVisualContext(initial);
    fixture.delegate().viewportChanged?.("scroll");
    fixture.delegate().viewportChanged?.("resize");
    expect(fixture.surface.showVisualContextUnavailable).toHaveBeenNthCalledWith(1, "refreshing");
    expect(fixture.surface.showVisualContextUnavailable).toHaveBeenNthCalledWith(2, "refreshing");
    expect(visualContextQuery.visualContext).toHaveBeenCalledTimes(2);
    expect(visualContextQuery.visualContext).toHaveBeenCalledWith({
      type: "component",
      componentId: "component-checkout",
    });

    first.resolve(stale);
    await Promise.resolve();
    expect(fixture.surface.highlightVisualContext).toHaveBeenCalledTimes(1);

    second.resolve(current);
    await vi.waitFor(() => {
      expect(fixture.surface.highlightVisualContext).toHaveBeenLastCalledWith(current);
    });
    expect(fixture.surface.highlightVisualContext).toHaveBeenCalledTimes(2);
    agent.dispose();
  });

  it("marks viewport refresh unsupported instead of retaining stale visual geometry", () => {
    const fixture = createFixture();
    const agent = createOverlayAgent({
      query: fixture.query,
      interaction: fixture.interaction,
      surface: fixture.surface,
    });
    agent.highlightVisualContext(visualContext(101, 10));

    fixture.delegate().viewportChanged?.("scroll");

    expect(fixture.surface.showVisualContextUnavailable).toHaveBeenCalledWith(
      "refresh-unsupported",
    );
    expect(fixture.query.componentHighlight).not.toHaveBeenCalled();
    agent.dispose();
  });
});

function visualContext(capturedAt: number, x: number): VisualContext {
  return {
    target: { type: "component", componentId: "component-checkout" },
    viewport: { width: 800, height: 600, deviceScaleFactor: 2 },
    componentBox: {
      id: "component-checkout-box",
      visible: true,
      x,
      y: 20,
      width: 120,
      height: 40,
    },
    capturedAt,
  };
}

function createFixture(componentHighlight = vi.fn(async () => CHECKOUT_HIGHLIGHT)): {
  readonly query: {
    componentAtPoint: ReturnType<typeof vi.fn>;
    componentHighlight: ReturnType<typeof vi.fn>;
  };
  readonly interaction: OverlayInteractionPort & {
    setMode: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
  };
  readonly surface: OverlaySurfacePort & {
    highlightComponent: ReturnType<typeof vi.fn>;
    highlightVisualContext: ReturnType<typeof vi.fn>;
    showRegionSelection: ReturnType<typeof vi.fn>;
    showVisualContextUnavailable: ReturnType<typeof vi.fn>;
    showAnomalies: ReturnType<typeof vi.fn>;
    clear: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
  };
  delegate(): OverlayInteractionDelegate;
} {
  let currentDelegate: OverlayInteractionDelegate | undefined;
  const interaction = {
    setMode: vi.fn((_mode, delegate: OverlayInteractionDelegate) => {
      currentDelegate = delegate;
    }),
    dispose: vi.fn(),
  };
  const surface = {
    highlightComponent: vi.fn(),
    highlightVisualContext: vi.fn(),
    showRegionSelection: vi.fn(),
    showVisualContextUnavailable: vi.fn(),
    showAnomalies: vi.fn(),
    clear: vi.fn(),
    dispose: vi.fn(),
  };
  return {
    query: {
      componentAtPoint: vi.fn(),
      componentHighlight,
    },
    interaction,
    surface,
    delegate() {
      if (currentDelegate === undefined) throw new Error("Interaction delegate was not installed.");
      return currentDelegate;
    },
  };
}

function deferred<T>(): {
  readonly promise: Promise<T>;
  resolve(value: T): void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}
