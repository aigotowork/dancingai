import type { VisualContext } from "@dancingai/inspection-contracts/values";
import { describe, expect, it } from "vitest";
import {
  createVisualSnapshot,
  DeterministicVisualDiffService,
  DomVisualContextCollector,
  EvidenceLayoutRelationAnalyzer,
  EvidenceVisualAnomalyDetector,
  InMemoryVisualSnapshotStore,
  RuntimeAnomalyAdapter,
  VISUAL_LIMITS,
} from "../../../src/runtime/visual/index.js";
import { createVisualFixture, FakeDocument, FakeElement } from "./fixtures/visual-fixtures.js";

describe("phase 8 visual evidence", () => {
  it("exposes bounded root incompleteness", async () => {
    const roots = Array.from(
      { length: VISUAL_LIMITS.maxRoots + 1 },
      (_, index) =>
        new FakeElement({
          tagName: "section",
          id: `root-${index}`,
          rect: { x: index, y: 0, width: 10, height: 10 },
          computed: { display: "block", visibility: "visible", opacity: "1" },
        }),
    );
    const document = new FakeDocument(roots);
    const collector = new DomVisualContextCollector({
      document: document as unknown as Document,
      rootBorrower: {
        withComponentRoots(_id, visit) {
          for (const root of roots) visit(root as unknown as Element);
          return { status: "ok", value: { visited: roots.length, truncated: false } };
        },
      },
    });

    const context = await collector.captureComponent("many-roots", {
      includeChildren: false,
      includeDom: false,
    });
    expect(context.truncated).toBe(true);
    expect(context.componentBox.width).toBe(VISUAL_LIMITS.maxRoots - 1 + 10);
  });

  it("canonicalizes hostile IDs and preserves repeated evidence with unique IDs", async () => {
    const root = new FakeElement({
      tagName: "section",
      id: "hostile-root",
      rect: { x: 0, y: 0, width: 200, height: 100 },
      computed: { display: "block", visibility: "visible", opacity: "1" },
    });
    root.append(
      new FakeElement({
        tagName: "button",
        id: `bad\0${"x".repeat(300)}`,
        rect: { x: 4, y: 4, width: 20, height: 20 },
        computed: { display: "block", visibility: "visible", opacity: "1" },
      }),
      new FakeElement({
        tagName: "button",
        id: "same",
        rect: { x: 30, y: 4, width: 20, height: 20 },
        computed: { display: "block", visibility: "visible", opacity: "1" },
      }),
      new FakeElement({
        tagName: "button",
        id: "same",
        rect: { x: 56, y: 4, width: 20, height: 20 },
        computed: { display: "block", visibility: "visible", opacity: "1" },
      }),
    );
    const document = new FakeDocument([root]);
    const collector = new DomVisualContextCollector({
      document: document as unknown as Document,
      rootBorrower: {
        withComponentRoots(_id, visit) {
          visit(root as unknown as Element);
          return { status: "ok", value: { visited: 1, truncated: false } };
        },
      },
    });

    const context = await collector.captureComponent("hostile", {
      includeChildren: true,
      includeDom: true,
      maxBoxes: 8,
    });
    const ids = [...(context.childBoxes ?? []), ...(context.domBoxes ?? [])].map((box) => box.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id.length <= VISUAL_LIMITS.maxSnapshotIdLength)).toBe(true);
    expect(ids.every((id) => id.trim() === id && !id.includes("\0"))).toBe(true);
  });

  it("reports evidence and explicit limitations without warning on healthy controls", async () => {
    const healthyFixture = createVisualFixture("flex");
    const healthy = await new DomVisualContextCollector({
      document: healthyFixture.document as unknown as Document,
      targetResolver: healthyFixture.resolver as unknown as never,
    }).captureComponent("flex", { includeAnomalies: true });
    expect(healthy.anomalies ?? []).toHaveLength(0);

    const context = visualContext({
      componentBox: box("component", 0, 0, 100, 100),
      childBoxes: [
        box("submit", 10, 10, 30, 20, true, "Submit button"),
        box("overlay", 20, 15, 40, 30),
        box("outside", 90, 90, 30, 30),
        box("hidden", 0, 0, 20, 20, false),
        box("zero", 0, 0, 0, 10),
      ],
      computedStyle: { overflow: "hidden" },
    });
    const result = new EvidenceVisualAnomalyDetector().detectEvidence(context);
    const kinds = new Set(result.anomalies.map((anomaly) => anomaly.type));
    expect(kinds).toEqual(
      new Set(["overflow", "clipping", "overlap", "click-blocked", "invisible", "zero-size"]),
    );
    expect(result.anomalies.every((anomaly) => anomaly.elementIds.length > 0)).toBe(true);
    expect(result.anomalies.every((anomaly) => anomaly.confidence.length > 0)).toBe(true);
    expect(result.anomalies.every((anomaly) => Array.isArray(anomaly.limitations))).toBe(true);

    const unsupported = new EvidenceVisualAnomalyDetector().detectEvidence(
      visualContext({ componentBox: box("component", 0, 0, 100, 100) }),
      { detectors: ["click-blocked"] },
    );
    expect(unsupported.anomalies).toHaveLength(0);
    expect(unsupported.limitations).toContain("anomalies-require-child-or-dom-box-evidence");
  });

  it("returns deterministic relations and bounded relation limitations", () => {
    const context = visualContext({
      componentBox: box("component", 0, 0, 200, 120),
      childBoxes: [box("a", 10, 10, 40, 20), box("b", 70, 10, 40, 20), box("c", 10, 50, 40, 20)],
    });
    const analyzer = new EvidenceLayoutRelationAnalyzer();
    const first = analyzer.analyzeEvidence(context, { maxRelations: 4 });
    const second = analyzer.analyzeEvidence(context, { maxRelations: 4 });
    expect(first.relations).toEqual(second.relations);
    expect(first.relations.some((relation) => relation.type === "left")).toBe(true);
    expect(first.relations.some((relation) => relation.type === "above")).toBe(true);
    expect(
      first.limitations.some((limitation) => limitation.startsWith("relations-truncated:")),
    ).toBe(true);
  });

  it("keeps visual anomaly detection request-time and reports empty/truncated states", () => {
    const context = visualContext({
      componentBox: box("component", 0, 0, 10, 10),
      childBoxes: [box("outside", 9, 9, 10, 10)],
    });
    const adapter = new RuntimeAnomalyAdapter();
    expect(adapter.detect(context, { maxAnomalies: 1 })).toMatchObject({ status: "found" });
    expect(
      adapter.detect(visualContext({ componentBox: box("component", 0, 0, 10, 10) }), {
        detectors: ["click-blocked"],
      }),
    ).toMatchObject({ status: "empty", anomalies: [] });
    adapter.dispose();
    expect(adapter.detect(context)).toMatchObject({
      status: "unavailable",
      limitations: ["anomaly-adapter-disposed"],
    });
  });

  it("clones snapshots and compares fixed-viewport evidence deterministically", () => {
    const before = createVisualSnapshot(
      "before",
      visualContext({
        componentBox: box("component", 0, 0, 100, 100),
        childBoxes: [box("button", 10, 10, 20, 20, true, "Submit button")],
        computedStyle: { gap: "8px" },
        screenshot: "before-image",
      }),
    );
    const after = createVisualSnapshot(
      "after",
      visualContext({
        componentBox: box("component", 0, 0, 100, 100),
        childBoxes: [box("button", 10, 20, 20, 20, true, "Submit button")],
        computedStyle: { gap: "16px" },
        screenshot: "after-image",
      }),
    );
    const store = new InMemoryVisualSnapshotStore();
    store.set(before);
    const stored = store.get("before");
    expect(stored).not.toBe(before);
    expect(stored?.context.childBoxes).not.toBe(before.context.childBoxes);

    const comparison = new DeterministicVisualDiffService().compare(before, after);
    expect(comparison.compatible).toBe(true);
    expect(comparison.changed).toBe(true);
    expect(comparison.metrics.changedBoxCount).toBe(1);
    expect(comparison.metrics.changedStyleCount).toBe(1);
    expect(comparison.metrics.screenshotChanged).toBe(true);
    expect(comparison.limitations).toContain("screenshot-content-changed");

    const incompatible = new DeterministicVisualDiffService().compare(before, {
      ...after,
      context: { ...after.context, viewport: { ...after.context.viewport, width: 800 } },
    });
    expect(incompatible.compatible).toBe(false);
    expect(incompatible.limitations).toContain("incompatible-viewports");
    expect(incompatible.boxChanges).toHaveLength(0);
  });
});

function box(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  visible = true,
  label?: string,
) {
  return { id, x, y, width, height, visible, ...(label === undefined ? {} : { label }) };
}

function visualContext(
  overrides: Partial<VisualContext> & Pick<VisualContext, "componentBox">,
): VisualContext {
  return {
    target: { type: "component", componentId: "component" },
    viewport: { width: 1024, height: 768, deviceScaleFactor: 1 },
    capturedAt: 1,
    ...overrides,
  };
}
