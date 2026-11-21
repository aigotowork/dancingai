import { describe, expect, it } from "vitest";
import {
  assembleStyleAttribution,
  captureScreenshot,
  SCREENSHOT_LIMITS,
  type ScreenshotArtifactDraft,
  type ScreenshotCaptureAnchor,
  STYLE_ATTRIBUTION_LIMITS,
  type StyleAttributionAssemblyInput,
  type StyleEvidenceStamp,
} from "../../../src/runtime/visual/index.js";

const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const WEBP_1X1 = "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA";

describe("Screenshot validation boundary", () => {
  it.each([
    ["image/png", PNG_1X1],
    ["image/webp", WEBP_1X1],
  ] as const)("accepts one complete bounded %s artifact", async (mimeType, base64) => {
    const outcome = await captureScreenshot(
      screenshotAnchor(),
      async (request) => {
        expect(request.anchor.visualRevision).toBe(7);
        expect(request.deadlineAt).toBe(6_000);
        expect(request.signal.aborted).toBe(false);
        return { status: "captured", artifact: { mimeType, width: 1, height: 1, base64 } };
      },
      { now: () => 1_000 },
    );

    expect(outcome).toMatchObject({ status: "captured", artifact: { mimeType, base64 } });
  });

  it("keeps unavailable and provider failures structured", async () => {
    await expect(captureScreenshot(screenshotAnchor(), undefined)).resolves.toEqual({
      status: "unavailable",
      code: "provider-not-registered",
    });
    await expect(
      captureScreenshot(screenshotAnchor(), async () => ({
        status: "unavailable",
        code: "permission-denied",
      })),
    ).resolves.toEqual({ status: "unavailable", code: "permission-denied" });
    await expect(
      captureScreenshot(screenshotAnchor(), async () => {
        throw new Error("host capture failed");
      }),
    ).resolves.toMatchObject({ status: "error", code: "provider-failure" });
    await expect(
      captureScreenshot(screenshotAnchor(), async () => ({
        status: "error",
        code: "host-error",
        message: "capture rejected",
      })),
    ).resolves.toMatchObject({ status: "error", code: "provider-error" });
  });

  it("returns bounded timeout, abort, and stale outcomes", async () => {
    await expect(
      captureScreenshot(screenshotAnchor(), () => new Promise(() => undefined), { deadlineMs: 5 }),
    ).resolves.toEqual({ status: "timeout", code: "screenshot-timeout" });

    const controller = new AbortController();
    const abortCapture = captureScreenshot(screenshotAnchor(), () => new Promise(() => undefined), {
      signal: controller.signal,
      deadlineMs: 100,
    });
    controller.abort();
    await expect(abortCapture).resolves.toEqual({ status: "aborted", code: "capture-aborted" });

    await expect(
      captureScreenshot(screenshotAnchor(), async () => capturedPng(), {
        isCurrent: () => false,
      }),
    ).resolves.toEqual({ status: "stale", code: "stale-capture" });
  });

  it.each([
    ["unsupported-mime-type", { ...pngArtifact(), mimeType: "image/svg+xml" }],
    ["invalid-dimensions", { ...pngArtifact(), width: 0 }],
    ["pixel-limit-exceeded", { ...pngArtifact(), width: 4_096, height: 1_025 }],
    [
      "payload-limit-exceeded",
      { ...pngArtifact(), base64: "A".repeat(SCREENSHOT_LIMITS.maxBase64Length + 4) },
    ],
    ["malformed-base64", { ...pngArtifact(), base64: "not-base64" }],
    ["dimension-mismatch", { ...pngArtifact(), width: 2 }],
    ["incomplete-payload", { ...pngArtifact(), base64: truncatePngPayload(PNG_1X1) }],
  ] as const)("rejects %s without truncating into success", async (code, artifact) => {
    const outcome = await captureScreenshot(screenshotAnchor(), async () => ({
      status: "captured",
      artifact: artifact as ScreenshotArtifactDraft,
    }));
    expect(outcome).toMatchObject({ status: "error", code });
    expect(outcome).not.toHaveProperty("artifact");
  });
});

