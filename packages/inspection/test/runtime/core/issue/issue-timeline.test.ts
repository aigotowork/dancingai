import type { ComponentIndexRecord, ComponentOperation, TimelineRecord } from "@dancingai/inspection-contracts/values";
import { describe, expect, it } from "vitest";
import { ComponentDebugBus, type ComponentVisualContextValue } from "../../../../src/runtime/core/index.js";
import { TimelineInputError, TimelineStore } from "../../../../src/runtime/core/timeline-store.js";

const SITE_A = "dus_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const SITE_B = "dus_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

function component(id = "page", useSiteId = SITE_A): ComponentIndexRecord {
  return {
    id,
    useSiteId,
    displayName: id === "page" ? "Page" : "Other",
    source: { file: `src/${id}.tsx`, line: 10 },
    childrenIds: [],
    flags: {},
    lastSeenAt: 1,
  };
}

function timeline(
  id: string,
  type: TimelineRecord["type"],
  timestamp: number,
  componentId = "page",
): TimelineRecord {
  return { id, type, timestamp, componentId, payload: { nested: { value: timestamp } } };
}

function context(componentId: string, capturedAt: number): ComponentVisualContextValue {
  return {
    kind: "context",
    componentId,
    viewport: { width: 1280, height: 720, deviceScaleFactor: 2 },
    componentBox: {
      id: componentId,
      visible: true,
      x: 10,
      y: 20,
      width: 300,
      height: 200,
    },
    capturedAt,
  };
}

function operation(): ComponentOperation {
  return {
    id: "refresh",
    componentId: "page",
    name: "Refresh",
    source: "controlled-props",
    safety: "read",
  };
}

describe("TimelineStore", () => {
  it("copies inputs, keeps a bounded ring, and orders filtered results newest first", () => {
    const store = new TimelineStore({ limit: 3 });
    const first = timeline("first", "interaction", 20);
    store.append(first);
    (first.payload as { nested: { value: number } }).nested.value = 999;
    store.append(timeline("second", "network", 10));
    store.append(timeline("third", "interaction", 30));
    expect(store.append(timeline("fourth", "interaction", 30))).toMatchObject({
      status: "appended",
      evicted: 1,
    });

    expect(store.recent()).toMatchObject({
      records: [
        { id: "fourth", timestamp: 30 },
        { id: "third", timestamp: 30 },
        { id: "second", timestamp: 10 },
      ],
      truncated: false,
      partial: true,
      evicted: 1,
    });
    expect(store.recent({ type: "interaction", since: 30, limit: 1 })).toMatchObject({
      records: [{ id: "fourth" }],
      truncated: true,
    });
    expect(store.get("first")).toEqual({ status: "not-found", recordId: "first" });
  });

  it("rejects hostile values and becomes terminal after disposal", () => {
    const store = new TimelineStore();
    let payloadReads = 0;
    const accessorRecord = Object.defineProperty(
      { id: "accessor", type: "error", timestamp: 1 },
      "payload",
      {
        enumerable: true,
        get: () => {
          payloadReads += 1;
          return null;
        },
      },
    );
    expect(() => store.append(accessorRecord as never)).toThrowError(TimelineInputError);
    expect(payloadReads).toBe(0);
    expect(() =>
      store.append({ ...timeline("bad", "error", 1), payload: { value: () => 1 } } as never),
    ).toThrowError(TimelineInputError);
    expect(() => store.recent({ limit: 201 })).toThrowError(TimelineInputError);
    store.append(timeline("kept", "error", 1));
    store.dispose();
    expect(store.size).toBe(0);
    expect(store.append(timeline("late", "error", 2))).toEqual({
      status: "disposed",
      recordId: "late",
    });
  });
});

