/** @aiPurpose Exercise author draft continuity, scoped plan reads and interrupted submissions through public actions. */
import { describe, expect, it, vi } from "vitest";
import {
  PROTOCOL_VERSION, RPC_EVENTS, RPC_METHODS,
  type ComponentSummary, type CreateReviewIssueParams, type GetReviewIssueCapturePlanParams,
  type GetReviewIssueCapturePlanResult, type ReferenceImageDraft, type RpcEvent,
} from "@dancingai/inspection-contracts/protocol";
import { createPageInspectionController } from "../../../src/inspection-ui/control/index.js";
import type {
  PageInspectionConnection, PageInspectionHostBridge, PageInspectionHostSnapshot,
  PageInspectionRequest, PageInspectionTransport,
} from "../../../src/inspection-ui/control/index.js";

function deferred<T = unknown>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function summary(id: string): ComponentSummary {
  return { id, displayName: `Name ${id}`, useSiteId: `dus_${"a".repeat(32)}`, childCount: 1,
    flags: { hasState: true }, source: { file: "src/Card.tsx", line: 10, column: 1 }, lastSeenAt: 100 };
}

function plan(params: GetReviewIssueCapturePlanParams): GetReviewIssueCapturePlanResult {
  return { status: "available", plan: {
    policyRevision: "review-issue-capture/v1", evaluatedAt: 101,
    target: { selectionKind: params.selection.target.type, ...("componentId" in params.selection.target
      ? { componentId: params.selection.target.componentId } : {}) },
    lanes: {
      state: { intent: "requested", readiness: "ready", semantics: "snapshot" },
      visual: { intent: "requested", readiness: "ready", semantics: "snapshot" },
      screenshot: { intent: params.includeScreenshot ? "requested" : "not-requested", readiness: "unknown", semantics: "snapshot" },
      operation: { intent: "requested", readiness: "unknown", semantics: "recent-terminal-history" },
      browser: { intent: "requested", readiness: "unknown", semantics: "causal-history" },
      anomaly: { intent: "requested", readiness: "unknown", semantics: "derived-history" },
      diff: { intent: "requested", readiness: "unknown", semantics: "derived-history" },
      timeline: { intent: "requested", readiness: "unknown", semantics: "causal-history" },
    },
    history: { mode: "causal-default", anchor: "capture-start", lookbackMs: 120000,
      scope: params.selection.target.componentId ? "selected-component" : "current-page", limit: 20 },
  } };
}

