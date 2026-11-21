/** @aiPurpose Verify real canonical resolution effects, concurrency refusal and honest interrupted outcomes. */
import { expect, it } from "vitest";
import { type IssueRecord, type ResolveIssueParams, RPC_METHODS } from "@dancingai/inspection-contracts/protocol";
import { VolatileStorage } from "../../../../api/src/inspection/server/storage/index.js";
import { createIssueResolutionAction, createInitialIssueResolution, type IssueResolutionAdmission } from "../../../src/inspection-ui/workspace/resolution/index.js";

function issue(): IssueRecord {
  const absent = { status: "not-requested" as const };
  return { id: "observation", revision: 1, scope: { projectId: "disposable", sessionId: "runtime" }, type: "manual_review",
    target: { type: "component", componentId: "counter" }, component: { id: "counter", displayName: "Counter" }, annotation: { content: "Task observation", severity: "bug" },
    evidence: { state: absent, visual: absent, screenshot: absent, operation: absent, browser: absent, anomaly: absent, diff: absent, timeline: absent, limitations: [] },
    resolution: { status: "open" }, createdAt: 1 };
}
async function setup() {
  const storage = new VolatileStorage(); await storage.open();
  const original = issue(); await storage.issues.create(original.scope, original);
  let state = createInitialIssueResolution(), admission: IssueResolutionAdmission | null = { authority: {}, issue: original }, count = 0;
  const listeners = new Set<() => void>();
  let afterPublish = () => {};
  let request = async (params: ResolveIssueParams): Promise<unknown> => storage.issues.resolve(original.scope, params);
  const action = createIssueResolutionAction({
    getAdmission: () => admission,
    subscribeHost: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    state: { get: () => state, set: (next) => { state = next; afterPublish(); } },
    nextMutationId: () => `decision_${count + 1}`,
    transport: { request: async (value) => { expect(value.method).toBe(RPC_METHODS.resolveIssue); count++; return request(value.params as ResolveIssueParams); } },
    refreshCurrent: async () => {},
  });
  return {
    action, storage, original, state: () => state, count: () => count,
    select(value: IssueResolutionAdmission | null) { admission = value; listeners.forEach((l) => l()); },
    admission: () => admission!, request(value: typeof request) { request = value; },
    onPublish(callback: () => void) { afterPublish = callback; },
    async current() { const r = await storage.issues.trace(original.scope, { issueId: original.id }); if (r.status !== "found") throw new Error("Missing fixture"); return r.trace.issue; },
    async close() { action.dispose(); await storage.dispose(); expect(listeners.size).toBe(0); },
  };
}
it("uses displayed revision and trimmed note, reopens and refuses a real concurrent revision without replay", async () => {
  const f = await setup();
  await f.action.resolveIssue(f.original.id, true, "  Investigated  ");
  expect(f.state()).toMatchObject({ status: "saved", result: { status: "updated", issue: { revision: 2, resolution: { note: "Investigated" } } } });
  f.select({ ...f.admission(), issue: await f.current() });
  await f.action.resolveIssue(f.original.id, false);
  expect(await f.current()).toMatchObject({ revision: 3, resolution: { status: "open" } });
  f.select({ ...f.admission(), issue: await f.current() });
  await f.storage.issues.resolve(f.original.scope, { issueId: f.original.id, expectedRevision: 3, clientMutationId: "other_person", action: "resolve", note: "Other decision" });
  await f.action.resolveIssue(f.original.id, true, "My stale decision");
  expect(f.state()).toMatchObject({ status: "saved", result: { status: "conflict", currentRevision: 4 }, attempt: { params: { expectedRevision: 3, note: "My stale decision" } } });
  expect(f.count()).toBe(3); expect((await f.current()).revision).toBe(4); await f.close();
});
it("retains lost-after-commit uncertainty across current reads and requires explicit acknowledgement before a new decision", async () => {
  const f = await setup();
  f.request(async (params) => { await f.storage.issues.resolve(f.original.scope, params); throw new Error("response lost"); });
  await f.action.resolveIssue(f.original.id, true, "Keep this note");
  expect(f.state()).toMatchObject({ status: "unknown", pending: false, attempt: { params: { note: "Keep this note" } } });
  f.select({ ...f.admission(), issue: await f.current() });
  expect(f.state().status).toBe("unknown");
  await f.action.resolveIssue(f.original.id, false); expect(f.count()).toBe(1);
  f.action.acknowledgeIssueResolution(); expect(f.state().status).toBe("idle"); await f.close();
});
it("fences replacement and re-admission, preserves the original attempt and blocks overlap while the old request settles", async () => {
  const f = await setup(); let settle!: (value: unknown) => void;
  f.request(() => new Promise((resolve) => { settle = resolve; }));
  const pending = f.action.resolveIssue(f.original.id, true, "Original note");
  const old = f.admission(); f.select(null); f.select(old);
  expect(f.state()).toMatchObject({ status: "unknown", pending: true });
  f.action.acknowledgeIssueResolution(); await f.action.resolveIssue(f.original.id, true);
  expect(f.count()).toBe(1);
  settle({ status: "updated", issue: { ...f.original, revision: 2, resolution: { status: "resolved", resolvedAt: 2 } } });
  await pending; expect(f.state()).toMatchObject({ status: "unknown", pending: false, result: null }); await f.close();
});
it("sends nothing when denied or replaced synchronously during pending publication", async () => {
  const f = await setup(), original = f.admission(); f.select(null);
  await f.action.resolveIssue(f.original.id, true); expect(f.count()).toBe(0);
  f.select(original);
  f.onPublish(() => { if (f.state().status === "saving") f.select({ ...original, authority: {} }); });
  await f.action.resolveIssue(f.original.id, true);
  expect(f.state()).toMatchObject({ status: "error", pending: false, failure: { code: "RESOLUTION_NOT_DISPATCHED" } }); expect(f.count()).toBe(0); await f.close();
});
it("disposal leaves an uncertain recovery snapshot and late completion cannot become success", async () => {
  const f = await setup(); let settle!: (value: unknown) => void;
  f.request(() => new Promise((resolve) => { settle = resolve; }));
  const pending = f.action.resolveIssue(f.original.id, true); f.action.dispose();
  expect(f.state()).toMatchObject({ status: "unknown", pending: true });
  settle({ bad: "reply" }); await pending;
  expect(f.state()).toMatchObject({ status: "unknown", pending: false }); await f.close();
});
it("malformed or foreign correlated replies remain unknown and never patch current reading", async () => {
  const f = await setup();
  f.request(async () => ({ status: "updated", issue: { ...f.original, revision: 2, scope: { ...f.original.scope, projectId: "foreign" }, resolution: { status: "resolved", resolvedAt: 2 } } }));
  await f.action.resolveIssue(f.original.id, true);
  expect(f.state()).toMatchObject({ status: "unknown", failure: { code: "INVALID_RESPONSE" } });
  expect((await f.current()).revision).toBe(1); await f.close();
});
