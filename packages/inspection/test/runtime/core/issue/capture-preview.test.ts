/** @aiPurpose Verify selection-time evidence, no preview mutation, exact frozen save and finite original-scope retention. */
import { describe, expect, it, vi } from "vitest";
import {
  ComponentDebugBus,
  type IssuePreviewRequest,
  type IssueScreenshotCapturePort,
} from "../../../../src/runtime/core/index.js";

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const child = {
  id: "component_child",
  parentId: "component_parent",
  useSiteId: `dus_${"a".repeat(32)}`,
  displayName: "Child",
  childrenIds: [],
  flags: {},
  lastSeenAt: 1,
};
const parent = {
  id: "component_parent",
  useSiteId: `dus_${"b".repeat(32)}`,
  displayName: "Parent",
  childrenIds: [child.id],
  flags: {},
  lastSeenAt: 1,
};
const input: IssuePreviewRequest = {
  selectionId: "selection",
  selectedAt: 100,
  target: { type: "component", componentId: child.id },
  includeScreenshot: true,
};

function fixture() {
  let time = 100;
  let count = 1;
  const bus = new ComponentDebugBus({
    appName: "preview",
    projectId: "project",
    sessionId: "session",
    issues: { clock: () => time },
    state: { clock: () => time },
  });
  bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [parent, child] });
  const collect = vi.fn(() => ({
    componentId: child.id,
    capturedAt: time,
    hooks: [{ index: 0, name: "count", kind: "useState" as const, value: count }],
  }));
  bus.registerStateCollector(collect);
  const image = vi.fn<IssueScreenshotCapturePort["capture"]>(async () => ({
    status: "captured",
    artifact: { mimeType: "image/png", width: 1, height: 1, base64: PNG },
  }));
  bus.registerIssueScreenshotCapturePort({ capture: image });
  bus.appendTimeline({
    id: "interaction-before",
    type: "interaction",
    componentId: child.id,
    timestamp: 99,
    payload: { count: 1 },
  });
  return {
    bus,
    collect,
    image,
    advance: (ms: number) => (time += ms),
    mutate: () => {
      count = 2;
      bus.notifyComponentRendered(child.id);
    },
  };
}

