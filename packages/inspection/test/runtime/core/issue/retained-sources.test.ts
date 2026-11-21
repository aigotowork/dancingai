import {
  type AuditFinding,
  type IssuePromotionRequest,
  isAnomalyEvidence,
  isAuditFinding,
  isAuditRun,
  isReviewContextProjection,
} from "@dancingai/inspection-contracts/values";
import { describe, expect, it, vi } from "vitest";
import {
  ComponentDebugBus,
  type RetainAuditRunRequest,
  type RetainedSourceOptions,
  type RetainVisualAnomaliesRequest,
} from "../../../../src/runtime/core/index.js";

const scope = { projectId: "project-a", sessionId: "session-a" };
const component = {
  id: "page",
  useSiteId: "dus_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  displayName: "Page",
  source: { file: "src/Page.tsx", line: 10 },
  childrenIds: [],
  flags: {},
  lastSeenAt: 1,
};

function fixture(sources: RetainedSourceOptions = {}, issueLimit = 10) {
  let now = 100;
  const bus = new ComponentDebugBus({
    appName: "retained-sources",
    ...scope,
    issues: { sources, issueLimit, clock: () => now },
  });
  bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [component] });
  return {
    bus,
    setTime: (time: number) => {
      now = time;
    },
  };
}

function capture(bus: ComponentDebugBus) {
  const result = bus.beginSourceCapture(scope);
  if (result.status !== "ready") throw new Error("Expected ready source capture");
  return result.capture;
}

function finding(id = "contrast-1"): Omit<AuditFinding, "runId" | "scope"> {
  return {
    id,
    category: "accessibility",
    ruleId: "contrast",
    severity: "serious",
    title: "Contrast",
    description: "Text contrast is below the requested threshold",
    status: "unreviewed",
    target: { type: "component", componentId: "page" },
    source: { file: "src/Page.tsx", line: 10 },
    metadata: { measurement: { ratio: 2 } },
    observedAt: 100,
  };
}

function auditDraft(bus: ComponentDebugBus): RetainAuditRunRequest {
  return {
    capture: capture(bus),
    run: { status: "completed", startedAt: 99, finishedAt: 100, truncated: false, limitations: [] },
    findings: [finding()],
  };
}

function audit(bus: ComponentDebugBus, overrides: Partial<RetainAuditRunRequest> = {}) {
  const result = bus.retainAuditRun({ ...auditDraft(bus), ...overrides });
  if (!("run" in result)) throw new Error(`Expected retained audit, received ${result.status}`);
  return result;
}

function promotion(
  runId: string,
  overrides: Partial<IssuePromotionRequest> = {},
): IssuePromotionRequest {
  return {
    requestId: "promote-1",
    scope,
    origin: "audit",
    runId,
    findingId: "contrast-1",
    taxonomy: {
      domain: "accessibility",
      source: "audit_promotion",
      category: "contrast",
      tags: ["text"],
    },
    issueType: "manual_review",
    explicit: true,
    requestedAt: 101,
    ...overrides,
  };
}

function anomalyDraft(bus: ComponentDebugBus): RetainVisualAnomaliesRequest {
  return {
    capture: capture(bus),
    anomalies: [
      {
        type: "overflow",
        severity: "warning",
        confidence: "high",
        message: "Content overflows",
        target: { type: "component", componentId: "page" },
        measurements: [{ name: "overflow", value: 12, unit: "px" }],
        limitations: [],
        observedAt: 100,
      },
    ],
    truncated: false,
    limitations: [],
  };
}

