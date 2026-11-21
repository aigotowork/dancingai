import { type ComponentIndexRecord, isReviewContextProjection } from "@dancingai/inspection-contracts/values";
import { describe, expect, it } from "vitest";
import { ComponentDebugBus, projectReviewContext } from "../../../../src/runtime/core/index.js";
import type { RuntimeIssue } from "../../../../src/runtime/core/issue/issue-contracts.js";

const COMPONENT_ID = "page";
const USE_SITE_ID = "dus_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

function component(): ComponentIndexRecord {
  return {
    id: COMPONENT_ID,
    useSiteId: USE_SITE_ID,
    displayName: "Page",
    source: { file: "src/Page.tsx", line: 12 },
    childrenIds: [],
    flags: {},
    lastSeenAt: 1,
  };
}

describe("review context projection", () => {
  it("projects retained Issue evidence with an explicit found outcome", async () => {
    const bus = new ComponentDebugBus({
      appName: "review-context",
      projectId: "project-a",
      sessionId: "session-a",
    });
    bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [component()] });
    const created = await bus.createReviewIssue({
      clientMutationId: "review-context-1",
      componentId: COMPONENT_ID,
      annotation: { content: "Button is blocked", severity: "bug" },
      evidence: { timeline: false },
    });
    if (created.status !== "created") throw new Error("expected created issue");

    const result = bus.getReviewContext(created.issue.id, { clock: () => 100 });
    expect(result).toMatchObject({
      status: "found",
      context: {
        issueId: created.issue.id,
        scope: { projectId: "project-a", sessionId: "session-a" },
        title: "Button is blocked",
        source: { file: "src/Page.tsx", line: 12, componentName: "Page" },
        taxonomy: { domain: "general", source: "manual", severity: "bug" },
      },
    });
    if (result.status !== "found") throw new Error("expected found context");
    expect(isReviewContextProjection(result.context)).toBe(true);
    expect(result.context.sections.some((section) => section.key === "timeline")).toBe(false);
  });

  it("returns truncated when the caller requests a smaller bounded section window", async () => {
    const bus = new ComponentDebugBus({
      appName: "review-context-truncated",
      projectId: "project-a",
      sessionId: "session-a",
    });
    const created = await bus.createReviewIssue({
      clientMutationId: "review-context-2",
      annotation: { content: "A review note", severity: "suggestion" },
      evidence: { timeline: false },
    });
    if (created.status !== "created") throw new Error("expected created issue");

    const result = bus.getReviewContext(created.issue.id, { limit: 1, clock: () => 101 });
    expect(result).toMatchObject({ status: "truncated", context: { truncated: true } });
    if (result.status !== "truncated") throw new Error("expected truncated context");
    expect(result.context.sections).toHaveLength(1);
    expect(result.context.limitations).toContain("section-limit:1");
  });

  it("fails closed for unavailable, missing and disposed lifecycle states", async () => {
    const noSession = new ComponentDebugBus({ appName: "review-context-unavailable" });
    expect(noSession.getReviewContext("issue-1")).toMatchObject({
      status: "unavailable",
      reason: "session-unavailable",
    });

    const bus = new ComponentDebugBus({
      appName: "review-context-missing",
      projectId: "project-a",
      sessionId: "session-a",
    });
    expect(bus.getReviewContext("missing")).toEqual({
      status: "not-found",
      issueId: "missing",
      projectId: "project-a",
      sessionId: "session-a",
    });
    bus.dispose();
    expect(bus.getReviewContext("missing")).toMatchObject({
      status: "unavailable",
      reason: "disposed",
    });
  });

  it("does not retain mutations to the source Issue snapshot", () => {
    const issue = {
      id: "issue-1",
      mutation: { clientMutationId: "client-1", projectId: "project-a", sessionId: "session-a" },
      sessionId: "session-a",
      projectId: "project-a",
      type: "manual_review",
      evidence: {
        component: { status: "not-requested" },
        state: { status: "not-requested" },
        visual: { status: "not-requested" },
        operations: { status: "not-requested" },
        timeline: { status: "not-requested" },
        browser: { status: "not-requested" },
        screenshot: { status: "not-requested" },
      },
      annotation: { content: "Immutable", severity: "bug" },
      timestamp: 1,
      resolved: false,
      resolution: { status: "open" },
      version: 0,
    } satisfies RuntimeIssue;
    const first = projectReviewContext(issue, { clock: () => 1 });
    if (first.status !== "found") throw new Error("expected found context");
    (first.context.sections as unknown as Array<unknown>).push({});
    const second = projectReviewContext(issue, { clock: () => 1 });
    expect(second.status).toBe("found");
    if (second.status !== "found") throw new Error("expected found context");
    expect(second.context.sections).toHaveLength(first.context.sections.length - 1);
  });
});
