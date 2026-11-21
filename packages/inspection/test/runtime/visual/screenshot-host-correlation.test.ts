import { describe, expect, it } from "vitest";
import {
  captureScreenshot,
  DomVisualContextCollector,
  SCREENSHOT_LIMITS,
  type ScreenshotCaptureAnchor,
  type ScreenshotCaptureCorrelationV1,
  type ScreenshotProvider,
} from "../../../src/runtime/visual/index.js";
import { createVisualFixture } from "./fixtures/visual-fixtures.js";

const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

describe("Screenshot host correlation boundary", () => {
  it.each([
    [{ x: -20, y: 30, width: 100, height: 50 }, { x: 0, y: 30, width: 80, height: 50 }],
    [{ x: 990, y: 30, width: 100, height: 50 }, { x: 990, y: 30, width: 34, height: 50 }],
    [{ x: 20, y: -30, width: 100, height: 50 }, { x: 20, y: 0, width: 100, height: 20 }],
    [{ x: 20, y: 750, width: 100, height: 50 }, { x: 20, y: 750, width: 100, height: 18 }],
    [{ x: -20, y: -30, width: 1100, height: 900 }, { x: 0, y: 0, width: 1024, height: 768 }],
    [{ x: 10.5, y: 20.25, width: 100.25, height: 50.5 }, { x: 10.5, y: 20.25, width: 100.25, height: 50.5 }],
  ])("samples only the visible component portion: %j", async (componentRect, rect) => {
    const input = { ...correlatedAnchor(), rect: componentRect };
    const sampling = { kind: "component-viewport-intersection", componentRect, rect, viewport: input.viewport };
    let calls = 0;
    const outcome = await captureScreenshot(input, async ({ anchor }) => {
      calls += 1;
      expect(anchor).toMatchObject({ target: input.target, correlation: input.correlation, rect, sampling });
      expect(Object.isFrozen(anchor.sampling?.componentRect)).toBe(true);
      expect(Object.isFrozen(anchor.sampling?.rect)).toBe(true);
      expect(Object.isFrozen(anchor.sampling?.viewport)).toBe(true);
      return capturedPng();
    });
    expect(calls).toBe(1);
    // A bounded bitmap may be scaled independently of the viewport CSS rectangle and DPR.
    expect(outcome).toMatchObject({ status: "captured", anchor: { rect, sampling }, artifact: { width: 1, height: 1 } });
    expect(input.rect).toEqual(componentRect);
  });

  it.each([
    { x: -100, y: 0, width: 100, height: 50 },
    { x: 1024, y: 0, width: 100, height: 50 },
    { x: 0, y: -50, width: 100, height: 50 },
    { x: 0, y: 768, width: 100, height: 50 },
    { x: 0, y: 0, width: 0, height: 50 },
    { x: 0, y: 0, width: 100, height: 0 },
  ])("does not invoke the provider for a nonvisible component: %j", async (rect) => {
    let calls = 0;
    expect(await captureScreenshot({ ...correlatedAnchor(), rect }, async () => {
      calls += 1;
      return capturedPng();
    })).toEqual({ status: "unavailable", code: "target-unavailable" });
    expect(calls).toBe(0);
  });

  it("keeps explicit regions unchanged and rejects contradictory sampling", async () => {
    const input = correlatedAnchor();
    const rect = { x: -10, y: 20, width: 100, height: 50 };
    let calls = 0;
    const provider: ScreenshotProvider = async () => { calls += 1; return capturedPng(); };
    expect(await captureScreenshot({ ...input, rect, target: { type: "region", rect }, scope: { kind: "explicit-region" } }, provider))
      .toEqual({ status: "unavailable", code: "target-unavailable" });
    expect(await captureScreenshot({ ...input, sampling: {
      kind: "component-viewport-intersection", componentRect: rect,
      rect: input.rect, viewport: input.viewport,
    } }, provider)).toMatchObject({ status: "error", code: "invalid-anchor" });
    expect(calls).toBe(0);
  });

  it("copies and freezes one valid host-authoritative request", async () => {
    const input = correlatedAnchor();
    const originalCorrelation = input.correlation;
    const outcome = await captureScreenshot(input, async (request) => {
      expect(request.anchor).not.toBe(input);
      expect(request.anchor.correlation).not.toBe(originalCorrelation);
      expect(request.anchor).toMatchObject({
        scope: { kind: "single-render-root" },
        correlation: { schemaVersion: 1, manifestId: "manifest-1" },
      });
      expect(Object.isFrozen(request.anchor)).toBe(true);
      expect(Object.isFrozen(request.anchor.correlation?.viewport)).toBe(true);
      return capturedPng();
    });

    expect(outcome).toMatchObject({ status: "captured", anchor: input });
  });

  it.each([
    [
      "malformed-correlation",
      (correlation: ScreenshotCaptureCorrelationV1) =>
        ({ ...correlation, selector: "#outside" }) as ScreenshotCaptureCorrelationV1,
    ],
    [
      "correlation-limit-exceeded",
      (correlation: ScreenshotCaptureCorrelationV1) => ({
        ...correlation,
        documentId: "d".repeat(SCREENSHOT_LIMITS.maxCorrelationTokenLength + 1),
      }),
    ],
    [
      "correlation-mismatch",
      (correlation: ScreenshotCaptureCorrelationV1) => ({
        ...correlation,
        viewport: { ...correlation.viewport, width: correlation.viewport.width + 1 },
      }),
    ],
    [
      "malformed-correlation",
      (correlation: ScreenshotCaptureCorrelationV1) => ({
        ...correlation,
        browserInstanceId: "ws://localhost:9222/devtools/browser",
      }),
    ],
    [
      "malformed-correlation",
      (correlation: ScreenshotCaptureCorrelationV1) => ({
        ...correlation,
        pageId: "#outside-region",
      }),
    ],
  ] as const)("rejects %s before invoking the Provider", async (code, mutate) => {
    let calls = 0;
    const anchor = correlatedAnchor();
    const outcome = await captureScreenshot(
      { ...anchor, correlation: mutate(anchor.correlation as ScreenshotCaptureCorrelationV1) },
      async () => {
        calls += 1;
        return capturedPng();
      },
    );

    expect(outcome).toMatchObject({ status: "error", code });
    expect(calls).toBe(0);
  });

  it("rejects missing, mismatched, or outside-viewport scope before Provider invocation", async () => {
    let calls = 0;
    const provider: ScreenshotProvider = async () => {
      calls += 1;
      return capturedPng();
    };
    const anchor = correlatedAnchor();

    await expect(captureScreenshot({ ...anchor, scope: undefined }, provider)).resolves.toEqual({
      status: "unavailable",
      code: "target-unavailable",
    });
    await expect(
      captureScreenshot({ ...anchor, scope: { kind: "explicit-region" } }, provider),
    ).resolves.toEqual({ status: "unavailable", code: "target-unavailable" });
    await expect(
      captureScreenshot(
        {
          ...anchor,
          scope: { kind: "single-render-root", selector: "#outside" } as never,
        },
        provider,
      ),
    ).resolves.toMatchObject({ status: "error", code: "invalid-target-scope" });
    await expect(
      captureScreenshot(
        { ...anchor, rect: { ...anchor.rect, x: anchor.viewport.width } },
        provider,
      ),
    ).resolves.toEqual({ status: "unavailable", code: "target-unavailable" });
    expect(calls).toBe(0);
  });

  it("runs the late freshness check with the copied correlation and discards stale bytes", async () => {
    const anchor = correlatedAnchor();
    let checked = 0;
    const outcome = await captureScreenshot(anchor, async () => capturedPng(), {
      isCurrent: (copied) => {
        checked += 1;
        expect(copied).not.toBe(anchor);
        expect(copied.correlation).toEqual(anchor.correlation);
        return false;
      },
    });

    expect(outcome).toEqual({ status: "stale", code: "stale-capture" });
    expect(checked).toBe(1);
  });

  it("preserves legacy request shape and behavior when correlation is omitted", async () => {
    const anchor = legacyAnchor();
    const outcome = await captureScreenshot(anchor, async (request) => {
      expect(request.anchor).not.toHaveProperty("scope");
      expect(request.anchor).not.toHaveProperty("correlation");
      return capturedPng();
    });

    expect(outcome).toMatchObject({ status: "captured" });
  });
});

