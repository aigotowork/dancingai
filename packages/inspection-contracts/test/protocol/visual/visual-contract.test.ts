import { describe, expect, it } from "vitest";
import {
  isCaptureVisualContextParams,
  isCaptureVisualContextResult,
  isGetComponentBoxResult,
  isGetComputedStyleParams,
  isGetComputedStyleResult,
  isGetStyleSourcesResult,
  isVisualBox,
  isVisualComputedStyle,
  isVisualMethod,
  isVisualRect,
  isVisualStyleSource,
  isVisualViewport,
  MAX_VISUAL_BOXES,
  MAX_VISUAL_CSS_PROPERTIES,
  MAX_VISUAL_CSS_VALUE_LENGTH,
  MAX_VISUAL_SNAPSHOT_ID_LENGTH,
  MAX_VISUAL_SOURCE_DECLARATIONS,
  MAX_VISUAL_STYLE_SOURCES,
  RPC_ERROR_CODES,
  RPC_METHODS,
  validateVisualRequest,
} from "../../../src/protocol/index.js";

function box(id = "component_1") {
  return { id, x: 1.5, y: -2, width: 320, height: 180.25, visible: true };
}

describe("Phase 6 visual request contracts", () => {
  it("publishes four visual methods and requires session-scoped exact params", () => {
    expect(isVisualMethod(RPC_METHODS.getComponentBox)).toBe(true);
    expect(isVisualMethod(RPC_METHODS.captureVisualContext)).toBe(true);
    expect(isVisualMethod(RPC_METHODS.getComputedStyle)).toBe(true);
    expect(isVisualMethod(RPC_METHODS.getStyleSources)).toBe(true);
    expect(isVisualMethod(RPC_METHODS.getLayoutRelations)).toBe(false);

    expect(
      validateVisualRequest({
        id: "visual_1",
        type: "request",
        method: RPC_METHODS.captureVisualContext,
        sessionId: "session_1",
        params: {
          componentId: " component_1 ",
          includeStyleSources: true,
          maxBoxes: 8,
          maxCssProperties: 12,
        },
      }),
    ).toEqual({
      ok: true,
      method: "capture_visual_context",
      params: {
        componentId: "component_1",
        includeStyleSources: true,
        maxBoxes: 8,
        maxCssProperties: 12,
      },
    });

    const missingSession = validateVisualRequest({
      id: "visual_2",
      type: "request",
      method: RPC_METHODS.getComponentBox,
      params: { componentId: "component_1" },
    });
    expect(missingSession.ok).toBe(false);
    if (!missingSession.ok) expect(missingSession.error.code).toBe(RPC_ERROR_CODES.invalidParams);

    expect(
      isCaptureVisualContextParams({ componentId: "component_1", maxBoxes: MAX_VISUAL_BOXES + 1 }),
    ).toBe(false);
    expect(
      isCaptureVisualContextParams({ componentId: "component_1", includeScreenshot: true }),
    ).toBe(false);
    expect(
      isCaptureVisualContextParams({
        componentId: "component_1",
        target: { type: "region", rect: { x: 0, y: 0, width: 1, height: 1 } },
      }),
    ).toBe(false);
    expect(
      isGetComputedStyleParams({ componentId: "component_1", properties: [" Margin-Top "] }),
    ).toBe(false);
    expect(
      isGetComputedStyleParams({ componentId: "component_1", properties: ["--spacing"] }),
    ).toBe(false);
    expect(
      isGetComputedStyleParams({
        componentId: "component_1",
        properties: ["--spacing"],
        includeCustomProperties: true,
      }),
    ).toBe(true);
  });
});

