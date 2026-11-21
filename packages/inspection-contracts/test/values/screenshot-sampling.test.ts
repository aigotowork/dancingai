/** @aiPurpose Validate portable sampling geometry without admitting contradictory or live values. */
import { expect, it } from "vitest";
import { isScreenshotSampling } from "../../src/values/index.js";

const sampling = {
  kind: "component-viewport-intersection",
  componentRect: { x: -20, y: -30, width: 1100, height: 900 },
  rect: { x: 0, y: 0, width: 974, height: 805 },
  viewport: { width: 974, height: 805, deviceScaleFactor: 2 },
};

it("accepts exact JSON round trips without interpreting CSS geometry as bitmap dimensions", () => {
  expect(isScreenshotSampling(JSON.parse(JSON.stringify(sampling)))).toBe(true);
  expect(isScreenshotSampling({ ...sampling, basis: { kind: "rendered-descendant-dom", rootCount: 16 } })).toBe(true);
});

it.each([
  { ...sampling, rect: { ...sampling.rect, width: 1100 } },
  { ...sampling, rect: { ...sampling.rect, x: -20 } },
  { ...sampling, rect: { ...sampling.rect, height: 0 } },
  { ...sampling, componentRect: { ...sampling.componentRect, width: Number.NaN } },
  { ...sampling, viewport: { ...sampling.viewport, deviceScaleFactor: 0 } },
  { ...sampling, viewport: { ...sampling.viewport, width: Number.POSITIVE_INFINITY } },
  { ...sampling, selector: ".reader" },
  ...[undefined, { kind: "single-render-root", rootCount: 1 }, { kind: "rendered-descendant-dom", rootCount: 0 },
    { kind: "rendered-descendant-dom", rootCount: 17 }, { kind: "rendered-descendant-dom", rootCount: 1.5 },
    { kind: "rendered-descendant-dom", rootCount: 1, selector: "div" }].map(basis => ({ ...sampling, basis })),
])("rejects inconsistent, unbounded or foreign sampling values: %j", (value) => {
  expect(isScreenshotSampling(value)).toBe(false);
});

it("does not invoke geometry accessors at the copied-value boundary", () => {
  let calls = 0;
  const input = {
    ...sampling,
    get rect() {
      calls += 1;
      return sampling.rect;
    },
  };
  expect(isScreenshotSampling(input)).toBe(false);
  expect(calls).toBe(0);
});

it("accepts complete component bounds outside the viewport without admitting a clipped full image", () => {
  const full = {...sampling, kind: "component-full", rect: {...sampling.componentRect}};
  expect(isScreenshotSampling(full)).toBe(true);
  expect(isScreenshotSampling({...full, rect: sampling.rect})).toBe(false);
});
