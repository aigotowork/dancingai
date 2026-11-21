import { describe, expect, it } from "vitest";
import { ComponentDebugBus } from "../../../../src/runtime/core/index.js";

describe("IssueService review-context seam", () => {
  it("projects only the currently scoped Issue and clears it on session change", async () => {
    const bus = new ComponentDebugBus({
      appName: "issue-service-review-context",
      projectId: "project-a",
      sessionId: "session-a",
    });
    const created = await bus.createReviewIssue({
      clientMutationId: "issue-service-review-1",
      annotation: { content: "Session scoped", severity: "question" },
      evidence: { timeline: false },
    });
    if (created.status !== "created") throw new Error("expected created issue");
    expect(bus.getReviewContext(created.issue.id)).toMatchObject({ status: "found" });

    bus.setSession("session-b");
    expect(bus.getReviewContext(created.issue.id)).toMatchObject({
      status: "not-found",
      projectId: "project-a",
      sessionId: "session-b",
    });
  });

  it("keeps projection calls read-only and does not change Issue list retention", async () => {
    const bus = new ComponentDebugBus({
      appName: "issue-service-read-only",
      projectId: "project-a",
      sessionId: "session-a",
    });
    const created = await bus.createIssue({
      clientMutationId: "issue-service-review-2",
      annotation: { content: "Read only", severity: "bug" },
      evidence: { timeline: false },
    });
    if (created.status !== "created") throw new Error("expected created issue");

    const before = bus.getIssues();
    bus.getReviewContext(created.issue.id, { limit: 1 });
    const after = bus.getIssues();
    expect(after).toEqual(before);
  });
});
