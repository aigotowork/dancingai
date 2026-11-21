/** @aiPurpose Exercise locator identity independently from traversal order and mounted IDs. */
import { expect, it } from "vitest";
import { keyedLocatorPath, uniqueComponentLocators } from "../../../src/runtime/react/identity/ComponentLocators.js";

const site = `site:dus_${"1".repeat(32)}`;
const child = `site:dus_${"2".repeat(32)}`;
it("keeps keyed items distinct across reorder and removal", () => {
  const a = [...keyedLocatorPath([site], "item:a"), child];
  const b = [...keyedLocatorPath([site], "item:b"), child];
  const before = uniqueComponentLocators([a, b]);
  expect(uniqueComponentLocators([b, a])).toEqual([before[1], before[0]]);
  expect(uniqueComponentLocators([b])).toEqual([before[1]]);
  expect(before[0]).not.toEqual(before[1]);
});
it("withholds unkeyed duplicate ancestors and their descendants", () => {
  expect(uniqueComponentLocators([[site], [site], [site, child]])).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
});
it("never truncates invalid ancestry into an apparently valid locator", () => {
  expect(uniqueComponentLocators([[...keyedLocatorPath([site], {}), child]])).toEqual([undefined]);
  expect(
    uniqueComponentLocators([[...keyedLocatorPath(Array(64).fill(site), "key"), child]]),
  ).toEqual([undefined]);
});