describe("IssueService", () => {
  it("rejects accessor-shaped requests without reading them", async () => {
    let componentReads = 0;
    const request = Object.defineProperty({}, "componentId", {
      enumerable: true,
      get: () => {
        componentReads += 1;
        return "page";
      },
    });
    const bus = new ComponentDebugBus({ appName: "hostile-issue", sessionId: "session-a" });

    expect(await bus.createReviewIssue(request as never)).toMatchObject({
      status: "error",
      error: { code: "invalid-request" },
    });
    expect(componentReads).toBe(0);
  });

  it("clears unscoped history when the first explicit session is established", async () => {
    const bus = new ComponentDebugBus({ appName: "late-session" });
    bus.appendTimelineRecord(timeline("unscoped", "interaction", 1));

    const created = await bus.createIssue({
      clientMutationId: "late-session-1",
      sessionId: "session-a",
      evidence: {
        state: false,
        visual: false,
        operations: false,
        browser: false,
      },
    });

    expect(created).toMatchObject({
      status: "created",
      issue: { evidence: { timeline: { status: "captured", value: [] } } },
    });
    expect(bus.getTimelineRecord("unscoped")).toEqual({
      status: "not-found",
      recordId: "unscoped",
    });
  });

  it("creates an annotation with explicit partial evidence", async () => {
    let now = 100;
    const bus = new ComponentDebugBus({
      appName: "issues",
      sessionId: "session-a",
      projectId: "project-a",
      route: "/review",
      issues: { clock: () => now++ },
    });
    bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [component()] });
    bus.appendTimelineRecord(timeline("interaction-1", "interaction", 90));

    const result = await bus.createReviewIssue({
      clientMutationId: "review-1",
      target: { type: "component", componentId: "page" },
      type: "runtime_error",
      annotation: { content: "Submit is blocked", severity: "bug", author: "reviewer" },
      evidence: { timeline: false },
    });

    expect(result).toMatchObject({
      status: "created",
      issue: {
        sessionId: "session-a",
        type: "manual_review",
        projectId: "project-a",
        route: "/review",
        component: { id: "page", source: { file: "src/page.tsx" } },
        evidence: {
          component: { status: "captured" },
          state: { status: "unavailable", reason: "collector-not-registered" },
          visual: { status: "unavailable", reason: "provider-not-registered" },
          operations: { status: "captured", value: [] },
          timeline: { status: "not-requested" },
          browser: { status: "captured", value: [{ id: "interaction-1" }] },
        },
        resolved: false,
        resolution: { status: "open" },
      },
    });
    expect(bus.getRecentTimeline({ type: "issue_created" }).records).toHaveLength(1);
  });

  it("returns one immutable Issue for exact replay without recapturing evidence", async () => {
    let stateCalls = 0;
    let visualCalls = 0;
    const bus = new ComponentDebugBus({
      appName: "idempotent-issues",
      projectId: "project-a",
      sessionId: "session-a",
      issues: { clock: () => 100 },
    });
    bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [component()] });
    bus.registerStateCollector((componentId) => {
      stateCalls += 1;
      return { componentId, capturedAt: 10 };
    });
    bus.registerVisualProvider({
      id: "visual",
      capabilities: ["context"],
      collect: ({ componentId }) => {
        visualCalls += 1;
        return { status: "found", value: context(componentId, 11) };
      },
    });
    bus.appendTimelineRecord(timeline("before", "interaction", 90));
    const request = {
      clientMutationId: "review-replay-1",
      componentId: "page",
      annotation: { content: "Submit is blocked", severity: "bug" as const },
    };

    const created = await bus.createReviewIssue(request);
    bus.appendTimelineRecord(timeline("after", "network", 110));
    const replayed = await bus.createReviewIssue({
      clientMutationId: "review-replay-1",
      target: { type: "component", componentId: "page" },
      annotation: { content: "Submit is blocked", severity: "bug" },
      evidence: {
        state: true,
        visual: true,
        operations: true,
        timeline: true,
        browser: true,
      },
    });

    expect(created).toMatchObject({
      status: "created",
      issue: {
        mutation: {
          clientMutationId: "review-replay-1",
          projectId: "project-a",
          sessionId: "session-a",
        },
        evidence: { timeline: { status: "captured", value: [{ id: "before" }] } },
      },
    });
    expect(replayed).toMatchObject({
      status: "existing",
      issue: {
        id: created.status === "created" ? created.issue.id : "missing",
        evidence: { timeline: { status: "captured", value: [{ id: "before" }] } },
      },
    });
    expect(stateCalls).toBe(1);
    expect(visualCalls).toBe(1);
    expect(bus.getIssues().issues).toHaveLength(1);
    expect(bus.getRecentTimeline({ type: "issue_created" }).records).toHaveLength(1);

    expect(
      await bus.createReviewIssue({
        ...request,
        annotation: { content: "A different request", severity: "bug" },
      }),
    ).toEqual({
      status: "conflict",
      reason: "mutation-request-mismatch",
      clientMutationId: "review-replay-1",
    });
    expect(await bus.createReviewIssue({ ...request, projectId: "project-b" })).toMatchObject({
      status: "error",
      error: { code: "project-mismatch" },
    });

    bus.setSession("session-b");
    expect(await bus.createReviewIssue(request)).toEqual({
      status: "conflict",
      reason: "mutation-scope-mismatch",
      clientMutationId: "review-replay-1",
    });
    expect(stateCalls).toBe(1);
    expect(visualCalls).toBe(1);
  });

  it("coalesces concurrent exact replay and fails changed pending work closed", async () => {
    let stateCalls = 0;
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const bus = new ComponentDebugBus({
      appName: "concurrent-replay",
      projectId: "project-a",
      sessionId: "session-a",
    });
    bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [component()] });
    bus.registerStateCollector(async (componentId) => {
      stateCalls += 1;
      await gate;
      return { componentId, capturedAt: 10 };
    });
    const request = {
      clientMutationId: "concurrent-replay-1",
      componentId: "page",
      annotation: { content: "Concurrent", severity: "question" as const },
      evidence: {
        state: true,
        visual: false,
        operations: false,
        timeline: false,
        browser: false,
      },
    };

    const first = bus.createIssue(request);
    const replay = bus.createIssue(request);
    expect(
      await bus.createIssue({
        ...request,
        annotation: { content: "Changed", severity: "question" },
      }),
    ).toEqual({
      status: "conflict",
      reason: "mutation-request-mismatch",
      clientMutationId: "concurrent-replay-1",
    });
    expect(stateCalls).toBe(1);
    release?.();

    const [created, existing] = await Promise.all([first, replay]);
    expect(created).toMatchObject({ status: "created" });
    expect(existing).toMatchObject({
      status: "existing",
      issue: { id: created.status === "created" ? created.issue.id : "missing" },
    });
    if (created.status === "created" && existing.status === "existing") {
      expect(existing.issue).not.toBe(created.issue);
    }
    expect(stateCalls).toBe(1);
    expect(bus.getRecentTimeline({ type: "issue_created" }).records).toHaveLength(1);
  });

  it("does not evict pending mutation claims under bounded pressure", async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const bus = new ComponentDebugBus({
      appName: "bounded-mutations",
      projectId: "project-a",
      sessionId: "session-a",
      issues: { issueLimit: 1 },
    });
    bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [component()] });
    bus.registerStateCollector(async (componentId) => {
      await gate;
      return { componentId, capturedAt: 10 };
    });
    const evidence = {
      state: true,
      visual: false,
      operations: false,
      timeline: false,
      browser: false,
    } as const;
    const pending = bus.createIssue({
      clientMutationId: "bounded-1",
      componentId: "page",
      evidence,
    });

    expect(
      await bus.createIssue({
        clientMutationId: "bounded-2",
        componentId: "page",
        evidence,
      }),
    ).toMatchObject({ status: "error", error: { code: "mutation-capacity" } });
    release?.();
    expect(await pending).toMatchObject({ status: "created" });
  });

  it("keeps reset and disposal deterministic for late mutation completion", async () => {
    let resetRelease: (() => void) | undefined;
    const resetGate = new Promise<void>((resolve) => {
      resetRelease = resolve;
    });
    const resetBus = new ComponentDebugBus({
      appName: "reset-mutation",
      projectId: "project-a",
      sessionId: "session-a",
    });
    resetBus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [component()] });
    resetBus.registerStateCollector(async (componentId) => {
      await resetGate;
      return { componentId, capturedAt: 10 };
    });
    const request = {
      clientMutationId: "late-reset-1",
      componentId: "page",
      evidence: {
        state: true,
        visual: false,
        operations: false,
        timeline: false,
        browser: false,
      },
    };
    const resetPending = resetBus.createIssue(request);
    resetBus.setSession("session-b");
    expect(await resetBus.createIssue(request)).toEqual({
      status: "conflict",
      reason: "mutation-scope-mismatch",
      clientMutationId: "late-reset-1",
    });
    resetRelease?.();
    expect(await resetPending).toMatchObject({
      status: "error",
      error: { code: "collection-invalidated" },
    });
    expect(resetBus.getIssues().issues).toEqual([]);
    resetBus.setSession("session-a");
    expect(await resetBus.createIssue(request)).toEqual({
      status: "conflict",
      reason: "mutation-result-expired",
      clientMutationId: "late-reset-1",
    });

    let disposeRelease: (() => void) | undefined;
    const disposeGate = new Promise<void>((resolve) => {
      disposeRelease = resolve;
    });
    const disposeBus = new ComponentDebugBus({
      appName: "disposed-mutation",
      projectId: "project-a",
      sessionId: "session-a",
    });
    disposeBus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [component()] });
    disposeBus.registerStateCollector(async (componentId) => {
      await disposeGate;
      return { componentId, capturedAt: 10 };
    });
    const disposePending = disposeBus.createIssue({
      ...request,
      clientMutationId: "late-dispose-1",
    });
    disposeBus.dispose();
    disposeRelease?.();
    expect(await disposePending).toMatchObject({
      status: "error",
      error: { code: "disposed" },
    });
    expect(
      await disposeBus.createIssue({ ...request, clientMutationId: "after-dispose-1" }),
    ).toMatchObject({ status: "error", error: { code: "disposed" } });
  });

  it("copies captured state, visual, traces, timeline, and component facts across eviction", async () => {
    let now = 100;
    const bus = new ComponentDebugBus({
      appName: "immutable-issues",
      sessionId: "session-a",
      operations: { traceLimit: 1, clock: () => now++ },
      visual: { snapshotLimit: 1, clock: () => now++ },
      timeline: { limit: 1 },
      issues: { clock: () => now++ },
    });
    bus.replaceComponentIndex({
      generation: 1,
      capturedAt: 1,
      records: [component(), component("other", SITE_B)],
    });
    const stateValue = { nested: { count: 1 } };
    bus.registerStateCollector((componentId) => ({
      componentId,
      hooks: [{ index: 0, value: stateValue }],
      capturedAt: now++,
    }));
    const visual = context("page", now++);
    bus.registerVisualProvider({
      id: "visual",
      capabilities: ["context"],
      collect: ({ componentId }) => ({
        status: "found",
        value: componentId === "page" ? visual : context(componentId, now++),
      }),
    });
    bus.registerOperationProvider({
      id: "operations",
      getOperations: () => [operation()],
      invoke: () => ({ status: "succeeded", value: { count: 1 } }),
    });
    const discovered = await bus.getComponentOperations("page");
    if (discovered.status !== "found") throw new Error("Expected operation discovery");
    await bus.invokeComponentOperation({
      componentId: "page",
      operationId: "refresh",
      discoveryRevision: discovered.revision,
    });
    bus.appendTimelineRecord(timeline("before", "network", 90));

    const created = await bus.createIssue({ clientMutationId: "immutable-1", componentId: "page" });
    if (created.status !== "created") throw new Error("Expected Issue creation");
    const issueId = created.issue.id;
    const visualSnapshotId =
      created.issue.evidence.visual.status === "captured"
        ? created.issue.evidence.visual.snapshotId
        : undefined;
    const capturedTraceId =
      created.issue.evidence.operations.status === "captured"
        ? created.issue.evidence.operations.value[0]?.id
        : undefined;

    stateValue.nested.count = 999;
    (visual.componentBox as { x: number }).x = 999;
    await bus.captureComponentVisualContext("other");
    const rediscovered = await bus.getComponentOperations("page");
    if (rediscovered.status !== "found") throw new Error("Expected second discovery");
    await bus.invokeComponentOperation({
      componentId: "page",
      operationId: "refresh",
      discoveryRevision: rediscovered.revision,
    });
    bus.appendTimelineRecord(timeline("after", "error", 200));
    bus.replaceComponentIndex({ generation: 2, capturedAt: 2, records: [] });

    expect(visualSnapshotId).toBeDefined();
    expect(bus.getVisualSnapshot(visualSnapshotId ?? "missing")).toMatchObject({
      status: "not-found",
    });
    expect(capturedTraceId).toBeDefined();
    expect(bus.getOperationTrace(capturedTraceId ?? "missing")).toMatchObject({
      status: "not-found",
    });
    expect(bus.getIssue(issueId)).toMatchObject({
      component: { id: "page", displayName: "Page" },
      evidence: {
        state: { status: "captured", value: { hooks: [{ value: { nested: { count: 1 } } }] } },
        visual: { status: "captured", value: { componentBox: { x: 10 } } },
        operations: { status: "captured", value: [{ operationId: "refresh" }] },
        timeline: { status: "captured", value: [{ id: "before" }] },
      },
    });
  });

  it("rejects an in-flight mixed-generation capture atomically", async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const bus = new ComponentDebugBus({ appName: "concurrent", sessionId: "session-a" });
    bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [component()] });
    bus.registerStateCollector(async (componentId) => {
      await gate;
      return { componentId, capturedAt: 10 };
    });

    const pending = bus.createIssue({
      clientMutationId: "concurrent-1",
      componentId: "page",
      evidence: { visual: false, operations: false, timeline: false, browser: false },
    });
    bus.replaceComponentIndex({ generation: 2, capturedAt: 2, records: [component()] });
    release?.();

    expect(await pending).toMatchObject({
      status: "error",
      error: { code: "collection-invalidated" },
    });
    expect(bus.getIssues().issues).toEqual([]);
  });

  it("versions resolution, scopes sessions, bounds storage, and disposes terminally", async () => {
    let now = 10;
    const bus = new ComponentDebugBus({
      appName: "lifecycle",
      sessionId: "session-a",
      issues: { issueLimit: 1, clock: () => now++ },
    });
    const evidence = {
      state: false,
      visual: false,
      operations: false,
      timeline: false,
      browser: false,
    } as const;
    const first = await bus.createIssue({
      clientMutationId: "lifecycle-1",
      annotation: { content: "First", severity: "question" },
      evidence,
    });
    if (first.status !== "created") throw new Error("Expected first Issue");
    const resolved = bus.resolveIssue(first.issue.id, {
      expectedVersion: 0,
      resolvedBy: "reviewer",
    });
    expect(resolved).toMatchObject({
      status: "resolved",
      issue: { resolved: true, version: 1, resolution: { status: "resolved" } },
    });
    expect(bus.reopenIssue(first.issue.id, { expectedVersion: 0 })).toMatchObject({
      status: "error",
      error: { code: "stale-resolution" },
    });
    expect(bus.reopenIssue(first.issue.id, { expectedVersion: 1 })).toMatchObject({
      status: "reopened",
      issue: { resolved: false, version: 2 },
    });

    const second = await bus.createIssue({
      clientMutationId: "lifecycle-2",
      annotation: { content: "Second", severity: "suggestion" },
      evidence,
    });
    if (second.status !== "created") throw new Error("Expected second Issue");
    expect(bus.getIssue(first.issue.id)).toBeUndefined();
    expect(bus.getIssues().issues.map(({ id }) => id)).toEqual([second.issue.id]);
    expect(bus.getIssueTrace(second.issue.id)).toMatchObject({
      status: "found",
      issue: { id: second.issue.id },
    });
    expect(bus.getIssueTrace("missing")).toEqual({
      status: "not-found",
      issueId: "missing",
    });

    bus.setSession("session-b");
    expect(bus.getIssues().issues).toEqual([]);
    expect(bus.getRecentTimeline().records).toEqual([]);
    bus.dispose();
    expect(
      await bus.createIssue({
        clientMutationId: "lifecycle-3",
        sessionId: "session-b",
        evidence,
      }),
    ).toMatchObject({
      status: "error",
      error: { code: "disposed" },
    });
    expect(bus.appendTimelineRecord(timeline("late", "error", 50))).toEqual({
      status: "disposed",
      recordId: "late",
    });
    expect(bus.getIssueTrace(second.issue.id)).toEqual({
      status: "disposed",
      issueId: second.issue.id,
    });
  });

  it("selects bounded causal history in ascending chronology without retroactive Issue events", async () => {
    let now = 130_000;
    const bus = new ComponentDebugBus({
      appName: "causal-history",
      sessionId: "session-a",
      issues: { clock: () => now },
    });
    bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [component()] });
    bus.appendTimelineRecord(timeline("before-window", "interaction", 9_999));
    bus.appendTimelineRecord(timeline("at-start", "interaction", 10_000));
    bus.appendTimelineRecord(timeline("middle-first", "network", 60_000));
    bus.appendTimelineRecord(timeline("middle-second", "error", 60_000));
    bus.appendTimelineRecord(timeline("at-capture", "interaction", 130_000));
    bus.appendTimelineRecord(timeline("other-component", "interaction", 100_000, "other"));

    const created = await bus.createReviewIssue({
      clientMutationId: "causal-component",
      componentId: "page",
      evidence: { state: false, visual: false, operations: false },
    });
    if (created.status !== "created") throw new Error("Expected causal Issue");
    expect(created.issue.evidence.timeline).toMatchObject({
      status: "captured",
      value: [
        { id: "at-start" },
        { id: "middle-first" },
        { id: "middle-second" },
        { id: "at-capture" },
      ],
    });
    expect(created.issue.evidence.browser).toMatchObject({
      status: "captured",
      value: [
        { id: "at-start" },
        { id: "middle-first" },
        { id: "middle-second" },
        { id: "at-capture" },
      ],
    });
    expect(created.issue.evidence.timeline).not.toMatchObject({
      value: expect.arrayContaining([{ type: "issue_created" }]),
    });

    now = 130_001;
    const region = await bus.createReviewIssue({
      clientMutationId: "causal-region",
      target: { type: "region", rect: { x: 1, y: 2, width: 3, height: 4 } },
      evidence: { state: false, visual: false, operations: false, browser: false },
    });
    expect(region).toMatchObject({
      status: "created",
      issue: {
        evidence: {
          timeline: {
            status: "captured",
            limitations: ["timeline-page-scope"],
          },
        },
      },
    });
    if (region.status !== "created" || region.issue.evidence.timeline.status !== "captured") {
      throw new Error("Expected region causal history");
    }
    expect(region.issue.evidence.timeline.value).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ type: "issue_created" })]),
    );
  });

  it("captures one immutable Screenshot artifact for an exact replay and cleans it on session change", async () => {
    let captures = 0;
    const bus = new ComponentDebugBus({
      appName: "issue-screenshot",
      sessionId: "session-a",
      issues: { clock: () => 10 },
    });
    bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [component()] });
    bus.registerIssueScreenshotCapturePort({
      capture: async () => {
        captures += 1;
        return {
          status: "captured",
          artifact: { mimeType: "image/png", width: 2, height: 3, base64: "aGVsbG8=" },
        };
      },
    });

    const optOut = await bus.createIssue({
      clientMutationId: "screenshot-opt-out",
      componentId: "page",
      evidence: { state: false, visual: false, operations: false, timeline: false, browser: false },
    });
    expect(optOut).toMatchObject({
      status: "created",
      issue: { evidence: { screenshot: { status: "not-requested" } } },
    });
    expect(captures).toBe(0);

    const request = {
      clientMutationId: "screenshot-replay",
      componentId: "page",
      includeScreenshot: true,
      evidence: { state: false, visual: false, operations: false, timeline: false, browser: false },
    };
    const created = await bus.createReviewIssue(request);
    if (created.status !== "created") throw new Error("Expected Screenshot Issue");
    const screenshot = created.issue.evidence.screenshot;
    if (screenshot.status !== "captured") throw new Error("Expected Screenshot reference");
    const reference = screenshot.value[0];
    if (reference === undefined) throw new Error("Expected Screenshot reference");
    expect(reference).toMatchObject({
      kind: "screenshot",
      mimeType: "image/png",
      width: 2,
      height: 3,
    });
    expect(created.issue).not.toMatchObject({
      evidence: { screenshot: { value: [{ base64: expect.any(String) }] } },
    });
    expect(
      bus.getIssueScreenshot({ issueId: created.issue.id, referenceId: reference.id }),
    ).toEqual({
      status: "found",
      artifact: { ...reference, base64: "aGVsbG8=" },
    });
    expect(await bus.createReviewIssue(request)).toMatchObject({
      status: "existing",
      issue: { id: created.issue.id },
    });
    expect(captures).toBe(1);

    bus.setSession("session-b");
    expect(
      bus.getIssueScreenshot({ issueId: created.issue.id, referenceId: reference.id }),
    ).toEqual({
      status: "not-found",
      issueId: created.issue.id,
      referenceId: reference.id,
    });
  });

  it("keeps optional Screenshot failures and stale capture from committing an artifact", async () => {
    const bus = new ComponentDebugBus({
      appName: "screenshot-failure",
      sessionId: "session-a",
      issues: { clock: () => 10 },
    });
    bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [component()] });
    let calls = 0;
    const release = bus.registerIssueScreenshotCapturePort({
      capture: async () => {
        calls += 1;
        return new Promise<never>(() => {});
      },
    });
    const pending = bus.createIssue({
      clientMutationId: "screenshot-stale",
      componentId: "page",
      includeScreenshot: true,
      evidence: { state: false, visual: false, operations: false, timeline: false, browser: false },
    });
    release();
    expect(await pending).toMatchObject({
      status: "created",
      issue: { evidence: { screenshot: { status: "unavailable", reason: "stale-capture" } } },
    });
    expect(calls).toBe(1);

    bus.registerIssueScreenshotCapturePort({
      capture: async () => ({
        status: "captured",
        artifact: { mimeType: "image/jpeg" as never, width: 1, height: 1, base64: "aGVsbG8=" },
      }),
    });
    expect(
      await bus.createIssue({
        clientMutationId: "screenshot-invalid",
        componentId: "page",
        includeScreenshot: true,
        evidence: {
          state: false,
          visual: false,
          operations: false,
          timeline: false,
          browser: false,
        },
      }),
    ).toMatchObject({
      status: "created",
      issue: { evidence: { screenshot: { status: "error", code: "invalid-screenshot" } } },
    });

    bus.registerIssueScreenshotCapturePort({
      capture: async () => ({
        status: "captured",
        artifact: { mimeType: "image/png", width: 1, height: 1, base64: "A".repeat(262_145) },
      }),
    });
    expect(
      await bus.createIssue({
        clientMutationId: "screenshot-oversize",
        componentId: "page",
        includeScreenshot: true,
        evidence: {
          state: false,
          visual: false,
          operations: false,
          timeline: false,
          browser: false,
        },
      }),
    ).toMatchObject({
      status: "created",
      issue: { evidence: { screenshot: { status: "error", code: "invalid-screenshot" } } },
    });
  });

  it("fails Screenshot capture closed at the bounded artifact capacity without an orphan", async () => {
    let captures = 0;
    const bus = new ComponentDebugBus({
      appName: "screenshot-capacity",
      sessionId: "session-a",
      issues: { clock: () => 10 },
    });
    bus.registerIssueScreenshotCapturePort({
      capture: async () => {
        captures += 1;
        return {
          status: "captured",
          artifact: { mimeType: "image/webp", width: 1, height: 1, base64: "YQ==" },
        };
      },
    });
    for (let index = 0; index < 32; index += 1) {
      const result = await bus.createIssue({
        clientMutationId: `screenshot-capacity-${index}`,
        includeScreenshot: true,
        evidence: {
          state: false,
          visual: false,
          operations: false,
          timeline: false,
          browser: false,
        },
      });
      expect(result).toMatchObject({
        status: "created",
        issue: { evidence: { screenshot: { status: "captured" } } },
      });
    }
    const overflow = await bus.createIssue({
      clientMutationId: "screenshot-capacity-overflow",
      includeScreenshot: true,
      evidence: { state: false, visual: false, operations: false, timeline: false, browser: false },
    });
    expect(overflow).toMatchObject({
      status: "created",
      issue: { evidence: { screenshot: { status: "unavailable", reason: "capacity-exhausted" } } },
    });
    expect(captures).toBe(33);
  });

  it("releases a Screenshot artifact when bounded Issue retention evicts its Issue", async () => {
    const bus = new ComponentDebugBus({
      appName: "screenshot-eviction",
      sessionId: "session-a",
      issues: { issueLimit: 1, clock: () => 10 },
    });
    bus.registerIssueScreenshotCapturePort({
      capture: async () => ({
        status: "captured",
        artifact: { mimeType: "image/png", width: 1, height: 1, base64: "YQ==" },
      }),
    });
    const evidence = {
      state: false,
      visual: false,
      operations: false,
      timeline: false,
      browser: false,
    };
    const first = await bus.createIssue({
      clientMutationId: "screenshot-eviction-1",
      includeScreenshot: true,
      evidence,
    });
    if (first.status !== "created" || first.issue.evidence.screenshot.status !== "captured") {
      throw new Error("Expected first Screenshot Issue");
    }
    const firstReference = first.issue.evidence.screenshot.value[0];
    if (firstReference === undefined) throw new Error("Expected first Screenshot reference");
    const second = await bus.createIssue({
      clientMutationId: "screenshot-eviction-2",
      includeScreenshot: true,
      evidence,
    });
    if (second.status !== "created" || second.issue.evidence.screenshot.status !== "captured") {
      throw new Error("Expected second Screenshot Issue");
    }
    expect(
      bus.getIssueScreenshot({ issueId: first.issue.id, referenceId: firstReference.id }),
    ).toEqual({
      status: "not-found",
      issueId: first.issue.id,
      referenceId: firstReference.id,
    });
  });
});