function fixture(initial: PageInspectionHostSnapshot = { status: "ready", sessionEpoch: 1, sessionId: "session_one" }) {
  let host = initial;
  let connection: PageInspectionConnection = { status: "disconnected", failure: null };
  const hostListeners = new Set<(value: PageInspectionHostSnapshot) => void>();
  const connectionListeners = new Set<(value: PageInspectionConnection) => void>();
  const eventListeners = new Set<(value: RpcEvent) => void>();
  const requests: PageInspectionRequest[] = [];
  const order: string[] = [];
  const replies = new Map<string, (request: PageInspectionRequest) => unknown>();
  const changeConnection = (value: PageInspectionConnection) => {
    connection = value;
    for (const listener of connectionListeners) listener(value);
  };
  const bridge: PageInspectionHostBridge = {
    getSnapshot: () => host,
    subscribe(listener) { hostListeners.add(listener); return () => { hostListeners.delete(listener); }; },
    acquireInteractionControl: vi.fn<PageInspectionHostBridge["acquireInteractionControl"]>(() => {
      order.push("acquire"); return { status: "acquired", leaseId: "lease_one" };
    }),
    releaseInteractionControl: vi.fn<PageInspectionHostBridge["releaseInteractionControl"]>(leaseId => {
      order.push("release"); return { status: "released", leaseId };
    }),
  };
  const transport: PageInspectionTransport = {
    getConnectionSnapshot: () => connection,
    async connect() { changeConnection({ status: "connected", failure: null }); },
    async disconnect() { changeConnection({ status: "disconnected", failure: null }); },
    subscribeConnection(listener) { connectionListeners.add(listener); return () => { connectionListeners.delete(listener); }; },
    subscribeEvents(listener) { eventListeners.add(listener); return () => { eventListeners.delete(listener); }; },
    async request(request) {
      requests.push(request);
      const reply = replies.get(request.method);
      if (reply) return reply(request);
      if (request.method === RPC_METHODS.serverSetEventAssociation) return { association: { status: "associated", sessionId: host.sessionId } };
      if (request.method === RPC_METHODS.getRuntimeInfo) return { protocolVersion: PROTOCOL_VERSION,
        appName: "Test", componentCount: 2, capabilities: ["review-issues", "component-index", "interaction-control", "overlay-inspect"] };
      if (request.method === RPC_METHODS.getComponentSummary) return { component: summary((request.params as { componentId: string }).componentId) };
      if (request.method === RPC_METHODS.getReviewIssueCapturePlan) return plan(request.params as GetReviewIssueCapturePlanParams);
      if (request.method === RPC_METHODS.overlaySetReviewMode || request.method === RPC_METHODS.overlaySetInspectMode) {
        order.push((request.params as { enabled: boolean }).enabled ? "enable" : "disable");
        return request.params;
      }
      if (request.method === RPC_METHODS.getIssues) return { status: "available", projectId: "Test", sessionId: host.sessionId, issues: [], truncated: false };
      throw new Error(`Unexpected request: ${request.method}`);
    },
  };
  const controller = createPageInspectionController(bridge, transport, { now: () => 100 });
  return { controller, bridge, transport, requests, replies, order,
    replace(next: PageInspectionHostSnapshot) { host = next; for (const listener of hostListeners) listener(next); },
    emit(event: RpcEvent) { for (const listener of eventListeners) listener(event); },
  };
}

const scratch = { annotation: "Keep my feedback", severity: "suggestion" as const, includeScreenshot: false };
const reference: ReferenceImageDraft = { id: "ref_one", role: "user-reference", name: "sample.png", mediaType: "image/png", width: 1, height: 1, byteLength: 3, base64: "AQID" };

