import {
  type CreateReviewIssueParams,
  type GetIssuesParams,
  type GetIssueTraceParams,
  type GetRecentTimelineParams,
  isCaptureReviewPreviewResult,
  type CaptureReviewPreviewResult,
  isCreateReviewIssueCaptureResult,
  isCreateReviewIssueResult,
  isGetIssueScreenshotResult,
  isGetIssuesResult,
  isGetIssueTraceResult,
  isGetRecentTimelineResult,
  isGetReviewIssueCapturePlanResult,
  isResolveIssueResult,
  type ResolveIssueParams,
  RPC_METHODS,
  type RpcResponse,
  rpcFailure,
} from "@dancingai/inspection-contracts/protocol";
import { ComponentDebugBus } from "@dancingai/inspection/core";
import { describe, expect, it, vi } from "vitest";
import { resolveOptions } from "../../../src/client/client-install-options.js";
import { createClientBrowserEvidenceLifecycle } from "../../../src/client/evidence/browser-evidence-lifecycle.js";
import { createClientIssueRpcLifecycle } from "../../../src/client/issues/issue-rpc-lifecycle.js";
import { createClientIssueScopeSource } from "../../../src/client/issues/issue-scope-source.js";
import { createClientReviewCapturePlanner } from "../../../src/client/review/review-capture-planner.js";
import { createClientRuntimeReviewRpcLifecycle } from "../../../src/client/review/runtime-review-rpc-lifecycle.js";
import { createClientRuntimeReviewSessionLifecycle } from "../../../src/client/review/runtime-review-session-lifecycle.js";
import { createRuntimeWsWireHarness } from "../connection/runtime-ws-wire-harness.js";

const COMPONENT = {
  id: "component_checkout",
  useSiteId: `dus_${"a".repeat(32)}`,
  displayName: "Checkout",
  childrenIds: [],
  flags: {},
  lastSeenAt: 1,
};

