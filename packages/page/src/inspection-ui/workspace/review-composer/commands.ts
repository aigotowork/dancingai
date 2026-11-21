import {
  type CreateReviewIssueParams,
  type GetRecentTimelineParams,
  type GetReviewIssueCapturePlanParams,
  isCreateReviewIssueParams,
  isGetRecentTimelineResult,
  isGetReviewIssueCapturePlanResult,
  isReviewSelectionEventPayload,
  MAX_ISSUE_ANNOTATION_LENGTH,
  type ReviewSelectionEventPayload,
  RPC_METHODS,
} from "@dancingai/inspection-contracts/protocol";
import {
  copyReviewSelection,
  freezeReviewSubmission,
  isReviewSubmissionResult,
} from "../../control/submission.js";
import { sameReviewScope } from "../access.js";
import { applicationValidationError, normalizeApplicationFailure } from "../failure.js";
import type {
  ReviewComposerCommands,
  ReviewComposerContext,
  ReviewComposerHandoff,
  ReviewComposerHostState,
} from "./contracts.js";

/**
 * @aiPurpose Own Review commands over the application's existing state and request lifetime.
 * @aiUsage Inject Issue refresh/selection for the canonical handoff after successful submission.
 */
export function createReviewComposerCommands<Token, S extends ReviewComposerHostState>(
  context: ReviewComposerContext<Token, S>,
  issues: ReviewComposerHandoff,
): ReviewComposerCommands {
  const isCurrent = (token: Token): boolean =>
    !context.isDisposed() && context.freshness.isCurrent(token, context.store.getState());

  const admit = () => {
    const state = context.store.getState(),
      scope = context.getScope();
    return () => {
      const current = context.store.getState();
      return (
        !context.isDisposed() &&
        sameReviewScope(scope, context.getScope()) &&
        current.connection === state.connection &&
        current.runtimeInfo === state.runtimeInfo &&
        current.connection.status === "connected" &&
        current.runtimeInfo.status === "ready" &&
        current.runtimeInfo.data.capabilities.includes("review-issues")
      );
    };
  };
  const locked = () => {
    const draft = context.store.getState().review;
    return draft.status === "submitting" || draft.submissionUncertain || draft.submission !== null;
  };

  const refreshReviewCapturePlan = async (): Promise<void> => {
    context.assertActive();
    const state = context.store.getState();
    if (state.review.status === "submitting" || state.review.submissionUncertain) return;
    if (state.selectedSessionId === null || state.connection.status !== "connected") return;
    const target = state.review.target;
    if (target === null || !context.getScope()) return;
    const admitted = admit();
    context.requireRuntimeCapability("review-issues");
    const token = context.freshness.begin("review", {
      sessionId: state.selectedSessionId,
      subjectId: "capture-plan",
    });
    const params: GetReviewIssueCapturePlanParams = { selection: target };
    context.store.dispatch({ type: "review.capture-plan.loading" });
    try {
      const result = await context.transport.request({
        method: RPC_METHODS.getReviewIssueCapturePlan,
        params,
        sessionId: state.selectedSessionId,
      });
      if (!isCurrent(token) || !admitted() || context.store.getState().review.target !== target)
        return;
      if (!isGetReviewIssueCapturePlanResult(result, params)) {
        throw applicationValidationError("Invalid Review capture-plan response");
      }
      context.store.dispatch({ type: "review.capture-plan.resolved", result });
    } catch (error) {
      if (!isCurrent(token) || !admitted() || context.store.getState().review.target !== target)
        return;
      context.store.dispatch({
        type: "review.capture-plan.failed",
        failure: normalizeApplicationFailure(error),
      });
    }
  };

  return {
    async openReview(target) {
      context.assertActive();
      const state = context.store.getState();
      if (state.review.status === "submitting" || state.review.submissionUncertain) return;
      const selectedTarget =
        target !== undefined
          ? target
          : state.selectedComponentId === null
            ? null
            : createComponentReviewSelection(
                state.selectedComponentId,
                context.nextId("attempt"),
                context.now(),
              );
      if (selectedTarget !== null && !isReviewSelectionEventPayload(selectedTarget))
        throw new TypeError("Invalid Review target");
      const token = context.freshness.begin("review", {
        ...(state.selectedSessionId === null ? {} : { sessionId: state.selectedSessionId }),
      });
      context.store.dispatch({
        type: "review.open",
        target: selectedTarget === null ? null : copyReviewSelection(selectedTarget),
      });
      if (selectedTarget !== null) {
        await refreshReviewCapturePlan();
        return;
      }
      if (state.selectedSessionId === null || state.connection.status !== "connected") {
        return;
      }
      try {
        await context.beginSelection(state.selectedSessionId);
        if (!isCurrent(token)) return;
      } catch (error) {
        if (!isCurrent(token) || !sameReviewScope(context.getScope(), context.getScope())) return;
        context.store.dispatch({
          type: "review.submission.failed",
          failure: normalizeApplicationFailure(error),
        });
      }
    },
    setReviewTarget(target) {
      context.assertActive();
      if (locked()) return;
      if (target !== null && !isReviewSelectionEventPayload(target))
        throw new TypeError("Invalid Review target");
      context.disableReviewForSession(context.store.getState().selectedSessionId);
      context.freshness.invalidate("review");
      context.store.dispatch({
        type: "review.target.changed",
        target: target === null ? null : copyReviewSelection(target),
      });
      if (target !== null) void refreshReviewCapturePlan();
    },
    updateReviewAnnotation(annotation) {
      context.assertActive();
      if (locked()) return;
      context.store.dispatch({
        type: "review.annotation.changed",
        annotation: annotation.slice(0, MAX_ISSUE_ANNOTATION_LENGTH),
      });
    },
    setReviewSeverity(severity) {
      context.assertActive();
      if (locked()) return;
      context.store.dispatch({ type: "review.severity.changed", severity });
    },
    setReviewScreenshot(include) {
      context.assertActive();
      if (locked()) return;
      context.store.dispatch({ type: "review.screenshot.changed", include });
    },
    refreshReviewCapturePlan,
    async refreshReviewEvidence() {
      context.assertActive();
      const state = context.store.getState();
      if (state.review.status === "submitting" || state.review.submissionUncertain) return;
      if (state.selectedSessionId === null || state.connection.status !== "connected") return;
      if (state.review.target === null) return;
      context.requireRuntimeCapability("timeline");
      const token = context.freshness.begin("review", { sessionId: state.selectedSessionId });
      const target = state.review.target;
      const admitted = admit();
      const params: GetRecentTimelineParams = {
        limit: 20,
        ...(target.target.componentId === undefined
          ? {}
          : { componentId: target.target.componentId }),
      };
      context.store.dispatch({ type: "review.evidence.loading" });
      try {
        const result = await context.transport.request({
          method: RPC_METHODS.getRecentTimeline,
          params,
          sessionId: state.selectedSessionId,
        });
        if (!isCurrent(token) || !admitted() || context.store.getState().review.target !== target)
          return;
        if (!isGetRecentTimelineResult(result, params, state.selectedSessionId)) {
          throw applicationValidationError("Invalid review evidence response");
        }
        context.store.dispatch({ type: "review.evidence.resolved", evidence: result });
      } catch (error) {
        if (!isCurrent(token) || !admitted() || context.store.getState().review.target !== target)
          return;
        context.store.dispatch({
          type: "review.evidence.failed",
          failure: normalizeApplicationFailure(error),
        });
      }
    },
    async submitReview() {
      context.assertActive();
      const state = context.store.getState();
      const scope = context.getScope();
      if (!scope || state.review.recovery || state.review.submissionUncertain) return;
      const sessionId = state.selectedSessionId;
      const target = state.review.target;
      const annotation = state.review.annotation.trim();
      if (sessionId === null || state.connection.status !== "connected") return;
      if (
        target === null ||
        annotation.length === 0 ||
        state.review.status === "submitting" ||
        state.review.status === "not-found"
      ) {
        return;
      }
      context.requireRuntimeCapability("review-issues");
      const token = context.freshness.begin("review", { sessionId });
      const clientMutationId = state.review.clientMutationId ?? context.nextId("review");
      const params: CreateReviewIssueParams = state.review.submission?.params ?? {
        clientMutationId,
        selection: target,
        annotation: { content: annotation, severity: state.review.severity },
        includeScreenshot: state.review.includeScreenshot,
      };
      if (!isCreateReviewIssueParams(params)) {
        context.store.dispatch({
          type: "review.submission.failed",
          failure: applicationValidationError("Review input exceeds the accepted Protocol bounds"),
        });
        return;
      }
      const submission = state.review.submission ?? freezeReviewSubmission(sessionId, params);
      if (
        submission.sessionId !== sessionId ||
        (state.review.scope !== null && !sameReviewScope(state.review.scope, scope))
      )
        return;
      const admitted = admit();
      context.store.dispatch({
        type: "review.submission.loading",
        clientMutationId,
        submission,
        scope,
      });
      const currentSubmission = () =>
        isCurrent(token) &&
        admitted() &&
        sameReviewScope(scope, context.getScope()) &&
        context.store.getState().review.target === target &&
        context.store.getState().review.clientMutationId === clientMutationId;
      try {
        if (!currentSubmission()) return;
        const result = await context.transport.request({
          method: RPC_METHODS.createReviewIssue,
          params: submission.params,
          sessionId: submission.sessionId,
        });
        if (!currentSubmission()) return;
        if (
          !isReviewSubmissionResult(result, submission) ||
          !sameReviewScope("issue" in result ? result.issue.scope : result, scope)
        ) {
          throw applicationValidationError("Invalid create issue response");
        }
        context.store.dispatch({ type: "review.submission.resolved", result });
        if (result.status !== "created" && result.status !== "existing") return;
        if (!currentSubmission()) return;
        await issues.refreshIssues();
        if (!currentSubmission()) return;
        await issues.selectIssue(result.issue.id);
      } catch (error) {
        if (!currentSubmission()) return;
        context.store.dispatch({
          type: "review.submission.failed",
          failure: normalizeApplicationFailure(error),
        });
      }
    },
    recoverReviewDraft() {
      context.assertActive();
      context.store.dispatch({ type: "review.recovery.adopted" });
    },
    acknowledgeReviewOutcome() {
      context.assertActive();
      const draft = context.store.getState().review;
      if (!draft.submission || draft.recovery || !sameReviewScope(draft.scope, context.getScope()))
        return;
      context.store.dispatch({ type: "review.outcome.acknowledged" });
    },
    cancelReview() {
      context.assertActive();
      if (context.store.getState().review.status === "submitting") return;
      context.freshness.invalidate("review");
      context.disableReviewForSession(context.store.getState().selectedSessionId);
      context.store.dispatch({ type: "review.close" });
    },
  };
}

function createComponentReviewSelection(
  componentId: string,
  attemptId: string,
  selectedAt: number,
): ReviewSelectionEventPayload {
  return {
    selectionId: `selection_${attemptId.slice("attempt_".length)}`,
    target: { type: "component", componentId },
    selectedAt,
  };
}
