/** @aiPurpose Preserve default accumulating Issue reads and explicit narrow-host single-page/trace budgets. */
import { type IssueSummary, RPC_METHODS } from "@dancingai/inspection-contracts/protocol";
import { expect, it } from "vitest";
import { createIssueWorkspaceReader } from "../../../src/inspection-ui/workspace/index.js";

const session = { id: "session_one", projectId: "project_one", appName: "Fixture", connectedAt: 1 };
const scope = { projectId: session.projectId, sessionId: session.id };
const summary = (id: string): IssueSummary => ({
  id,
  revision: 1,
  scope,
  type: "manual_review",
  annotation:{content:"Saved",severity:"bug"},
  target: { type: "component",componentId:"component_one" },
  status: "open",
  evidenceStatus: "partial",
  createdAt: 1,
});
it.each(["append", "replace"] as const)(
  "uses real cursors with %s traversal without changing canonical pages",
  async (pageTraversal) => {
    let page = 0,
      fail = false;
    const calls: unknown[] = [];
    const reader = createIssueWorkspaceReader({
      session,
      capabilities: ["review-issues"],
      pageTraversal,
      traceLimit: 20,
      readLiveSessionIds: async () => [session.id],
      refreshReadiness: async () => {},
      transport: {
        async request(request) {
          calls.push(request);
          if (request.method === RPC_METHODS.getIssueTrace)
            return { status: "not-found", ...scope, issueId: "issue_0_0" };
          if (fail) {
            fail = false;
            throw new Error("temporary page loss");
          }
          const number = page++;
          return {
            status: "truncated",
            ...scope,
            limit: 20,
            issues: Array.from({ length: 20 }, (_, i) => summary(`issue_${number}_${i}`)),
            truncated: true,
            nextCursor: `cursor_${number}`,
          };
        },
      },
    });
    await reader.commands.setIssueQuery({ limit: 20 });
    await reader.commands.loadMoreIssues();
    expect(reader.getView().issues.queue.loadedCount).toBe(pageTraversal === "append" ? 40 : 20);
    expect(calls[1]).toMatchObject({ params: { cursor: "cursor_0", limit: 20 } });
    fail = true;
    await reader.commands.loadMoreIssues();
    expect(reader.getView().issues.queue.hasMore).toBe(true);
    expect(reader.getView().issues.queue.loadedCount).toBe(pageTraversal === "append" ? 40 : 20);
    await reader.commands.selectIssue("issue_0_0");
    expect(calls[3]).toMatchObject({
      method: RPC_METHODS.getIssueTrace,
      params: { issueId: "issue_0_0", limit: 20 },
    });
    for (let i = 0; i < 10; i++) await reader.commands.loadMoreIssues();
    expect(page).toBe(pageTraversal === "append" ? 10 : 12);
    expect(reader.getState().issues.queue.pages).toHaveLength(pageTraversal === "append" ? 10 : 1);
    reader.dispose();
  },
);
