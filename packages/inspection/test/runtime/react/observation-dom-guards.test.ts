import { expect, it } from "vitest";
import { inspectionContains, isInspectionToolNode } from "../../../src/runtime/react/dom/InspectionRoots.js";

it("stops before a platform method call when its member getter withdraws the observation", () => {
  let allowed = true,
    invoked = 0;
  const node = {
    nodeType: 1,
    get closest() {
      allowed = false;
      return () => {
        invoked++;
        return null;
      };
    },
  } as unknown as Node;
  expect(() =>
    isInspectionToolNode(node, () => {
      if (!allowed) throw new Error("Withdrawn");
    }),
  ).toThrow("Withdrawn");
  expect(invoked).toBe(0);
});

it("fences scope.contains retrieval separately from invocation", () => {
  let allowed = true,
    invoked = 0;
  const scope = {
    nodeType: 9,
    get contains() {
      allowed = false;
      return () => {
        invoked++;
        return true;
      };
    },
  } as unknown as Document;
  const node = { nodeType: 1 } as Node;
  expect(() =>
    inspectionContains(scope, node, () => {
      if (!allowed) throw new Error("Withdrawn");
    }),
  ).toThrow("Withdrawn");
  expect(invoked).toBe(0);
});