describe("copied multi-source style attribution", () => {
  it("orders source tiers deterministically and corroborates only explicit inputs", () => {
    const input = attributionInput({
      requestedProperties: ["opacity", "display", "color"],
      computedStyle: { opacity: "0.5", display: "block", color: "red" },
      runtimeSources: [
        runtimeStylesheet("runtime-sheet", { display: "block" }),
        runtimeInline("runtime-inline", { opacity: "0.5" }),
      ],
      sourceHints: [generatedHint("hint-source", "hint-1", { color: "red" })],
      adapterAttributions: [adapterSource("adapter-source", ["hint-1"], { color: "red" })],
    });

    const first = assembleStyleAttribution(input);
    const second = assembleStyleAttribution({
      ...input,
      requestedProperties: [...input.requestedProperties].reverse(),
      runtimeSources: [...input.runtimeSources].reverse(),
    });
    expect(first).toEqual(second);
    expect(first).toMatchObject({
      status: "found",
      value: {
        sources: [
          { id: "runtime-inline", kind: "runtime-inline" },
          { id: "runtime-sheet", kind: "runtime-stylesheet" },
          { id: "adapter-source", kind: "adapter-attribution" },
          { id: "hint-source", kind: "generated-hint" },
        ],
        properties: [
          { property: "color", state: "corroborated" },
          { property: "display", state: "single-source" },
          { property: "opacity", state: "single-source" },
        ],
      },
    });
  });

  it("preserves conflicting sources without choosing a primary", () => {
    const outcome = assembleStyleAttribution(
      attributionInput({
        requestedProperties: ["color"],
        computedStyle: { color: "red" },
        runtimeSources: [
          runtimeInline("inline", { color: "red" }),
          runtimeStylesheet("sheet", { color: "blue" }),
        ],
      }),
    );
    expect(outcome).toMatchObject({
      status: "found",
      value: {
        properties: [{ property: "color", state: "conflict", sourceIds: ["inline", "sheet"] }],
        unresolved: [],
        limitations: [{ code: "source-conflict", detail: "color" }],
      },
    });
  });

  it("groups inaccessible, identity, computed, and adapter unresolved evidence", () => {
    const outcome = assembleStyleAttribution(
      attributionInput({
        requestedProperties: ["color", "height", "margin", "width"],
        computedStyle: { color: "red", margin: "4px", width: "10px" },
        unresolved: [{ property: "color", reason: "stylesheet-unavailable", computedValue: "red" }],
        adapterFailures: [{ adapterId: "tailwind", code: "timeout", properties: ["margin"] }],
      }),
    );
    expect(outcome).toMatchObject({
      status: "found",
      value: {
        partial: true,
        unresolved: [
          { reason: "stylesheet-unavailable", properties: [{ property: "color" }] },
          { reason: "computed-style-unavailable", properties: [{ property: "height" }] },
          { reason: "identity-unproven", properties: [{ property: "width" }] },
          { reason: "adapter-unavailable", properties: [{ property: "margin" }] },
        ],
      },
    });
  });

  it("fails closed on freshness drift and conflicting source identities", () => {
    const stale = attributionInput();
    expect(
      assembleStyleAttribution({
        ...stale,
        afterStamp: { ...stale.afterStamp, visualRevision: 8 },
      }),
    ).toEqual({ status: "unavailable", reason: "evidence-stale" });

    const duplicate = runtimeInline("duplicate", { color: "red" });
    expect(
      assembleStyleAttribution(
        attributionInput({
          requestedProperties: ["color"],
          runtimeSources: [duplicate, { ...duplicate, declarations: { color: "blue" } }],
        }),
      ),
    ).toMatchObject({ status: "error", code: "source-id-conflict" });
  });

  it("makes source, declaration, property-source, hint, label, and value limits explicit", () => {
    const manyDeclarations = Object.fromEntries(
      Array.from({ length: STYLE_ATTRIBUTION_LIMITS.maxDeclarationsPerSource + 1 }, (_, index) => [
        `--p-${index}`,
        index === 0 ? "x".repeat(STYLE_ATTRIBUTION_LIMITS.maxCssValueLength + 1) : `${index}`,
      ]),
    );
    const requestedProperties = Object.keys(manyDeclarations);
    const hints = Array.from(
      { length: STYLE_ATTRIBUTION_LIMITS.maxHintsPerUseSite + 1 },
      (_, index) => generatedHint(`hint-${index}`, `input-${index}`, { color: "red" }),
    );
    const sourceHeavy = Array.from(
      { length: STYLE_ATTRIBUTION_LIMITS.maxSourceIdsPerProperty + 1 },
      (_, index) => runtimeInline(`runtime-${index}`, { zIndex: `${index}` }),
    );
    const outcome = assembleStyleAttribution(
      attributionInput({
        requestedProperties: [...requestedProperties, "color", "z-index"],
        computedStyle: { color: "red", "z-index": "1" },
        runtimeSources: [
          runtimeInline("bounded", manyDeclarations, "l".repeat(120)),
          ...sourceHeavy,
        ],
        sourceHints: hints,
        maxSources: STYLE_ATTRIBUTION_LIMITS.maxSources,
      }),
    );
    expect(outcome).toMatchObject({
      status: "found",
      value: { partial: true, truncated: true },
    });
    if (outcome.status !== "found") throw new Error("Expected bounded attribution result");
    expect(outcome.value.sources.length).toBeLessThanOrEqual(STYLE_ATTRIBUTION_LIMITS.maxSources);
    expect(outcome.value.limitations.map((entry) => entry.code)).toEqual(
      expect.arrayContaining(["hint-limit", "declaration-limit", "label-truncated"]),
    );
    expect(outcome.value.unresolved.some((group) => group.reason === "source-limit")).toBe(true);
  });

  it("does not downgrade an over-limit competing property to single-source", () => {
    const outcome = assembleStyleAttribution(
      attributionInput({
        requestedProperties: ["z-index"],
        computedStyle: { "z-index": "1" },
        runtimeSources: Array.from(
          { length: STYLE_ATTRIBUTION_LIMITS.maxSourceIdsPerProperty + 1 },
          (_, index) => runtimeInline(`source-${index}`, { "z-index": `${index}` }),
        ),
      }),
    );
    expect(outcome).toMatchObject({
      status: "found",
      value: {
        properties: [],
        unresolved: [
          {
            reason: "source-limit",
            properties: [{ property: "z-index", computedValue: "1" }],
          },
        ],
      },
    });
  });

  it("keeps a healthy Adapter attribution when a sibling Adapter fails", () => {
    const outcome = assembleStyleAttribution(
      attributionInput({
        requestedProperties: ["color", "margin"],
        computedStyle: { color: "red", margin: "4px" },
        sourceHints: [generatedHint("hint-source", "hint-1", { color: "red" })],
        adapterAttributions: [adapterSource("healthy-adapter", ["hint-1"], { color: "red" })],
        adapterFailures: [{ adapterId: "broken", code: "timeout", properties: ["margin"] }],
      }),
    );
    expect(outcome).toMatchObject({
      status: "found",
      value: {
        properties: [{ property: "color", state: "corroborated" }],
        unresolved: [
          {
            reason: "adapter-unavailable",
            properties: [{ property: "margin", computedValue: "4px" }],
          },
        ],
      },
    });
  });

  it("isolates invalid copied identity and healthy adapter siblings", () => {
    const outcome = assembleStyleAttribution(
      attributionInput({
        requestedProperties: ["color", "display"],
        computedStyle: { color: "red", display: "block" },
        runtimeSources: [runtimeInline("healthy", { display: "block" })],
        sourceHints: [
          { ...generatedHint("wrong-hint", "wrong", { color: "red" }), useSiteId: "other" },
        ],
        adapterFailures: [{ adapterId: "broken", code: "error", properties: ["color"] }],
      }),
    );
    expect(outcome).toMatchObject({
      status: "found",
      value: {
        properties: [{ property: "display", state: "single-source", sourceIds: ["healthy"] }],
      },
    });
    if (outcome.status !== "found") throw new Error("Expected copied attribution result");
    expect(outcome.value.unresolved).toContainEqual({
      reason: "identity-unproven",
      properties: [{ property: "color", computedValue: "red" }],
    });
    expect(outcome.value.limitations.map((entry) => entry.code)).toEqual(
      expect.arrayContaining(["identity-unproven", "adapter-unavailable"]),
    );
  });

  it("coalesces empty static-hint adapter failures into a public-safe limitation code", () => {
    const componentId = "component_76c0c57fbb4147fea57e0fbc0c9a731b";
    const useSiteId = "dus_13eb25febf8217e02d87774a12eb9782";
    const evidenceStamp = { ...stamp(), componentId };
    const hints = [
      {
        id: "hint-source:5:0",
        kind: "generated-hint" as const,
        label: "p-4",
        declarations: {},
        useSiteId,
        hintGeneration: 5,
        hintId: "hint:5:0",
        sourceLocation: { file: "src/style-probe.tsx", line: 16, column: 9 },
      },
      {
        id: "hint-source:5:1",
        kind: "generated-hint" as const,
        label: "styleProbeInitial",
        declarations: {},
        useSiteId,
        hintGeneration: 5,
        hintId: "hint:5:1",
        sourceLocation: { file: "src/style-probe.tsx", line: 16, column: 17 },
      },
    ];
    const adapters = [
      {
        ...adapterSource("ecosystem.tailwind:hint:5:0", ["hint:5:0"], {}),
        label: "p-4",
        adapterId: "ecosystem.tailwind",
      },
      {
        ...adapterSource("ecosystem.css-modules:hint:5:1", ["hint:5:1"], {}),
        label: "styleProbeInitial",
        adapterId: "ecosystem.css-modules",
      },
    ];
    const input = attributionInput({
      componentId,
      useSiteId,
      beforeStamp: evidenceStamp,
      afterStamp: { ...evidenceStamp },
      requestedProperties: ["color", "display"],
      computedStyle: { color: "rgb(23, 32, 42)", display: "block" },
      sourceHints: hints,
      adapterAttributions: adapters,
      unresolved: [
        {
          property: "color",
          computedValue: "rgb(23, 32, 42)",
          reason: "no-matching-rule",
        },
        { property: "display", computedValue: "block", reason: "no-matching-rule" },
      ],
    });

    const first = assembleStyleAttribution(input);
    const second = assembleStyleAttribution({
      ...input,
      adapterAttributions: [...adapters].reverse(),
    });

    expect(first).toEqual(second);
    expect(first).toMatchObject({
      status: "found",
      value: {
        sources: [],
        properties: [],
        unresolved: [
          {
            reason: "no-matching-rule",
            properties: [
              { property: "color", computedValue: "rgb(23, 32, 42)" },
              { property: "display", computedValue: "block" },
            ],
          },
        ],
        partial: true,
        truncated: false,
        limitations: [{ code: "identity-unproven" }],
      },
    });
    if (first.status !== "found") throw new Error("Expected bounded attribution result");
    expect(new Set(first.value.limitations.map((entry) => entry.code)).size).toBe(
      first.value.limitations.length,
    );
  });
});