describe("Client Issue RPC composition", () => {
  it("captures original state and images before create, then correlates a frozen save and explicit refusal", async () => {
    let state = false;
    const bus = createBus({ stateCollect: id => ({ ...stateSnapshot(id), hooks: [{ index: 0, name: "submitting", kind: "useState", value: state }] }), visualCollect: visualResult });
    const image = vi.fn(async () => ({ status: "captured" as const, artifact: { mimeType: "image/png" as const, width: 1, height: 1, base64: "AAAA" } }));
    bus.registerIssueScreenshotCapturePort({ capture: image });
    const connection = fakeConnection("session-1");
    const lifecycle = createClientIssueRpcLifecycle({ bus, projectId: "checkout" });
    try {
      lifecycle.activate(); lifecycle.bindConnection(connection);
      const params = { selection: createParams().selection, includeScreenshot: true };
      const result = await connection.handlers.get(RPC_METHODS.captureReviewPreview)!(params) as CaptureReviewPreviewResult;
      expect(isCaptureReviewPreviewResult(result, params, { projectId: "checkout", sessionId: "session-1" })).toBe(true);
      if (result.status !== "captured") throw new Error("Expected capture");
      expect(result.preview.facts.state).toMatchObject({ status: "captured", value: { hooks: [{ value: false }] } });
      expect(result.preview.facts.visual.status).toBe("captured");
      expect(result.preview.screenshots.map(image => [image.role, image.status])).toEqual([["component", "captured"], ["parent", "unavailable"], ["page", "captured"]]);
      expect(bus.getIssues().issues).toHaveLength(0);
      state = true; bus.notifyComponentRendered(COMPONENT.id);
      const save = { ...createParams(), includeScreenshot: true, previewId: result.preview.id };
      const created = await connection.handlers.get(RPC_METHODS.createReviewIssueCapture)!(save);
      expect(isCreateReviewIssueCaptureResult(created, save, { projectId: "checkout", sessionId: "session-1" })).toBe(true);
      expect(created).toMatchObject({ result: { status: "created", issue: { previewId: result.preview.id, previewFacts: result.preview.facts, target: params.selection.target, evidence: { screenshot: { references: [{ role: "component", componentId: COMPONENT.id }, { role: "page", componentId: COMPONENT.id }] } } } } });
      expect(bus.getIssues().issues[0]!.evidence.state).toMatchObject({ status: "captured", value: { hooks: [{ value: false }] } });
      expect(image).toHaveBeenCalledTimes(2);
      const missing = { ...save, clientMutationId: "missing", previewId: "missing" };
      const refusal = await connection.handlers.get(RPC_METHODS.createReviewIssue)!(missing);
      expect(isCreateReviewIssueResult(refusal, missing, "session-1")).toBe(true);
      expect(refusal).toMatchObject({ status: "unavailable", code: "preview-unavailable" });
      expect(bus.getIssues().issues).toHaveLength(1);
    } finally { lifecycle.dispose(); bus.dispose(); }
  });

  it.each(["page", "component"] as const)(
    "samples a new %s Issue after SPA navigation and preserves the original replay",
    async (kind) => {
      const page = scopePage();
      const bus = createBus({ route: "/", url: "https://example.test/" });
      const evidence = createClientBrowserEvidenceLifecycle({
        bus,
        realm: { global: page.window as never },
      });
      const source = createClientIssueScopeSource(
        resolveOptions({}),
        evidence.getNavigationRevision,
      );
      if (source === undefined) throw new Error("Expected Document scope source");
      const connection = fakeConnection("session-1");
      const lifecycle = createClientIssueRpcLifecycle({
        bus,
        projectId: "checkout",
        captureScope: source,
      });
      try {
        evidence.activate();
        lifecycle.activate();
        lifecycle.bindConnection(connection);
        const params: CreateReviewIssueParams = {
          ...createParams(),
          selection: {
            ...createParams().selection,
            target:
              kind === "page"
                ? { type: "page", anchor: "https://example.test/" }
                : createParams().selection.target,
          },
        };
        const create = connection.handlers.get(RPC_METHODS.createReviewIssue);
        if (create === undefined) throw new Error("Expected Issue handler");
        const first = await create(params);
        page.window.history.pushState({}, "", "/next?sort=new#details");
        const next = await create({ ...params, clientMutationId: "mutation-next" });
        expect(next).toMatchObject({
          status: "created",
          issue: { scope: { route: "/next", url: "https://example.test/next?sort=new#details" } },
        });
        expect(await create(params)).toEqual({ ...(first as object), status: "existing" });
        expect(
          bus
            .getIssues()
            .issues.map((issue) => issue.url)
            .sort(),
        ).toEqual(["https://example.test/", "https://example.test/next?sort=new#details"]);
      } finally {
        lifecycle.dispose();
        evidence.dispose();
        bus.dispose();
        vi.unstubAllGlobals();
      }
    },
  );

  it.each(["different-url", "return-to-original"] as const)(
    "refuses a capture after navigation: %s",
    async (transition) => {
      const page = scopePage();
      const bus = createBus();
      const evidence = createClientBrowserEvidenceLifecycle({
        bus,
        realm: { global: page.window as never },
      });
      const source = createClientIssueScopeSource(
        resolveOptions({}),
        evidence.getNavigationRevision,
      );
      if (source === undefined) throw new Error("Expected Document scope source");
      const connection = fakeConnection("session-1");
      const lifecycle = createClientIssueRpcLifecycle({
        bus,
        projectId: "checkout",
        captureScope: source,
      });
      let finish!: () => void;
      const gate = new Promise<void>((resolve) => {
        finish = resolve;
      });
      const capture = vi.fn(async () => {
        await gate;
        return { status: "unavailable" as const, code: "fixture-no-bitmap" };
      });
      bus.registerIssueScreenshotCapturePort({ capture });
      try {
        evidence.activate();
        lifecycle.activate();
        lifecycle.bindConnection(connection);
        const params: CreateReviewIssueParams = {
          ...createParams(),
          includeScreenshot: true,
          selection: {
            ...createParams().selection,
            target: { type: "page", anchor: "https://example.test/" },
          },
        };
        const pending = connection.handlers.get(RPC_METHODS.createReviewIssue)?.(params);
        expect(capture).toHaveBeenCalledTimes(1);
        page.window.history.pushState({}, "", "/next");
        if (transition === "return-to-original") page.window.history.replaceState({}, "", "/");
        finish();
        expect(await pending).toMatchObject({
          status: "unavailable",
          code: "collection-invalidated",
        });
        expect(bus.getIssues().issues).toEqual([]);
        expect(bus.getRecentTimeline({ type: "issue_created" }).records).toEqual([]);
      } finally {
        finish();
        lifecycle.dispose();
        evidence.dispose();
        bus.dispose();
        vi.unstubAllGlobals();
      }
    },
  );

  it("keeps explicit host fields, missing non-DOM scope and original Document ownership", () => {
    const page = scopePage();
    const source = createClientIssueScopeSource(resolveOptions({ route: "/host-route" }), () => 0);
    if (source === undefined) throw new Error("Expected Document scope source");
    page.window.history.pushState({}, "", "/next");
    expect(source()).toMatchObject({ route: "/host-route", url: "https://example.test/next" });
    const snapshot = source();
    vi.stubGlobal("document", { defaultView: page.window });
    expect(snapshot.isCurrent()).toBe(false);
    expect(() => source()).toThrow("Original Issue Document");
    vi.stubGlobal("document", undefined);
    expect(
      createClientIssueScopeSource(resolveOptions({ route: "/node", url: "custom:node" }), () => 0),
    ).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it.each(["associated-region", "unassociated-region", "component", "page"] as const)(
    "saves the same causal scope previewed for %s on a two-component page",
    async (kind) => {
      const stateCollect = vi.fn((id: string) => stateSnapshot(id));
      const bus = createBus({ stateCollect });
      bus.replaceComponentIndex({
        generation: 2,
        capturedAt: 2,
        records: [
          COMPONENT,
          { ...COMPONENT, id: "component_other", useSiteId: `dus_${"b".repeat(32)}` },
        ],
      });
      const connection = fakeConnection("session-1");
      const sessions = createClientRuntimeReviewSessionLifecycle();
      const planner = createClientReviewCapturePlanner({ bus, now: () => 10 });
      const issues = createClientIssueRpcLifecycle({
        bus,
        projectId: "checkout",
        sessions,
        planner,
      });
      const review = createClientRuntimeReviewRpcLifecycle({
        bus,
        projectId: "checkout",
        sessions,
        planner,
      });
      issues.activate();
      review.activate();
      issues.bindConnection(connection);
      review.bindConnection(connection);
      try {
        for (const componentId of [COMPONENT.id, "component_other"]) {
          bus.appendTimelineRecord({
            id: `network-${componentId}`,
            type: "network",
            componentId,
            timestamp: 2,
            payload: { url: "/evidence" },
          });
        }
        const associated = kind !== "unassociated-region" && kind !== "page";
        const params: CreateReviewIssueParams = {
          ...createParams(),
          selection: {
            ...createParams().selection,
            target:
              kind === "page"
                ? { type: "page", anchor: "https://example.test/orders" }
                : kind === "component"
                  ? { type: "component", componentId: COMPONENT.id }
                  : {
                      type: "region",
                      rect: { x: 10, y: 20, width: 50, height: 40 },
                      ...(associated ? { componentId: COMPONENT.id } : {}),
                    },
          },
        };
        const planParams = { selection: params.selection };
        const preview = await connection.handlers.get(RPC_METHODS.getReviewIssueCapturePlan)?.(
          planParams,
        );
        expect(isGetReviewIssueCapturePlanResult(preview, planParams)).toBe(true);
        expect(preview).toMatchObject({
          plan: {
            target: { selectionKind: params.selection.target.type },
            history: { scope: associated ? "selected-component" : "current-page" },
          },
        });
        expect(stateCollect).not.toHaveBeenCalled();
        const saved = await connection.handlers.get(RPC_METHODS.createReviewIssueCapture)?.(params);
        if (
          !isCreateReviewIssueCaptureResult(saved, params, {
            projectId: "checkout",
            sessionId: "session-1",
          }) ||
          !("receipt" in saved)
        )
          throw new Error("Expected guarded capture receipt");
        expect(saved.result.issue.target).toEqual(params.selection.target);
        const expected = associated
          ? [`network-${COMPONENT.id}`]
          : [`network-${COMPONENT.id}`, "network-component_other"];
        expect(saved.receipt.events.map((event) => event.id).sort()).toEqual(expected.sort());
        const issue = bus.getIssue(saved.result.issue.id);
        expect(issue?.component?.id).toBe(associated ? COMPONENT.id : undefined);
        expect(stateCollect).toHaveBeenCalledTimes(associated ? 1 : 0);
        expect(
          await connection.handlers.get(RPC_METHODS.createReviewIssueCapture)?.(params),
        ).toEqual({
          ...saved,
          result: { ...saved.result, status: "existing" },
        });
      } finally {
        review.dispose();
        issues.dispose();
        sessions.dispose();
        bus.dispose();
      }
    },
  );

  it("projects portable scope and exact sequential replay through Protocol guards", async () => {
    const stateCollect = vi.fn((componentId: string) => stateSnapshot(componentId));
    const visualCollect = vi.fn((request: { componentId: string }) => visualResult(request));
    const bus = createBus({
      route: "/checkout",
      url: "http://localhost:5173/checkout",
      stateCollect,
      visualCollect,
    });
    const connection = fakeConnection("session-1");
    const lifecycle = createClientIssueRpcLifecycle({ bus, projectId: "checkout" });
    expect(lifecycle.activate()).toBeUndefined();
    lifecycle.bindConnection(connection);
    appendInitialTimeline(bus);

    const timelineParams: GetRecentTimelineParams = { componentId: COMPONENT.id, limit: 10 };
    const timeline = await connection.handlers.get(RPC_METHODS.getRecentTimeline)?.(timelineParams);
    expect(isGetRecentTimelineResult(timeline, timelineParams, "session-1")).toBe(true);

    const truncatedTimelineParams: GetRecentTimelineParams = {
      componentId: COMPONENT.id,
      limit: 1,
    };
    const truncatedTimeline = await connection.handlers.get(RPC_METHODS.getRecentTimeline)?.(
      truncatedTimelineParams,
    );
    expect(isGetRecentTimelineResult(truncatedTimeline, truncatedTimelineParams, "session-1")).toBe(
      true,
    );
    expect(truncatedTimeline).toMatchObject({
      status: "truncated",
      partial: true,
      truncated: true,
    });
    expect(bus.getRuntimeInfo().capabilities).toEqual(
      expect.arrayContaining(["review-issues", "timeline"]),
    );

    const params = createParams();
    const created = await connection.handlers.get(RPC_METHODS.createReviewIssue)?.(params);
    expect(isCreateReviewIssueResult(created, params, "session-1")).toBe(true);
    expect(created).toMatchObject({
      status: "created",
      issue: {
        scope: {
          projectId: "checkout",
          sessionId: "session-1",
          route: "/checkout",
          url: "http://localhost:5173/checkout",
        },
        evidence: {
          state: { status: "captured" },
          visual: { status: "captured" },
          browser: { status: "captured" },
          timeline: { status: "captured" },
        },
      },
    });
    if (!isCreateReviewIssueResult(created, params, "session-1")) {
      throw new Error("Expected a guarded created Issue");
    }

    bus.appendTimelineRecord({
      id: "interaction-late",
      type: "interaction",
      componentId: COMPONENT.id,
      timestamp: 4,
      payload: { type: "click" },
    });
    const captured = await connection.handlers.get(RPC_METHODS.createReviewIssueCapture)?.(params);
    expect(
      isCreateReviewIssueCaptureResult(captured, params, {
        projectId: "checkout",
        sessionId: "session-1",
      }),
    ).toBe(true);
    if (
      !isCreateReviewIssueCaptureResult(captured, params, {
        projectId: "checkout",
        sessionId: "session-1",
      }) ||
      !("receipt" in captured)
    )
      throw new Error("Expected capture receipt");
    expect(captured.receipt.events.map((event) => event.id)).not.toContain(
      captured.receipt.lifecycle.id,
    );
    expect(captured.receipt.lifecycle.correlationId).toBe(created.issue.id);
    const replayed = await connection.handlers.get(RPC_METHODS.createReviewIssueCapture)?.(params);
    expect(replayed).toEqual(captured);
    const existing = await connection.handlers.get(RPC_METHODS.createReviewIssue)?.(params);
    expect(isCreateReviewIssueResult(existing, params, "session-1")).toBe(true);
    expect(existing).toMatchObject({ status: "existing", issue: { id: created.issue.id } });
    if (!isCreateReviewIssueResult(existing, params, "session-1")) {
      throw new Error("Expected a guarded existing Issue");
    }
    expect(existing.issue.evidence.timeline).toMatchObject({
      status: "captured",
      references: expect.not.arrayContaining([expect.objectContaining({ id: "interaction-late" })]),
    });
    expect(stateCollect).toHaveBeenCalledTimes(1);
    expect(visualCollect).toHaveBeenCalledTimes(1);
    expect(
      bus
        .getRecentTimeline({ limit: 20 })
        .records.filter((record) => record.type === "issue_created"),
    ).toHaveLength(1);

    const listParams: GetIssuesParams = { componentId: COMPONENT.id, limit: 10 };
    const listed = await connection.handlers.get(RPC_METHODS.getIssues)?.(listParams);
    expect(isGetIssuesResult(listed, listParams, "session-1")).toBe(true);
    expect(listed).toMatchObject({ issues: [{ id: created.issue.id }], truncated: false });

    const traceParams: GetIssueTraceParams = { issueId: created.issue.id, limit: 10 };
    const trace = await connection.handlers.get(RPC_METHODS.getIssueTrace)?.(traceParams);
    expect(isGetIssueTraceResult(trace, traceParams, "session-1")).toBe(true);
    expect(trace).toMatchObject({
      status: "found",
      trace: { issue: { scope: { route: "/checkout", url: "http://localhost:5173/checkout" } } },
    });

    const resolveParams: ResolveIssueParams = {
      issueId: created.issue.id,
      clientMutationId: "resolve-1",
      expectedRevision: created.issue.revision,
      action: "resolve",
    };
    const resolved = connection.handlers.get(RPC_METHODS.resolveIssue)?.(resolveParams);
    expect(isResolveIssueResult(resolved, resolveParams, "session-1")).toBe(true);

    connection.emitLifecycle({ state: "closed" });
    expect(bus.getRecentTimeline().records).toEqual([]);
    expect(lifecycle.unbindConnection()).toBeUndefined();
    expect(lifecycle.dispose()).toBeUndefined();
    expect(bus.getRuntimeInfo().capabilities).not.toContain("review-issues");
  });

  it("coalesces concurrent replay through Core and returns created then existing", async () => {
    const pendingState = deferred<ReturnType<typeof stateSnapshot>>();
    const stateCollect = vi.fn(() => pendingState.promise);
    const visualCollect = vi.fn((request: { componentId: string }) => visualResult(request));
    const bus = createBus({ stateCollect, visualCollect });
    const connection = fakeConnection("session-1");
    const lifecycle = createClientIssueRpcLifecycle({ bus, projectId: "checkout" });
    lifecycle.activate();
    lifecycle.bindConnection(connection);
    appendInitialTimeline(bus);
    const params = createParams();
    const handler = connection.handlers.get(RPC_METHODS.createReviewIssue);
    const first = handler?.(params);
    const second = handler?.(params);

    pendingState.resolve(stateSnapshot(COMPONENT.id));
    const [created, existing] = await Promise.all([first, second]);

    expect(created).toMatchObject({ status: "created", issue: { id: expect.any(String) } });
    expect(existing).toMatchObject({
      status: "existing",
      issue: { id: (created as { issue: { id: string } }).issue.id },
    });
    expect(isCreateReviewIssueResult(created, params, "session-1")).toBe(true);
    expect(isCreateReviewIssueResult(existing, params, "session-1")).toBe(true);
    expect(stateCollect).toHaveBeenCalledTimes(1);
    expect(visualCollect).toHaveBeenCalledTimes(1);
    expect(bus.getIssues({ limit: 10 }).issues).toHaveLength(1);
    expect(
      bus
        .getRecentTimeline({ limit: 20 })
        .records.filter((record) => record.type === "issue_created"),
    ).toHaveLength(1);
    lifecycle.dispose();
  });

  it("forwards Screenshot opt-in through the shared planner and retrieves the artifact", async () => {
    const bus = createBus({
      stateCollect: (componentId) => stateSnapshot(componentId),
      visualCollect: (request) => visualResult(request),
    });
    const capture = vi.fn(async () => ({
      status: "captured" as const,
      artifact: { mimeType: "image/png" as const, width: 1, height: 1, base64: "YQ==" },
    }));
    const releaseScreenshot = bus.registerIssueScreenshotCapturePort({ capture });
    const sessions = createClientRuntimeReviewSessionLifecycle();
    const planner = createClientReviewCapturePlanner({
      bus,
      now: () => 10,
      isScreenshotReady: () => true,
    });
    const evaluate = vi.spyOn(planner, "evaluate");
    const connection = fakeConnection("session-1");
    const issueRpc = createClientIssueRpcLifecycle({
      bus,
      projectId: "checkout",
      planner,
      sessions,
    });
    const reviewRpc = createClientRuntimeReviewRpcLifecycle({
      bus,
      projectId: "checkout",
      planner,
      sessions,
    });
    issueRpc.activate();
    reviewRpc.activate();
    reviewRpc.bindConnection(connection);
    issueRpc.bindConnection(connection);
    const params: CreateReviewIssueParams = { ...createParams(), includeScreenshot: true };

    const planParams = { selection: params.selection, includeScreenshot: true };
    const preview = connection.handlers.get(RPC_METHODS.getReviewIssueCapturePlan)?.(planParams);
    expect(isGetReviewIssueCapturePlanResult(preview, planParams)).toBe(true);
    expect(preview).toMatchObject({
      plan: { lanes: { screenshot: { intent: "requested", readiness: "ready" } } },
    });
    expect(capture).not.toHaveBeenCalled();

    const created = await connection.handlers.get(RPC_METHODS.createReviewIssue)?.(params);
    expect(isCreateReviewIssueResult(created, params, "session-1")).toBe(true);
    expect(created).toMatchObject({
      status: "created",
      issue: {
        evidence: {
          screenshot: {
            status: "captured",
            references: [{ kind: "screenshot", id: expect.any(String) }],
          },
        },
      },
    });
    expect(JSON.stringify(created)).not.toContain("YQ==");
    expect(evaluate).toHaveBeenCalledWith(params.selection, { includeScreenshot: true });
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: "checkout",
        sessionId: "session-1",
        target: { type: "component", componentId: COMPONENT.id },
        signal: expect.any(AbortSignal),
      }),
    );
    if (!isCreateReviewIssueResult(created, params, "session-1")) {
      throw new Error("Expected guarded Screenshot Issue");
    }
    const screenshot = created.issue.evidence.screenshot;
    if (screenshot.status !== "captured" || screenshot.references[0] === undefined) {
      throw new Error("Expected one Screenshot reference");
    }
    const screenshotParams = {
      issueId: created.issue.id,
      referenceId: screenshot.references[0].id,
    };
    const artifact = connection.handlers.get(RPC_METHODS.getIssueScreenshot)?.(screenshotParams);
    expect(isGetIssueScreenshotResult(artifact, screenshotParams, "session-1")).toBe(true);
    expect(artifact).toMatchObject({
      status: "found",
      mimeType: "image/png",
      width: 1,
      height: 1,
      base64: "YQ==",
    });

    const replay = await connection.handlers.get(RPC_METHODS.createReviewIssue)?.(params);
    expect(replay).toMatchObject({ status: "existing", issue: { id: created.issue.id } });
    expect(capture).toHaveBeenCalledTimes(1);

    reviewRpc.dispose();
    issueRpc.dispose();
    releaseScreenshot();
    sessions.dispose();
  });

  it("keeps absent route and URL absent and rejects malformed Core scope", async () => {
    const bus = createBus();
    const connection = fakeConnection("session-1");
    const lifecycle = createClientIssueRpcLifecycle({ bus, projectId: "checkout" });
    lifecycle.activate();
    lifecycle.bindConnection(connection);
    const params = createParams();
    const handler = connection.handlers.get(RPC_METHODS.createReviewIssue);
    const created = await handler?.(params);
    expect(isCreateReviewIssueResult(created, params, "session-1")).toBe(true);
    if (!isCreateReviewIssueResult(created, params, "session-1")) {
      throw new Error("Expected a guarded created Issue");
    }
    expect(Object.hasOwn(created.issue.scope, "route")).toBe(false);
    expect(Object.hasOwn(created.issue.scope, "url")).toBe(false);

    const runtimeIssue = bus.getIssues({ limit: 1 }).issues[0];
    if (runtimeIssue === undefined) throw new Error("Expected retained Runtime Issue");
    vi.spyOn(bus, "createReviewIssue").mockResolvedValue({
      status: "existing",
      issue: { ...runtimeIssue, route: " /malformed " },
    });
    await expect(handler?.(params)).rejects.toThrow("Invalid result for create_review_issue");
    lifecycle.dispose();
  });

  it("fails changed, expired, and cross-session mutation reuse explicitly", async () => {
    const bus = createBus();
    const first = fakeConnection("session-1");
    const lifecycle = createClientIssueRpcLifecycle({ bus, projectId: "checkout" });
    lifecycle.activate();
    lifecycle.bindConnection(first);
    const params = createParams();
    await first.handlers.get(RPC_METHODS.createReviewIssue)?.(params);

    await expect(
      first.handlers.get(RPC_METHODS.createReviewIssue)?.({
        ...params,
        annotation: { ...params.annotation, content: "Changed payload" },
      }),
    ).rejects.toThrow("mutation-request-mismatch");
    expect(bus.getIssues({ limit: 10 }).issues).toHaveLength(1);

    lifecycle.unbindConnection();
    const sameSession = fakeConnection("session-1");
    lifecycle.bindConnection(sameSession);
    await expect(sameSession.handlers.get(RPC_METHODS.createReviewIssue)?.(params)).rejects.toThrow(
      "mutation-result-expired",
    );

    lifecycle.unbindConnection();
    const replacement = fakeConnection("session-2");
    lifecycle.bindConnection(replacement);
    await expect(replacement.handlers.get(RPC_METHODS.createReviewIssue)?.(params)).rejects.toThrow(
      "mutation-scope-mismatch",
    );
    expect(bus.getIssues({ limit: 10 }).issues).toHaveLength(0);
    lifecycle.dispose();
  });

  it("preserves bounded mutation conflicts across the Runtime WS wire boundary", async () => {
    const bus = createBus();
    const lifecycle = createClientIssueRpcLifecycle({ bus, projectId: "checkout" });
    lifecycle.activate();
    const params = createParams();
    const first = createRuntimeWsWireHarness(bus, "session-1");
    lifecycle.bindConnection(first.connection);
    await first.register();

    first.receive({
      id: "create",
      type: "request",
      method: RPC_METHODS.createReviewIssue,
      params,
      sessionId: "session-1",
    });
    first.receive({
      id: "request-conflict",
      type: "request",
      method: RPC_METHODS.createReviewIssue,
      params: {
        ...params,
        annotation: { ...params.annotation, content: "Changed mutation payload" },
      },
      sessionId: "session-1",
    });
    first.receive({
      id: "unexpected",
      type: "request",
      method: RPC_METHODS.createReviewIssue,
      params: {},
      sessionId: "session-1",
    });
    await first.waitForSent(4);

    expect(first.read<RpcResponse>(1)).toMatchObject({
      id: "create",
      ok: true,
      result: { status: "created" },
    });
    expect(first.read<RpcResponse>(2)).toEqual(
      rpcFailure(
        "request-conflict",
        "INTERNAL_ERROR",
        "Issue mutation conflict: mutation-request-mismatch",
      ),
    );
    expect(first.read<RpcResponse>(3)).toEqual(
      rpcFailure("unexpected", "INTERNAL_ERROR", "Runtime handler failed"),
    );

    lifecycle.unbindConnection();
    first.connection.dispose();
    const replacement = createRuntimeWsWireHarness(bus, "session-2");
    lifecycle.bindConnection(replacement.connection);
    await replacement.register();
    replacement.receive({
      id: "scope-conflict",
      type: "request",
      method: RPC_METHODS.createReviewIssue,
      params,
      sessionId: "session-2",
    });
    await replacement.waitForSent(2);
    expect(replacement.read<RpcResponse>(1)).toEqual(
      rpcFailure(
        "scope-conflict",
        "INTERNAL_ERROR",
        "Issue mutation conflict: mutation-scope-mismatch",
      ),
    );

    lifecycle.dispose();
    replacement.connection.dispose();
  });

  it("maps only representable lifecycle errors and rejects all other Core errors", async () => {
    const bus = createBus();
    const connection = fakeConnection("session-1");
    const lifecycle = createClientIssueRpcLifecycle({ bus, projectId: "checkout" });
    lifecycle.activate();
    lifecycle.bindConnection(connection);
    const params = createParams();
    const create = vi.spyOn(bus, "createReviewIssue");
    create.mockResolvedValueOnce({
      status: "error",
      error: { code: "session-unavailable", message: "Issue session is unavailable" },
    });
    const unavailable = await connection.handlers.get(RPC_METHODS.createReviewIssue)?.(params);
    expect(unavailable).toMatchObject({ status: "unavailable", code: "session-unavailable" });
    expect(isCreateReviewIssueResult(unavailable, params, "session-1")).toBe(true);

    for (const code of [
      "invalid-request",
      "project-unavailable",
      "project-mismatch",
      "mutation-capacity",
    ] as const) {
      create.mockResolvedValueOnce({
        status: "error",
        error: { code, message: `${code} detail` },
      });
      await expect(
        connection.handlers.get(RPC_METHODS.createReviewIssue)?.(params),
      ).rejects.toThrow(`Core Issue creation failed: ${code}: ${code} detail`);
    }
    lifecycle.dispose();
  });

  it("clears one terminal session and suppresses a late old-epoch result", async () => {
    const pendingState = deferred<ReturnType<typeof stateSnapshot>>();
    const bus = createBus({ stateCollect: () => pendingState.promise });
    const setSession = vi.spyOn(bus, "setSession");
    const connection = fakeConnection("session-1");
    const lifecycle = createClientIssueRpcLifecycle({ bus, projectId: "checkout" });
    lifecycle.activate();
    lifecycle.bindConnection(connection);
    const late = connection.handlers.get(RPC_METHODS.createReviewIssue)?.(createParams());

    connection.emitLifecycle({ state: "closed" });
    expect(connection.handlers.size).toBe(0);
    expect(lifecycle.unbindConnection()).toBeUndefined();
    pendingState.resolve(stateSnapshot(COMPONENT.id));

    await expect(late).rejects.toThrow("Issue request belongs to an inactive connection");
    expect(setSession.mock.calls.filter(([sessionId]) => sessionId === undefined)).toHaveLength(1);
    lifecycle.dispose();
  });

  it("rolls back partial handler registration and permits a clean replacement binding", () => {
    const bus = createBus();
    const setSession = vi.spyOn(bus, "setSession");
    const lifecycle = createClientIssueRpcLifecycle({ bus, projectId: "checkout" });
    lifecycle.activate();
    const failed = fakeConnection("session-1", 3);

    expect(() => lifecycle.bindConnection(failed)).toThrow("handler collision");
    expect(failed.handlers.size).toBe(0);
    expect(setSession.mock.calls.filter(([sessionId]) => sessionId === undefined)).toHaveLength(1);

    const replacement = fakeConnection("session-2");
    lifecycle.bindConnection(replacement);
    expect([...replacement.handlers.keys()].sort()).toEqual([RPC_METHODS.getInspectionAnnotation, RPC_METHODS.handleInspectionAnnotation, RPC_METHODS.replyInspectionAnnotation, RPC_METHODS.captureReviewPreview, RPC_METHODS.getIssueReferenceImage, RPC_METHODS.createReviewIssue, RPC_METHODS.createReviewIssueCapture, RPC_METHODS.getIssues, RPC_METHODS.getIssueTrace, RPC_METHODS.resolveIssue, RPC_METHODS.getRecentTimeline, RPC_METHODS.readNetworkEvidence].sort());
    expect(lifecycle.dispose()).toBeUndefined();
  });
});

