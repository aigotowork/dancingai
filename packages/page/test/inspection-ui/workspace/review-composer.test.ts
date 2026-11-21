import { type CreateReviewIssueParams, RPC_METHODS } from "@dancingai/inspection-contracts/protocol";
import { expect, it } from "vitest";
import { createReviewComposer } from "../../../src/inspection-ui/workspace/review-composer/index.js";

const session = {
  id: "session_one",
  projectId: "project_one",
  appName: "Disposable",
  connectedAt: 1,
};
const component = { id: "root_one", displayName: "Counter" };
const capabilities = ["review-issues", "timeline"];
function deferred() {
  let resolve!: (v: unknown) => void;
  const promise = new Promise<unknown>((r) => {
    resolve = r;
  });
  return { promise, resolve: (v: unknown) => resolve(v) };
}
function issue(params: CreateReviewIssueParams) {
  const absent = { status: "not-requested" };
  return {
    id: "issue_one",
    revision: 1,
    scope: { projectId: session.projectId, sessionId: session.id },
    type: "manual_review",
    target: params.selection.target,
    component: { id: component.id, displayName: component.displayName },
    annotation: params.annotation,
    evidence: {
      state: absent,
      visual: absent,
      timeline: absent,
      screenshot: params.includeScreenshot
        ? { status: "unavailable", reason: "provider-unavailable" }
        : absent,
      operation: absent,
      browser: absent,
      anomaly: absent,
      diff: absent,
      limitations: [],
    },
    resolution: { status: "open" },
    createdAt: Date.now() + 1000,
  };
}
function setup() {
  const requests: Array<{ method: string; params?: unknown; sessionId?: string }> = [],
    selected: string[] = [];
  let refresh = async () => {};
  let respond = async (r: (typeof requests)[number]): Promise<unknown> =>
    r.method === RPC_METHODS.createReviewIssue
      ? { status: "created", issue: issue(r.params as CreateReviewIssueParams) }
      : { status: "unavailable", reason: "planner-not-installed" };
  const feature = createReviewComposer({
    session,
    selectedComponent: component,
    capabilities,
    transport: {
      async request(r) {
        requests.push(r);
        return respond(r);
      },
    },
    refreshIssues: () => refresh(),
    selectIssue: async (id) => {
      selected.push(id);
    },
  });
  return {
    feature,
    requests,
    selected,
    respond: (fn: typeof respond) => {
      respond = fn;
    },
    failHandoff: () => {
      refresh = async () => {
        throw new Error("read failed");
      };
    },
    creates: () => requests.filter((r) => r.method === RPC_METHODS.createReviewIssue),
  };
}
it("construction, target choice and unavailable future plan do not capture; explicit create preserves canonical identity and screenshot defaults off", async () => {
  const t = setup(),
    c = t.feature.commands;
  expect(t.requests).toEqual([]);
  await c.openReview();
  expect(t.requests.map((r) => r.method)).toEqual([RPC_METHODS.getReviewIssueCapturePlan]);
  expect(t.feature.getState().review.includeScreenshot).toBe(false);
  expect(t.feature.getView().review.canSubmit).toBe(false);
  c.updateReviewAnnotation('Literal <button> & "quoted"\nsecond line');
  c.setReviewSeverity("question");
  expect(t.feature.getView().review.canSubmit).toBe(true);
  await c.submitReview();
  expect(t.creates()).toHaveLength(1);
  expect(t.creates()[0]?.params).toMatchObject({
    annotation: { content: 'Literal <button> & "quoted"\nsecond line', severity: "question" },
    includeScreenshot: false,
  });
  expect(t.feature.getState().review).toMatchObject({
    status: "submitted",
    issueId: "issue_one",
    submissionUncertain: false,
    result: { status: "created" },
  });
  expect(t.selected).toEqual(["issue_one"]);
  t.feature.dispose();
});
it("pinned target survives host selection, pending input locks and duplicate submit sends once", async () => {
  const t = setup(),
    c = t.feature.commands;
  await c.openReview();
  c.updateReviewAnnotation("original");
  const target = t.feature.getState().review.target;
  t.feature.setSelectedComponent({ id: "other", displayName: "Other" });
  expect(t.feature.getState().review.target).toBe(target);
  const late = deferred();
  t.respond(() => late.promise);
  const pending = c.submitReview();
  c.updateReviewAnnotation("changed");
  c.setReviewScreenshot(true);
  c.setReviewTarget(null);
  await c.openReview();
  await c.submitReview();
  expect(t.creates()).toHaveLength(1);
  expect(t.feature.getState().review.annotation).toBe("original");
  late.resolve({
    status: "created",
    issue: issue(t.creates()[0]?.params as CreateReviewIssueParams),
  });
  await pending;
  expect(t.feature.getState().review.status).toBe("submitted");
  t.feature.dispose();
});
it("lost response freezes original intent; deliberate same-admission recovery uses identical params and existing receipt", async () => {
  const t = setup(),
    c = t.feature.commands;
  await c.openReview();
  c.updateReviewAnnotation("keep this");
  t.respond(async () => {
    throw new Error("reply lost");
  });
  await c.submitReview();
  const original = t.creates()[0];
  expect(t.feature.getState().review.submissionUncertain).toBe(true);
  c.updateReviewAnnotation("would change fingerprint");
  c.setReviewScreenshot(true);
  await c.submitReview();
  expect(t.creates()).toHaveLength(1);
  expect(t.feature.getState().review.annotation).toBe("keep this");
  c.acknowledgeReviewOutcome();
  c.updateReviewAnnotation("still locked");
  t.respond(async (r) => ({
    status: "existing",
    issue: issue(r.params as CreateReviewIssueParams),
  }));
  await c.submitReview();
  expect(t.creates()).toHaveLength(2);
  expect(t.creates()[1]).toEqual(original);
  expect(t.feature.getState().review.result?.status).toBe("existing");
  t.feature.dispose();
});
it("a post-create read failure retains receipt, input and known completion", async () => {
  const t = setup(),
    c = t.feature.commands;
  await c.openReview();
  c.updateReviewAnnotation("saved");
  t.failHandoff();
  await c.submitReview();
  expect(t.feature.getState().review).toMatchObject({
    status: "submitted",
    issueId: "issue_one",
    submissionUncertain: false,
    result: { status: "created" },
    failure: { message: "read failed" },
  });
  expect(t.creates()).toHaveLength(1);
  t.feature.dispose();
});
it("authority replacement/disposal fences pending creation and preserves original reference without authorizing replay", async () => {
  for (const dispose of [false, true]) {
    const t = setup(),
      c = t.feature.commands;
    await c.openReview();
    c.updateReviewAnnotation("safe scratch");
    const late = deferred();
    t.respond(() => late.promise);
    const pending = c.submitReview();
    const params = t.creates()[0]?.params as CreateReviewIssueParams;
    if (dispose) t.feature.dispose();
    else
      t.feature.replaceAdmission({
        session: { ...session, id: "session_two", projectId: "project_two" },
        selectedComponent: component,
        capabilities,
      });
    late.resolve({ status: "created", issue: issue(params) });
    await pending;
    expect(t.feature.getState().review).toMatchObject({
      target: null,
      issueId: null,
      submission: null,
      recovery: {
        outcome: "unknown",
        annotation: "safe scratch",
        submission: { sessionId: session.id, params },
        scope: { projectId: session.projectId, sessionId: session.id },
      },
    });
    expect(t.selected).toEqual([]);
    if (!dispose) {
      await c.openReview();
      c.acknowledgeReviewOutcome();
      c.recoverReviewDraft();
      await c.submitReview();
      expect(t.creates()).toHaveLength(1);
      expect(t.feature.getState().review.annotation).toBe("");
    }
    t.feature.dispose();
  }
});
it("stale plans and wrong-scope receipts cannot publish; missing capture providers leave annotation usable", async () => {
  const t = setup(),
    c = t.feature.commands,
    late = deferred();
  t.respond(() => late.promise);
  const pending = c.openReview();
  t.feature.replaceAdmission({ session, selectedComponent: component, capabilities });
  late.resolve({ status: "unavailable", reason: "planner-not-installed" });
  await pending;
  expect(t.feature.getState().review.capturePlan.status).toBe("idle");
  t.respond(async () => ({ status: "unavailable", reason: "planner-not-installed" }));
  await c.openReview();
  c.updateReviewAnnotation("bounded");
  t.respond(async (r) => ({
    status: "created",
    issue: {
      ...issue(r.params as CreateReviewIssueParams),
      scope: { projectId: "foreign", sessionId: session.id },
    },
  }));
  await c.submitReview();
  expect(t.feature.getState().review).toMatchObject({
    status: "error",
    submissionUncertain: true,
    issueId: null,
  });
  t.feature.dispose();
});
it("subscriber withdrawal after admission sends no mutation and after receipt starts no follow-up read", async () => {
  for (const stage of ["submitting", "submitted"]) {
    const t = setup(),
      c = t.feature.commands;
    await c.openReview();
    c.updateReviewAnnotation("withdraw");
    t.feature.subscribe(() => {
      if (t.feature.getState().review.status === stage) t.feature.dispose();
    });
    await c.submitReview();
    expect(t.creates()).toHaveLength(stage === "submitting" ? 0 : 1);
    expect(t.selected).toEqual([]);
  }
});
it("unsent scratch survives replacement and explicit adoption; new input gets a new deliberate intent", async () => {
  const t = setup(),
    c = t.feature.commands;
  await c.openReview();
  c.updateReviewAnnotation("scratch");
  c.setReviewSeverity("suggestion");
  t.feature.replaceAdmission({ session, selectedComponent: component, capabilities });
  await c.openReview();
  expect(t.feature.getView().review.canSubmit).toBe(false);
  c.recoverReviewDraft();
  expect(t.feature.getState().review).toMatchObject({
    annotation: "scratch",
    severity: "suggestion",
    submission: null,
    recovery: null,
  });
  await c.submitReview();
  expect(t.creates()).toHaveLength(1);
  t.feature.dispose();
});
