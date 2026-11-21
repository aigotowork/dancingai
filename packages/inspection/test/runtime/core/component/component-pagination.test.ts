/** @aiPurpose Verify complete branch pagination and rejection after an index replacement. */
import { expect, it } from "vitest";
import { ComponentRegistry } from "../../../../src/runtime/core/component/component-registry.js";
import { isDiveIntoComponentResult, isGetPageSnapshotResult } from "@dancingai/inspection-contracts/protocol";

it("reads beyond 50 without dropping siblings, ends exactly and fences stale/cross-branch cursors", () => {
  const registry = new ComponentRegistry();
  const children = Array.from({ length: 121 }, (_, index) => ({ id: `component_${index}`, useSiteId: `dus_${index.toString(16).padStart(32, "0")}`, displayName: `Child ${index}`, childrenIds: [], parentId: "root", flags: {}, lastSeenAt: 1 }));
  const root = { id: "root", useSiteId: `dus_${"f".repeat(32)}`, displayName: "Application", childrenIds: children.map(child => child.id), flags: {}, lastSeenAt: 1 };
  registry.replaceAll({ generation: 1, capturedAt: 1, records: [root, ...children] });
  expect(registry.getPageSnapshot()).not.toHaveProperty("nextCursor");
  const roots = registry.getPageSnapshot({ cursor: null });
  const wire = { ...roots, components: roots.components.map(({ childrenIds, ...component }) => ({ ...component, childCount: childrenIds.length })) };
  expect(isGetPageSnapshotResult(wire, { cursor: null })).toBe(true);
  expect(wire.nextCursor).toBeNull();
  const ids: string[] = []; let cursor: string | null = null, firstCursor = "";
  do {
    const params = { componentId: "root", cursor, limit: 50 }, page = registry.diveIntoComponent("root", { cursor, limit: 50 });
    if (page.status !== "found") throw new Error("Missing root");
    const result = { componentId: "root", children: page.children.map(({ childrenIds, ...component }) => ({ ...component, childCount: childrenIds.length })), truncated: page.truncated, nextCursor: page.nextCursor };
    expect(isDiveIntoComponentResult(result, params)).toBe(true);
    expect(isDiveIntoComponentResult({ ...result, nextCursor: null }, params)).toBe(!page.truncated);
    ids.push(...page.children.map(child => child.id)); cursor = page.nextCursor ?? null; firstCursor ||= cursor ?? "";
  } while (cursor);
  expect(new Set(ids).size).toBe(121); expect(ids).toHaveLength(121);
  expect(() => registry.getPageSnapshot({ cursor: firstCursor })).toThrow("stale-cursor");
  registry.replaceAll({ generation: 2, capturedAt: 2, records: [root, ...children] });
  expect(() => registry.diveIntoComponent("root", { cursor: firstCursor })).toThrow("stale-cursor");
});
