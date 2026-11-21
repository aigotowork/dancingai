/** @aiPurpose Validate the additive finite-lease grammar without weakening existing result correlation. */
import { expect, it } from "vitest";
import { isSetInteractionControlParams, isSetInteractionControlResult } from "../../../src/protocol/index.js";
it("accepts an optional bounded Runtime-local duration and preserves old callers", () => {
  const original = { action: "acquire", clientMutationId: "one" };
  expect(isSetInteractionControlParams(original)).toBe(true);
  for (const ttlMs of [1, 60_000])
    expect(isSetInteractionControlParams({ ...original, ttlMs })).toBe(true);
  for (const ttlMs of [0, -1, 60_001, 1.5, NaN, Infinity, "10", undefined])
    expect(isSetInteractionControlParams({ ...original, ttlMs })).toBe(false);
  expect(
    isSetInteractionControlParams({
      action: "release",
      leaseId: "one",
      ttlMs: 10,
    }),
  ).toBe(false);
  expect(
    isSetInteractionControlResult(
      { status: "acquired", leaseId: "lease" },
      { ...original, action: "acquire", ttlMs: 100 },
    ),
  ).toBe(true);
});