describe("Screenshot scope proof during synchronous root borrow", () => {
  it("passes a copied single-root proof to the Provider", async () => {
    const fixture = createVisualFixture("flex");
    let calls = 0;
    const collector = collectorForBorrow(fixture, false, 1, async (request) => {
      calls += 1;
      expect(request.anchor.scope).toEqual({ kind: "single-render-root" });
      expect(request.anchor.correlation).toEqual(correlation());
      return capturedPng();
    });

    const context = await collector.captureComponent("flex", hostCaptureSelection());
    expect(context.screenshotOutcome).toMatchObject({ status: "captured" });
    expect(calls).toBe(1);
  });

  it.each([
    ["multi-root", "multi-root", false, 2],
    ["truncated", "flex", true, 1],
    ["portal-or-summary-mismatch", "flex", false, 2],
  ] as const)(
    "rejects %s component scope without invoking the Provider",
    async (_case, fixtureKind, truncated, visited) => {
      const fixture = createVisualFixture(fixtureKind);
      let calls = 0;
      const collector = collectorForBorrow(fixture, truncated, visited, async () => {
        calls += 1;
        return capturedPng();
      });

      const context = await collector.captureComponent(fixtureKind, hostCaptureSelection());
      expect(context.screenshotOutcome).toEqual({
        status: "unavailable",
        code: "target-unavailable",
      });
      expect(calls).toBe(0);
    },
  );

  it("accepts one explicit region without reading document contents", async () => {
    const fixture = createVisualFixture("flex");
    let calls = 0;
    const collector = collectorForBorrow(fixture, false, 0, async (request) => {
      calls += 1;
      expect(request.anchor.scope).toEqual({ kind: "explicit-region" });
      expect(request.anchor.rect).toEqual({ x: 10, y: 20, width: 100, height: 50 });
      return capturedPng();
    });

    const context = await collector.captureRegion(
      { x: 10, y: 20, width: 100, height: 50 },
      hostCaptureSelection(),
    );
    expect(context.screenshotOutcome).toMatchObject({ status: "captured" });
    expect(context.domBoxes).toBeUndefined();
    expect(calls).toBe(1);
  });

  it("fails closed for legacy resolver component scope in host-authoritative mode", async () => {
    const fixture = createVisualFixture("flex");
    let calls = 0;
    const collector = new DomVisualContextCollector({
      document: fixture.document as unknown as Document,
      targetResolver: fixture.resolver as unknown as {
        resolve: (target: never) => readonly Element[];
        resolveComponent: (componentId: string) => readonly Element[];
        resolveElement: (elementId: string) => Element | undefined;
      },
      screenshotProvider: async () => {
        calls += 1;
        return capturedPng();
      },
    });

    const context = await collector.captureComponent("flex", hostCaptureSelection());
    expect(context.screenshotOutcome).toEqual({
      status: "unavailable",
      code: "target-unavailable",
    });
    expect(calls).toBe(0);
  });
});

