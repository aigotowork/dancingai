import { describe, expect, it } from "vitest";
import { DomVisualEvidenceReader } from "../../../src/runtime/visual/capture/DomVisualEvidenceReader.js";
import {
  CuratedComputedStyleCollector,
  DEFAULT_COMPUTED_STYLE_PROPERTIES,
  DomVisualContextCollector,
  EvidencedStyleSourceResolver,
  type StyleSourceResolver,
  VISUAL_LIMITS,
  type VisualCaptureError,
  type VisualRootBorrowResult,
  type VisualRootVisitSummary,
} from "../../../src/runtime/visual/index.js";
import { createVisualFixture, FakeDocument, FakeElement } from "./fixtures/visual-fixtures.js";

describe("request-time visual context", () => {
  it("does no DOM work until a component request", async () => {
    let resolutions = 0;
    const fixture = createVisualFixture("flex");
    const collector = new DomVisualContextCollector({
      document: fixture.document as unknown as Document,
      targetResolver: {
        ...fixture.resolver,
        resolveComponent: (id) => {
          resolutions += 1;
          return fixture.resolver.resolveComponent(id) as unknown as Element[];
        },
      },
      now: () => 123,
    });

    expect(resolutions).toBe(0);
    const context = await collector.captureComponent("flex-component", {
      includeComputedStyle: true,
      includeStyleSources: true,
      maxBoxes: 8,
      maxCssProperties: 4,
    });

    expect(resolutions).toBe(1);
    expect(context.target).toEqual({ type: "component", componentId: "flex-component" });
    expect(context.viewport).toEqual({ width: 1024, height: 768, deviceScaleFactor: 2 });
    expect(context.componentBox).toMatchObject({
      x: 10,
      y: 20,
      width: 400,
      height: 120,
      visible: true,
    });
    expect(Object.keys(context.computedStyle ?? {})).toHaveLength(4);
    expect(context.styleSources?.some((source) => source.type === "class")).toBe(true);
  });

  it.each([
    ["flex", "flex"],
    ["grid", "grid"],
    ["scroll", "auto"],
    ["fixed", "fixed"],
  ] as const)("captures the %s layout fixture", async (kind, expectedDisplayOrPosition) => {
    const fixture = createVisualFixture(kind);
    const collector = createCollector(fixture);
    const context = await collector.captureComponent(kind, { maxBoxes: 10 });
    const style = context.computedStyle ?? {};
    expect(
      style.display === expectedDisplayOrPosition ||
        style.position === expectedDisplayOrPosition ||
        style.overflow === expectedDisplayOrPosition,
    ).toBe(true);
    expect((context.domBoxes ?? []).length).toBeGreaterThan(0);
  });

  it("marks hidden roots as not visible without dropping their geometry", async () => {
    const fixture = createVisualFixture("hidden");
    const context = await createCollector(fixture).captureComponent("hidden", {});
    expect(context.componentBox).toMatchObject({ width: 300, height: 100, visible: false });
    expect(context.domBoxes?.[0]).toMatchObject({ width: 300, height: 100, visible: false });
  });

  it("unions multi-root components and keeps each root bounded", async () => {
    const fixture = createVisualFixture("multi-root");
    const context = await createCollector(fixture).captureComponent("multi-root", {
      maxBoxes: 4,
    });
    expect(context.componentBox).toMatchObject({ x: 10, y: 10, width: 350, height: 80 });
    expect(context.domBoxes?.length).toBeGreaterThanOrEqual(2);
    expect(new Set((context.domBoxes ?? []).map((box) => box.id)).size).toBe(
      context.domBoxes?.length,
    );
  });

  it("hard-caps internal key DOM boxes instead of traversing a full page", () => {
    const fixture = createVisualFixture("grid");
    const reader = new DomVisualEvidenceReader({
      document: fixture.document as unknown as Document,
      computedStyles: new CuratedComputedStyleCollector({
        document: fixture.document as unknown as Document,
      }),
      styleSources: new EvidencedStyleSourceResolver({
        document: fixture.document as unknown as Document,
      }),
      maxBoxes: 1,
      maxCssProperties: VISUAL_LIMITS.maxCssProperties,
      maxStyleSources: VISUAL_LIMITS.maxStyleSources,
      maxDomDepth: 2,
    });
    const evidence = reader.readRoot(fixture.roots[0] as unknown as Element, {
      rootIndex: 0,
      includeChildren: false,
      includeDom: true,
      maxBoxes: 1,
      maxCssProperties: VISUAL_LIMITS.maxCssProperties,
      maxStyleSources: VISUAL_LIMITS.maxStyleSources,
    });
    expect(evidence.domBoxes).toHaveLength(1);
  });

  it("reports missing component roots as an explicit capture error", async () => {
    const fixture = createVisualFixture("flex");
    const collector = new DomVisualContextCollector({
      document: fixture.document as unknown as Document,
      targetResolver: {
        ...fixture.resolver,
        resolveComponent: () => [],
      },
    });
    await expect(collector.captureComponent("missing")).rejects.toMatchObject<VisualCaptureError>({
      code: "target-not-found",
    });
  });
});

