import type { IssueRecord, TimelineEvent } from "@dancingai/inspection-contracts/protocol";
import {
  createServerServiceFoundation,
  type ServerRepositories,
  type ServerServiceFoundation,
} from "../../../src/inspection/server/index.js";
export const OPERATOR_SECRET = "test-only-operator-secret-at-least-32-characters";
export const ORIGIN = "http://localhost:5817";
export async function setupFoundation(
  repositories: ServerRepositories,
  clock = { now: () => 1_000_000 },
  operations?: import("../../../src/inspection/server/index.js").OperationsOptions,
) {
  const app = createServerServiceFoundation({
    repositories,
    operatorSecret: OPERATOR_SECRET,
    clock,
    ...(operations ? { operations } : {}),
  });
  await app.open();
  const operator = app.authenticateOperator(OPERATOR_SECRET);
  const project = await app.projects.create(operator, {
    name: "Fixture project",
    allowedOrigins: [ORIGIN],
    mutationId: "project-create",
  });
  const owner = await app.forProject(operator, project.id);
  const credential = await app.auth.createCredential(owner, {
    principalId: "member",
    preset: "admin",
    issuanceId: "initial-admin",
  });
  if (credential.status !== "issued") throw new Error("Expected new fixture credential");
  const context = await app.authenticate(credential.token);
  const review = await app.reviews.create(context, {
    label: "First review",
    mutationId: "review-create",
  });
  const binding = await app.reviews.bindRuntime(context, { reviewSessionId: review.id });
  return { app, operator, project, owner, credential, context, review, binding };
}
export function issueBundle(projectId: string, sessionId: string, id = "issue-same") {
  const missing = { status: "not-requested" as const };
  const event: TimelineEvent = {
    id: "event-evidence",
    projectId,
    sessionId,
    type: "interaction",
    occurredAt: 99,
    summary: "clicked",
    evidence: [],
  };
  const lifecycle: TimelineEvent = {
    id: "event-created",
    projectId,
    sessionId,
    type: "issue_created",
    occurredAt: 100,
    summary: "Issue created",
    correlationId: id,
    evidence: [],
  };
  const issue: IssueRecord = {
    id,
    revision: 1,
    scope: { projectId, sessionId },
    type: "manual_review",
    annotation: { content: "Captured review", severity: "bug" },
    target: { type: "region", rect: { x: 0, y: 0, width: 20, height: 20 } },
    createdAt: 100,
    resolution: { status: "open" },
    evidence: {
      state: missing,
      visual: missing,
      screenshot: missing,
      operation: missing,
      browser: missing,
      anomaly: missing,
      diff: missing,
      timeline: {
        status: "captured",
        capturedAt: 99,
        references: [{ id: event.id, type: event.type, occurredAt: event.occurredAt }],
        partial: false,
        truncated: false,
        limitations: [],
      },
      limitations: [],
    },
  };
  return { issue, events: [event, lifecycle] };
}
export async function retainFixture(
  fixture: Awaited<ReturnType<typeof setupFoundation>>,
  app: ServerServiceFoundation = fixture.app,
) {
  return app.issues.retain(
    fixture.context,
    { reviewSessionId: fixture.review.id, runtimeSessionId: fixture.binding.id },
    issueBundle(fixture.project.id, fixture.binding.id),
    "capture-1",
  );
}
