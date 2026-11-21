import { expect, it } from "vitest";
import { observationInventory } from "../../../src/overlay/exploration/observation.js";

it("retains complete supplied observation metadata and reports candidate gaps", () => {
  const observation = {
    semantics: "association-before-geometry/v1" as const,
    observationId: "original-request",
    inventory: {
      components: [
        { id: "target", displayName: "Target", childCount: 0 },
        { id: "other", displayName: "Other", childCount: 0 },
      ],
      boxes: [{ componentId: "target", box: { x: 1, y: 2, width: 3, height: 4 } }],
      truncated: true,
    },
    observation: {
      startedAt: 100,
      durationMs: 20,
      groups: [
        {
          unitIndex: 0,
          rootGroups: 1,
          association: { startMs: 1, endMs: 2 },
          geometry: { startMs: 3, endMs: 4 },
        },
      ],
    },
    geometry: {
      outcomes: [
        {
          componentId: "target",
          status: "mounted-candidate",
          reason: null,
          rect: { x: 1, y: 2, width: 3, height: 4 },
          roots: { sampled: 1, measured: 1, truncated: false },
        },
        {
          componentId: "other",
          useSiteId: "original-site",
          status: "stale",
          reason: "association-invalidated",
          rect: null,
          roots: { sampled: 1, measured: 1, truncated: true },
        },
      ],
    },
    coverage: {
      initialComponentCount: 1,
      graphTruncated: false,
      targetLimitReached: false,
      unobservedComponents: 0,
      incompleteGroups: 0,
    },
  };
  const result = observationInventory(observation);
  expect(result.basis).toBe("runtime-observation");
  expect(result.observation).toBe(observation);
  expect(result.observation?.geometry).toEqual(observation.geometry);
  expect(result.gaps.join(" ")).toContain("当前");
  expect(result.gaps.join(" ")).toContain("目标缺口 1");
});