describe("curated style and provenance", () => {
  it("uses an intentional bounded default CSS profile", () => {
    expect(DEFAULT_COMPUTED_STYLE_PROPERTIES).toHaveLength(32);
    expect(DEFAULT_COMPUTED_STYLE_PROPERTIES).toEqual(
      expect.arrayContaining([
        "visibility",
        "overflow",
        "flex-direction",
        "grid-template-columns",
        "z-index",
        "pointer-events",
        "clip-path",
      ]),
    );
    const root = new FakeElement({
      tagName: "section",
      rect: { x: 0, y: 0, width: 20, height: 20 },
      computed: Object.fromEntries(
        DEFAULT_COMPUTED_STYLE_PROPERTIES.map((property) => [property, "1"]),
      ),
    });
    const document = new FakeDocument([root]);
    const style = new CuratedComputedStyleCollector({
      document: document as unknown as Document,
    }).collect(root as unknown as Element);
    expect(Object.keys(style)).toHaveLength(32);
    expect(style).toHaveProperty("clip-path", "1");
  });

  it("caps requested CSS properties and marks unknown origins explicitly", async () => {
    const fixture = createVisualFixture("grid");
    const collector = new CuratedComputedStyleCollector({
      document: fixture.document as unknown as Document,
    });
    const style = collector.collect(fixture.roots[0] as unknown as Element, {
      properties: ["display", "grid-template-columns", "--internal-token"],
      includeCustomProperties: true,
      maxProperties: 2,
    });
    expect(Object.keys(style)).toHaveLength(2);

    const sources = await new EvidencedStyleSourceResolver({
      document: fixture.document as unknown as Document,
      maxSources: 4,
    }).resolve(fixture.roots[0] as unknown as Element, {
      properties: ["display", "color"],
    });
    expect(sources.length).toBeLessThanOrEqual(4);
    expect(sources.some((source) => source.type === "unknown")).toBe(true);
    expect(
      sources
        .filter((source) => source.type === "unknown")
        .every((source) => "provenance" in source && source.provenance === "unresolved"),
    ).toBe(true);
  });

  it("accepts a region request without collecting document contents", async () => {
    const fixture = createVisualFixture("flex");
    const context = await createCollector(fixture).captureRegion({
      x: 4,
      y: 8,
      width: 20,
      height: 30,
    });
    expect(context.componentBox).toMatchObject({ id: "region", x: 4, y: 8, width: 20, height: 30 });
    expect(context.domBoxes).toBeUndefined();
  });

  it("preserves provenance-safe injected style sources", async () => {
    const fixture = createVisualFixture("flex");
    const source = {
      type: "unknown" as const,
      provenance: "unresolved" as const,
      reason: "no-matching-rule" as const,
    };
    const collector = new DomVisualContextCollector({
      document: fixture.document as unknown as Document,
      targetResolver: fixture.resolver as unknown as {
        resolve: (target: never) => readonly Element[];
        resolveComponent: (componentId: string) => readonly Element[];
        resolveElement: (elementId: string) => Element | undefined;
      },
      styleSourceResolver: {
        resolveSync: () => [source],
      },
    });
    await expect(
      collector.captureComponent("flex", { includeStyleSources: true }),
    ).resolves.toMatchObject({ styleSources: [source] });
  });
});