describe("Core retained source boundary", () => {
  it("retains canonical Shared snapshots and copies producer/query values without collecting", () => {
    const { bus } = fixture();
    const collect = vi.fn();
    bus.registerStateCollector({ collect });
    const draft = auditDraft(bus);
    const result = bus.retainAuditRun(draft);
    if (!("run" in result)) throw new Error("Expected retained run");
    expect(result.status).toBe("found");
    expect(isAuditRun(result.run)).toBe(true);
    expect(result.findings.every(isAuditFinding)).toBe(true);
    expect(result.findings[0]).toMatchObject({ runId: result.run.id, scope });
    (draft.findings[0]?.metadata?.measurement as { ratio: number }).ratio = 99;
    (result.findings[0]?.metadata?.measurement as { ratio: number }).ratio = 88;
    result.run.limitations.push("caller mutation");
    const read = bus.getAuditRun({ scope, runId: result.run.id });
    expect(read).toMatchObject({
      run: { limitations: [] },
      findings: [{ metadata: { measurement: { ratio: 2 } } }],
    });
    expect(collect).not.toHaveBeenCalled();
    expect(bus.getIssues().issues).toEqual([]);
    expect(bus.getRecentTimeline().records).toEqual([]);
  });

  it("distinguishes empty, producer truncation and bounded query truncation", () => {
    const { bus } = fixture();
    expect(audit(bus, { findings: [] }).status).toBe("empty");
    const full = audit(bus, { findings: [finding("one"), finding("two")] });
    expect(bus.getAuditRun({ scope, runId: full.run.id, limit: 1 })).toMatchObject({
      status: "truncated",
      run: { findingCount: 2, truncated: false },
      findings: [{ id: "one" }],
      truncated: true,
      limitations: ["finding-limit:1"],
    });
    expect(bus.getAuditRun({ scope, runId: full.run.id, limit: 0 })).toEqual({
      status: "unavailable",
      reason: "invalid-request",
    });
    const partial = audit(bus, {
      run: { ...auditDraft(bus).run, truncated: true, limitations: ["collector-bound"] },
    });
    expect(partial).toMatchObject({ status: "truncated", limitations: ["collector-bound"] });
  });

  it("rejects malformed, hostile, duplicate, over-bound and injected promotion inputs atomically", () => {
    const { bus } = fixture();
    const draft = auditDraft(bus);
    const badInputs = [
      { ...draft, findings: [finding(), finding()] },
      { ...draft, findings: Array.from({ length: 101 }, (_, i) => finding(String(i))) },
      { ...draft, findings: [{ ...finding(), status: "promoted", promotedIssueId: "fake" }] },
      { ...draft, findings: [{ ...finding(), metadata: { token: "secret" } }] },
      { ...draft, run: { ...draft.run, truncated: true } },
      { ...draft, findings: [{ ...finding(), id: " padded " }] },
    ];
    for (const value of badInputs)
      expect(bus.retainAuditRun(value as RetainAuditRunRequest)).toEqual({
        status: "unavailable",
        reason: "invalid-request",
      });
    const getter = vi.fn(() => draft.capture);
    const hostile = Object.defineProperty({ ...draft }, "capture", {
      enumerable: true,
      get: getter,
    });
    expect(bus.retainAuditRun(hostile)).toEqual({
      status: "unavailable",
      reason: "invalid-request",
    });
    expect(getter).not.toHaveBeenCalled();
    expect(audit(bus).status).toBe("found");
  });

  it("bounds FIFO/TTL retention and distinguishes missing sources without accepting a wrong scope", () => {
    const { bus, setTime } = fixture({ auditRunLimit: 1, ttlMs: 10 });
    const first = audit(bus);
    const second = audit(bus);
    expect(bus.getAuditRun({ scope, runId: first.run.id })).toEqual({
      status: "expired",
      reason: "evicted",
    });
    expect(
      bus.getAuditRun({ scope: { ...scope, sessionId: "other" }, runId: second.run.id }),
    ).toEqual({ status: "unavailable", reason: "scope-mismatch" });
    expect(bus.getAuditRun({ scope, runId: "never-seen" })).toEqual({ status: "not-found" });
    setTime(110);
    expect(bus.getAuditRun({ scope, runId: second.run.id })).toEqual({
      status: "expired",
      reason: "ttl",
    });
  });

  it("rejects oversized entries without evicting valid payloads and enforces a shared byte budget", () => {
    const { bus } = fixture({ byteLimit: 2_000 });
    const first = audit(bus);
    const oversized = bus.retainAuditRun({
      ...auditDraft(bus),
      findings: [{ ...finding(), description: "x".repeat(4_000) }],
    });
    expect(oversized).toEqual({ status: "unavailable", reason: "capacity" });
    expect(bus.getAuditRun({ scope, runId: first.run.id }).status).toBe("found");
    const second = audit(bus);
    expect(bus.getAuditRun({ scope, runId: second.run.id }).status).toBe("found");
    expect(bus.getAuditRun({ scope, runId: first.run.id })).toEqual({
      status: "expired",
      reason: "evicted",
    });
  });

  it("retains distinct copied anomaly identities and expires them with the same scope lifecycle", () => {
    const { bus, setTime } = fixture({ ttlMs: 10 });
    const draft = anomalyDraft(bus);
    const first = bus.retainVisualAnomalies(draft);
    const second = bus.retainVisualAnomalies(draft);
    if (!("anomalies" in first) || !("anomalies" in second))
      throw new Error("Expected retained anomalies");
    const a = first.anomalies[0];
    const b = second.anomalies[0];
    if (a === undefined || b === undefined) throw new Error("Expected anomaly");
    expect(a.id).not.toBe(b.id);
    expect(isAnomalyEvidence(a)).toBe(true);
    const measurement = a.measurements[0];
    if (measurement === undefined) throw new Error("Expected measurement");
    measurement.value = 99;
    expect(bus.getRetainedAnomaly(scope, a.id)).toMatchObject({
      status: "found",
      anomaly: { measurements: [{ value: 12 }] },
    });
    expect(bus.getRetainedAnomaly({ ...scope, projectId: "other" }, a.id)).toEqual({
      status: "unavailable",
      reason: "scope-mismatch",
    });
    setTime(110);
    expect(bus.getRetainedAnomaly(scope, a.id)).toEqual({ status: "expired", reason: "ttl" });
  });

  it("invalidates capture stamps on generation/session replacement including A-to-B-to-A", () => {
    const { bus } = fixture();
    const before = auditDraft(bus);
    bus.replaceComponentIndex({ generation: 2, capturedAt: 2, records: [component] });
    expect(bus.retainAuditRun(before)).toEqual({
      status: "unavailable",
      reason: "capture-invalidated",
    });
    const old = audit(bus);
    const oldDraft = auditDraft(bus);
    bus.setSession("session-b");
    bus.setSession("session-a");
    expect(bus.retainAuditRun(oldDraft)).toEqual({
      status: "unavailable",
      reason: "capture-invalidated",
    });
    expect(bus.getAuditRun({ scope, runId: old.run.id })).toEqual({
      status: "expired",
      reason: "session-replaced",
    });
    expect(audit(bus).status).toBe("found");
  });
});