function screenshotAnchor(): ScreenshotCaptureAnchor {
  return {
    target: { type: "component", componentId: "component-1" },
    viewport: { width: 1_024, height: 768, deviceScaleFactor: 2 },
    rect: { x: 10, y: 20, width: 100, height: 50 },
    visualRevision: 7,
    capturedAt: 900,
  };
}

function pngArtifact(): ScreenshotArtifactDraft {
  return { mimeType: "image/png", width: 1, height: 1, base64: PNG_1X1 };
}

function capturedPng() {
  return { status: "captured" as const, artifact: pngArtifact() };
}

function truncatePngPayload(base64: string): string {
  const decoded = atob(base64);
  return btoa(decoded.slice(0, -4));
}

function stamp(): StyleEvidenceStamp {
  return {
    sessionEpoch: 1,
    componentId: "component-1",
    indexGeneration: 2,
    mountedRevision: 3,
    visualRevision: 7,
    hintGeneration: 5,
    adapterEpoch: 4,
  };
}

function attributionInput(
  overrides: Partial<StyleAttributionAssemblyInput> = {},
): StyleAttributionAssemblyInput {
  const evidenceStamp = stamp();
  return {
    componentId: "component-1",
    useSiteId: "use-site-1",
    captureId: "capture-1",
    capturedAt: 100,
    beforeStamp: evidenceStamp,
    afterStamp: { ...evidenceStamp },
    requestedProperties: [],
    computedStyle: {},
    runtimeSources: [],
    sourceHints: [],
    adapterAttributions: [],
    ...overrides,
  };
}

