import { expect, it } from "vitest";
import { createIssueWorkspaceReader } from "../../../src/inspection-ui/workspace/index.js";

const session = {
  id: "runtime_one",
  projectId: "project_one",
  appName: "Observed",
  connectedAt: 1,
};
function reader(request: () => Promise<unknown>) {
  return createIssueWorkspaceReader({
    session,
    capabilities: ["review-issues"],
    transport: { request },
    readLiveSessionIds: async () => [session.id],
    refreshReadiness: async () => {},
  });
}
const empty = (limit: number, projectId = session.projectId) => ({
  status: "empty",
  projectId,
  sessionId: session.id,
  limit,
  issues: [],
  truncated: false,
});
it("standalone binding retains the latest admitted query and rejects foreign scope", async () => {
  let settle!: (value: unknown) => void;
  let next: () => Promise<unknown> = () =>
    new Promise((resolve) => {
      settle = resolve;
    });
  const value = reader(() => next());
  const earlier = value.commands.setIssueQuery({ limit: 1 });
  next = async () => empty(2);
  await value.commands.setIssueQuery({ limit: 2 });
  settle(empty(1));
  await earlier;
  expect(value.getView().issues.queue.query.limit).toBe(2);
  expect(value.getState().issues.list).toMatchObject({ status: "empty", data: { limit: 2 } });
  next = async () => empty(2, "foreign");
  await value.commands.refreshIssues();
  expect(value.getState().issues.list).toMatchObject({
    status: "error",
    failure: { source: "validation" },
  });
  value.dispose();
});
it("disposal withdraws publication and borrowed transport ownership stays with host", async () => {
  let settle!: (value: unknown) => void;
  const value = reader(
    () =>
      new Promise((resolve) => {
        settle = resolve;
      }),
  );
  let notifications = 0;
  value.subscribe(() => notifications++);
  const pending = value.commands.refreshIssues();
  const before = value.getState();
  value.dispose();
  settle(empty(50));
  await pending;
  expect(value.getState()).toBe(before);
  expect(notifications).toBe(1);
  await expect(value.commands.refreshIssues()).rejects.toThrow("disposed");
});