describe("Retained source to canonical Issue", () => {
  it("coalesces concurrent retries into one real Issue/event and preserves source provenance through resolution", async () => {
    const { bus, setTime } = fixture({ ttlMs: 10 });
    const collect = vi.fn();
    bus.registerStateCollector({ collect });
    const run = audit(bus).run;
    const request = promotion(run.id);
    const [created, replay] = await Promise.all([
      bus.promoteIssue(request),
      bus.promoteIssue(request),
    ]);
    if (created.status !== "created" || replay.status !== "existing")
      throw new Error("Expected one created and one existing Issue");
    expect(replay.issue.id).toBe(created.issue.id);
    expect(created.issue.mutation).toEqual({ ...scope, clientMutationId: request.requestId });
    expect(created.issue.promotion).toMatchObject({
      origin: "audit",
      finding: { runId: run.id, id: request.findingId },
    });
    expect(bus.getRecentTimeline({ type: "issue_created" }).records).toMatchObject([
      { payload: { issueId: created.issue.id } },
    ]);
    expect(bus.getIssues().issues).toHaveLength(1);
    expect(collect).not.toHaveBeenCalled();
    request.taxonomy.tags?.push("caller mutation");
    if (created.issue.promotion?.origin === "audit")
      created.issue.promotion.finding.description = "caller mutation";
    const resolved = bus.resolveIssue(created.issue.id, { expectedVersion: 0 });
    expect(resolved).toMatchObject({
      status: "resolved",
      issue: { version: 1, promotion: { finding: { description: finding().description } } },
    });
    const context = bus.getReviewContext(created.issue.id);
    if (!("context" in context)) throw new Error("Expected context");
    expect(isReviewContextProjection(context.context)).toBe(true);
    expect(context.context.taxonomy).toEqual(promotion(run.id).taxonomy);
    expect(context.context.sections.some((section) => section.key === "promotion")).toBe(true);
    setTime(110);
    expect(bus.getAuditRun({ scope, runId: run.id }).status).toBe("expired");
    expect(await bus.promoteIssue(promotion(run.id, { requestedAt: 200 }))).toMatchObject({
      status: "existing",
      issue: { id: created.issue.id, version: 1 },
    });
    expect(bus.getRecentTimeline({ type: "issue_created" }).records).toHaveLength(1);
  });

  it("conflicts on changed source/type/taxonomy and shares the manual Issue mutation namespace", async () => {
    const { bus } = fixture();
    const run = audit(bus, { findings: [finding(), finding("other")] }).run;
    expect((await bus.promoteIssue(promotion(run.id))).status).toBe("created");
    for (const changed of [
      { findingId: "other" },
      { issueType: "visual_anomaly" as const },
      { taxonomy: { domain: "layout" as const, source: "audit_promotion" as const } },
      { runId: "missing" },
    ])
      expect(await bus.promoteIssue(promotion(run.id, changed))).toMatchObject({
        status: "conflict",
        reason: "mutation-request-mismatch",
      });
    expect(await bus.createIssue({ clientMutationId: "promote-1" })).toMatchObject({
      status: "conflict",
      reason: "mutation-request-mismatch",
    });
    expect(bus.getIssues().issues).toHaveLength(1);
  });

  it("creates no Issue for unknown, expired, failed, unmapped, invalid or wrong-scope sources", async () => {
    const { bus, setTime } = fixture({ ttlMs: 10 });
    const good = audit(bus);
    const unmapped = audit(bus, {
      findings: [{ ...finding(), target: { type: "selector", selector: "#unknown" } }],
    });
    const failed = audit(bus, { run: { ...auditDraft(bus).run, status: "failed" } });
    expect(await bus.promoteIssue(promotion("missing"))).toEqual({ status: "not-found" });
    expect(await bus.promoteIssue(promotion(good.run.id, { findingId: "missing" }))).toEqual({
      status: "not-found",
    });
    expect(await bus.promoteIssue(promotion(unmapped.run.id))).toEqual({
      status: "unavailable",
      reason: "component-unavailable",
    });
    expect(await bus.promoteIssue(promotion(failed.run.id))).toEqual({
      status: "unavailable",
      reason: "source-not-promotable",
    });
    expect(
      await bus.promoteIssue(promotion(good.run.id, { scope: { ...scope, projectId: "other" } })),
    ).toEqual({ status: "unavailable", reason: "scope-mismatch" });
    expect(
      await bus.promoteIssue({
        ...promotion(good.run.id),
        explicit: false,
      } as unknown as IssuePromotionRequest),
    ).toEqual({ status: "unavailable", reason: "invalid-request" });
    setTime(110);
    expect(await bus.promoteIssue(promotion(good.run.id))).toEqual({
      status: "expired",
      reason: "ttl",
    });
    expect(bus.getIssues().issues).toEqual([]);
    expect(bus.getRecentTimeline().records).toEqual([]);
  });

  it("promotes a retained anomaly through the same Issue commit path", async () => {
    const { bus } = fixture();
    const retained = bus.retainVisualAnomalies(anomalyDraft(bus));
    if (!("anomalies" in retained) || retained.anomalies[0] === undefined)
      throw new Error("Expected anomaly");
    const request: IssuePromotionRequest = {
      requestId: "anomaly-promotion",
      scope,
      origin: "visual-anomaly",
      findingId: retained.anomalies[0].id,
      taxonomy: { domain: "visual", source: "visual-anomaly" },
      issueType: "visual_anomaly",
      explicit: true,
      requestedAt: 101,
    };
    const result = await bus.promoteIssue(request);
    expect(result).toMatchObject({
      status: "created",
      issue: {
        type: "visual_anomaly",
        promotion: { origin: "visual-anomaly", anomaly: { id: request.findingId } },
      },
    });
    expect((await bus.promoteIssue(request)).status).toBe("existing");
    expect(bus.getRecentTimeline({ type: "issue_created" }).records).toHaveLength(1);
  });

  it("rejects source expiry and index changes before commit and releases the failed mutation claim", async () => {
    const { bus, setTime } = fixture({ ttlMs: 10 });
    const run = audit(bus).run;
    const pending = bus.promoteIssue(promotion(run.id));
    setTime(110);
    expect(await pending).toMatchObject({
      status: "error",
      error: { code: "collection-invalidated" },
    });
    expect(bus.getIssues().issues).toEqual([]);
    expect(bus.getRecentTimeline().records).toEqual([]);
    const retryRun = audit(bus).run;
    const second = bus.promoteIssue(promotion(retryRun.id));
    bus.replaceComponentIndex({ generation: 2, capturedAt: 2, records: [component] });
    expect(await second).toMatchObject({
      status: "error",
      error: { code: "collection-invalidated" },
    });
    expect((await bus.promoteIssue(promotion(retryRun.id))).status).toBe("created");
    expect(bus.getRecentTimeline().records).toHaveLength(1);
  });

  it("preserves pending capacity and recently evicted mutation identity in the existing Issue store", async () => {
    const { bus } = fixture({}, 1);
    const run = audit(bus).run;
    const first = bus.promoteIssue(promotion(run.id));
    const secondRequest = promotion(run.id, { requestId: "second" });
    expect(await bus.promoteIssue(secondRequest)).toMatchObject({
      status: "error",
      error: { code: "mutation-capacity" },
    });
    const created = await first;
    if (created.status !== "created") throw new Error("Expected Issue");
    expect((await bus.promoteIssue(secondRequest)).status).toBe("created");
    expect(bus.getIssueTrace(created.issue.id).status).toBe("not-found");
    expect(await bus.promoteIssue(promotion(run.id))).toMatchObject({
      status: "conflict",
      reason: "mutation-result-expired",
    });
    expect(bus.getAuditRun({ scope, runId: run.id }).status).toBe("found");
    expect(bus.getRecentTimeline({ type: "issue_created" }).records).toHaveLength(2);
  });

  it("invalidates pending promotion and retained authority on session change or terminal disposal", async () => {
    for (const dispose of [false, true]) {
      const { bus } = fixture();
      const run = audit(bus).run;
      const draft = auditDraft(bus);
      const pending = bus.promoteIssue(promotion(run.id));
      if (dispose) bus.disposeIssueLifecycle();
      else bus.setSession("session-b");
      expect(await pending).toMatchObject({
        status: "error",
        error: { code: dispose ? "disposed" : "collection-invalidated" },
      });
      expect(bus.getIssues().issues).toEqual([]);
      expect(bus.getRecentTimeline().records).toEqual([]);
      expect(bus.retainAuditRun(draft).status).toBe("unavailable");
      expect((await bus.promoteIssue(promotion(run.id))).status).toBe("unavailable");
    }
    const bus = new ComponentDebugBus({ appName: "without-session" });
    expect(bus.beginSourceCapture(scope)).toEqual({
      status: "unavailable",
      reason: "session-unavailable",
    });
  });
});