describe("Phase 6 bounded visual DTOs", () => {
  it("rejects malformed geometry and exact-shape violations", () => {
    expect(isVisualRect({ x: -1, y: 0.5, width: 10, height: 20 })).toBe(true);
    expect(isVisualRect({ x: Number.NaN, y: 0, width: 10, height: 20 })).toBe(false);
    expect(isVisualRect({ x: 0, y: 0, width: -1, height: 20 })).toBe(false);
    expect(isVisualViewport({ width: 1024, height: 768, deviceScaleFactor: 2 })).toBe(true);
    expect(isVisualViewport({ width: 1024, height: 768, deviceScaleFactor: 0 })).toBe(false);
    expect(isVisualBox(box())).toBe(true);
    expect(isVisualBox({ ...box(), extra: true })).toBe(false);
    expect(isVisualBox({ ...box(), label: `x${"a".repeat(96)}` })).toBe(false);
  });

  it("validates a correlated context snapshot and excludes future evidence fields", () => {
    const params = {
      componentId: " component_1 ",
      includeStyleSources: true,
      maxBoxes: 2,
      maxCssProperties: 2,
    };
    const result = {
      componentId: "component_1",
      snapshotId: "visual_snapshot_1",
      viewport: { width: 1024, height: 768, deviceScaleFactor: 2 },
      componentBox: box(),
      childBoxes: [box("root:0:child:0")],
      domBoxes: [box("root:0:dom:0")],
      computedStyle: { display: "flex", gap: "16px" },
      styleSources: [
        {
          type: "class",
          provenance: "evidenced",
          selector: ".panel",
          declarations: { display: "flex" },
        },
        {
          type: "unknown",
          provenance: "unresolved",
          reason: "no-matching-rule",
          declarations: { gap: "16px" },
        },
      ],
      capturedAt: 1,
    };
    expect(isCaptureVisualContextResult(result, params)).toBe(true);
    expect(isCaptureVisualContextResult({ ...result, componentId: "component_2" }, params)).toBe(
      false,
    );
    expect(
      isCaptureVisualContextResult({ ...result, snapshotId: " visual_snapshot_1 " }, params),
    ).toBe(false);
    expect(
      isCaptureVisualContextResult(
        { ...result, snapshotId: "x".repeat(MAX_VISUAL_SNAPSHOT_ID_LENGTH + 1) },
        params,
      ),
    ).toBe(false);
    expect(isCaptureVisualContextResult({ ...result, screenshot: "data:image/png" }, params)).toBe(
      false,
    );
    expect(isCaptureVisualContextResult({ ...result, relations: [] }, params)).toBe(false);
    expect(
      isCaptureVisualContextResult(
        { ...result, viewport: { ...result.viewport, width: Number.POSITIVE_INFINITY } },
        params,
      ),
    ).toBe(false);
    expect(
      isCaptureVisualContextResult(
        { ...result, childBoxes: [box("child_1"), box("child_2"), box("child_3")] },
        params,
      ),
    ).toBe(false);
  });

  it("enforces style provenance and does not accept guessed source locations", () => {
    expect(
      isVisualStyleSource({
        type: "inline",
        provenance: "evidenced",
        declarations: { padding: "16px" },
      }),
    ).toBe(true);
    expect(
      isVisualStyleSource({
        type: "unknown",
        provenance: "unresolved",
        reason: "stylesheet-unavailable",
      }),
    ).toBe(true);
    expect(
      isVisualStyleSource({ type: "unknown", provenance: "unresolved", declarations: {} }),
    ).toBe(false);
    expect(
      isVisualStyleSource({
        type: "class",
        provenance: "evidenced",
        selector: ".panel",
        declarations: { display: "grid" },
        source: { file: "src/panel.css", line: 1 },
      }),
    ).toBe(false);
    expect(
      isVisualStyleSource({
        type: "unknown",
        provenance: "evidenced",
        reason: "no-matching-rule",
      }),
    ).toBe(false);
  });

  it("correlates box, computed-style, and style-source results", () => {
    expect(
      isGetComponentBoxResult(
        { componentId: "component_1", box: box(), capturedAt: 1 },
        { componentId: " component_1 " },
      ),
    ).toBe(true);
    expect(
      isGetComponentBoxResult(
        { componentId: "component_1", box: box("component_2"), capturedAt: 1 },
        { componentId: "component_1" },
      ),
    ).toBe(false);

    const computedParams = {
      componentId: "component_1",
      properties: ["display", "gap"],
      maxProperties: 2,
    };
    expect(
      isGetComputedStyleResult(
        { componentId: "component_1", computedStyle: { display: "flex" }, capturedAt: 1 },
        computedParams,
      ),
    ).toBe(true);
    expect(
      isGetComputedStyleResult(
        { componentId: "component_1", computedStyle: { color: "red" }, capturedAt: 1 },
        computedParams,
      ),
    ).toBe(false);

    const sources = [
      {
        type: "stylesheet",
        provenance: "evidenced",
        selector: ".panel",
        declarations: { display: "flex" },
      },
    ];
    expect(
      isGetStyleSourcesResult(
        { componentId: "component_1", styleSources: sources, capturedAt: 1 },
        { componentId: "component_1", properties: ["display"], maxSources: 1 },
      ),
    ).toBe(true);
    expect(
      isGetStyleSourcesResult(
        { componentId: "component_1", styleSources: sources, capturedAt: 1 },
        { componentId: "component_1", properties: ["gap"], maxSources: 1 },
      ),
    ).toBe(false);
  });

  it("proves every DOM/style collection has a hard payload ceiling", () => {
    const oversizedStyle = Object.fromEntries(
      Array.from({ length: MAX_VISUAL_CSS_PROPERTIES + 1 }, (_, index) => [`p-${index}`, "1px"]),
    );
    expect(isVisualComputedStyle(oversizedStyle)).toBe(false);
    expect(isVisualComputedStyle(oversizedStyle, 1_000)).toBe(false);
    expect(isVisualComputedStyle({ display: "x".repeat(MAX_VISUAL_CSS_VALUE_LENGTH + 1) })).toBe(
      false,
    );

    const declarations = Object.fromEntries(
      Array.from({ length: MAX_VISUAL_SOURCE_DECLARATIONS + 1 }, (_, index) => [
        `p-${index}`,
        "1px",
      ]),
    );
    expect(isVisualStyleSource({ type: "inline", provenance: "evidenced", declarations })).toBe(
      false,
    );

    const visualParams = { componentId: "component_1", includeStyleSources: true };
    const baseResult = {
      componentId: "component_1",
      snapshotId: "visual_snapshot_1",
      viewport: { width: 1, height: 1, deviceScaleFactor: 1 },
      componentBox: box(),
      capturedAt: 1,
    };
    expect(
      isCaptureVisualContextResult(
        {
          ...baseResult,
          domBoxes: Array.from({ length: MAX_VISUAL_BOXES + 1 }, (_, index) => box(`dom:${index}`)),
        },
        visualParams,
      ),
    ).toBe(false);
    expect(
      isCaptureVisualContextResult(
        {
          ...baseResult,
          domBoxes: Array.from({ length: MAX_VISUAL_BOXES + 1 }, (_, index) => box(`dom:${index}`)),
        },
        { componentId: "component_1", maxBoxes: 1_000 },
      ),
    ).toBe(false);
    expect(
      isCaptureVisualContextResult(
        {
          ...baseResult,
          styleSources: Array.from({ length: MAX_VISUAL_STYLE_SOURCES + 1 }, () => ({
            type: "unknown",
            provenance: "unresolved",
            reason: "no-matching-rule",
          })),
        },
        visualParams,
      ),
    ).toBe(false);
  });
});