describe("object selection and scratch draft continuity", () => {
  it("selects within the admitted session without reconnecting or publishing an empty selection", async () => {
    const f = fixture();await f.controller.ready;await f.controller.selectComponent('first', 'inspect');
    const published: ReturnType<typeof f.controller.getSnapshot>[] = [];
    const unsubscribe = f.controller.subscribe(() => published.push(f.controller.getSnapshot()));
    f.requests.length = 0;
    await f.controller.selectComponent('second', 'inspect');
    expect(f.requests.map(request => request.method)).toEqual([RPC_METHODS.getComponentSummary]);
    expect(published.length).toBeGreaterThan(0);
    expect(published.every(snapshot => snapshot.componentId === 'second' && snapshot.phase === 'ready')).toBe(true);
    unsubscribe();f.controller.dispose();
  });

  it('lets a newer inspection choice supersede a pending summary', async () => {
    const fixtureState = fixture();
    const first = deferred(), second = deferred();
    await fixtureState.controller.ready;
    fixtureState.replies.set(RPC_METHODS.getComponentSummary, request =>
      (request.params as {componentId: string}).componentId === 'first' ? first.promise : second.promise);
    const pendingFirst = fixtureState.controller.selectComponent('first', 'inspect');
    await vi.waitFor(() => expect(fixtureState.requests.some(request => request.method === RPC_METHODS.getComponentSummary && (request.params as {componentId: string}).componentId === 'first')).toBe(true));
    const pendingSecond = fixtureState.controller.selectComponent('second', 'inspect');
    second.resolve({component: summary('second')});
    await pendingSecond;
    first.reject(Error('Outdated selection'));
    await pendingFirst;
    expect(fixtureState.controller.getSnapshot()).toMatchObject({componentId:'second', task:'inspect-result', busy:false});
    expect(fixtureState.requests.filter(request => request.method === RPC_METHODS.getComponentSummary)).toHaveLength(2);
    fixtureState.controller.dispose();
  });

  it("restores scratch before host readiness without a historical target", async () => {
    const f = fixture({ status: "waiting", sessionEpoch: 0 });
    f.controller.restoreDraft(scratch);
    await f.controller.ready;
    expect(f.controller.getSnapshot()).toMatchObject({ ...scratch, selection: null, canSubmit: false });
    f.replace({ status: "ready", sessionEpoch: 1, sessionId: "session_one" });
    await vi.waitFor(() => expect(f.controller.getSnapshot().phase).toBe("ready"));
    expect(f.controller.getSnapshot()).toMatchObject({ ...scratch, selection: null, canSubmit: false });
    await f.controller.startPageReview("https://example.test");
    expect(f.controller.getSnapshot()).toMatchObject({ ...scratch, canSubmit: true });
    expect(f.bridge.acquireInteractionControl).not.toHaveBeenCalled();
    f.controller.dispose();
  });

  it("reselects page and real search components, preserving fields and pictures without a lease", async () => {
    const f = fixture();
    await f.controller.ready;
    await f.controller.startPageReview("https://example.test");
    f.controller.restoreDraft(scratch);
    f.controller.setReferenceImages([reference]);
    await f.controller.selectComponent("component_one");
    expect(f.controller.getSnapshot()).toMatchObject({ ...scratch, task: "review-draft", canSubmit: true,
      selection: { target: { type: "component", componentId: "component_one" } }, component: summary("component_one") });
    expect(f.controller.getReferenceImageDrafts()).toEqual([reference]);
    const snapshot = f.controller.getSnapshot();
    snapshot.component!.flags.hasState = false;
    expect(f.controller.getSnapshot().component!.flags.hasState).toBe(true);
    await f.controller.startPageReview("https://example.test/next");
    expect(f.controller.getSnapshot()).toMatchObject({ ...scratch, component: null, selection: { target: { type: "page" } } });
    expect(f.controller.getReferenceImageDrafts()).toEqual([reference]);
    expect(f.bridge.acquireInteractionControl).not.toHaveBeenCalled();
    f.controller.dispose();
  });

  it.each([undefined, "component", "region"] as const)("preserves scratch and ordered cancellation for review mode %s", async mode => {
    const f = fixture();
    await f.controller.ready;
    await f.controller.startPageReview("https://example.test");
    f.controller.restoreDraft(scratch);
    f.controller.setReferenceImages([reference]);
    await f.controller.startReview(mode);
    expect(f.requests.find(request => request.method === RPC_METHODS.overlaySetReviewMode)?.params)
      .toMatchObject({ enabled: true, selectionMode: mode ?? "component-or-region" });
    f.controller.cancelReview();
    await vi.waitFor(() => expect(f.order).toEqual(["acquire", "enable", "disable", "release"]));
    expect(f.controller.getSnapshot()).toMatchObject(scratch);
    expect(f.controller.getReferenceImageDrafts()).toEqual([reference]);
    f.controller.dispose();
  });

  it.each(["missing", "mismatched"])("refuses a %s search result without losing scratch", async kind => {
    const f = fixture();
    await f.controller.ready;
    await f.controller.startPageReview("https://example.test");
    f.controller.restoreDraft(scratch);
    f.replies.set(RPC_METHODS.getComponentSummary, () => {
      if (kind === "missing") throw new Error("Component not found");
      return { component: summary("component_other") };
    });
    await f.controller.selectComponent("component_one");
    expect(f.controller.getSnapshot()).toMatchObject({ ...scratch, task: "command-error", selection: null, component: null, canSubmit: false });
    expect(f.bridge.acquireInteractionControl).not.toHaveBeenCalled();
    f.controller.dispose();
  });

  it("publishes an overlay reselect and its plan only after releasing control", async () => {
    const f = fixture();
    await f.controller.ready;
    await f.controller.startPageReview("https://example.test");
    f.controller.restoreDraft(scratch);
    f.controller.setReferenceImages([reference]);
    await f.controller.startReview("region");
    f.emit({ type: "event", event: RPC_EVENTS.reviewSelection, sessionId: "session_one", payload: {
      selectionId: "selection_region", selectedAt: 100,
      target: { type: "region", rect: { x: 1, y: 2, width: 30, height: 40 }, componentId: "component_one" },
    } });
    await vi.waitFor(() => expect(f.controller.getSnapshot()).toMatchObject({ task: "review-draft",
      capturePlan: { plan: { target: { selectionKind: "region" } } }, component: summary("component_one") }));
    expect(f.order).toEqual(["acquire", "enable", "disable", "release"]);
    expect(f.controller.getSnapshot()).toMatchObject(scratch);
    expect(f.controller.getReferenceImageDrafts()).toEqual([reference]);
    f.controller.dispose();
  });

  it("retains scratch restored while unavailable and keeps it through explicit reconnect", async () => {
    const f = fixture();
    f.replies.set(RPC_METHODS.getRuntimeInfo, () => { throw new Error("Unavailable"); });
    await f.controller.ready;
    expect(f.controller.getSnapshot().phase).toBe("unavailable");
    f.controller.restoreDraft(scratch);
    f.replies.delete(RPC_METHODS.getRuntimeInfo);
    await f.controller.reconnect();
    expect(f.controller.getSnapshot()).toMatchObject({ ...scratch, phase: "ready", selection: null, canSubmit: false });
    await f.controller.startPageReview("https://example.test");
    expect(f.controller.getSnapshot()).toMatchObject({ ...scratch, canSubmit: true });
    f.controller.dispose();
  });

  it("revalidates the same-session component after reconnect and clears target authority on epoch replacement", async () => {
    const f = fixture();
    await f.controller.ready;
    await f.controller.selectComponent("component_one");
    f.controller.restoreDraft(scratch);
    f.controller.setReferenceImages([reference]);
    await f.transport.disconnect();
    expect(f.controller.getSnapshot()).toMatchObject({ ...scratch, task: "review-draft", canSubmit: false,
      selection: { target: { componentId: "component_one" } }, component: summary("component_one") });
    f.controller.updateAnnotation("Edited while disconnected");
    f.controller.setSeverity("question");
    f.controller.setIncludeScreenshot(true);
    await f.controller.submitReview();
    const edited = { annotation: "Edited while disconnected", severity: "question", includeScreenshot: true };
    expect(f.controller.getSnapshot()).toMatchObject({ ...edited, canSubmit: false });
    expect(f.requests.filter(request => request.method === RPC_METHODS.createReviewIssue)).toHaveLength(0);
    await f.controller.reconnect();
    expect(f.controller.getSnapshot()).toMatchObject({ ...edited, task: "review-draft", canSubmit: true, component: summary("component_one") });
    expect(f.requests.filter(request => request.method === RPC_METHODS.getComponentSummary)).toHaveLength(2);
    expect(f.controller.getReferenceImageDrafts()).toEqual([reference]);
    f.replace({ status: "ready", sessionEpoch: 2, sessionId: "session_one" });
    await vi.waitFor(() => expect(f.controller.getSnapshot()).toMatchObject({ phase: "ready", selection: null, component: null }));
    expect(f.controller.getSnapshot()).toMatchObject({ ...edited, canSubmit: false });
    f.controller.dispose();
  });

  it("retains scratch when reconnect discovers that the component is gone", async () => {
    const f = fixture();
    await f.controller.ready;
    await f.controller.selectComponent("component_one");
    f.controller.restoreDraft(scratch);
    f.replies.set(RPC_METHODS.getComponentSummary, () => { throw new Error("Gone"); });
    await f.controller.reconnect();
    expect(f.controller.getSnapshot()).toMatchObject({ ...scratch, task: "command-error", canSubmit: false, selection: null });
    f.controller.dispose();
  });

  it("does not adopt a delayed component after the host epoch changes", async () => {
    const f = fixture();
    await f.controller.ready;
    f.controller.restoreDraft(scratch);
    const read = deferred();
    f.replies.set(RPC_METHODS.getComponentSummary, () => read.promise);
    const selecting = f.controller.selectComponent("component_one");
    await vi.waitFor(() => expect(f.requests.some(request => request.method === RPC_METHODS.getComponentSummary)).toBe(true));
    f.replace({ status: "ready", sessionEpoch: 2, sessionId: "session_two" });
    read.resolve({ component: summary("component_one") });
    await selecting;
    await vi.waitFor(() => expect(f.controller.getSnapshot().phase).toBe("ready"));
    expect(f.controller.getSnapshot()).toMatchObject({ ...scratch, selection: null, component: null, canSubmit: false });
    f.controller.dispose();
  });
});