function createBus(
  options: {
    route?: string;
    url?: string;
    stateCollect?: (componentId: string) => unknown;
    visualCollect?: (request: { componentId: string }) => unknown;
  } = {},
): ComponentDebugBus {
  const bus = new ComponentDebugBus({
    appName: "checkout",
    ...(options.route === undefined ? {} : { route: options.route }),
    ...(options.url === undefined ? {} : { url: options.url }),
    issues: { projectId: "checkout", clock: () => 10 },
  });
  bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [COMPONENT] });
  if (options.stateCollect !== undefined) {
    bus.registerStateCollector((componentId) => options.stateCollect?.(componentId) as never);
  }
  if (options.visualCollect !== undefined) {
    bus.registerVisualProvider({
      id: "visual",
      capabilities: ["context"],
      collect: (request) => options.visualCollect?.(request) as never,
    });
  }
  return bus;
}

function createParams(): CreateReviewIssueParams {
  return {
    clientMutationId: "mutation-1",
    selection: {
      selectionId: "selection-1",
      target: { type: "component", componentId: COMPONENT.id },
      selectedAt: 3,
    },
    annotation: { content: "Submit remains enabled", severity: "bug" },
  };
}

function appendInitialTimeline(bus: ComponentDebugBus): void {
  bus.appendTimelineRecord({
    id: "interaction-1",
    type: "interaction",
    componentId: COMPONENT.id,
    timestamp: 2,
    payload: { type: "click" },
  });
  bus.appendTimelineRecord({
    id: "network-1",
    type: "network",
    componentId: COMPONENT.id,
    timestamp: 1,
    payload: { url: "/checkout" },
  });
}

