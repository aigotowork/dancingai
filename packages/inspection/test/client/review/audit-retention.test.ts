// @vitest-environment jsdom

import { type AuditRunner, normalizeAuditResult, runAudit } from "@dancingai/inspection/audit";
import { isGetAuditRunResult, isRunComponentAuditResult, RPC_METHODS } from "@dancingai/inspection-contracts/protocol";
import { ComponentDebugBus } from "@dancingai/inspection/core";
import type { ReactProviderPortLease } from "@dancingai/inspection/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mapAuditFindings } from "../../../src/client/review/audit-retained-projection.js";
import {
  createClientRetainedSourceLifecycle,
  MAX_COMPONENT_AUDIT_REQUESTS,
} from "../../../src/client/review/retained-source-lifecycle.js";
import { createClientCanonicalReviewRpcLifecycle } from "../../../src/client/review/review-rpc-lifecycle.js";
import { createClientRuntimeReviewSessionLifecycle } from "../../../src/client/review/runtime-review-session-lifecycle.js";

const scope = { projectId: "audit-test", sessionId: "session-audit" };
const trigger = {
  componentId: "component_app",
  requestId: "audit-request",
  explicit: true,
} as const;
const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
});

function fixture(auditRunner?: AuditRunner, associate = true, now = () => 100) {
  const document = new DOMParser().parseFromString(
    '<html><head></head><body><main id="app"><button></button></main></body></html>',
    "text/html",
  );
  const bus = new ComponentDebugBus({
    appName: "audit-test",
    ...scope,
    issues: { clock: now },
  });
  bus.replaceComponentIndex({
    generation: 1,
    capturedAt: 1,
    records: [
      {
        id: "component_app",
        useSiteId: "dus_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        displayName: "App",
        source: { file: "App.tsx", line: 1 },
        childrenIds: [],
        flags: {},
        lastSeenAt: 1,
      },
    ],
  });
  const sessions = createClientRuntimeReviewSessionLifecycle();
  sessions.replace(scope.sessionId);
  const resolve = vi.fn(() =>
    associate
      ? { status: "ok", value: { id: "component_app" } }
      : { status: "unavailable", reason: "association-not-found" },
  );
  const identity = {
    isProviderContextCurrent: () => true,
    acquireProviderPorts: () =>
      ({
        association: { resolveComponentFromElement: resolve },
      }) as unknown as ReactProviderPortLease,
  };
  const lifecycle = createClientRetainedSourceLifecycle({
    bus,
    sessions,
    projectId: scope.projectId,
    document,
    now,
    identity,
    ...(auditRunner === undefined ? {} : { auditRunner }),
  });
  const handlers = new Map<string, (input: unknown) => unknown>();
  const rpc = createClientCanonicalReviewRpcLifecycle({
    bus,
    sessions,
    projectId: scope.projectId,
    auditProvider: lifecycle.auditProvider,
    auditTrigger: lifecycle,
  });
  rpc.activate();
  rpc.bindConnection({
    sessionId: scope.sessionId,
    ready: Promise.resolve({ id: scope.sessionId }),
    registerHandler: (method: string, handler: (input: unknown) => unknown) => {
      handlers.set(method, handler);
      return () => handlers.delete(method);
    },
    subscribeLifecycle: () => () => {},
    sendEvent: vi.fn(),
    dispose: vi.fn(),
  } as never);
  cleanups.push(
    () => bus.dispose(),
    () => sessions.dispose(),
    () => lifecycle.dispose(),
    () => rpc.dispose(),
  );
  async function lookup(runId: string) {
    const params = { runId, limit: 50 };
    const wire = await handlers.get(RPC_METHODS.getAuditRun)?.(params);
    if (!isGetAuditRunResult(wire, params, scope) || !("findings" in wire))
      throw new Error("Expected valid retained wire findings");
    return wire;
  }
  return { bus, document, lifecycle, identity, resolve, lookup, sessions, handlers };
}

