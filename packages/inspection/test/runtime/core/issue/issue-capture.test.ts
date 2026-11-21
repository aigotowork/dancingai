import { describe, expect, it } from "vitest";
import { ComponentDebugBus } from "../../../../src/runtime/core/index.js";

describe("Issue producer capture facts", () => {
  it("retains immutable lifecycle and evidence through concurrent retry and timeline eviction", async () => {
    const bus = new ComponentDebugBus({
      appName: "capture",
      projectId: "project",
      sessionId: "session",
      timeline: { limit: 1 },
      issues: { issueLimit: 1, clock: () => 10 },
    });
    const input = { clientMutationId: "mutation", evidence: { timeline: true } };
    bus.appendTimelineRecord({ id: "before", type: "interaction", timestamp: 9, payload: {} });
    const [created, concurrent] = await Promise.all([
      bus.createReviewIssue(input),
      bus.createReviewIssue(input),
    ]);
    expect(created.status).toBe("created");
    expect(concurrent.status).toBe("existing");
    if (created.status !== "created" || concurrent.status !== "existing")
      throw new Error("Expected committed capture");
    expect(concurrent.lifecycle).toEqual(created.lifecycle);
    expect(created.issue.evidence.timeline).toMatchObject({
      status: "captured",
      value: [{ id: "before" }],
    });
    const original = structuredClone(created);
    created.lifecycle.payload = { corrupted: true };
    bus.appendTimelineRecord({ id: "later", type: "interaction", timestamp: 11, payload: {} });
    const retry = await bus.createReviewIssue(input);
    expect(retry).toEqual({ ...original, status: "existing" });
    expect(bus.getRecentTimeline().records.map((record) => record.id)).toEqual(["later"]);
    await bus.createReviewIssue({ ...input, clientMutationId: "replacement" });
    expect(await bus.createReviewIssue(input)).toMatchObject({
      status: "conflict",
      reason: "mutation-result-expired",
    });
    bus.setSession("next-session");
    expect(
      await bus.createReviewIssue({ ...input, clientMutationId: "replacement" }),
    ).toMatchObject({ status: "conflict", reason: "mutation-scope-mismatch" });
    bus.dispose();
  });
});
