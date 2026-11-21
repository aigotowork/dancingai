import { describe, expect, it } from "vitest";
import { projectExplorationHierarchy } from "../../src/overlay/exploration/hierarchy.js";
import type { ExplorationComponent } from "../../src/overlay/exploration.js";

const components: ExplorationComponent[] = [
  { id: "root", displayName: "Root", childCount: 1 },
  { id: "wrapper", displayName: "Wrapper", parentId: "root", childCount: 1 },
  { id: "leaf", displayName: "Leaf", parentId: "wrapper", childCount: 0, meta: { role: "layout" } },
  { id: "orphan", displayName: "Orphan", parentId: "missing", childCount: 0 },
];

describe("supplied exploration hierarchy", () => {
  it("crosses omitted technical ancestors without changing the original graph", () => {
    const graph = projectExplorationHierarchy(components, false);
    expect(graph.children.get(undefined)?.map((node) => node.id)).toEqual(["root", "orphan"]);
    expect(graph.children.get("root")?.map((node) => node.id)).toEqual(["leaf"]);
    expect(graph.relativeDepth("leaf")).toBe(2);
    expect(components[2]?.parentId).toBe("wrapper");
    expect(projectExplorationHierarchy(components, true).relativeDepth("leaf")).toBe(3);
  });

  it("retains explicit technical focus and actual breadcrumbs independently of filtering", () => {
    const graph = projectExplorationHierarchy(components, false, "wrapper");
    expect(graph.focused?.id).toBe("wrapper");
    expect(graph.relativeDepth("wrapper")).toBe(1);
    expect(graph.relativeDepth("leaf")).toBe(2);
    expect(graph.relativeDepth("orphan")).toBe(Infinity);
    expect(graph.ancestors.map((node) => node.id)).toEqual(["root", "wrapper"]);
  });

  it("makes cyclic supplied ancestry finite and reachable without inventing parents", () => {
    const cyclic = [
      { id: "a", displayName: "A", parentId: "b", childCount: 1 },
      { id: "b", displayName: "B", parentId: "a", childCount: 1 },
    ];
    const graph = projectExplorationHierarchy(cyclic, true);
    expect(graph.children.get(undefined)).toHaveLength(1);
    expect(Number.isFinite(graph.relativeDepth("a"))).toBe(true);
    expect(Number.isFinite(graph.relativeDepth("b"))).toBe(true);
    expect(projectExplorationHierarchy(cyclic, true, "a").ancestors).toHaveLength(2);
  });
});