describe("borrowed component roots", () => {
  it("does every Element read inside the synchronous borrow and remains lazy", async () => {
    const fixture = createVisualFixture("multi-root");
    let active = false;
    let borrows = 0;
    let synchronousSourceReads = 0;
    const guardedRoots = fixture.roots.map((root) => guardBorrowedElement(root, () => active));
    const collector = new DomVisualContextCollector({
      document: fixture.document as unknown as Document,
      rootBorrower: {
        withComponentRoots(_componentId, visit) {
          borrows += 1;
          active = true;
          try {
            for (const root of guardedRoots) visit(root);
          } finally {
            active = false;
          }
          return okBorrow(guardedRoots.length);
        },
      },
      styleSourceResolver: {
        resolveSync(root) {
          expect(active).toBe(true);
          expect(root).toBe(guardedRoots[0]);
          synchronousSourceReads += 1;
          return [];
        },
      },
      async screenshotProvider(target) {
        await Promise.resolve();
        expect(active).toBe(false);
        expect(target.anchor.target).toEqual({ type: "component", componentId: "multi-root" });
        return {
          status: "captured",
          artifact: { mimeType: "image/png", width: 1, height: 1, base64: PNG_1X1 },
        };
      },
      now: () => 456,
    });

    expect(borrows).toBe(0);
    const context = await collector.captureComponent("multi-root", {
      includeStyleSources: true,
      includeScreenshot: true,
      screenshotCapture: { visualRevision: 9 },
    });

    expect(borrows).toBe(1);
    expect(synchronousSourceReads).toBe(1);
    expect(context.componentBox).toMatchObject({ x: 10, width: 350 });
    expect(context.screenshot).toBe(PNG_1X1);
    expect(context.screenshotOutcome).toMatchObject({
      status: "captured",
      anchor: { visualRevision: 9 },
    });
    expect(context.capturedAt).toBe(456);
  });

  it("collects multi-root box, context, computed style, and style sources through one port", async () => {
    const fixture = createVisualFixture("multi-root");
    let borrows = 0;
    const collector = createBorrowedCollector(fixture, () => {
      borrows += 1;
    });

    const box = await collector.getComponentBox("multi-root");
    const context = await collector.captureComponent("multi-root", { maxBoxes: 4 });
    const computedStyle = await collector.getComponentComputedStyle("multi-root", {
      properties: ["display", "position"],
      maxProperties: 1,
    });
    const styleSources = await collector.getComponentStyleSources("multi-root", {
      properties: ["display"],
      maxSources: 2,
    });

    expect(box).toMatchObject({ id: "multi-root", x: 10, width: 350 });
    expect(context.domBoxes?.length).toBeGreaterThanOrEqual(2);
    expect(Object.keys(computedStyle)).toEqual(["display"]);
    expect(styleSources.length).toBeLessThanOrEqual(2);
    expect(borrows).toBe(4);
  });

  it.each([
    ["not-found", "component-not-found", "target-not-found"],
    ["unavailable", "dom-root-not-found", "association-unavailable"],
    ["unsupported", "unsupported-react-version", "association-unsupported"],
    ["stale", "association-invalidated", "association-stale"],
    ["released", "lease-released", "association-released"],
    ["disposed", "producer-disposed", "association-disposed"],
    ["error", "driver-failure", "association-error"],
  ] as const)("maps %s association outcomes explicitly", async (status, reason, code) => {
    const fixture = createVisualFixture("flex");
    const collector = new DomVisualContextCollector({
      document: fixture.document as unknown as Document,
      rootBorrower: {
        withComponentRoots: () =>
          ({ status, reason }) as VisualRootBorrowResult<VisualRootVisitSummary>,
      },
    });

    await expect(collector.captureComponent("flex")).rejects.toMatchObject<VisualCaptureError>({
      code,
      reason,
    });
  });

  it("aborts before, during, and after the borrowed scope", async () => {
    const fixture = createVisualFixture("multi-root");
    const before = new AbortController();
    before.abort();
    let beforeBorrows = 0;
    const beforeCollector = createBorrowedCollector(fixture, () => {
      beforeBorrows += 1;
    });
    await expect(
      beforeCollector.captureComponent("multi-root", { signal: before.signal }),
    ).rejects.toMatchObject({ code: "aborted" });
    expect(beforeBorrows).toBe(0);

    const during = new AbortController();
    const duringCollector = new DomVisualContextCollector({
      document: fixture.document as unknown as Document,
      rootBorrower: fixtureBorrower(fixture),
      computedStyleCollector: {
        collect() {
          during.abort();
          return {};
        },
      },
    });
    await expect(
      duringCollector.captureComponent("multi-root", { signal: during.signal }),
    ).rejects.toMatchObject({ code: "aborted" });

    const after = new AbortController();
    const afterCollector = new DomVisualContextCollector({
      document: fixture.document as unknown as Document,
      rootBorrower: {
        withComponentRoots(_componentId, visit) {
          visit(fixture.roots[0] as unknown as Element);
          after.abort();
          return okBorrow(1);
        },
      },
    });
    await expect(
      afterCollector.captureComponent("multi-root", { signal: after.signal }),
    ).rejects.toMatchObject({ code: "aborted" });
  });

  it("caps borrowed roots, boxes, CSS properties, and style sources", async () => {
    const fixture = createVisualFixture("flex");
    const root = fixture.roots[0] as unknown as Element;
    const collector = new DomVisualContextCollector({
      document: fixture.document as unknown as Document,
      rootBorrower: {
        withComponentRoots(_componentId, visit) {
          for (let index = 0; index < VISUAL_LIMITS.maxRoots + 4; index += 1) visit(root);
          return { status: "ok", value: { visited: VISUAL_LIMITS.maxRoots + 4, truncated: true } };
        },
      },
      maxBoxes: 2,
      maxCssProperties: 2,
      maxStyleSources: 2,
    });

    const context = await collector.captureComponent("flex", {
      includeStyleSources: true,
      maxBoxes: 2,
      maxCssProperties: 2,
      maxStyleSources: 2,
    });
    expect(context.childBoxes?.length).toBeLessThanOrEqual(2);
    expect(context.domBoxes?.length).toBeLessThanOrEqual(2);
    expect(Object.keys(context.computedStyle ?? {})).toHaveLength(2);
    expect(context.styleSources?.length).toBeLessThanOrEqual(2);
  });

  it("rejects an async-only style resolver instead of lending it an Element", async () => {
    const fixture = createVisualFixture("flex");
    let calls = 0;
    const collector = new DomVisualContextCollector({
      document: fixture.document as unknown as Document,
      rootBorrower: fixtureBorrower(fixture),
      styleSourceResolver: {
        async resolve() {
          calls += 1;
          return [];
        },
      } as unknown as StyleSourceResolver,
    });

    await expect(
      collector.captureComponent("flex", { includeStyleSources: true }),
    ).rejects.toMatchObject({
      code: "style-source-unavailable",
      reason: "synchronous-resolver-required",
    });
    expect(calls).toBe(0);
  });
});

