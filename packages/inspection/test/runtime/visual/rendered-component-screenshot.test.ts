/** @aiPurpose Verify explicit rendered-root screenshot geometry while retaining original component identity. */
import { describe, expect, it, vi } from "vitest";
import { DomVisualContextCollector, type ScreenshotCaptureAnchor, type ScreenshotProvider } from "../../../src/runtime/visual/index.js";
import { FakeDocument, FakeElement } from "./fixtures/visual-fixtures.js";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const capture = { componentScope: "rendered-descendants", includeScreenshot: true } as const;
const artifact = { status: "captured", artifact: { mimeType: "image/png", width: 1, height: 1, base64: PNG } } as const;

describe("rendered component screenshots", () => {
  it("measures current descendant roots and preserves Orders with explicit clipped basis", async () => {
    const roots = [root(-10, -20, 150, 70), root(20, 80, 220, 900), root(1200, 0, 10, 10)];
    const { collector, provider, direct } = fixture(roots);
    const context = await collector.captureComponent("Orders", capture);
    expect(direct).not.toHaveBeenCalled();
    expect(context.computedStyle).toBeUndefined();
    expect(context.screenshotOutcome).toMatchObject({ status: "captured", anchor: {
      target: { type: "component", componentId: "Orders" },
      scope: { kind: "rendered-descendant-dom", rootCount: 2 },
      rect: { x: 0, y: 0, width: 240, height: 768 },
      sampling: { basis: { kind: "rendered-descendant-dom", rootCount: 2 },
        componentRect: { x: -10, y: -20, width: 250, height: 1000 } },
    } });
    const anchor = provider.mock.calls[0]![0].anchor;
    expect(Object.isFrozen(anchor.sampling?.basis)).toBe(true);
    expect(JSON.stringify(anchor)).not.toContain("ownerDocument");
  });

  it("retains direct single-root sampling and keeps ordinary visual reads on the exact port", async () => {
    const { collector, direct } = fixture([root(10, 20, 100, 40)], { basis: "component-dom" });
    const captured = await collector.captureComponent("Orders", capture);
    expect(captured.screenshotOutcome).toMatchObject({ status: "captured", anchor: { scope: { kind: "single-render-root" } } });
    if (captured.screenshotOutcome?.status !== "captured") throw new Error("Missing image");
    expect(captured.screenshotOutcome.anchor.sampling?.basis).toBeUndefined();
    await expect(collector.getComponentBox("Orders")).rejects.toMatchObject({ code: "association-unavailable" });
    expect(direct).toHaveBeenCalledOnce();
  });

  it.each(["hidden", "zero", "offscreen", "removed", "truncated", "other-document", "stale"])(
    "rejects %s before invoking the image provider", async (scenario) => {
      const roots = scenario === "offscreen" ? [root(-100, 0, 50, 50), root(1200, 0, 50, 50)] : [root(1, 1, scenario === "zero" ? 0 : 100, 50)];
      if (scenario === "hidden") roots[0] = root(1, 1, 100, 50, "hidden");
      if (scenario === "removed") Object.defineProperty(roots[0], "isConnected", { value: false });
      const { collector, provider } = fixture(roots, { truncated: scenario === "truncated", stale: scenario === "stale" });
      if (scenario === "other-document") roots[0]!.ownerDocument = new FakeDocument([]);
      await expect(collector.captureComponent("Orders", capture)).rejects.toBeDefined();
      expect(provider).not.toHaveBeenCalled();
    },
  );

  it("admits the measured multi-root proof under host correlation and rejects a late visual result", async () => {
    let current = true;
    let finish: (() => void) | undefined;
    let anchor: ScreenshotCaptureAnchor | undefined;
    const { collector } = fixture([root(1, 1, 100, 30), root(1, 40, 100, 50)], {}, async request => {
      anchor = request.anchor;
      await new Promise<void>(resolve => { finish = resolve; });
      return artifact;
    });
    const pending = collector.captureComponent("Orders", { ...capture, screenshotCapture: {
      visualRevision: 7, isCurrent: () => current,
      correlation: { schemaVersion: 1, manifestId: "manifest", providerGeneration: 1, hostGeneration: 1,
        sessionId: "session", sessionEpoch: 1, browserInstanceId: "browser", browserProduct: "Chrome",
        browserVersion: "151", pageId: "page", tabId: "tab", documentId: "document", viewportEpoch: 1,
        viewport: { width: 1024, height: 768, deviceScaleFactor: 2, pageX: 0, pageY: 0, zoom: 1 }, visualRevision: 7 },
    } });
    expect(anchor?.scope).toEqual({ kind: "rendered-descendant-dom", rootCount: 2 });
    current = false;
    finish!();
    expect((await pending).screenshotOutcome).toEqual({ status: "stale", code: "stale-capture" });
  });
});

function root(x: number, y: number, width: number, height: number, visibility = "visible") {
  const value = new FakeElement({ tagName: "div", rect: { x, y, width, height },
    computed: { display: "block", visibility, opacity: "1" } });
  Object.defineProperty(value, "isConnected", { value: true, configurable: true });
  return value;
}

function fixture(roots: FakeElement[], options: { basis?: "component-dom"; truncated?: boolean; stale?: boolean } = {}, implementation?: ScreenshotProvider) {
  const document = new FakeDocument(roots);
  const provider = vi.fn<ScreenshotProvider>(implementation ?? (async () => artifact));
  const direct = vi.fn(() => ({ status: "unavailable", reason: "dom-root-not-found" } as const));
  const collector = new DomVisualContextCollector({ document: document as unknown as Document,
    rootBorrower: { withComponentDomRoots: direct, withRenderedComponentDomRoots(componentId, visit) {
      expect(componentId).toBe("Orders");
      for (const element of roots) visit(element as unknown as Element);
      return options.stale ? { status: "stale", reason: "association-invalidated" }
        : { status: "ok", value: { visited: roots.length, truncated: options.truncated ?? false,
          basis: options.basis ?? "descendant-dom" } };
    } }, screenshotProvider: provider });
  return { collector, provider, direct };
}
