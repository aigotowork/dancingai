import type { ReviewComposerAction } from "./actions.js";
import type { DevtoolsReviewDraft } from "./model.js";
import { createInitialReviewDraft } from "./model.js";

export function reduceReviewComposer(
  draft: DevtoolsReviewDraft,
  action: ReviewComposerAction,
): DevtoolsReviewDraft {
  return reduce({ review: draft }, action).review;
}
function reduce(
  state: { review: DevtoolsReviewDraft },
  action: ReviewComposerAction,
): { review: DevtoolsReviewDraft } {
  if (
    (state.review.status === "submitting" ||
      state.review.submissionUncertain ||
      state.review.submission !== null) &&
    [
      "review.target.changed",
      "review.annotation.changed",
      "review.severity.changed",
      "review.screenshot.changed",
    ].includes(action.type)
  )
    return state;
  switch (action.type) {
    case "review.open":
      return {
        ...state,
        review: {
          submission: null,
          scope: null,
          recovery: state.review.recovery,
          submissionUncertain: state.review.submissionUncertain,
          status: action.target === null ? "selecting" : "editing",
          target: action.target,
          annotation: "",
          severity: "bug",
          evidence: { status: "idle" },
          capturePlan: { status: "idle" },
          clientMutationId: null,
          result: null,
          issueId: null,
          failure: null,
          evidencePreview: state.review.evidencePreview,
          includeScreenshot: false,
        },
      };
    case "review.recovery.adopted": {
      const saved = state.review.recovery;
      if (!saved || saved.outcome === "unknown" || !state.review.target) return state;
      return {
        ...state,
        review: {
          ...state.review,
          annotation: saved.annotation,
          severity: saved.severity,
          includeScreenshot: saved.includeScreenshot,
          recovery: null,
          submissionUncertain: false,
          clientMutationId: null,
        },
      };
    }
    case "review.outcome.acknowledged":
      return {
        ...state,
        review: {
          ...state.review,
          submissionUncertain: false,
          recovery: state.review.recovery,
        },
      };
    case "review.close":
      return { ...state, review: createInitialReviewDraft("idle") };
    case "review.target.changed":
      return {
        ...state,
        review: {
          ...state.review,
          status: action.target === null ? "selecting" : "editing",
          target: action.target,
          evidence: { status: "idle" },
          capturePlan: { status: "idle" },
          clientMutationId: null,
          result: null,
          issueId: null,
          failure: null,
          evidencePreview: state.review.evidencePreview,
          includeScreenshot: false,
        },
      };
    case "review.annotation.changed":
      return {
        ...state,
        review: {
          ...state.review,
          status: state.review.target === null ? "selecting" : "editing",
          annotation: action.annotation,
          clientMutationId: null,
          result: null,
          issueId: null,
          failure: null,
          evidencePreview: state.review.evidencePreview,
          includeScreenshot: state.review.includeScreenshot,
        },
      };
    case "review.severity.changed":
      return {
        ...state,
        review: {
          ...state.review,
          status: state.review.target === null ? "selecting" : "editing",
          severity: action.severity,
          clientMutationId: null,
          result: null,
          issueId: null,
          failure: null,
          evidencePreview: state.review.evidencePreview,
          includeScreenshot: state.review.includeScreenshot,
        },
      };
    case "review.screenshot.changed":
      return {
        ...state,
        review: { ...state.review, includeScreenshot: action.include, clientMutationId: null },
      };
    case "review.evidence.loading":
      return { ...state, review: { ...state.review, evidence: { status: "loading" } } };
    case "review.evidence.resolved":
      return {
        ...state,
        review: { ...state.review, evidence: { status: "ready", data: action.evidence } },
      };
    case "review.evidence.failed":
      return {
        ...state,
        review: { ...state.review, evidence: { status: "error", failure: action.failure } },
      };
    case "review.capture-plan.loading":
      return { ...state, review: { ...state.review, capturePlan: { status: "loading" } } };
    case "review.capture-plan.resolved":
      return {
        ...state,
        review: {
          ...state.review,
          capturePlan: {
            status: action.result.status === "available" ? "ready" : "empty",
            data: action.result,
          },
        },
      };
    case "review.capture-plan.failed":
      return {
        ...state,
        review: { ...state.review, capturePlan: { status: "error", failure: action.failure } },
      };
    case "review.submission.loading":
      return {
        ...state,
        review: {
          ...state.review,
          status: "submitting",
          clientMutationId: action.clientMutationId,
          submission: action.submission ?? state.review.submission,
          scope: action.scope ?? state.review.scope,
          result: null,
          issueId: null,
          failure: null,
        },
      };
    case "review.submission.resolved": {
      const issueId =
        action.result.status === "created" || action.result.status === "existing"
          ? action.result.issue.id
          : null;
      return {
        ...state,
        review: {
          ...state.review,
          status:
            action.result.status === "created" || action.result.status === "existing"
              ? "submitted"
              : action.result.status,
          result: action.result,
          submission:
            action.result.status === "not-found" || action.result.status === "unavailable"
              ? null
              : state.review.submission,
          submissionUncertain: false,
          issueId,
          failure: null,
        },
      };
    }
    case "review.submission.failed":
      return {
        ...state,
        review: {
          ...state.review,
          status:
            state.review.result?.status === "created" || state.review.result?.status === "existing"
              ? "submitted"
              : "error",
          failure: action.failure,
          submissionUncertain:
            state.review.status === "submitting" || state.review.submissionUncertain,
        },
      };
    default:
      return state;
  }
}
