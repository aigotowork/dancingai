import { RPC_METHODS, type RunComponentAuditParams } from "@dancingai/inspection-contracts/protocol";
import { expect, it } from "vitest";
import {
  createAuditWorkspace,
  createAuditDiagnostics,
  reduceAuditState,
  retainAuditOutcomes,
  type AuditWorkspaceState,
} from "../../../src/inspection-ui/workspace/audits/index.js";
const session = {
  id: "session_one",
  projectId: "project_one",
  appName: "Observed",
  connectedAt: 1,
};
const scope = { projectId: session.projectId, sessionId: session.id };
const component = { id: "component_one", displayName: "Observed component" };
const capabilities = [
  RPC_METHODS.runComponentAudit,
  RPC_METHODS.getAuditRun,
  RPC_METHODS.promoteIssue,
];
const finding = {
  id: "finding_one",
  runId: "run_one",
  scope,
  category: "accessibility",
  ruleId: "image-alt",
  severity: "serious",
  title: "Missing alternative text",
  description: "Observed image has no alt",
  status: "unreviewed",
  target: { type: "component", componentId: component.id },
  metadata: {},
  observedAt: 1,
};
const run = {
  id: "run_one",
  scope,
  status: "completed",
  startedAt: 1,
  finishedAt: 2,
  findingCount: 1,
  truncated: false,
  limitations: [],
};
const lookup = {
  status: "found",
  ...scope,
  run,
  findings: [finding],
  limit: 50,
  truncated: false,
  limitations: [],
};
const absent = { status: "not-requested" };
const issue = {
  id: "actual_issue",
  revision: 1,
  scope,
  type: "manual_review",
  target: { type: "component", componentId: component.id },
  component,
  annotation: { content: "Missing alternative text", severity: "bug" },
  evidence: {
    state: absent,
    visual: absent,
    timeline: absent,
    screenshot: absent,
    operation: absent,
    browser: absent,
    anomaly: absent,
    diff: absent,
    limitations: [],
  },
  resolution: { status: "open" },
  createdAt: 1,
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function setup(refreshIssues: () => Promise<void> = async () => {}) {
  const requests: Array<{ method: string; params?: unknown }> = [];
  let response: (request: { method: string; params?: unknown }) => Promise<unknown> = async (
    request,
  ) => {
    if (request.method === RPC_METHODS.runComponentAudit) {
      const { explicit: _explicit, ...params } = request.params as RunComponentAuditParams;
      return { status: "completed", ...scope, ...params, run, truncated: false, limitations: [] };
    }
    return lookup;
  };
  const opened: string[] = [];
  const feature = createAuditWorkspace({
    session,
    component,
    capabilities,
    transport: {
      request: async (request) => {
        requests.push(request);
        return response(request);
      },
    },
    refreshReadiness: async () => capabilities,
    refreshIssues,
    selectIssue: async (id) => {
      opened.push(id);
    },
  });
  return {
    feature,
    requests,
    opened,
    reply: (next: typeof response) => {
      response = next;
    },
  };
}
it("runs only explicitly; exact unknown retry keeps identity and manual lookup never collects", async () => {
  const { feature, requests, reply } = setup();
  expect(requests).toEqual([]);
  reply(async () => {
    throw new Error("unknown completion");
  });
  await feature.commands.runComponentAudit();
  const original = feature.getState().reviewInsights.execution.params;
  expect(feature.getState().reviewInsights.execution.resource).toMatchObject({
    status: "error",
    failure: { message: "unknown completion" },
  });
  reply(async (request) => {
    if (request.method !== RPC_METHODS.runComponentAudit) return lookup;
    const { explicit: _explicit, ...params } = request.params as RunComponentAuditParams;
    return { status: "existing", ...scope, ...params, run, truncated: false, limitations: [] };
  });
  await feature.commands.retryComponentAudit();
  expect(feature.getState().reviewInsights.execution.params).toBe(original);
  expect(feature.getState().reviewInsights.audit.resource).toMatchObject({
    status: "ready",
    data: { run: { id: run.id } },
  });
  await feature.commands.loadAuditRun(run.id);
  expect(requests.filter((r) => r.method === RPC_METHODS.runComponentAudit)).toHaveLength(2);
  await feature.commands.runComponentAudit();
  expect(feature.getState().reviewInsights.execution.params?.requestId).not.toBe(
    original?.requestId,
  );
  feature.dispose();
});
it("rejects malformed scope correlation and cannot promote rejected results", async () => {
  const { feature, reply, requests } = setup();
  reply(async () => ({ ...lookup, projectId: "foreign" }));
  await feature.commands.loadAuditRun(run.id);
  expect(feature.getState().reviewInsights.audit.resource).toMatchObject({
    status: "error",
    failure: { code: "INVALID_RESPONSE" },
  });
  await feature.commands.promoteFinding({
    origin: "audit",
    findingId: finding.id,
    issueType: "manual_review",
    domain: "general",
  });
  expect(requests).toHaveLength(1);
  feature.dispose();
});
it.each(["target", "dispose", "lookup", "capability"] as const)(
  "revokes pending execution on %s without owning borrowed transport",
  async (reason) => {
    const { feature, reply, requests } = setup();
    const pending = deferred<unknown>();
    reply(async () => pending.promise);
    const work = feature.commands.runComponentAudit();
    const params = feature.getState().reviewInsights.execution.params!;
    if (reason === "target") feature.setComponent({ id: "other", displayName: "Other" });
    if (reason === "dispose") feature.dispose();
    if (reason === "capability") feature.setCapabilities([]);
    if (reason === "lookup") {
      reply(async () => lookup);
      await feature.commands.loadAuditRun(run.id);
    }
    const { explicit: _explicit, ...identity } = params;
    pending.resolve({
      status: "completed",
      ...scope,
      ...identity,
      run,
      truncated: false,
      limitations: [],
    });
    await work;
    expect(feature.getState().reviewInsights.execution.resource.status).not.toBe("ready");
    expect(requests.filter((r) => r.method === RPC_METHODS.getAuditRun)).toHaveLength(
      reason === "lookup" ? 1 : 0,
    );
    feature.dispose();
    await expect(feature.commands.runComponentAudit()).rejects.toThrow("disposed");
  },
);

it("unchanged capability refresh preserves a pending read", async () => {
  const { feature, reply } = setup();
  const pending = deferred<unknown>();
  reply(async () => pending.promise);
  const read = feature.commands.loadAuditRun(run.id);
  feature.setCapabilities([...capabilities]);
  pending.resolve(lookup);
  await read;
  expect(feature.getState().reviewInsights.audit.resource.status).toBe("ready");
  feature.dispose();
});
it.each(["reload", "withdraw", "target", "dispose"] as const)(
  "revokes promotion navigation during Issue refresh on %s",
  async (reason) => {
    const pending = deferred<void>();
    let refreshing = false;
    const { feature, reply, opened } = setup(async () => {
      refreshing = true;
      await pending.promise;
    });
    await feature.commands.loadAuditRun(run.id);
    reply(async (request) =>
      request.method === RPC_METHODS.promoteIssue
        ? { status: "created", issue, promotion: { ...(request.params as object), scope } }
        : lookup,
    );
    const promotion = feature.commands.promoteFinding({
      origin: "audit",
      findingId: finding.id,
      issueType: "manual_review",
      domain: "general",
    });
    await expect.poll(() => refreshing, { timeout: 500 }).toBe(true);
    if (reason === "reload") await feature.commands.loadAuditRun(run.id);
    if (reason === "withdraw") {
      feature.setCapabilities([]);
      feature.setCapabilities(capabilities);
    }
    if (reason === "target") feature.setComponent(null);
    if (reason === "dispose") feature.dispose();
    pending.resolve();
    await promotion;
    expect(opened).toEqual([]);
    feature.dispose();
  },
);

it("borrowed Console-style reducer withdrawal cannot revive completed promotion navigation", async () => {
  const { feature } = setup();
  await feature.commands.loadAuditRun(run.id);
  let state: AuditWorkspaceState = feature.getState();
  const pending = deferred<void>();
  let refreshing = false,
    generation = 0;
  const opened: string[] = [];
  const commands = createAuditDiagnostics(
    {
      transport: {
        request: async (request) => ({
          status: "created",
          issue,
          promotion: { ...(request.params as object), scope },
        }),
      },
      store: {
        getState: () => state,
        dispatch: (action) => {
          state = { ...state, reviewInsights: reduceAuditState(state.reviewInsights, action) };
        },
      },
      freshness: {
        begin: () => ++generation,
        invalidate: () => {
          generation += 1;
        },
        isCurrent: (token) => token === generation,
      },
      getSelectedComponent: () => component,
      assertActive() {},
      isDisposed: () => false,
      now: () => 1,
      nextId: () => "promotion_one",
    },
    {
      refreshReviewReadiness: async () => {},
      refreshIssues: async () => {
        refreshing = true;
        await pending.promise;
      },
      selectIssue: async (id) => {
        opened.push(id);
      },
    },
  );
  const work = commands.promoteFinding({
    origin: "audit",
    findingId: finding.id,
    issueType: "manual_review",
    domain: "general",
  });
  await expect.poll(() => refreshing).toBe(true);
  const outcome = state.reviewInsights.promotion.resource;
  state = {
    ...state,
    runtimeInfo: { status: "ready", data: { capabilities: [] } },
    reviewInsights: retainAuditOutcomes(state.reviewInsights, []),
  };
  state = {
    ...state,
    runtimeInfo: { status: "ready", data: { capabilities } },
    reviewInsights: retainAuditOutcomes(state.reviewInsights, capabilities),
  };
  expect(state.reviewInsights.promotion.resource).toBe(outcome);
  pending.resolve();
  await work;
  expect(opened).toEqual([]);
  feature.dispose();
});

it("late readiness refresh cannot replace a newer host observation", async () => {
  const pending = deferred<readonly string[]>();
  const feature = createAuditWorkspace({
    session,
    component,
    capabilities,
    transport: { request: async () => lookup },
    refreshReadiness: async () => pending.promise,
    refreshIssues: async () => {},
    selectIssue: async () => {},
  });
  const refresh = feature.commands.refreshReviewReadiness();
  feature.setCapabilities(capabilities);
  pending.resolve([]);
  await refresh;
  expect(feature.getView().review.insightAccess.execution).toBe("ready");
  feature.dispose();
});
