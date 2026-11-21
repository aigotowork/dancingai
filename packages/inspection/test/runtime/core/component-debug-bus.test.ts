import type { ComponentIndexRecord } from "@dancingai/inspection-contracts/values";
import { describe, expect, it } from "vitest";
import {
  ComponentDebugBus,
  ComponentQueryInputError,
  ComponentVisualInputError,
} from "../../../src/runtime/core/index.js";

const USE_SITE_ID = "dus_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

function component(id = "page"): ComponentIndexRecord {
  return {
    id,
    useSiteId: USE_SITE_ID,
    displayName: "Page",
    childrenIds: [],
    flags: {},
    lastSeenAt: 1,
  };
}

describe("ComponentDebugBus facade", () => {
  it("reports index status and terminates only the Issue lifecycle", () => {
    const bus = new ComponentDebugBus({ appName: "facade", sessionId: "session-a" });
    expect(bus.getComponentIndexStatus()).toEqual({ generation: 0, componentCount: 0 });

    bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [component()] });
    expect(bus.getComponentIndexStatus()).toEqual({ generation: 1, componentCount: 1 });

    bus.disposeIssueLifecycle();
    bus.disposeIssueLifecycle();
    expect(bus.getIssueTrace("issue-missing")).toEqual({
      status: "disposed",
      issueId: "issue-missing",
    });
    expect(
      bus.appendTimelineRecord({
        id: "timeline-after-dispose",
        type: "interaction",
        componentId: "page",
        timestamp: 2,
        payload: {},
      }),
    ).toEqual({ status: "disposed", recordId: "timeline-after-dispose" });
    expect(bus.getComponentSummary("page")).toMatchObject({ status: "found" });
  });

  it.each(["", " page ", "dus_definition", "x".repeat(257), "page\0child"])(
    "uses one exact mounted-component selector across public domains: %p",
    async (componentId) => {
      const bus = new ComponentDebugBus({ appName: "identity", sessionId: "session-a" });

      expect(() => bus.getComponentSummary(componentId)).toThrowError(ComponentQueryInputError);
      expect(await bus.getComponentState(componentId)).toMatchObject({
        status: "error",
        error: { code: "invalid-component-id" },
      });
      expect(await bus.getComponentOperations(componentId)).toMatchObject({
        status: "error",
        error: { code: "invalid-component-id" },
      });
      expect(() => bus.getComponentBox(componentId)).toThrowError(ComponentVisualInputError);
      expect(
        await bus.createIssue({
          clientMutationId: `mutation-${componentId.length}`,
          componentId,
          evidence: {
            state: false,
            visual: false,
            operations: false,
            timeline: false,
            browser: false,
          },
        }),
      ).toMatchObject({ status: "error", error: { code: "invalid-request" } });
    },
  );
});