function stateSnapshot(componentId: string) {
  return {
    componentId,
    hooks: [{ index: 0, name: "submitting", kind: "useState" as const, value: false }],
    capturedAt: 5,
  };
}

function visualResult(request: { componentId: string }) {
  return {
    status: "found" as const,
    value: {
      kind: "context" as const,
      componentId: request.componentId,
      viewport: { width: 1280, height: 720, deviceScaleFactor: 2 },
      componentBox: {
        id: request.componentId,
        x: 0,
        y: 0,
        width: 100,
        height: 40,
        visible: true,
      },
      capturedAt: 6,
    },
  };
}

function fakeConnection(sessionId: string, failRegistrationAt?: number) {
  const handlers = new Map<string, (params: unknown) => unknown | Promise<unknown>>();
  const listeners = new Set<
    (observation: { state: "ready" | "closed" | "disposed"; sessionId?: string }) => void
  >();
  let registrations = 0;
  return {
    ready: Promise.resolve({ id: sessionId }),
    sessionId: sessionId as string | undefined,
    handlers,
    subscribeLifecycle: vi.fn(
      (
        listener: (observation: {
          state: "ready" | "closed" | "disposed";
          sessionId?: string;
        }) => void,
      ) => {
        listeners.add(listener);
        return vi.fn(() => listeners.delete(listener));
      },
    ),
    emitLifecycle(observation: { state: "ready" | "closed" | "disposed"; sessionId?: string }) {
      if (observation.state === "ready") this.sessionId = observation.sessionId ?? sessionId;
      else this.sessionId = undefined;
      for (const listener of listeners) listener(observation);
    },
    registerHandler: vi.fn(
      (method: string, handler: (params: unknown) => unknown | Promise<unknown>) => {
        registrations += 1;
        if (registrations === failRegistrationAt) throw new Error("handler collision");
        handlers.set(method, handler);
        return vi.fn(() => handlers.delete(method));
      },
    ),
    sendEvent: vi.fn(),
    dispose: vi.fn(),
  };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

function scopePage() {
  const window = Object.assign(new EventTarget(), {
    location: new URL("https://example.test/"),
    history: {
      pushState(_state: unknown, _title: string, url: string) {
        window.location = new URL(url, window.location);
      },
      replaceState(_state: unknown, _title: string, url: string) {
        window.location = new URL(url, window.location);
      },
    },
  });
  const document = { defaultView: window };
  vi.stubGlobal("document", document);
  vi.stubGlobal("location", window.location);
  return { document, window };
}

it('registers native Annotation read/handle/reply and freezes local writes when a capture is handed to retention', async () => {
  const bus = createBus();
  const connection = fakeConnection('session-1');
  const lifecycle = createClientIssueRpcLifecycle({bus, projectId: 'checkout'});
  try {
    lifecycle.activate(); lifecycle.bindConnection(connection);
    const created = await bus.createReviewIssue({clientMutationId: 'native-public', target: {type: 'page', anchor: '/'}, annotation: {content: 'Independent opinion', severity: 'bug'}});
    if (created.status !== 'created') throw new Error('Expected capture');
    const issueId = created.issue.id;
    expect(connection.handlers.has(RPC_METHODS.getInspectionAnnotation)).toBe(true);
    expect(await connection.handlers.get(RPC_METHODS.getInspectionAnnotation)!({issueId})).toMatchObject({result: {status: 'found', value: {revision: 0, annotation: {address: issueId}}}});
    const reply = {id: 'agent-reply', content: 'Agent explanation', expectedRevision: 0};
    expect(await connection.handlers.get(RPC_METHODS.replyInspectionAnnotation)!({issueId, request: reply})).toMatchObject({result: {status: 'created', value: {revision: 1, annotation: {metadata: {status: 'open'}}}}});
    expect(await connection.handlers.get(RPC_METHODS.handleInspectionAnnotation)!({issueId, request: {action: 'report', expectedRevision: 0}})).toMatchObject({result: {status: 'conflict'}});
    expect(await connection.handlers.get(RPC_METHODS.handleInspectionAnnotation)!({issueId, request: {action: 'report', expectedRevision: 1, note: 'Implemented'}})).toMatchObject({result: {status: 'updated', value: {revision: 2, annotation: {metadata: {status: 'addressed'}}}}});
    const capture = await connection.handlers.get(RPC_METHODS.createReviewIssueCapture)!(createParams()) as {result: {issue: {id: string}}; receipt: {annotation: unknown}};
    expect(capture.receipt.annotation).toMatchObject({schema: "inspection-annotation/1", annotation: {metadata: {schema: "feedback-annotation"}}});
    const capturedId = capture.result.issue.id;
    expect(bus.getIssue(capturedId)).toBeDefined();
    expect(bus.getAnnotation(capturedId)).toBeUndefined();
    expect(bus.resolveIssue(capturedId)).toMatchObject({status: 'error', error: {code: 'retained-authority'}});
    expect(bus.replyAnnotation(capturedId, {...reply, id: 'after-handoff'})).toMatchObject({status: 'conflict'});
    expect(await connection.handlers.get(RPC_METHODS.createReviewIssueCapture)!(createParams())).toMatchObject({result: {status: 'existing', issue: {id: capturedId}}});
  } finally {lifecycle.dispose(); bus.dispose();}
});

it('forwards explicit screenshot roles through RPC to the actual capture provider', async () => {
  const bus = createBus();
  const image = vi.fn(async () => ({status: 'captured' as const, artifact: {mimeType: 'image/png' as const, width: 1, height: 1, base64: 'AAAA'}}));
  bus.registerIssueScreenshotCapturePort({capture: image});
  const connection = fakeConnection('session-1');
  const lifecycle = createClientIssueRpcLifecycle({bus, projectId: 'checkout'});
  try {
    lifecycle.activate(); lifecycle.bindConnection(connection);
    const params = {selection: createParams().selection, includeScreenshot: true, screenshotRoles: ['component' as const]};
    const result = await connection.handlers.get(RPC_METHODS.captureReviewPreview)!(params) as CaptureReviewPreviewResult;
    expect(isCaptureReviewPreviewResult(result, params, {projectId: 'checkout', sessionId: 'session-1'})).toBe(true);
    expect(result).toMatchObject({status: 'captured', preview: {screenshots: [{role: 'component'}]}});
    expect(image).toHaveBeenCalledTimes(1);
  } finally {lifecycle.dispose(); bus.dispose();}
});
