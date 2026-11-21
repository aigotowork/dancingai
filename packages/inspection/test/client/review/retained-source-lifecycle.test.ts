import type { ReactProviderPortLease } from "@dancingai/inspection/react";
import { describe, expect, it, vi } from "vitest";
import { createClientRetainedSourceLifecycle } from "../../../src/client/review/retained-source-lifecycle.js";
import { createClientRuntimeReviewSessionLifecycle } from "../../../src/client/review/runtime-review-session-lifecycle.js";

const scope = { projectId: "checkout", sessionId: "session-1" };
const trigger = {
  componentId: "component_app",
  requestId: "audit-request",
  explicit: true,
} as const;

function createHarness(current: boolean | (() => boolean) = true, now = Date.now, mapped = true) {
  let retained: ReturnType<typeof retain> | undefined;
  const retain = vi.fn((request: { findings: readonly Record<string, unknown>[] }) => ({
    status: "completed" as const,
    run: {
      id: "run:1",
      scope,
      status: "completed" as const,
      startedAt: 1,
      finishedAt: 2,
      findingCount: request.findings.length,
      truncated: false,
      limitations: [],
    },
    findings: request.findings.map((finding) => ({ ...finding, runId: "run:1", scope })),
    truncated: false,
    limitations: [],
    expiresAt: 10,
  }));
  const bus = {
    beginSourceCapture: vi.fn(() => ({
      status: "ready" as const,
      capture: { scope, sessionEpoch: 1, registryGeneration: 1 },
    })),
    retainAuditRun: retain,
    retainVisualAnomalies: vi.fn(),
    getAuditRun: vi.fn(() => retained ?? { status: "not-found" as const }),
    promoteIssue: vi.fn(),
  };
  const sessions = createClientRuntimeReviewSessionLifecycle();
  sessions.replace(scope.sessionId);
  const audit = vi.fn(() => ({
    status: "found",
    findings: [
      {
        id: "rule-1",
        category: "seo",
        severity: "serious",
        message: "Missing title",
        locator: "#app",
      },
    ],
    limitations: [],
    truncated: false,
  }));
  const lifecycle = createClientRetainedSourceLifecycle({
    bus,
    identity: {
      isProviderContextCurrent: () => (typeof current === "function" ? current() : current),
      acquireProviderPorts: () =>
        ({
          association: {
            resolveComponentFromElement: () =>
              mapped
                ? {
                    capability: "component-association",
                    status: "ok",
                    value: { id: "component_app" },
                  }
                : {
                    capability: "component-association",
                    status: "unavailable",
                    reason: "association-not-found",
                  },
          },
        }) as unknown as ReactProviderPortLease,
    },
    sessions,
    projectId: scope.projectId,
    now,
    document: {
      querySelector: vi.fn(() => ({})),
      querySelectorAll: vi.fn(() => []),
      documentElement: {},
      body: { children: [], textContent: "content" },
      head: { children: [] },
      URL: "http://localhost/",
    } as unknown as Document,
    auditRunner: audit,
  });
  const originalRetain = retain.getMockImplementation();
  if (originalRetain === undefined) throw new Error("Missing retention fixture");
  retain.mockImplementation((request) => {
    retained = originalRetain(request);
    return retained;
  });
  return { lifecycle, bus, sessions, audit };
}