describe("frozen review capture", () => {
  it("rejects hostile request getters before acquisition", async () => {
    const f = fixture();
    const read = vi.fn(() => input.target);
    const hostile = { ...input };
    Object.defineProperty(hostile, "target", { enumerable: true, get: read });
    try {
      expect(await f.bus.captureReviewPreview(hostile)).toEqual({ status: "unavailable", reason: "capture-failed" });
      expect(read).not.toHaveBeenCalled();
      expect(f.image).not.toHaveBeenCalled();
      expect(f.collect).not.toHaveBeenCalled();
    } finally { f.bus.dispose(); }
  });

  it("captures no Issue, keeps original state/history/three role bytes across render and saves once", async () => {
    const f = fixture();
    const source = vi.fn(() => ({
      route: "/original",
      url: "https://example.test/original",
      isCurrent: () => true,
    }));
    try {
      const capture = await f.bus.captureReviewPreview(input, source);
      expect(capture.status).toBe("captured");
      if (capture.status !== "captured") return;
      expect(f.bus.getIssues().issues).toHaveLength(0);
      expect(f.bus.getRecentTimeline({ type: "issue_created" }).records).toHaveLength(0);
      expect(f.image.mock.calls.map(([req]) => req.target)).toEqual([
        input.target,
        { type: "component", componentId: parent.id },
        { type: "page", anchor: "https://example.test/original" },
      ]);
      expect(capture.preview.screenshots.map((image) => image.role)).toEqual([
        "component",
        "parent",
        "page",
      ]);
      const expectedState = structuredClone(capture.preview.evidence.state);
      // Caller copies cannot rewrite retention.
      if (capture.preview.evidence.state.status === "captured")
        (capture.preview.evidence.state.value.hooks![0] as { value: number }).value = 77;
      f.mutate();
      f.advance(100);
      f.bus.appendTimeline({
        id: "interaction-after",
        type: "interaction",
        componentId: child.id,
        timestamp: 199,
        payload: { count: 2 },
      });
      const request = {
        ...input,
        previewId: capture.preview.id,
        clientMutationId: "mutation",
        annotation: { content: "annotation after state changed", severity: "bug" as const },
      };
      const result = await f.bus.createReviewIssue(request, source);
      expect(result).toMatchObject({
        status: "created",
        issue: {
          previewId: capture.preview.id,
          timestamp: 200,
          component: { id: child.id },
          route: "/original",
          evidence: {
            state: expectedState,
            timeline: { capturedAt: 100, value: [{ id: "interaction-before" }] },
            screenshot: { status: "captured", capturedAt: 100 },
          },
        },
      });
      if (result.status !== "created" || result.issue.evidence.screenshot.status !== "captured")
        return;
      for (const reference of result.issue.evidence.screenshot.value) {
        expect(
          f.bus.getIssueScreenshot({ issueId: result.issue.id, referenceId: reference.id }),
        ).toMatchObject({
          status: "found",
          artifact: { base64: PNG, role: reference.role, capturedAt: 100 },
        });
      }
      expect(f.collect).toHaveBeenCalledTimes(1);
      expect(f.image).toHaveBeenCalledTimes(3);
      expect(source).toHaveBeenCalledTimes(1);
      f.advance(300001);
      expect(await f.bus.createReviewIssue(request)).toEqual({ ...result, status: "existing" });
      expect(
        await f.bus.createReviewIssue({
          ...request,
          annotation: { ...request.annotation, content: "changed replay" },
        }),
      ).toMatchObject({ status: "conflict", reason: "mutation-request-mismatch" });
      expect(f.bus.getRecentTimeline({ type: "issue_created" }).records).toHaveLength(1);
    } finally {
      f.bus.dispose();
    }
  });

  it.each(["missing", "selection", "target", "expiry", "eviction", "navigation", "session"])(
    "refuses %s without recapture or claiming a mutation",
    async (mode) => {
      const f = fixture();
      let current = true;
      try {
        const captured = await f.bus.captureReviewPreview(input, () => ({
          isCurrent: () => current,
        }));
        if (captured.status !== "captured") throw new Error("Expected capture");
        const request = { ...input, previewId: captured.preview.id, clientMutationId: "later" };
        if (mode === "missing") request.previewId = "missing";
        if (mode === "selection") request.selectionId = "different";
        if (mode === "target") request.target = { type: "component", componentId: parent.id };
        if (mode === "expiry") f.advance(300000);
        if (mode === "navigation") current = false;
        if (mode === "session") f.bus.setSession("replacement");
        if (mode === "eviction")
          for (let i = 0; i < 4; i++)
            await f.bus.captureReviewPreview({ ...input, selectionId: `next-${i}` });
        const before = f.image.mock.calls.length;
        expect(await f.bus.createReviewIssue(request)).toMatchObject({
          status: "error",
          error: { code: "preview-unavailable" },
        });
        expect(f.bus.getIssues().issues).toHaveLength(0);
        expect(f.image).toHaveBeenCalledTimes(before);
        // Explicit new capture and corrected request are allowed after a known pre-claim refusal.
        current = true;
        const fresh = await f.bus.captureReviewPreview(input);
        if (fresh.status !== "captured") throw new Error("Expected fresh capture");
        expect(
          await f.bus.createReviewIssue({
            ...input,
            clientMutationId: "later",
            previewId: fresh.preview.id,
          }),
        ).toMatchObject({ status: "created" });
      } finally {
        f.bus.dispose();
      }
    },
  );

  it("invalidates late captures and bounds simultaneous acquisition", async () => {
    const f = fixture();
    let complete!: () => void;
    const pending = new Promise<void>((resolve) => (complete = resolve));
    f.bus.registerIssueScreenshotCapturePort({
      capture: async () => {
        await pending;
        return {
          status: "captured",
          artifact: { mimeType: "image/png", width: 1, height: 1, base64: PNG },
        };
      },
    });
    try {
      const first = f.bus.captureReviewPreview(input);
      const second = f.bus.captureReviewPreview(input);
      expect(await f.bus.captureReviewPreview(input)).toEqual({
        status: "unavailable",
        reason: "capacity-exhausted",
      });
      f.bus.setSession("new");
      complete();
      expect(await first).toEqual({ status: "unavailable", reason: "capture-invalidated" });
      expect(await second).toEqual({ status: "unavailable", reason: "capture-invalidated" });
      expect(f.bus.getIssues().issues).toHaveLength(0);
    } finally {
      complete();
      f.bus.dispose();
    }
  });
});

it.each(['component', 'parent', 'page'] as const)('captures only %s and refuses partial preview Issue reuse without recapturing', async role => {
  const f = fixture();
  try {
    const captured = await f.bus.captureReviewPreview({...input, screenshotRoles: [role]});
    expect(captured.status).toBe('captured');
    if (captured.status !== 'captured') throw Error('capture failed');
    expect(captured.preview.screenshots.map(image => image.role)).toEqual([role]);
    expect(f.image).toHaveBeenCalledTimes(1);
    expect(f.image.mock.calls[0]![0].target).toEqual(role === 'component' ? input.target : role === 'parent' ? {type: 'component', componentId: parent.id} : {type: 'page', anchor: 'current-page'});
    expect(await f.bus.createReviewIssue({...input, previewId: captured.preview.id, clientMutationId: 'partial'})).toMatchObject({status: 'error', error: {code: 'preview-unavailable'}});
    expect(f.image).toHaveBeenCalledTimes(1);
    expect(f.bus.getIssues().issues).toHaveLength(0);
  } finally {f.bus.dispose();}
});
it('rejects invalid roles before any capture and allows complete explicit role sets to be reused', async () => {
  const f = fixture();
  try {
    for (const screenshotRoles of [[], ['component', 'component'], ['bad'], null, undefined]) {
      expect(await f.bus.captureReviewPreview({...input, screenshotRoles} as never)).toEqual({status: 'unavailable', reason: 'capture-failed'});
    }
    expect(f.image).not.toHaveBeenCalled(); expect(f.collect).not.toHaveBeenCalled();
    const captured = await f.bus.captureReviewPreview({...input, screenshotRoles: ['page', 'parent', 'component']});
    if (captured.status !== 'captured') throw Error('capture failed');
    expect(captured.preview.screenshots.map(image => image.role)).toEqual(['component', 'parent', 'page']);
    expect(await f.bus.createReviewIssue({...input, previewId: captured.preview.id, clientMutationId: 'complete'})).toMatchObject({status: 'created'});
    expect(f.image).toHaveBeenCalledTimes(3);
  } finally {f.bus.dispose();}
});
