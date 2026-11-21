import type { DetectVisualAnomaliesResult } from "@dancingai/inspection-contracts/protocol";
import {
  isPromoteIssueCaptureResult,
  type PromoteIssueParams,
  RPC_METHODS,
} from "@dancingai/inspection-contracts/protocol";
import { ComponentDebugBus } from "@dancingai/inspection/core";
import { describe, expect, it, vi } from "vitest";
import type { ClientIssuePromotionProvider } from "../../../src/client/review/providers.js";
import { createClientCanonicalReviewRpcLifecycle } from "../../../src/client/review/review-rpc-lifecycle.js";
import { createClientRuntimeReviewSessionLifecycle } from "../../../src/client/review/runtime-review-session-lifecycle.js";

describe("Client canonical Review RPC lifecycle", () => {
  it("opts legacy providers out before mutation and maps Core promotion receipts through replay", async () => {
    const scope = { projectId: "checkout", sessionId: "session-1" };
    const bus = new ComponentDebugBus({
      appName: "checkout",
      ...scope,
      timeline: { limit: 1 },
      issues: { clock: () => 10 },
    });
    bus.replaceComponentIndex({
      generation: 1,
      capturedAt: 1,
      records: [
        {
          id: "component_checkout",
          useSiteId: `dus_${"a".repeat(32)}`,
          displayName: "Checkout",
          childrenIds: [],
          flags: {},
          lastSeenAt: 1,
        },
      ],
    });
    const capture = bus.beginSourceCapture(scope);
    if (capture.status !== "ready") throw new Error("Expected source capture");
    const source = bus.retainVisualAnomalies({
      capture: capture.capture,
      anomalies: [
        {
          type: "overflow",
          severity: "warning",
          confidence: "high",
          message: "Overflow",
          target: { type: "component", componentId: "component_checkout" },
          measurements: [],
          limitations: [],
          observedAt: 2,
        },
      ],
      truncated: false,
      limitations: [],
    });
    if (!("anomalies" in source) || source.anomalies[0] === undefined)
      throw new Error("Expected source");
    const params: PromoteIssueParams = {
      requestId: "promotion:receipt",
      origin: "visual-anomaly",
      findingId: source.anomalies[0].id,
      taxonomy: { domain: "visual", source: "visual-anomaly" },
      issueType: "visual_anomaly",
      explicit: true,
      requestedAt: 3,
    };
    const promote = vi.fn<ClientIssuePromotionProvider["promote"]>(async ({ promotion }) => {
      const result = await bus.promoteIssue(promotion);
      return result.status === "created" || result.status === "existing"
        ? result
        : { status: "not-found" };
    });
    const sessions = createClientRuntimeReviewSessionLifecycle();
    sessions.replace(scope.sessionId);
    const legacy = createClientCanonicalReviewRpcLifecycle({
      bus,
      projectId: scope.projectId,
      sessions,
      promotionProvider: { promote },
    });
    const legacyConnection = fakeConnection(scope.sessionId);
    legacy.activate();
    legacy.bindConnection(legacyConnection);
    expect(legacyConnection.handlers.has(RPC_METHODS.promoteIssueCapture)).toBe(false);
    expect(promote).not.toHaveBeenCalled();
    legacy.dispose();
    const rpc = createClientCanonicalReviewRpcLifecycle({
      bus,
      projectId: scope.projectId,
      sessions,
      promotionProvider: { promote, promoteWithReceipt: promote },
    });
    const connection = fakeConnection(scope.sessionId);
    rpc.activate();
    rpc.bindConnection(connection);
    const first = await connection.handlers.get(RPC_METHODS.promoteIssueCapture)?.(params);
    expect(isPromoteIssueCaptureResult(first, params, scope)).toBe(true);
    if (!isPromoteIssueCaptureResult(first, params, scope) || !("receipt" in first))
      throw new Error("Expected receipt");
    bus.appendTimelineRecord({
      id: "evict-lifecycle",
      type: "interaction",
      timestamp: 11,
      payload: {},
    });
    const replay = await connection.handlers.get(RPC_METHODS.promoteIssueCapture)?.(params);
    expect(replay).toEqual({
      result: { ...first.result, status: "existing" },
      receipt: first.receipt,
    });
    expect(first.receipt.events).toEqual([]);
    expect(first.receipt.lifecycle.correlationId).toBe(first.result.issue.id);
    rpc.dispose();
    sessions.dispose();
    bus.dispose();
  });

  it("maps Core context and withdraws all capabilities when the session ends", async () => {
    const capabilities = new Set<string>();
    const bus = {
      getReviewContext: vi.fn(() => ({
        status: "not-found" as const,
        issueId: "issue-1",
        projectId: "checkout",
        sessionId: "session-1",
      })),
      registerRuntimeCapability(name: string) {
        capabilities.add(name);
        return () => capabilities.delete(name);
      },
    };
    const sessions = createClientRuntimeReviewSessionLifecycle();
    const connection = fakeConnection("session-1");
    const rpc = createClientCanonicalReviewRpcLifecycle({
      bus,
      projectId: "checkout",
      sessions,
    });

    rpc.activate();
    rpc.bindConnection(connection);
    expect(connection.handlers.size).toBe(4);
    expect(capabilities).toEqual(
      new Set([
        RPC_METHODS.getReviewContext,
        RPC_METHODS.getAuditRun,
        RPC_METHODS.detectReviewAnomalies,
        RPC_METHODS.promoteIssue,
      ]),
    );
    const result = await connection.handlers.get(RPC_METHODS.getReviewContext)?.({
      issueId: "issue-1",
    });
    expect(result).toEqual({
      status: "not-found",
      issueId: "issue-1",
      projectId: "checkout",
      sessionId: "session-1",
    });
    sessions.replace(undefined);
    expect(capabilities).toEqual(new Set());
    rpc.dispose();
    expect(connection.handlers.size).toBe(0);
    sessions.dispose();
  });

  it("maps a component anomaly through the visual producer and fences a replaced session", async () => {
    const capabilities = new Set<string>();
    const bus = {
      getReviewContext: vi.fn(),
      registerRuntimeCapability(name: string) {
        capabilities.add(name);
        return () => capabilities.delete(name);
      },
    };
    const sessions = createClientRuntimeReviewSessionLifecycle();
    sessions.replace("session-1");
    const pending = deferred<DetectVisualAnomaliesResult>();
    const rpc = createClientCanonicalReviewRpcLifecycle({
      bus,
      projectId: "checkout",
      sessions,
      anomalyReady: true,
      runtimeEvidence: {
        detectVisualAnomalies: vi.fn(() => pending.promise),
      },
    });
    const connection = fakeConnection("session-1");
    rpc.activate();
    rpc.bindConnection(connection);
    expect(capabilities).toEqual(
      new Set([
        RPC_METHODS.getReviewContext,
        RPC_METHODS.getAuditRun,
        RPC_METHODS.detectReviewAnomalies,
        RPC_METHODS.promoteIssue,
      ]),
    );
    const request = { componentId: "component_checkout", limit: 4 };
    const late = connection.handlers.get(RPC_METHODS.detectReviewAnomalies)?.(request);
    sessions.replace("session-2");
    pending.resolve({
      status: "empty",
      projectId: "checkout",
      sessionId: "session-1",
      snapshotId: "visual-snapshot-1",
      anomalies: [],
      capturedAt: 1,
      truncated: false,
      limitations: [],
    });
    await expect(late).rejects.toThrow("session was replaced");
    expect(capabilities).toEqual(
      new Set([
        RPC_METHODS.getReviewContext,
        RPC_METHODS.getAuditRun,
        RPC_METHODS.detectReviewAnomalies,
        RPC_METHODS.promoteIssue,
      ]),
    );
    rpc.dispose();
    sessions.dispose();
  });

  it("keeps audit and promotion unavailable until explicit producer ports are supplied", async () => {
    const capabilities = new Set<string>();
    const bus = {
      getReviewContext: vi.fn(),
      registerRuntimeCapability(name: string) {
        capabilities.add(name);
        return () => capabilities.delete(name);
      },
    };
    const sessions = createClientRuntimeReviewSessionLifecycle();
    sessions.replace("session-1");
    const rpc = createClientCanonicalReviewRpcLifecycle({
      bus,
      projectId: "checkout",
      sessions,
      auditProvider: undefined,
      promotionProvider: undefined,
    });
    const connection = fakeConnection("session-1");
    rpc.activate();
    rpc.bindConnection(connection);
    expect(capabilities).toEqual(
      new Set([
        RPC_METHODS.getReviewContext,
        RPC_METHODS.getAuditRun,
        RPC_METHODS.detectReviewAnomalies,
        RPC_METHODS.promoteIssue,
      ]),
    );
    await expect(
      connection.handlers.get(RPC_METHODS.getAuditRun)?.({ runId: "run-1" }),
    ).resolves.toMatchObject({ status: "unavailable", reason: "provider-unavailable" });
    await expect(
      connection.handlers.get(RPC_METHODS.promoteIssue)?.({
        requestId: "request-1",
        origin: "audit",
        findingId: "finding-1",
        runId: "run-1",
        taxonomy: { domain: "visual", source: "audit" },
        issueType: "visual_anomaly",
        explicit: true,
        requestedAt: 1,
      }),
    ).resolves.toMatchObject({ status: "unavailable", reason: "provider-unavailable" });
    rpc.dispose();
    sessions.dispose();
  });

  it("advertises the explicit component-audit trigger when supplied", () => {
    const capabilities = new Set<string>();
    const bus = {
      getReviewContext: vi.fn(),
      registerRuntimeCapability(name: string) {
        capabilities.add(name);
        return () => capabilities.delete(name);
      },
    };
    const sessions = createClientRuntimeReviewSessionLifecycle();
    sessions.replace("session-1");
    const rpc = createClientCanonicalReviewRpcLifecycle({
      bus,
      projectId: "checkout",
      sessions,
      auditTrigger: { runComponentAudit: vi.fn() },
    });
    const connection = fakeConnection("session-1");
    rpc.activate();
    rpc.bindConnection(connection);
    expect(capabilities).toContain(RPC_METHODS.runComponentAudit);
    rpc.dispose();
    sessions.dispose();
  });

  it("projects failed retained audits as Protocol unavailable collection-failed", async () => {
    const bus = {
      getReviewContext: vi.fn(),
      registerRuntimeCapability: vi.fn(() => () => undefined),
    };
    const sessions = createClientRuntimeReviewSessionLifecycle();
    sessions.replace("session-1");
    const rpc = createClientCanonicalReviewRpcLifecycle({
      bus,
      projectId: "checkout",
      sessions,
      auditProvider: {
        getAuditRun: vi.fn(() => ({
          status: "ok" as const,
          run: {
            id: "run:failed",
            status: "failed" as const,
            startedAt: 1,
            finishedAt: 2,
            findingCount: 0,
            truncated: false,
            limitations: [],
          },
          findings: [],
          limitations: [],
          truncated: false,
        })),
      },
    });
    const connection = fakeConnection("session-1");
    rpc.activate();
    rpc.bindConnection(connection);
    await expect(
      connection.handlers.get(RPC_METHODS.getAuditRun)?.({ runId: "run:failed" }),
    ).resolves.toEqual({
      status: "unavailable",
      projectId: "checkout",
      sessionId: "session-1",
      runId: "run:failed",
      limit: 50,
      reason: "collection-failed",
    });
    rpc.dispose();
    sessions.dispose();
  });

  it("withdraws only audit capability and fences an in-flight audit", async () => {
    const capabilities = new Set<string>();
    const pending = deferred<{ readonly status: "not-found" }>();
    const bus = {
      getReviewContext: vi.fn(() => ({
        status: "not-found" as const,
        issueId: "issue-1",
        projectId: "checkout",
        sessionId: "session-1",
      })),
      registerRuntimeCapability(name: string) {
        capabilities.add(name);
        return () => capabilities.delete(name);
      },
    };
    const sessions = createClientRuntimeReviewSessionLifecycle();
    sessions.replace("session-1");
    const rpc = createClientCanonicalReviewRpcLifecycle({
      bus,
      projectId: "checkout",
      sessions,
      auditProvider: { getAuditRun: vi.fn(() => pending.promise) },
    });
    const connection = fakeConnection("session-1");
    rpc.activate();
    rpc.bindConnection(connection);
    const lateAudit = connection.handlers.get(RPC_METHODS.getAuditRun)?.({ runId: "run-1" });

    rpc.setAuditEnabled(false);
    expect(capabilities).not.toContain(RPC_METHODS.getAuditRun);
    expect(capabilities).toContain(RPC_METHODS.getReviewContext);
    expect(
      connection.handlers.get(RPC_METHODS.getReviewContext)?.({ issueId: "issue-1" }),
    ).toMatchObject({ status: "not-found", issueId: "issue-1" });
    await expect(
      connection.handlers.get(RPC_METHODS.getAuditRun)?.({ runId: "run-2" }),
    ).resolves.toMatchObject({ status: "unavailable", reason: "provider-unavailable" });

    pending.resolve({ status: "not-found" });
    await expect(lateAudit).resolves.toMatchObject({
      status: "unavailable",
      reason: "provider-unavailable",
    });
    rpc.setAuditEnabled(true);
    expect(capabilities).toContain(RPC_METHODS.getAuditRun);
    rpc.dispose();
    sessions.dispose();
  });
});

function fakeConnection(sessionId: string) {
  const handlers = new Map<string, (params: unknown) => unknown>();
  const listeners = new Set<(observation: { state: string }) => void>();
  return {
    ready: Promise.resolve({ id: sessionId }),
    sessionId,
    handlers,
    registerHandler: vi.fn((method: string, handler: (params: unknown) => unknown) => {
      handlers.set(method, handler);
      return () => handlers.delete(method);
    }),
    subscribeLifecycle: vi.fn((listener: (observation: { state: string }) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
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