function runtimeInline(
  id: string,
  declarations: Readonly<Record<string, string>>,
  label = "inline",
) {
  return {
    id,
    kind: "runtime-inline" as const,
    label,
    declarations,
    componentId: "component-1",
    elementId: "element-1",
    visualRevision: 7,
  };
}

function runtimeStylesheet(id: string, declarations: Readonly<Record<string, string>>) {
  return {
    id,
    kind: "runtime-stylesheet" as const,
    label: ".button",
    declarations,
    componentId: "component-1",
    elementId: "element-1",
    visualRevision: 7,
    sheetId: "sheet-1",
    ruleId: `rule-${id}`,
    selector: ".button",
  };
}

function generatedHint(id: string, hintId: string, declarations: Readonly<Record<string, string>>) {
  return {
    id,
    kind: "generated-hint" as const,
    label: "text-red-500",
    declarations,
    useSiteId: "use-site-1",
    hintGeneration: 5,
    hintId,
  };
}

function adapterSource(
  id: string,
  inputHintIds: readonly string[],
  declarations: Readonly<Record<string, string>>,
) {
  return {
    id,
    kind: "adapter-attribution" as const,
    label: "Tailwind",
    declarations,
    adapterId: "tailwind",
    adapterVersion: "1.0.0",
    adapterEpoch: 4,
    componentId: "component-1",
    useSiteId: "use-site-1",
    inputHintIds,
  };
}