const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

function createCollector(
  fixture: ReturnType<typeof createVisualFixture>,
  options: { maxBoxes?: number } = {},
): DomVisualContextCollector {
  return new DomVisualContextCollector({
    document: fixture.document as unknown as Document,
    targetResolver: fixture.resolver as unknown as {
      resolve: (target: never) => readonly Element[];
      resolveComponent: (componentId: string) => readonly Element[];
      resolveElement: (elementId: string) => Element | undefined;
    },
    ...options,
  });
}

function createBorrowedCollector(
  fixture: ReturnType<typeof createVisualFixture>,
  onBorrow: () => void = () => undefined,
): DomVisualContextCollector {
  return new DomVisualContextCollector({
    document: fixture.document as unknown as Document,
    rootBorrower: fixtureBorrower(fixture, onBorrow),
  });
}

function fixtureBorrower(
  fixture: ReturnType<typeof createVisualFixture>,
  onBorrow: () => void = () => undefined,
) {
  return {
    withComponentRoots(_componentId: string, visit: (root: Element) => void) {
      onBorrow();
      for (const root of fixture.roots) visit(root as unknown as Element);
      return okBorrow(fixture.roots.length);
    },
  };
}

function okBorrow(visited: number): VisualRootBorrowResult<VisualRootVisitSummary> {
  return { status: "ok", value: { visited, truncated: false } };
}

function guardBorrowedElement(root: object, isActive: () => boolean): Element {
  return new Proxy(root, {
    get(target, property) {
      if (!isActive()) throw new Error("Element read outside borrowed callback");
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as unknown as Element;
}