describe("Page Review capture lifetime", () => {
  it.each(["registry", "session", "dispose"] as const)(
    "handles %s change while a page screenshot is pending",
    async (boundary) => {
      const bus = new ComponentDebugBus({
        appName: "page-review",
        sessionId: "session-a",
        issues: { clock: () => 10 },
      });
      bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [component()] });
      let finish!: () => void;
      bus.registerIssueScreenshotCapturePort({
        capture: () =>
          new Promise((resolve) => {
            finish = () =>
              resolve({
                status: "captured",
                artifact: { mimeType: "image/png", width: 1, height: 1, base64: "YQ==" },
              });
          }),
      });
      const request = {
        clientMutationId: "page-once",
        target: { type: "page" as const, anchor: "https://example.test/orders" },
        annotation: { content: "保留页面正文", severity: "bug" as const },
        includeScreenshot: true,
        evidence: {
          state: false,
          visual: false,
          operations: false,
          timeline: false,
          browser: false,
        },
      };
      const pending = bus.createReviewIssue(request);
      if (boundary === "registry")
        bus.replaceComponentIndex({ generation: 2, capturedAt: 2, records: [] });
      if (boundary === "session") bus.setSession("session-b");
      if (boundary === "dispose") bus.dispose();
      finish();
      const result = await pending;
      if (boundary === "registry") {
        expect(result).toMatchObject({
          status: "created",
          issue: {
            target: request.target,
            annotation: request.annotation,
            evidence: { screenshot: { status: "captured" } },
          },
        });
        expect(await bus.createReviewIssue(request)).toMatchObject({ status: "existing" });
      } else
        expect(result).toMatchObject({
          status: "error",
          error: { code: boundary === "dispose" ? "disposed" : "collection-invalidated" },
        });
      bus.dispose();
    },
  );
});
