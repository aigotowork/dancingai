/** @aiPurpose Exercise fixed prefix reads across equal clocks, late appends, eviction and source reset. */
import { expect, it } from "vitest";
import { TimelineStore } from "../../../src/runtime/core/timeline-store.js";

it("pages by append order and keeps a fixed prefix despite late old timestamps", () => {
  const store = new TimelineStore({ limit: 3 });
  const append = (id: string, timestamp: number) =>
    store.append({ id, timestamp, type: "network", payload: null });
  append("a", 10);
  append("b", 10);
  append("c", 1);
  const first = store.read({ limit: 1 });
  if (first.status !== "read" || !first.nextCursor) throw Error("Missing page");
  expect(first.entries.map((e) => e.record.id)).toEqual(["a"]);
  append("d", 0);
  const second = store.read({ cursor: first.nextCursor, limit: 2 });
  expect(second).toMatchObject({
    status: "read",
    evicted: 1,
    throughSequence: 3,
    entries: [{ sequence: 2 }, { sequence: 3 }],
    nextCursor: null,
  });
  expect(store.read({ cursor: { sourceId: first.sourceId, afterSequence: 3 } })).toMatchObject({
    entries: [{ record: { id: "d" } }],
  });
  store.clear();
  expect(store.read({ cursor: first.nextCursor })).toEqual({
    status: "unavailable",
    reason: "source-changed",
  });
  store.dispose();
  expect(store.read()).toEqual({ status: "unavailable", reason: "disposed" });
});