function collectorForBorrow(
  fixture: ReturnType<typeof createVisualFixture>,
  truncated: boolean,
  visited: number,
  screenshotProvider: ScreenshotProvider,
): DomVisualContextCollector {
  return new DomVisualContextCollector({
    document: fixture.document as unknown as Document,
    rootBorrower: {
      withComponentRoots(_componentId, visit) {
        for (const root of fixture.roots) visit(root as unknown as Element);
        return { status: "ok", value: { visited, truncated } };
      },
    },
    screenshotProvider,
  });
}

function hostCaptureSelection() {
  return {
    includeScreenshot: true,
    includeChildren: false,
    includeDom: false,
    screenshotCapture: {
      visualRevision: 7,
      correlation: correlation(),
    },
  } as const;
}

function correlatedAnchor(): ScreenshotCaptureAnchor & {
  readonly correlation: ScreenshotCaptureCorrelationV1;
} {
  return {
    ...legacyAnchor(),
    scope: { kind: "single-render-root" },
    correlation: correlation(),
  };
}

function legacyAnchor(): ScreenshotCaptureAnchor {
  return {
    target: { type: "component", componentId: "component-1" },
    viewport: { width: 1_024, height: 768, deviceScaleFactor: 2 },
    rect: { x: 10, y: 20, width: 100, height: 50 },
    visualRevision: 7,
    capturedAt: 900,
  };
}

function correlation(): ScreenshotCaptureCorrelationV1 {
  return {
    schemaVersion: 1,
    manifestId: "manifest-1",
    providerGeneration: 2,
    hostGeneration: 3,
    sessionId: "session-1",
    sessionEpoch: 4,
    browserInstanceId: "browser-1",
    browserProduct: "Chrome",
    browserVersion: "151.0.7922.76",
    pageId: "page-1",
    tabId: "tab-1",
    documentId: "document-1",
    viewportEpoch: 5,
    viewport: {
      width: 1_024,
      height: 768,
      deviceScaleFactor: 2,
      pageX: 0,
      pageY: 0,
      zoom: 1,
    },
    visualRevision: 7,
  };
}

function capturedPng() {
  return {
    status: "captured" as const,
    artifact: { mimeType: "image/png" as const, width: 1, height: 1, base64: PNG_1X1 },
  };
}
