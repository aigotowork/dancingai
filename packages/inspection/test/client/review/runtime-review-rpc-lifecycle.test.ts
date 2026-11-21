import {
  type GetStyleAttributionResult,
  isGetIssueScreenshotResult,
  isGetReviewIssueCapturePlanResult,
  RPC_METHODS,
} from "@dancingai/inspection-contracts/protocol";
import { ComponentDebugBus } from "@dancingai/inspection/core";
import { describe, expect, it, vi } from "vitest";
import { createClientIssueRpcLifecycle } from "../../../src/client/issues/issue-rpc-lifecycle.js";
import { createClientReviewCapturePlanner } from "../../../src/client/review/review-capture-planner.js";
import { createClientRuntimeReviewRpcLifecycle } from "../../../src/client/review/runtime-review-rpc-lifecycle.js";
import { createClientRuntimeReviewSessionLifecycle } from "../../../src/client/review/runtime-review-session-lifecycle.js";

const COMPONENT = {
  id: "component_checkout",
  useSiteId: `dus_${"a".repeat(32)}`,
  displayName: "Checkout",
  childrenIds: [],
  flags: {},
  lastSeenAt: 1,
};

const SELECTION = {
  selectionId: "selection-1",
  target: { type: "component" as const, componentId: COMPONENT.id },
  selectedAt: 100,
};

