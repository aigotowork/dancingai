import { describe, expect, it } from "vitest";
import {
  deferred,
  descriptor,
  issuePage,
  scopePage,
  traceResult,
} from "./fixtures/retained-history.js";
import {
  createIssueHistoryReader,
  type HistoryReadPort,
  type LocalHistoryAdmission,
  retainedTrace,
} from "../../../src/inspection-ui/workspace/history/index.js";

const authorization: LocalHistoryAdmission = {
  kind: "local-project",
  projectId: "project_one",
  instanceId: "instance-one",
  authorityId: "inspection-store",
};
function port(): HistoryReadPort<LocalHistoryAdmission> {
  return {
    async scopes() {
      return { ...scopePage(), authorization };
    },
    async issues(params) {
      return { ...issuePage(params), authorization };
    },
    async trace(params) {
      return { ...traceResult(params), authorization };
    },
  };
}
describe("project-bound retained history lifetime", () => {
  it("reads original retained identity with no current Runtime, then withdraws all state on disposal", async () => {
    const reader = createIssueHistoryReader({ authorization, reads: port() });
    await reader.commands.refreshRetainedScopes();
    await reader.commands.selectRetainedScope(descriptor.selector);
    await reader.commands.selectRetainedIssue("issue_one");
    expect(retainedTrace(reader.getState(), authorization)?.issue.scope.sessionId).toBe(
      "runtime_old",
    );
    expect(
      retainedTrace(reader.getState(), { ...authorization, instanceId: "replaced" }),
    ).toBeNull();
    reader.dispose();
    expect(reader.getState().selectedScope).toBeNull();
    await expect(reader.commands.refreshRetainedScopes()).rejects.toThrow("disposed");
  });
  it("does not publish a retained read after disposal or replaced original scope", async () => {
    const reads = port(),
      pending = deferred<Awaited<ReturnType<typeof reads.scopes>>>();
    reads.scopes = () => pending.promise;
    const reader = createIssueHistoryReader({ authorization, reads });
    let publications = 0;
    reader.subscribe(() => publications++);
    const loading = reader.commands.refreshRetainedScopes();
    reader.dispose();
    const count = publications;
    pending.resolve({ ...scopePage(), authorization });
    await loading;
    expect(publications).toBe(count);
    expect(reader.getState().scopes.pages).toHaveLength(0);
  });
  it("rejects foreign admission and a trace revision newer than the selected loaded summary", async () => {
    const reads = port(),
      reader = createIssueHistoryReader({ authorization, reads });
    reads.scopes = async () => ({
      ...scopePage(),
      authorization: { ...authorization, authorityId: "foreign" },
    });
    await reader.commands.refreshRetainedScopes();
    expect(reader.getState().scopes.resource.status).toBe("error");
    reads.scopes = port().scopes;
    await reader.commands.refreshRetainedScopes();
    await reader.commands.selectRetainedScope(descriptor.selector);
    reads.trace = async (params) => {
      const result = traceResult(params);
      return {
        ...result,
        authorization,
        trace: {
          ...result.trace,
          issue: { ...result.trace.issue, revision: result.trace.issue.revision + 1 },
        },
      };
    };
    await reader.commands.selectRetainedIssue("issue_one");
    expect(reader.getState().trace.resource.status).toBe("error");
    expect(retainedTrace(reader.getState(), authorization)).toBeNull();
    reader.dispose();
  });
});
