import { describe, expect, it } from "vitest";
import {
  isGetComponentAtPointParams,
  isGetComponentAtPointResult,
  MAX_COMPONENT_POINT_COORDINATE,
} from "../../../src/protocol/index.js";

describe("component point query", () => {
  it("bounds viewport coordinates and rejects supplied scope or runtime objects", () => {
    expect(isGetComponentAtPointParams({ x: 0, y: 3.5 })).toBe(true);
    for (const value of [
      { x: NaN, y: 0 },
      { x: Infinity, y: 0 },
      { x: MAX_COMPONENT_POINT_COORDINATE + 1, y: 0 },
      { x: 1, y: 2, sessionId: "s" },
      { x: 1, y: 2, element: {} },
    ])
      expect(isGetComponentAtPointParams(value)).toBe(false);
  });
  it("correlates the original point and returns only mounted identity or explicit absence", () => {
    const params = { x: 4, y: 8 };
    expect(
      isGetComponentAtPointResult({ ...params, componentId: "component_checkout" }, params),
    ).toBe(true);
    expect(isGetComponentAtPointResult({ ...params, componentId: null }, params)).toBe(true);
    for (const result of [
      { x: 5, y: 8, componentId: "component_checkout" },
      { ...params, componentId: `dus_${"a".repeat(32)}` },
      { ...params, componentId: "" },
      { ...params, componentId: "c", element: {} },
    ])
      expect(isGetComponentAtPointResult(result, params)).toBe(false);
  });
});