describe("Client retained source lifecycle", () => {
  it.each([undefined, "original-run"])("preserves promotion identity and omits an absent run (%s)", async runId => {
    const { lifecycle, bus } = createHarness();
    bus.promoteIssue.mockResolvedValue({status: "not-found"});
    await lifecycle.promotionProvider.promote({
      promotion: {
        requestId: "promotion-original", scope, origin: "manual", findingId: "original-finding", runId,
        taxonomy: {domain: "general", source: "manual"}, issueType: "manual_review", explicit: true, requestedAt: 2,
      },
      signal: new AbortController().signal,
    });
    expect(bus.promoteIssue).toHaveBeenCalledTimes(1);
    const [promotion] = bus.promoteIssue.mock.calls[0] ?? [];
    expect(promotion).toMatchObject({requestId: "promotion-original", scope, findingId: "original-finding", requestedAt: 2});
    expect(Object.hasOwn(promotion, "runId")).toBe(runId !== undefined);
    if (runId !== undefined) expect(promotion.runId).toBe(runId);
    lifecycle.dispose();
  });

  it("invokes the bounded runner only on request and prevents collection after disposal", async () => {
    const { lifecycle, bus, audit } = createHarness();
    expect(audit).not.toHaveBeenCalled();
    const result = await lifecycle.runComponentAudit(
      { ...trigger, maxFindings: 1 },
      scope,
      new AbortController().signal,
    );
    expect(result).toMatchObject({ status: "completed", run: { findingCount: 1 } });
    expect(audit).toHaveBeenCalledWith(expect.any(Object), { maxFindings: 1 });
    lifecycle.dispose();
    lifecycle.dispose();
    await expect(
      lifecycle.runComponentAudit(
        { componentId: "component_app", requestId: "after-disposal", explicit: true },
        scope,
        new AbortController().signal,
      ),
    ).resolves.toMatchObject({ status: "unavailable", reason: "disposed" });
    expect(audit).toHaveBeenCalledTimes(1);
    expect(bus.retainAuditRun).toHaveBeenCalledTimes(1);
  });

  it("rejects a raw runner failure before retaining a component audit", async () => {
    const { lifecycle, bus, audit } = createHarness();
    audit.mockImplementation(() => {
      throw new Error("runner failure");
    });
    await expect(
      lifecycle.runComponentAudit(trigger, scope, new AbortController().signal),
    ).resolves.toMatchObject({ status: "unavailable", reason: "collection-failed" });
    expect(bus.retainAuditRun).not.toHaveBeenCalled();
    lifecycle.dispose();
  });

  it.each(["before", "during"])(
    "rejects cancellation %s collection before retention",
    async (when) => {
      const { lifecycle, bus, audit } = createHarness();
      const controller = new AbortController();
      if (when === "before") controller.abort();
      else {
        const result = audit.getMockImplementation()?.();
        if (result === undefined) throw new Error("Missing audit fixture");
        audit.mockImplementation(() => {
          controller.abort();
          return result;
        });
      }
      await expect(
        lifecycle.runComponentAudit(trigger, scope, controller.signal),
      ).resolves.toMatchObject({
        status: "unavailable",
        reason: "stale-generation",
      });
      expect(audit).toHaveBeenCalledTimes(when === "before" ? 0 : 1);
      expect(bus.retainAuditRun).not.toHaveBeenCalled();
      lifecycle.dispose();
    },
  );

  it("runs one explicit component audit and coalesces/replays the trigger", async () => {
    const { lifecycle, bus } = createHarness();
    const params = {
      componentId: "component_app",
      requestId: "request-1",
      explicit: true as const,
    };
    const first = await lifecycle.runComponentAudit(params, scope, new AbortController().signal);
    const replay = await lifecycle.runComponentAudit(params, scope, new AbortController().signal);
    const conflict = await lifecycle.runComponentAudit(
      { ...params, maxFindings: 2 },
      scope,
      new AbortController().signal,
    );
    expect(first).toMatchObject({ status: "completed" });
    expect(replay.status).toBe("existing");
    expect(conflict.status).toBe("conflict");
    expect(bus.beginSourceCapture).toHaveBeenCalledTimes(1);
    expect(bus.retainAuditRun).toHaveBeenCalledTimes(1);
    lifecycle.dispose();
  });

  it("uses the lifecycle clock for retained finding timestamps", async () => {
    const { lifecycle, bus } = createHarness(true, () => 42);
    const result = await lifecycle.runComponentAudit(trigger, scope, new AbortController().signal);
    expect(result.status).toBe("completed");
    expect(bus.retainAuditRun).toHaveBeenCalledWith(
      expect.objectContaining({
        findings: [expect.objectContaining({ observedAt: 42 })],
      }),
    );
    lifecycle.dispose();
  });

  it("fails closed when a component audit has no proven component mapping", async () => {
    const { lifecycle, bus } = createHarness(true, Date.now, false);
    const result = await lifecycle.runComponentAudit(
      { componentId: "component_app", requestId: "request-unmapped", explicit: true },
      scope,
      new AbortController().signal,
    );
    expect(result).toMatchObject({ status: "unavailable", reason: "projection-unavailable" });
    expect(bus.retainAuditRun).not.toHaveBeenCalled();
    lifecycle.dispose();
  });

  it("rejects a stale Core generation before retention", async () => {
    const { lifecycle, bus } = createHarness(false);
    const result = await lifecycle.runComponentAudit(trigger, scope, new AbortController().signal);
    expect(result).toMatchObject({ status: "unavailable", reason: "stale-generation" });
    expect(bus.retainAuditRun).not.toHaveBeenCalled();
    lifecycle.dispose();
  });

  it("never repeats a scan invalidated by a generation change during collection", async () => {
    let current = true;
    const { lifecycle, bus, audit } = createHarness(() => current);
    const result = audit.getMockImplementation()?.();
    audit.mockImplementation(() => {
      current = false;
      return result as NonNullable<typeof result>;
    });
    const signal = new AbortController().signal;
    const stale = await lifecycle.runComponentAudit(trigger, scope, signal);
    expect(stale).toMatchObject({ status: "unavailable", reason: "stale-generation" });
    current = true;
    expect(await lifecycle.runComponentAudit(trigger, scope, signal)).toEqual(stale);
    expect(audit).toHaveBeenCalledTimes(1);
    expect(bus.retainAuditRun).not.toHaveBeenCalled();
    lifecycle.dispose();
  });

  it("keeps a stale attempt terminal after freshness returns, without rescanning", async () => {
    let current = false;
    const { lifecycle, bus, audit } = createHarness(() => current);
    const result = await lifecycle.runComponentAudit(
      { componentId: "component_app", requestId: "request-stale", explicit: true },
      scope,
      new AbortController().signal,
    );
    current = true;
    expect(result).toMatchObject({ status: "unavailable", reason: "stale-generation" });
    expect(
      await lifecycle.runComponentAudit(
        { componentId: "component_app", requestId: "request-stale", explicit: true },
        scope,
        new AbortController().signal,
      ),
    ).toEqual(result);
    expect(bus.beginSourceCapture).toHaveBeenCalledTimes(1);
    expect(audit).not.toHaveBeenCalled();
    expect(bus.retainAuditRun).not.toHaveBeenCalled();
    lifecycle.dispose();
  });

  it.each(["failed", "unknown"])("maps a retained %s run to collection-failed", (status) => {
    const { lifecycle, bus } = createHarness();
    bus.getAuditRun.mockReturnValue({
      status: "ok",
      run: {
        id: "run:failed",
        scope,
        status,
        startedAt: 1,
        finishedAt: 2,
        findingCount: 0,
        truncated: false,
        limitations: [],
      },
      findings: [],
      truncated: false,
      limitations: [],
    });
    expect(
      lifecycle.auditProvider.getAuditRun({
        runId: "run:failed",
        limit: 50,
        scope,
        signal: new AbortController().signal,
      }),
    ).toEqual({ status: "unavailable", reason: "collection-failed" });
    lifecycle.dispose();
  });

  it("preserves Core run/finding identity through lookup and explicit promotion", async () => {
    const { lifecycle, bus } = createHarness();
    const params = {
      componentId: "component_app",
      requestId: "request-promote",
      explicit: true as const,
    };
    const completed = await lifecycle.runComponentAudit(
      params,
      scope,
      new AbortController().signal,
    );
    if (completed.status !== "completed") throw new Error("Expected completed audit");
    const run = completed.run;
    const retainedFinding = {
      id: "rule-1",
      runId: run.id,
      scope,
      category: "seo",
      ruleId: "rule-1",
      severity: "serious" as const,
      title: "Missing title",
      description: "Missing title",
      status: "open" as const,
      target: { type: "component" as const, componentId: "component_app" },
      observedAt: 1,
    };
    bus.getAuditRun.mockReturnValue({
      status: "found",
      run,
      findings: [retainedFinding],
      truncated: false,
      limitations: [],
    });
    const lookup = lifecycle.auditProvider.getAuditRun({
      runId: run.id,
      limit: 50,
      scope,
      signal: new AbortController().signal,
    });
    expect(lookup).toMatchObject({ status: "ok", run: { id: run.id } });

    const issue = { id: "issue:1" } as never;
    bus.promoteIssue.mockResolvedValue({ status: "created", issue });
    const promotion = await lifecycle.promotionProvider.promote({
      promotion: {
        requestId: "promotion-request",
        scope,
        origin: "audit",
        runId: run.id,
        findingId: retainedFinding.id,
        taxonomy: { domain: "general", source: "audit" },
        issueType: "audit_finding",
        explicit: true,
        requestedAt: 2,
      },
      signal: new AbortController().signal,
    });
    expect(promotion).toEqual({ status: "created", issue });
    expect(bus.promoteIssue).toHaveBeenCalledWith(
      expect.objectContaining({
        runId: run.id,
        findingId: retainedFinding.id,
        scope,
      }),
    );
    lifecycle.dispose();
  });

  it("maps Core expiry to an explicit missing result for lookup and promotion retries", async () => {
    const { lifecycle, bus } = createHarness();
    bus.getAuditRun.mockReturnValue({ status: "expired", reason: "ttl" });
    expect(
      lifecycle.auditProvider.getAuditRun({
        runId: "run:expired",
        limit: 50,
        scope,
        signal: new AbortController().signal,
      }),
    ).toEqual({ status: "not-found" });
    bus.promoteIssue.mockResolvedValue({ status: "expired", reason: "ttl" });
    await expect(
      lifecycle.promotionProvider.promote({
        promotion: {
          requestId: "promotion-expired",
          scope,
          origin: "audit",
          runId: "run:expired",
          findingId: "finding:expired",
          taxonomy: { domain: "general", source: "audit" },
          issueType: "audit_finding",
          explicit: true,
          requestedAt: 2,
        },
        signal: new AbortController().signal,
      }),
    ).resolves.toEqual({ status: "not-found" });
    lifecycle.dispose();
  });
});
