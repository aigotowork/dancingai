/** @aiPurpose Prove remount recovery retains facts without transferring mutation authority. */
import { expect, it } from "vitest";
import { createReviewComposer, type ReviewDraftRecovery } from "../../../src/inspection-ui/workspace/review-composer/index.js";
const session = { id: "session-new", projectId: "project", appName: "Recovery", connectedAt: 1 };
const target = { selectionId: "selection-new", target: { type: "component" as const, componentId: "component-new" }, selectedAt: 1 };
const base = { session, capabilities: ["review-issues"], selectedComponent: { id: "component-new", displayName: "New" }, refreshIssues: async () => {}, selectIssue: async () => {} };
it("retains withdrawn unknown text but cannot adopt or submit it on a new admission", async () => {
  const requests: string[] = [];
  const initialRecovery: ReviewDraftRecovery = { annotation: " original text ", severity: "bug", includeScreenshot: false, outcome: "unknown", scope: { projectId: "project", sessionId: "session-old" } };
  const composer = createReviewComposer({ ...base, initialRecovery, transport: { async request(value) { requests.push(value.method); return { status: "unavailable", reason: "planner-not-installed" }; } } });
  await composer.commands.openReview(target);
  composer.commands.recoverReviewDraft();
  await composer.commands.submitReview();
  expect(composer.getState().review.recovery).toBe(initialRecovery);
  expect(composer.getState().review.annotation).toBe("");
  expect(composer.getState().review.submission).toBeNull();
  expect(requests).not.toContain("create_review_issue");
  composer.dispose();
});
it("requires an explicit new target and adoption before reusing unsent text", async () => {
  const initialRecovery: ReviewDraftRecovery = { annotation: " keep literal ", severity: "suggestion", includeScreenshot: false, outcome: "unsent" };
  const composer = createReviewComposer({ ...base, initialRecovery, transport: { request: async () => ({ status: "unavailable", reason: "planner-not-installed" }) } });
  composer.commands.recoverReviewDraft();
  expect(composer.getState().review.annotation).toBe("");
  await composer.commands.openReview(target);
  composer.commands.recoverReviewDraft();
  expect(composer.getState().review.annotation).toBe(" keep literal ");
  expect(composer.getState().review.recovery).toBeNull();
  expect(composer.getState().review.submission).toBeNull();
  composer.dispose();
});
