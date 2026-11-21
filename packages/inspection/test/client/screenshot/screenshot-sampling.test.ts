/** @aiPurpose Verify clipped image geometry survives Client projection, Core retention and Protocol reads. */
import {
  isCapturedEvidenceReference,
  isGetIssueScreenshotResult,
  RPC_METHODS,
} from "@dancingai/inspection-contracts/protocol";
import { ComponentDebugBus } from "@dancingai/inspection/core";
import { captureScreenshot } from "@dancingai/inspection/visual";
import { expect, it } from "vitest";
import { createIssueProtocolProjection } from "../../../src/client/issues/issue-protocol-projection.js";
import { createClientReviewCapturePlanner } from "../../../src/client/review/review-capture-planner.js";
import { createClientRuntimeReviewRpcLifecycle } from "../../../src/client/review/runtime-review-rpc-lifecycle.js";
import { createClientRuntimeReviewSessionLifecycle } from "../../../src/client/review/runtime-review-session-lifecycle.js";
import { mapScreenshotOutcome } from "../../../src/client/screenshot/screenshot-capture-projection.js";

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

it.each([
  [undefined, false],
  [{ kind: "rendered-descendant-dom" as const, rootCount: 2 }, false],
  [undefined, true],
  [{ kind: "rendered-descendant-dom" as const, rootCount: 2 }, true],
] as const)("retains exact component identity and immutable sampling through original image reads (%j, full=%s)", async (basis, full) => {
  const bus = new ComponentDebugBus({
    appName: "sampling",
    projectId: "sampling",
    sessionId: "session-1",
  });
  const sessions = createClientRuntimeReviewSessionLifecycle();
  const rpc = createClientRuntimeReviewRpcLifecycle({
    bus,
    projectId: "sampling",
    sessions,
    planner: createClientReviewCapturePlanner({ bus }),
  });
  const componentId = "component_reader";
  const target = { type: "component" as const, componentId };
  const componentRect = { x: -20, y: -30, width: 1100, height: 900 };
  const sampling = {
    kind: full ? "component-full" as const : "component-viewport-intersection" as const,
    ...(basis === undefined ? {} : { basis }),
    componentRect,
    rect: full ? componentRect : { x: 0, y: 0, width: 974, height: 805 },
    viewport: { width: 974, height: 805, deviceScaleFactor: 2 },
  };
  let calls = 0;
  bus.replaceComponentIndex({
    generation: 1,
    capturedAt: 1,
    records: [
      {
        id: componentId,
        useSiteId: `dus_${"a".repeat(32)}`,
        displayName: "Reader",
        childrenIds: [],
        flags: {},
        lastSeenAt: 1,
      },
    ],
  });
  bus.registerIssueScreenshotCapturePort({
    capture: async () => {
      calls += 1;
      return mapScreenshotOutcome(
        await captureScreenshot(
          {
            target,
            viewport: sampling.viewport,
            rect: componentRect,
            visualRevision: 1,
            capturedAt: 1,
            ...(basis === undefined ? {} : { scope: basis }),
          },
          Object.assign(async () => ({
            status: "captured" as const,
            artifact: { mimeType: "image/png" as const, width: 1, height: 1, base64: PNG },
          }), full ? {componentCapture: "full" as const} : {}),
        ),
      );
    },
  });
  try {
    const request = {
      clientMutationId: "visible-once",
      componentId,
      target,
      includeScreenshot: true,
      evidence: { state: false, visual: false, operations: false, timeline: false, browser: false },
    };
    const created = await bus.createReviewIssue(request);
    if (created.status !== "created" || created.issue.evidence.screenshot.status !== "captured")
      throw new Error("Expected original image");
    const reference = created.issue.evidence.screenshot.value[0];
    if (!reference?.sampling) throw new Error("Expected original sampling");
    expect(reference.sampling).toEqual(sampling);
    const wire = createIssueProtocolProjection("sampling").mapIssue(created.issue);
    expect(wire.target).toEqual(target);
    if (wire.evidence.screenshot.status !== "captured") throw new Error("Expected wire reference");
    const wireRef = wire.evidence.screenshot.references[0];
    if (!wireRef) throw new Error("Expected original wire reference");
    expect(wireRef).toMatchObject({ id: reference.id, componentId, sampling });
    expect(isCapturedEvidenceReference(wireRef, wire.scope)).toBe(true);
    expect(
      isCapturedEvidenceReference(
        { ...wireRef, sampling: { ...sampling, rect: { ...sampling.rect, width: 1200 } } },
        wire.scope,
      ),
    ).toBe(false);
    const handlers = new Map<string, (params: unknown) => unknown>();
    sessions.replace("session-1");
    rpc.activate();
    rpc.bindConnection({
      sessionId: "session-1",
      authenticated: undefined,
      ready: new Promise(() => {}),
      registerHandler(method, handler) {
        handlers.set(method, (params) => handler(params, { signal: new AbortController().signal }));
        return () => {
          handlers.delete(method);
        };
      },
      subscribeLifecycle() {
        return () => {};
      },
      sendEvent() {},
      dispose() {},
    });
    const params = { issueId: created.issue.id, referenceId: reference.id };
    const read = () => handlers.get(RPC_METHODS.getIssueScreenshot)?.(params);
    const image = read();
    expect(isGetIssueScreenshotResult(image, params, "session-1")).toBe(true);
    expect(image).toMatchObject({ status: "found", base64: PNG, sampling });
    // Caller mutation cannot rewrite the retained image, Issue or exact-mutation replay.
    (reference.sampling.rect as { width: number }).width = 1;
    if (reference.sampling.basis) (reference.sampling.basis as { rootCount: number }).rootCount = 16;
    expect(read()).toEqual(image);
    const replay = await bus.createReviewIssue(request);
    expect(replay).toMatchObject({
      status: "existing",
      issue: { evidence: { screenshot: { value: [{ sampling }] } } },
    });
    expect(calls).toBe(1);
  } finally {
    rpc.dispose();
    sessions.dispose();
    bus.dispose();
  }
});

it('preserves full bounds only for a provider that supports complete component rendering', async () => {
  const rect = {x: 20, y: -300, width: 600, height: 1800};
  const anchor = {target: {type: 'component' as const, componentId: 'reader'}, rect,
    viewport: {width: 1000, height: 800, deviceScaleFactor: 1}, visualRevision: 1, capturedAt: 1};
  const provider = Object.assign(async (request: {anchor: {rect: unknown}}) => {
    expect(request.anchor.rect).toEqual(rect);
    return {status: 'captured' as const, artifact: {mimeType: 'image/png' as const, width: 1, height: 1, base64: PNG}};
  }, {componentCapture: 'full' as const});
  expect(await captureScreenshot(anchor, provider)).toMatchObject({status: 'captured', anchor: {rect,
    sampling: {kind: 'component-full', rect, componentRect: rect}}});
});
