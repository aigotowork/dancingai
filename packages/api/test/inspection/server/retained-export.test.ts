/** @aiPurpose Verify offline export identity, retention-sensitive confirmation and binding-owned read lifetime. */
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { IssueRecord, TimelineEvent } from "@dancingai/inspection-contracts/protocol";
import { expect, it, vi } from "vitest";
import { createLocalInspectionBinding, FileStorage, VolatileStorage } from "../../../src/inspection/server/index.js";

const scope = { projectId: "project-a", sessionId: "expired-session" };
const selection = { retainedSessionId: scope.sessionId, issueId: "issue-a", expectedRevision: 1 };
const readerOptions = { authorityId: "local-archive", projectId: scope.projectId };

function evidence(): { issue: IssueRecord; event: TimelineEvent } {
  const absent = { status: "not-requested" as const };
  const event: TimelineEvent = {
    ...scope,
    id: "event-a",
    type: "interaction",
    occurredAt: 10,
    summary: "Selected page",
    evidence: [],
  };
  const issue: IssueRecord = {
    id: "issue-a",
    revision: 1,
    scope,
    type: "manual_review",
    target: { type: "region", rect: { x: 0, y: 0, width: 10, height: 10 } },
    evidence: {
      state: absent,
      visual: absent,
      screenshot: absent,
      operation: absent,
      browser: absent,
      anomaly: absent,
      diff: absent,
      limitations: [],
      timeline: {
        status: "captured",
        capturedAt: 11,
        references: [{ id: event.id, type: event.type, occurredAt: event.occurredAt }],
        partial: false,
        truncated: false,
        limitations: [],
      },
    },
    annotation: { content: "Retained page observation", severity: "bug" },
    resolution: { status: "open" },
    createdAt: 11,
  };
  return { issue, event };
}

it("exports persistent original scope after reopening without a runtime and does not invent asset bytes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "inspection-retained-"));
  const storage = new FileStorage({ directory });
  const binding = createLocalInspectionBinding({ projectId: scope.projectId, storage });
  const reader = binding.inspection.createRetainedReader(readerOptions);
  try {
    await binding.open();
    const { issue, event } = evidence();
    await storage.issues.create(scope, issue, [event]);
    await binding.close();
    expect(await reader.read(selection)).toMatchObject({
      status: "unavailable",
      reason: "binding-closed",
    });
    await binding.open();
    expect(binding.inspection.listSessions()).toEqual([]);
    const result = await reader.read(selection);
    expect(result.status).toBe("found");
    if (result.status !== "found") throw new Error("Expected retained snapshot");
    expect(result.snapshot.identity).toEqual({
      ...readerOptions,
      sessionId: scope.sessionId,
      issueId: issue.id,
      revision: 1,
    });
    expect(result.snapshot.trace.events).toEqual([event]);
    expect(result.snapshot.trace.issue.evidence.screenshot).toEqual({ status: "not-requested" });
    expect(JSON.parse(result.snapshot.content)).toEqual({
      format: result.snapshot.format,
      identity: result.snapshot.identity,
      trace: result.snapshot.trace,
    });
    expect(result.snapshot.digest).toBe(
      `sha256:${createHash("sha256").update(result.snapshot.content).digest("hex")}`,
    );
    expect(Object.isFrozen(result.snapshot.trace.issue.evidence)).toBe(true);
    expect(await reader.read({ ...selection, expectedRevision: 2 })).toMatchObject({
      status: "conflict",
      actualRevision: 1,
    });
    expect(await reader.read({ ...selection, retainedSessionId: "other-session" })).toMatchObject({
      status: "not-found",
    });
    expect(() =>
      binding.inspection.createRetainedReader({ ...readerOptions, projectId: "project-b" }),
    ).toThrow(TypeError);
  } finally {
    await binding.close();
    await rm(directory, { recursive: true, force: true });
  }
});

it("changes digest when timeline retention changes at the same Issue revision", async () => {
  const storage = new VolatileStorage({ maxTimelineRecords: 1 });
  const binding = createLocalInspectionBinding({ projectId: scope.projectId, storage });
  const reader = binding.inspection.createRetainedReader(readerOptions);
  await binding.open();
  try {
    const { issue, event } = evidence();
    await storage.issues.create(scope, issue, [event]);
    const first = await reader.read(selection);
    const again = await reader.read(selection);
    expect(again).toEqual(first);
    await storage.timeline.append(scope, { ...event, id: "event-b", occurredAt: 20 });
    const changed = await reader.read(selection);
    if (first.status !== "found" || changed.status !== "found")
      throw new Error("Expected snapshots");
    expect(changed.snapshot.identity).toEqual(first.snapshot.identity);
    expect(changed.snapshot.digest).not.toBe(first.snapshot.digest);
    expect(changed.snapshot.trace).toMatchObject({
      partial: true,
      events: [],
      limitations: [{ code: "timeline-retention" }],
    });
  } finally {
    await binding.close();
  }
});

it("drains accepted reads before disposal, rejects new reads during close and validates supplied storage", async () => {
  const storage = new VolatileStorage();
  const binding = createLocalInspectionBinding({ projectId: scope.projectId, storage });
  const reader = binding.inspection.createRetainedReader(readerOptions);
  await binding.open();
  const { issue, event } = evidence();
  await storage.issues.create(scope, issue, [event]);
  const originalTrace = storage.issues.trace.bind(storage.issues);
  let release = () => {};
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  const trace = vi.spyOn(storage.issues, "trace").mockImplementationOnce(async (...args) => {
    await blocked;
    return originalTrace(...args);
  });
  const dispose = vi.spyOn(storage, "dispose");
  const reading = reader.read(selection);
  const closing = binding.close();
  expect(await reader.read(selection)).toMatchObject({
    status: "unavailable",
    reason: "binding-closed",
  });
  expect(dispose).not.toHaveBeenCalled();
  release();
  expect(await reading).toMatchObject({ status: "found" });
  await closing;
  expect(dispose).toHaveBeenCalledOnce();
  await binding.open();
  trace.mockResolvedValueOnce({
    status: "not-found",
    projectId: "other-project",
    sessionId: scope.sessionId,
    issueId: selection.issueId,
  });
  expect(await reader.read(selection)).toMatchObject({
    status: "unavailable",
    reason: "invalid-record",
  });
  await expect(reader.read({ ...selection, expectedRevision: 0 })).rejects.toThrow(TypeError);
  await binding.close();
});