describe("bounded capture plan reads", () => {
  it("fences old screenshot and selection plans without sending capture commands", async () => {
    const f = fixture();
    await f.controller.ready;
    const reads: { pending: ReturnType<typeof deferred>; params: GetReviewIssueCapturePlanParams }[] = [];
    f.replies.set(RPC_METHODS.getReviewIssueCapturePlan, request => {
      const pending = deferred();
      reads.push({ pending, params: request.params as GetReviewIssueCapturePlanParams });
      return pending.promise;
    });
    await f.controller.startPageReview("https://example.test");
    f.controller.setIncludeScreenshot(false);
    reads[1]!.pending.resolve(plan(reads[1]!.params));
    await vi.waitFor(() => expect(f.controller.getSnapshot().capturePlanLoading).toBe(false));
    reads[0]!.pending.resolve(plan(reads[0]!.params));
    await Promise.resolve();
    expect(f.controller.getSnapshot().capturePlan).toMatchObject({ plan: { lanes: { screenshot: { intent: "not-requested" } } } });
    const oldRead = f.controller.refreshCapturePlan();
    await f.controller.selectComponent("component_one");
    reads[3]!.pending.resolve(plan(reads[3]!.params));
    await vi.waitFor(() => expect(f.controller.getSnapshot().capturePlanLoading).toBe(false));
    reads[2]!.pending.reject(new Error("Old page plan failed"));
    await oldRead;
    expect(f.controller.getSnapshot()).toMatchObject({ capturePlanError: null,
      capturePlan: { plan: { target: { selectionKind: "component", componentId: "component_one" } } } });
    expect(f.requests.every(request => [RPC_METHODS.serverSetEventAssociation, RPC_METHODS.getRuntimeInfo,
      RPC_METHODS.getComponentSummary, RPC_METHODS.getReviewIssueCapturePlan].includes(request.method as never))).toBe(true);
    f.controller.dispose();
  });

  it.each(["epoch", "dispose"])("drops plan results after %s invalidation", async boundary => {
    const f = fixture();
    await f.controller.ready;
    await f.controller.startPageReview("https://example.test");
    const pending = deferred();
    f.replies.set(RPC_METHODS.getReviewIssueCapturePlan, () => pending.promise);
    const read = f.controller.refreshCapturePlan();
    if (boundary === "dispose") f.controller.dispose();
    else {
      f.replace({ status: "ready", sessionEpoch: 2, sessionId: "session_two" });
      await vi.waitFor(() => expect(f.controller.getSnapshot().selection).toBeNull());
    }
    pending.resolve({ status: "unavailable", reason: "planner-not-installed" });
    await read;
    expect(f.controller.getSnapshot()).toMatchObject({ capturePlan: null, capturePlanLoading: false, capturePlanError: null });
    f.controller.dispose();
  });

  it("exposes unavailable and malformed plans honestly", async () => {
    const f = fixture();
    await f.controller.ready;
    f.replies.set(RPC_METHODS.getReviewIssueCapturePlan, () => ({ status: "unavailable", reason: "planner-not-installed" }));
    await f.controller.startPageReview("https://example.test");
    await vi.waitFor(() => expect(f.controller.getSnapshot().capturePlan).toEqual({ status: "unavailable", reason: "planner-not-installed" }));
    f.replies.set(RPC_METHODS.getReviewIssueCapturePlan, () => ({ status: "available", plan: {} }));
    await f.controller.refreshCapturePlan();
    expect(f.controller.getSnapshot()).toMatchObject({ capturePlan: null, capturePlanLoading: false });
    expect(f.controller.getSnapshot().capturePlanError).toContain("Invalid evidence capture plan");
    f.controller.dispose();
  });
});

