/** @aiPurpose Keep optional locator facts immutable and reject malformed metadata at registry admission. */
import { expect, it } from "vitest";
import {
  buildRegistryState,
  cloneComponentIndexRecord,
} from "../../../../src/runtime/core/component/component-index-snapshot.js";

const path = [`site:dus_${"1".repeat(32)}`];
const record = {
  id: "instance",
  displayName: "Card",
  useSiteId: `dus_${"1".repeat(32)}`,
  childrenIds: [],
  flags: {},
  lastSeenAt: 1,
  locator: { version: 1 as const, path: [...path] },
};
it("copies location clues at admission and every read", () => {
  const candidate = structuredClone(record);
  const state = buildRegistryState({ generation: 1, capturedAt: 1, records: [candidate] });
  candidate.locator.path.push("key:changed");
  const saved = state.recordsById.get("instance");
  if (!saved) throw new Error("Expected committed component");
  expect(saved.locator?.path).toEqual(path);
  const copy = cloneComponentIndexRecord(saved);
  if (!copy.locator) throw new Error("Expected copied locator");
  copy.locator.path.push("key:changed-again");
  expect(saved.locator?.path).toEqual(path);
});
it("rejects unknown versions, missing source positions and oversized paths", () => {
  for (const locator of [
    { version: 2, path },
    { version: 1, path: ["key:a"] },
    { version: 1, path: Array(65).fill(path[0]) },
  ]) {
    expect(() =>
      buildRegistryState({ generation: 1, capturedAt: 1, records: [{ ...record, locator }] }),
    ).toThrow("invalid-record");
  }
});
