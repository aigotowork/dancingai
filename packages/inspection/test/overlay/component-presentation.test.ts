import { describe, expect, it, vi } from "vitest";
import type {
  OverlayAgentOptions,
  OverlayComponentHighlight,
  OverlayComponentQueryPort,
  OverlayInteractionDelegate,
} from "../../src/overlay/contracts.js";
import { OverlayAgentController } from "../../src/overlay/model/overlay-agent.js";

const highlight = (id: string): OverlayComponentHighlight => ({
  componentId: id,
  boxes: [{ x: 10, y: 20, width: 100, height: 40 }],
});

function deferred<T>() {
  let resolve: (value: T) => void = () => {
    throw new Error("Deferred not initialized");
  };
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function fixture(
  query: (id: string) => Promise<OverlayComponentHighlight | undefined> = async (id) =>
    highlight(id),
  onHover?: (id: string | undefined) => void,
  options: Pick<OverlayAgentOptions, "onSelection"> & {
    componentAtPoint?: OverlayComponentQueryPort["componentAtPoint"];
  } = {},
) {
  let visible: string | undefined;
  let delegate: OverlayInteractionDelegate | undefined;
  const surface = {
    highlightComponent: vi.fn((value: OverlayComponentHighlight) => {
      visible = value.componentId;
    }),
    highlightVisualContext: vi.fn(),
    showAnomalies: vi.fn(),
    clear: vi.fn(() => {
      visible = undefined;
    }),
    dispose: vi.fn(() => {
      visible = undefined;
    }),
  };
  const agent = new OverlayAgentController({
    query: {
      componentAtPoint: options.componentAtPoint ?? (async () => undefined),
      componentHighlight: query,
    },
    interaction: {
      setMode: (_mode, next) => {
        delegate = next;
      },
      dispose: vi.fn(),
    },
    surface,
    ...(onHover === undefined ? {} : { onHover }),
    ...(options.onSelection === undefined ? {} : { onSelection: options.onSelection }),
  });
  return {
    agent,
    surface,
    visible: () => visible,
    input: () => {
      if (delegate === undefined) throw new Error("Missing interaction delegate");
      return delegate;
    },
  };
}

describe("owned component presentation", () => {
  it("keeps confirmed paint on pointer leave, then withdraws it before a new Pick without restoring it on cancel", async () => {
    const f = fixture();
    const current = f.agent.acquireComponentPresentation();
    f.agent.enableInspectMode();
    await current.highlightComponent("form");
    f.input().hoverComponent(undefined);
    expect(f.visible()).toBe("form");
    current.dispose();
    f.agent.enableInspectMode();
    expect(f.visible()).toBeUndefined();
    f.input().hoverComponent("header");
    await vi.waitFor(() => expect(f.visible()).toBe("header"));
    f.agent.cancel();
    expect(f.visible()).toBeUndefined();
    expect(f.agent.getState().mode.kind).toBe("idle");
    f.agent.dispose();
  });

  it("rejects a withdrawn query and old disposal after same-ID re-entry", async () => {
    const oldQuery = deferred<OverlayComponentHighlight | undefined>();
    const query = vi
      .fn()
      .mockReturnValueOnce(oldQuery.promise)
      .mockResolvedValue(highlight("form"));
    const f = fixture(query);
    const first = f.agent.acquireComponentPresentation();
    const pending = first.highlightComponent("form");
    first.dispose();
    const second = f.agent.acquireComponentPresentation();
    await second.highlightComponent("form");
    const paints = f.surface.highlightComponent.mock.calls.length;
    oldQuery.resolve(highlight("form"));
    await pending;
    first.dispose();
    expect(f.visible()).toBe("form");
    expect(f.surface.highlightComponent).toHaveBeenCalledTimes(paints);
    await expect(first.highlightComponent("form")).rejects.toThrow("disposed");
    second.dispose();
    expect(f.visible()).toBeUndefined();
    f.agent.dispose();
  });

  it.each(["owned", "legacy", "gesture"] as const)(
    "does not let a superseded owner remove the same ID painted by %s",
    async (replacement) => {
      const f = fixture();
      const first = f.agent.acquireComponentPresentation();
      await first.highlightComponent("form");
      if (replacement === "owned")
        await f.agent.acquireComponentPresentation().highlightComponent("form");
      else if (replacement === "legacy") await f.agent.highlightComponent("form");
      else {
        f.agent.enableInspectMode();
        f.input().selectComponent("form");
        await vi.waitFor(() => expect(f.surface.highlightComponent).toHaveBeenCalledTimes(2));
      }
      first.dispose();
      expect(f.visible()).toBe("form");
      f.agent.dispose();
    },
  );

  it("does not erase another active hover when its own base pin is released", async () => {
    const f = fixture();
    const current = f.agent.acquireComponentPresentation();
    await current.highlightComponent("form");
    f.agent.enableInspectMode();
    f.input().hoverComponent("header");
    await vi.waitFor(() => expect(f.visible()).toBe("header"));
    current.dispose();
    expect(f.visible()).toBe("header");
    f.agent.cancel();
    expect(f.visible()).toBeUndefined();
    f.agent.dispose();
  });

  it("does not revive released paint after a viewport refresh or reset", async () => {
    const refresh = deferred<OverlayComponentHighlight | undefined>();
    const query = vi
      .fn()
      .mockResolvedValueOnce(highlight("form"))
      .mockReturnValueOnce(refresh.promise);
    const f = fixture(query);
    const current = f.agent.acquireComponentPresentation();
    await current.highlightComponent("form");
    f.input().viewportChanged?.("scroll");
    current.dispose();
    f.agent.reset();
    refresh.resolve(highlight("form"));
    await Promise.resolve();
    expect(f.visible()).toBeUndefined();
    f.agent.dispose();
    current.dispose();
    await expect(current.highlightComponent("form")).rejects.toThrow("disposed");
  });

  it("honors synchronous withdrawal from a hover notification before requesting new geometry", async () => {
    const query = vi.fn(async (id: string) => highlight(id));
    let withdraw: (() => void) | undefined;
    const f = fixture(query, (id) => {
      if (id === undefined) withdraw?.();
    });
    f.agent.enableInspectMode();
    f.input().hoverComponent("header");
    await vi.waitFor(() => expect(f.visible()).toBe("header"));
    const current = f.agent.acquireComponentPresentation();
    withdraw = () => current.dispose();
    await current.highlightComponent("form");
    expect(query).not.toHaveBeenCalledWith("form");
    expect(f.visible()).toBeUndefined();
    f.agent.dispose();
  });

  it.each(["owned", "legacy"] as const)(
    "preserves another %s pin when input control is released, but still clears it on session reset",
    async (kind) => {
      const f = fixture();
      f.agent.enableInspectMode();
      if (kind === "owned")
        await f.agent.acquireComponentPresentation().highlightComponent("other");
      else await f.agent.highlightComponent("other");
      f.agent.releaseInteraction();
      expect(f.agent.getState().mode.kind).toBe("idle");
      expect(f.visible()).toBe("other");
      f.agent.releaseInteraction();
      expect(f.visible()).toBe("other");
      f.agent.reset();
      expect(f.visible()).toBeUndefined();
      f.agent.dispose();
    },
  );

  it("withdraws only a gesture pin and its delayed geometry when input control is released after disable", async () => {
    const pending = deferred<OverlayComponentHighlight | undefined>();
    const f = fixture(() => pending.promise);
    f.agent.enableInspectMode();
    f.input().selectComponent("form");
    f.agent.disableInspectMode();
    f.agent.releaseInteraction();
    pending.resolve(highlight("form"));
    await Promise.resolve();
    expect(f.visible()).toBeUndefined();
    expect(f.surface.highlightComponent).not.toHaveBeenCalled();
    f.agent.dispose();
  });

  it.each(["owned", "legacy"] as const)(
    "preserves an in-flight %s replacement across input release without another query",
    async (kind) => {
      const pending = deferred<OverlayComponentHighlight | undefined>();
      const query = vi
        .fn()
        .mockResolvedValueOnce(highlight("old-gesture"))
        .mockReturnValueOnce(pending.promise);
      const f = fixture(query);
      f.agent.enableInspectMode();
      f.input().selectComponent("old-gesture");
      await vi.waitFor(() => expect(f.visible()).toBe("old-gesture"));
      const owned = kind === "owned" ? f.agent.acquireComponentPresentation() : undefined;
      const highlightB =
        owned === undefined
          ? f.agent.highlightComponent("replacement")
          : owned.highlightComponent("replacement");
      f.agent.releaseInteraction();
      expect(f.agent.getState().mode.kind).toBe("idle");
      expect(f.visible()).toBeUndefined();
      pending.resolve(highlight("replacement"));
      await highlightB;
      expect(f.visible()).toBe("replacement");
      expect(query).toHaveBeenCalledTimes(2);
      f.agent.reset();
      expect(f.visible()).toBeUndefined();
      owned?.dispose();
      f.agent.dispose();
    },
  );

  it("rejects released hover work across same-ID re-entry", async () => {
    const oldHover = deferred<OverlayComponentHighlight | undefined>();
    const nextHover = deferred<OverlayComponentHighlight | undefined>();
    const query = vi
      .fn()
      .mockReturnValueOnce(oldHover.promise)
      .mockReturnValueOnce(nextHover.promise);
    const f = fixture(query);
    f.agent.enableInspectMode();
    f.input().hoverComponent("same");
    f.agent.releaseInteraction();
    f.agent.enableInspectMode();
    f.input().hoverComponent("same");
    oldHover.resolve(highlight("same"));
    await Promise.resolve();
    expect(f.visible()).toBeUndefined();
    nextHover.resolve(highlight("same"));
    await vi.waitFor(() => expect(f.visible()).toBe("same"));
    f.agent.dispose();
  });

  it("does not publish a released region association into a new region gesture", async () => {
    const oldAssociation = deferred<string | undefined>();
    const onSelection = vi.fn();
    const f = fixture(undefined, undefined, {
      componentAtPoint: () => oldAssociation.promise,
      onSelection,
    });
    f.agent.enableReviewMode();
    f.agent.startRegionSelect();
    const rect = { x: 0, y: 0, width: 30, height: 30 };
    f.input().selectRegion(rect, {
      selection: rect,
      pageSelection: rect,
      center: { viewport: { x: 15, y: 15 }, page: { x: 15, y: 15 } },
    });
    f.agent.releaseInteraction();
    f.agent.enableReviewMode();
    f.agent.startRegionSelect();
    oldAssociation.resolve("old");
    await Promise.resolve();
    expect(onSelection).not.toHaveBeenCalled();
    expect(f.agent.getState().mode.kind).toBe("region-select");
    f.agent.dispose();
  });

  it("does not withdraw a new input gesture installed synchronously during release", async () => {
    const f = fixture();
    f.agent.enableInspectMode();
    f.input().selectComponent("old");
    await vi.waitFor(() => expect(f.visible()).toBe("old"));
    let reenter = true;
    const unsubscribe = f.agent.subscribeState((state) => {
      if (!reenter || state.mode.kind !== "idle") return;
      reenter = false;
      f.agent.enableInspectMode();
      f.input().selectComponent("new");
    });
    f.agent.releaseInteraction();
    await vi.waitFor(() => expect(f.visible()).toBe("new"));
    expect(f.agent.getState().mode.kind).toBe("inspect");
    unsubscribe();
    f.agent.releaseInteraction();
    expect(f.visible()).toBeUndefined();
    f.agent.dispose();
  });

  it.each(["reset", "mode-replacement", "target-replacement"] as const)(
    "still rejects a preserved query after a real %s boundary",
    async (boundary) => {
      const pending = deferred<OverlayComponentHighlight | undefined>();
      const query = vi
        .fn()
        .mockReturnValueOnce(pending.promise)
        .mockResolvedValue(highlight("next"));
      const f = fixture(query);
      f.agent.enableInspectMode();
      const owned = f.agent.acquireComponentPresentation();
      const highlightB = owned.highlightComponent("replacement");
      f.agent.releaseInteraction();
      if (boundary === "reset") f.agent.reset();
      else if (boundary === "mode-replacement") f.agent.enableReviewMode();
      else await f.agent.highlightComponent("next");
      const paints = f.surface.highlightComponent.mock.calls.length;
      pending.resolve(highlight("replacement"));
      await highlightB;
      expect(f.surface.highlightComponent).toHaveBeenCalledTimes(paints);
      expect(f.visible()).toBe(boundary === "target-replacement" ? "next" : undefined);
      owned.dispose();
      f.agent.dispose();
    },
  );
});