describe("cancel submission waiting", () => {
  it.each(["cancel", "reconnect"])("keeps frozen unknown input after %s and never duplicates the mutation", async action => {
    const f = fixture();
    await f.controller.ready;
    await f.controller.startPageReview("https://example.test");
    f.controller.restoreDraft(scratch);
    f.controller.setReferenceImages([reference]);
    const mutation = deferred();
    f.replies.set(RPC_METHODS.createReviewIssue, () => mutation.promise);
    const waiting = f.controller.submitReview();
    expect(f.controller.getSnapshot().task).toBe("submitting");
    if (action === "cancel") f.controller.cancelSubmissionWait();
    else await f.controller.reconnect();
    expect(f.controller.getSnapshot()).toMatchObject({ busy: false, canSubmit: false, frozenInput: scratch });
    f.controller.restoreDraft({ ...scratch, annotation: "Replacement" });
    await f.controller.startPageReview("https://replacement.test");
    await f.controller.selectComponent("component_two");
    await f.controller.submitReview();
    f.controller.discardTask();
    expect(f.controller.getSnapshot().frozenInput?.annotation).toBe(scratch.annotation);
    // Even a canonical late pre-admission refusal cannot reopen the cancelled mutation lane.
    mutation.resolve({ status: "unavailable", projectId: "Test", sessionId: "session_one", code: "session-unavailable", message: "No provider" });
    await waiting;
    await f.controller.submitReview();
    const writes = f.requests.filter(request => request.method === RPC_METHODS.createReviewIssue);
    expect(writes).toHaveLength(1);
    expect((writes[0]!.params as CreateReviewIssueParams).referenceImages).toEqual([reference]);
    expect(f.controller.getSnapshot().task).toContain("unknown");
    expect(f.controller.getSnapshot().receipt).toBeNull();
    f.controller.dispose();
  });
});

it("releases a delayed acquisition after disposal without enabling a picker", async () => {
  const f = fixture();
  await f.controller.ready;
  const acquisition = deferred<import("@dancingai/inspection-contracts/protocol").SetInteractionControlResult>();
  vi.mocked(f.bridge.acquireInteractionControl).mockReturnValue(acquisition.promise);
  const picking = f.controller.startInspect();
  await vi.waitFor(() => expect(f.bridge.acquireInteractionControl).toHaveBeenCalled());
  f.controller.dispose();
  acquisition.resolve({status: "acquired", leaseId: "late_lease"});
  await picking;
  expect(f.bridge.releaseInteractionControl).toHaveBeenCalledWith("late_lease");
  expect(f.requests.some(request => request.method === RPC_METHODS.overlaySetInspectMode)).toBe(false);
});

it("reads a selected component for inspection without preparing a Review draft", async () => {
  const f = fixture(); await f.controller.ready;
  await f.controller.selectComponent("component_one", "inspect");
  expect(f.controller.getSnapshot()).toMatchObject({task: "inspect-result", componentId: "component_one", control: "none"});
  expect(f.requests.some(request => request.method === RPC_METHODS.getReviewIssueCapturePlan)).toBe(false);
  f.controller.dispose();
});