describe("Client Runtime Review RPC lifecycle", () => {
  it("uses one guarded planner for preview and Issue creation", async () => {
    const bus = createBus();
    const sessions = createClientRuntimeReviewSessionLifecycle();
    const planner = createClientReviewCapturePlanner({ bus, now: () => 120 });
    const evaluate = vi.spyOn(planner, "evaluate");
    const toCoreEvidence = vi.spyOn(planner, "toCoreEvidence");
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

    const planParams = { selection: SELECTION };
    const preview = connection.handlers.get(RPC_METHODS.getReviewIssueCapturePlan)?.(planParams);
    expect(isGetReviewIssueCapturePlanResult(preview, planParams)).toBe(true);
    expect(preview).toMatchObject({
      status: "available",
      plan: {
        evaluatedAt: 120,
        target: { selectionKind: "component", componentId: COMPONENT.id },
        lanes: {
          screenshot: { intent: "not-requested", readiness: "unknown" },
          anomaly: { intent: "requested", readiness: "unavailable" },
        },
        history: { lookbackMs: 120_000, scope: "selected-component" },
      },
    });

    const created = await connection.handlers.get(RPC_METHODS.createReviewIssue)?.({
      clientMutationId: "issue-create-1",
      selection: SELECTION,
      annotation: { content: "Checkout is clipped", severity: "bug" },
    });
    expect(created).toMatchObject({ status: "created" });
    expect(evaluate).toHaveBeenNthCalledWith(1, SELECTION, { includeScreenshot: false });
    expect(evaluate).toHaveBeenNthCalledWith(2, SELECTION, { includeScreenshot: false });
    expect(toCoreEvidence).toHaveBeenCalledTimes(1);
    expect(toCoreEvidence).toHaveBeenCalledWith(
      expect.objectContaining({ policyRevision: "review-issue-capture/v1" }),
    );

    reviewRpc.dispose();
    issueRpc.dispose();
    sessions.dispose();
  });

  it("guards plan and Screenshot projection and rejects a replaced style session", async () => {
    const bus = createBus();
    bus.setSession("session-1");
    const screenshotPortRelease = bus.registerIssueScreenshotCapturePort({
      capture: vi.fn(async () => ({ status: "unavailable", code: "provider-not-registered" })),
    });
    const sessions = createClientRuntimeReviewSessionLifecycle();
    const planner = createClientReviewCapturePlanner({ bus, now: () => 120 });
    const stylePending = deferred<GetStyleAttributionResult>();
    const styleAttribution = {
      capture: vi.fn(() => stylePending.promise),
      dispose: vi.fn(),
    };
    const capabilities = new Set<string>();
    const reviewBus = {
      getIssueScreenshot: vi.fn(() => ({
        status: "found" as const,
        artifact: {
          id: "screenshot-1",
          kind: "screenshot" as const,
          mimeType: "image/png" as const,
          width: 1,
          height: 1,
          base64: "YQ==",
          capturedAt: 10,
        },
      })),
      registerRuntimeCapability(capability: string) {
        capabilities.add(capability);
        return () => capabilities.delete(capability);
      },
    };
    const connection = fakeConnection("session-1");
    const rpc = createClientRuntimeReviewRpcLifecycle({
      bus: reviewBus,
      projectId: "checkout",
      planner,
      sessions,
      styleAttribution,
    });
    rpc.activate();
    rpc.activateStyleAttribution();
    rpc.bindConnection(connection);

    const planParams = { selection: SELECTION };
    expect(connection.handlers.get(RPC_METHODS.getReviewIssueCapturePlan)?.(planParams)).toEqual({
      status: "unavailable",
      reason: "runtime-not-ready",
    });
    sessions.replace("session-1");
    expect(
      isGetReviewIssueCapturePlanResult(
        connection.handlers.get(RPC_METHODS.getReviewIssueCapturePlan)?.(planParams),
        planParams,
      ),
    ).toBe(true);

    const screenshotParams = { issueId: "issue-1", referenceId: "screenshot-1" };
    const screenshot = connection.handlers.get(RPC_METHODS.getIssueScreenshot)?.(screenshotParams);
    expect(isGetIssueScreenshotResult(screenshot, screenshotParams, "session-1")).toBe(true);
    expect(screenshot).toMatchObject({
      status: "found",
      projectId: "checkout",
      sessionId: "session-1",
      base64: "YQ==",
    });
    expect(() =>
      connection.handlers.get(RPC_METHODS.getIssueScreenshot)?.({ issueId: "issue-1" }),
    ).toThrow("Invalid Issue Screenshot params");

    const lateStyle = connection.handlers.get(RPC_METHODS.getStyleAttribution)?.({
      componentId: COMPONENT.id,
      properties: ["color"],
    });
    sessions.replace("session-2");
    stylePending.resolve({
      status: "unavailable",
      componentId: COMPONENT.id,
      reason: "evidence-stale",
    });
    await expect(lateStyle).rejects.toThrow("session was replaced");
    expect(capabilities).toEqual(new Set(["review-issue-capture-plan", "style-attribution"]));

    rpc.dispose();
    expect(connection.handlers.size).toBe(0);
    expect(capabilities.size).toBe(0);
    screenshotPortRelease();
    bus.disposeIssueLifecycle();
    sessions.dispose();
  });

  it("rolls back partially registered handlers and capability leases", () => {
    const bus = createBus();
    const sessions = createClientRuntimeReviewSessionLifecycle();
    const capabilities = new Set<string>();
    const rpc = createClientRuntimeReviewRpcLifecycle({
      bus: {
        getIssueScreenshot: vi.fn(() => ({
          status: "not-found",
          issueId: "issue-1",
          referenceId: "screenshot-1",
        })),
        registerRuntimeCapability(capability: string) {
          capabilities.add(capability);
          return () => capabilities.delete(capability);
        },
      },
      projectId: "checkout",
      planner: createClientReviewCapturePlanner({ bus }),
      sessions,
      styleAttribution: {
        capture: vi.fn(async () => ({
          status: "unavailable" as const,
          componentId: COMPONENT.id,
          reason: "component-unavailable" as const,
        })),
        dispose: vi.fn(),
      },
    });
    rpc.activate();
    rpc.activateStyleAttribution();
    const connection = fakeConnection("session-1", 3);

    expect(() => rpc.bindConnection(connection)).toThrow("registration failed");
    expect(connection.handlers.size).toBe(0);
    expect(capabilities).toEqual(new Set(["review-issue-capture-plan", "style-attribution"]));
    expect(rpc.dispose()).toBeUndefined();
    expect(capabilities.size).toBe(0);
    sessions.dispose();
  });
});

function createBus(): ComponentDebugBus {
  const bus = new ComponentDebugBus({ appName: "checkout", issues: { projectId: "checkout" } });
  bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [COMPONENT] });
  return bus;
}

function fakeConnection(sessionId: string, failRegistrationAt?: number) {
  const handlers = new Map<string, (params: unknown) => unknown>();
  const lifecycleListeners = new Set<
    (observation: { state: string; sessionId?: string }) => void
  >();
  let registrations = 0;
  return {
    ready: Promise.resolve({ id: sessionId }),
    sessionId,
    handlers,
    registerHandler: vi.fn((method: string, handler: (params: unknown) => unknown) => {
      registrations += 1;
      if (registrations === failRegistrationAt) throw new Error("registration failed");
      handlers.set(method, handler);
      return vi.fn(() => {
        if (handlers.get(method) === handler) handlers.delete(method);
      });
    }),
    subscribeLifecycle: vi.fn(
      (listener: (observation: { state: string; sessionId?: string }) => void) => {
        lifecycleListeners.add(listener);
        return vi.fn(() => lifecycleListeners.delete(listener));
      },
    ),
    sendEvent: vi.fn(),
    dispose: vi.fn(),
  } as never;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}