describe("Client audit facts through Core retention and Review RPC", () => {
  it("counts pending and failed operations against the same finite admission budget", async () => {
    const runner = vi.fn(() => {
      throw new Error("collection unavailable");
    });
    const { lifecycle } = fixture(runner);
    const signal = new AbortController().signal;
    const pending = Array.from({ length: MAX_COMPONENT_AUDIT_REQUESTS }, (_, index) =>
      lifecycle.runComponentAudit({ ...trigger, requestId: `failure-${index}` }, scope, signal),
    );
    expect(runner).not.toHaveBeenCalled();
    expect(await lifecycle.runComponentAudit(trigger, scope, signal)).toMatchObject({
      reason: "capacity",
    });
    const failures = await Promise.all(pending);
    expect(
      failures.every(
        (result) => result.status === "unavailable" && result.reason === "collection-failed",
      ),
    ).toBe(true);
    const first = { ...trigger, requestId: "failure-0" };
    Object.assign(failures[0], { reason: "caller-mutated" });
    expect(await lifecycle.runComponentAudit(first, scope, signal)).toMatchObject({
      reason: "collection-failed",
    });
    expect(await lifecycle.runComponentAudit(trigger, scope, signal)).toMatchObject({
      reason: "capacity",
    });
    expect(runner).toHaveBeenCalledTimes(MAX_COMPONENT_AUDIT_REQUESTS);
  });

  it("bounds admitted IDs including failures and refuses new requests at capacity without forgetting originals", async () => {
    const runner = vi.fn(runAudit);
    const { lifecycle, bus } = fixture(runner);
    const signal = new AbortController().signal;
    const retain = vi.spyOn(bus, "retainAuditRun");
    for (let index = 0; index < MAX_COMPONENT_AUDIT_REQUESTS; index++) {
      const result = await lifecycle.runComponentAudit(
        { ...trigger, requestId: `request-${index}` },
        scope,
        signal,
      );
      expect(result.status).toBe("completed");
    }
    const overflow = { ...trigger, requestId: "overflow" };
    const refused = await lifecycle.runComponentAudit(overflow, scope, signal);
    expect(refused).toMatchObject({ status: "unavailable", reason: "capacity" });
    expect(isRunComponentAuditResult(refused, overflow, scope)).toBe(true);
    // Even after Core evicts both the source and its own bounded expiry tombstone,
    // Client remembers admission and never treats the old request ID as a new scan.
    const old = await lifecycle.runComponentAudit(
      { ...trigger, requestId: "request-0" },
      scope,
      signal,
    );
    expect(old).toMatchObject({ status: "not-found" });
    expect(runner).toHaveBeenCalledTimes(MAX_COMPONENT_AUDIT_REQUESTS);
    expect(retain).toHaveBeenCalledTimes(MAX_COMPONENT_AUDIT_REQUESTS);
  });

  it("resolves retries from Core, including eviction and TTL, without cached success or a replacement scan", async () => {
    let time = 100;
    const runner = vi.fn(runAudit);
    const { lifecycle, bus } = fixture(runner, true, () => time);
    const signal = new AbortController().signal;
    const first = await lifecycle.runComponentAudit(trigger, scope, signal);
    if (first.status !== "completed") throw new Error("Expected completed audit");
    first.run.limitations.push("caller-mutated");
    const replay = await lifecycle.runComponentAudit(trigger, scope, signal);
    expect(replay).toMatchObject({ status: "existing", run: { id: first.run.id } });
    expect(JSON.stringify(replay)).not.toContain("caller-mutated");
    for (let i = 0; i < 16; i++)
      await lifecycle.runComponentAudit({ ...trigger, requestId: `evict-${i}` }, scope, signal);
    const expired = await lifecycle.runComponentAudit(trigger, scope, signal);
    expect(expired).toMatchObject({ status: "expired", reason: "evicted" });
    expect(isRunComponentAuditResult(expired, trigger, scope)).toBe(true);
    const recent = { ...trigger, requestId: "evict-15" };
    time += 300_000;
    const ttl = await lifecycle.runComponentAudit(recent, scope, signal);
    expect(ttl).toMatchObject({ status: "expired", reason: "ttl" });
    expect(isRunComponentAuditResult(ttl, recent, scope)).toBe(true);
    expect(bus.getAuditRun({ scope, runId: first.run.id })).toMatchObject({ status: "expired" });
    expect(runner).toHaveBeenCalledTimes(17);
  });

  it("reserves before collection, coalesces concurrent callers, and retains original unknown outcomes", async () => {
    const runner = vi.fn(runAudit);
    const { lifecycle, bus } = fixture(runner);
    const signal = new AbortController().signal;
    const [first, second] = await Promise.all([
      lifecycle.runComponentAudit(trigger, scope, signal),
      lifecycle.runComponentAudit(trigger, scope, signal),
    ]);
    expect(first.status).toBe("completed");
    expect(second).toMatchObject({ status: "existing" });
    expect(runner).toHaveBeenCalledTimes(1);
    const retain = bus.retainAuditRun.bind(bus);
    const write = vi.spyOn(bus, "retainAuditRun").mockImplementation((request) => {
      retain(request);
      throw new Error("lost retention reply");
    });
    const unknown = { ...trigger, requestId: "unknown" };
    await expect(lifecycle.runComponentAudit(unknown, scope, signal)).rejects.toThrow(
      "lost retention reply",
    );
    await expect(lifecycle.runComponentAudit(unknown, scope, signal)).rejects.toThrow(
      "Original audit outcome is unknown",
    );
    expect(write).toHaveBeenCalledTimes(1);
    expect(runner).toHaveBeenCalledTimes(2);
  });

  it("keeps failed collection terminal and prevents queued work after disposal or session replacement", async () => {
    const runner = vi.fn(() => {
      throw new Error("producer failure");
    });
    const { lifecycle, sessions, bus } = fixture(runner);
    const signal = new AbortController().signal;
    const failure = await lifecycle.runComponentAudit(trigger, scope, signal);
    expect(failure).toMatchObject({ status: "unavailable", reason: "collection-failed" });
    expect(await lifecycle.runComponentAudit(trigger, scope, signal)).toEqual(failure);
    expect(runner).toHaveBeenCalledTimes(1);
    sessions.replace("replacement");
    bus.setSession("replacement");
    expect(await lifecycle.runComponentAudit(trigger, scope, signal)).toMatchObject({
      reason: "session-unavailable",
    });
    const pending = lifecycle.runComponentAudit(
      { ...trigger, requestId: "queued" },
      { ...scope, sessionId: "replacement" },
      signal,
    );
    lifecycle.dispose();
    expect(await pending).toMatchObject({ status: "unavailable", reason: "disposed" });
    expect(await lifecycle.runComponentAudit(trigger, scope, signal)).toMatchObject({
      reason: "disposed",
    });
    expect(runner).toHaveBeenCalledTimes(1);
  });

  it("retains a valid empty run when real Audit Core finds no page findings", async () => {
    const { document, lifecycle, lookup } = fixture();
    document.documentElement.lang = "en";
    document.head.innerHTML = `
      <title>Refund resolution workspace</title>
      <meta name="description" content="Review refund requests and confirm their resolution with clear customer context.">
      <link rel="canonical" href="https://example.test/refunds">
      <link rel="icon" href="/favicon.ico">
      <meta property="og:title" content="Refunds">
      <meta property="og:description" content="Refund resolution workspace">
      <meta property="og:image" content="/refunds.png">
    `;
    document.body.innerHTML =
      '<main id="app"><h1>Refunds</h1><button>Confirm refund</button></main>';
    expect(runAudit(document)).toMatchObject({ status: "empty", findings: [] });
    const collected = await lifecycle.runComponentAudit(
      trigger,
      scope,
      new AbortController().signal,
    );
    if (collected.status !== "completed") throw new Error("Expected valid empty audit");
    expect(collected.run.findingCount).toBe(0);
    expect(await lookup(collected.run.id)).toMatchObject({ status: "empty", findings: [] });
  });

  it("distinguishes page-only findings from a missing audit provider or a passed component", async () => {
    const { document, lifecycle, bus } = fixture();
    document.body.innerHTML =
      '<main id="app"><h1>Refunds</h1><button>Confirm refund</button></main>';
    const audit = runAudit(document);
    expect(audit.findings.length).toBeGreaterThan(0);
    expect(audit.findings.every((finding) => finding.locator?.scope === "page")).toBe(true);
    const retain = vi.spyOn(bus, "retainAuditRun");
    await expect(
      lifecycle.runComponentAudit(trigger, scope, new AbortController().signal),
    ).resolves.toMatchObject({ status: "unavailable", reason: "projection-unavailable" });
    expect(retain).not.toHaveBeenCalled();
  });

  it("projects real Audit Core facts and retains proven component findings through guarded lookup", async () => {
    const { document, lifecycle, identity, lookup } = fixture();
    const expected = runAudit(document, { maxFindings: 64 });
    const projected = mapAuditFindings(normalizeAuditResult(expected), identity, document, 100);
    expect(expected.findings.some((finding) => finding.locator?.scope === "page")).toBe(true);
    expect(expected.findings.some((finding) => finding.locator?.scope === "element")).toBe(true);
    for (const original of expected.findings) {
      const finding = projected.find((finding) => finding.id === original.id);
      expect(finding).toMatchObject({
        ruleId: original.id,
        severity: original.severity,
        metadata: {
          help: original.help,
          locator: original.locator,
          measurements: [{ name: "weight", value: original.weight }],
        },
      });
      expect(finding?.metadata).not.toHaveProperty("confidence");
      if (original.locator?.scope === "page") {
        expect(finding?.target).toEqual({ type: "page", anchor: original.locator.anchor });
        expect(finding).not.toHaveProperty("source");
      } else if (original.locator?.scope === "element") {
        expect(finding?.target).toEqual({ type: "component", componentId: "component_app" });
        expect(finding?.source).toEqual({ selector: original.locator.primarySelector });
      }
    }
    const collected = await lifecycle.runComponentAudit(
      { ...trigger, maxFindings: 64 },
      scope,
      new AbortController().signal,
    );
    if (collected.status !== "completed") throw new Error("Expected retained component audit");
    const result = await lookup(collected.run.id);
    const componentFindings = projected.filter((finding) => finding.target?.type === "component");
    expect(result.findings).toHaveLength(componentFindings.length);
    expect(result.findings).toMatchObject(
      componentFindings.map((finding) => ({ ...finding, runId: collected.run.id, scope })),
    );
    // Wire callers cannot mutate the Core-owned snapshot through metadata arrays.
    const first = result.findings.find((finding) => finding.metadata !== undefined);
    if (first?.metadata !== undefined) first.metadata.help = "mutated";
    expect((await lookup(collected.run.id)).findings).not.toEqual(result.findings);
  });

  it.each(["critical", "minor"])(
    "keeps confidence absent for %s facts and preserves trigger/source identity",
    async (severity) => {
      const runner = vi.fn(() => ({
        status: "found",
        findings: [
          {
            id: "rule:element",
            category: "structure",
            severity,
            message: "Label needed",
            help: "Add a label",
            locator: {
              scope: "element",
              selectors: ["#app", "main"],
              primarySelector: "#app",
              tagName: "main",
            },
          },
        ],
        limitations: [],
        truncated: false,
      }));
      const { lifecycle, lookup } = fixture(runner);
      const params = {
        componentId: "component_app",
        requestId: "audit-request",
        explicit: true as const,
      };
      const first = await lifecycle.runComponentAudit(params, scope, new AbortController().signal);
      const replay = await lifecycle.runComponentAudit(params, scope, new AbortController().signal);
      expect(first.status).toBe("completed");
      if (first.status !== "completed" || replay.status !== "existing")
        throw new Error("Expected retained replay");
      expect(replay.run.id).toBe(first.run.id);
      expect(runner).toHaveBeenCalledTimes(1);
      const wire = await lookup(first.run.id);
      expect(wire.findings[0]).toMatchObject({
        id: "rule:element",
        ruleId: "rule:element",
        runId: first.run.id,
        scope,
        severity,
        target: { type: "component", componentId: "component_app" },
        source: { selector: "#app" },
        metadata: { help: "Add a label" },
      });
      expect(wire.findings[0]?.metadata).not.toHaveProperty("confidence");
      expect(
        (
          await lifecycle.runComponentAudit(
            { ...params, maxFindings: 1 },
            scope,
            new AbortController().signal,
          )
        ).status,
      ).toBe("conflict");
    },
  );

  it("never resolves page anchors as selectors and leaves unproven element hints unresolved", async () => {
    const raw = {
      status: "found",
      findings: [
        {
          id: "page",
          category: "seo",
          severity: "minor",
          message: "Page issue",
          locator: { scope: "page", anchor: "#app" },
        },
        {
          id: "element",
          category: "structure",
          severity: "minor",
          message: "Element issue",
          locator: "#app",
        },
      ],
      limitations: [],
      truncated: false,
    };
    const { lifecycle, identity, document, bus, resolve } = fixture(() => raw, false);
    const projected = mapAuditFindings(normalizeAuditResult(raw), identity, document, 100);
    expect(projected.map((finding) => finding.target)).toEqual([
      { type: "page", anchor: "#app" },
      { type: "selector", selector: "#app" },
    ]);
    expect(resolve).toHaveBeenCalledTimes(1);
    const retained = vi.spyOn(bus, "retainAuditRun");
    await expect(
      lifecycle.runComponentAudit(trigger, scope, new AbortController().signal),
    ).resolves.toMatchObject({ status: "unavailable", reason: "projection-unavailable" });
    expect(retained).not.toHaveBeenCalled();
  });

  it.each(["duplicate", "oversize", "malformed"])(
    "rejects %s external audit facts before retaining findings",
    async (kind) => {
      const finding = {
        id: "rule",
        category: "seo",
        severity: "minor",
        message: "Issue",
        help: "Fix",
        locator: { scope: "page", anchor: "document" },
      };
      const findings =
        kind === "duplicate"
          ? [finding, finding]
          : [
              {
                ...finding,
                ...(kind === "oversize"
                  ? { help: "x".repeat(1_025) }
                  : { locator: { scope: "page", anchor: 42 } }),
              },
            ];
      const { lifecycle, bus } = fixture(() => ({
        status: "found",
        findings,
        limitations: [],
        truncated: false,
      }));
      const retained = vi.spyOn(bus, "retainAuditRun");
      await expect(
        lifecycle.runComponentAudit(trigger, scope, new AbortController().signal),
      ).resolves.toMatchObject({ status: "unavailable", reason: "collection-failed" });
      expect(retained).not.toHaveBeenCalled();
    },
  );
});
