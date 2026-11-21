/** @aiPurpose Sequence bounded Review discovery and correlated original Issue and timeline reads. */
import { RPC_METHODS } from "@dancingai/inspection-contracts/protocol";
import type { ReviewHistoryContext } from "./contracts.js";
import {
  REVIEW_HISTORY_PAGE_LIMIT,
  type ReviewHistoryCommands,
  type ReviewIssueLocator,
} from "./contracts.js";
import { requestHistoryPage } from "./pages.js";
import { historyNextCursor, historyReviews } from "./projection.js";
import { requestReviewHistory } from "./request.js";
import { emptyReviewHistoryPage } from "./state.js";

/** Project-bound read-only history in the existing application; runtime selection is independent. */
export function createReviewHistoryFeature(context: ReviewHistoryContext): ReviewHistoryCommands {
  const read = context.getHistory;
  const update = context.update;
  const project = () => context.transport.getConnectionSnapshot().authentication?.binding.projectId;
  const selectionCurrent = (id: string) => read().selectedReviewId === id;
  const clearSelection = (selectedReviewId: string | null) => {
    update({
      notice: null,
      selectedReviewId,
      review: { status: "idle" },
      issues: emptyReviewHistoryPage(),
      selectedIssue: null,
      trace: { status: "idle" },
      timeline: emptyReviewHistoryPage(),
    });
  };

  async function reviews(append: boolean) {
    const projectId = project();
    const previous = read().reviews;
    if (!projectId || previous.resource.status === "loading") return;
    const cursor = append ? historyNextCursor(previous) : undefined;
    if (append && !cursor) return;
    if (!append) clearSelection(null);
    await requestHistoryPage(context, {
      method: RPC_METHODS.listReviewSessions,
      readResource: () => read().reviews.resource,
      params: { projectId, limit: REVIEW_HISTORY_PAGE_LIMIT, ...(cursor ? { cursor } : {}) },
      previous,
      append,
      selected: () => true,
      commit: (reviews) => update({ reviews }),
    });
  }
  async function detail() {
    const projectId = project();
    const reviewSessionId = read().selectedReviewId;
    if (!projectId || !reviewSessionId || read().review.status === "loading") return;
    await requestReviewHistory(context, {
      method: RPC_METHODS.getReviewSession,
      readResource: () => read().review,
      params: { projectId, reviewSessionId },
      selected: () => selectionCurrent(reviewSessionId),
      commit: (review) => update({ review }),
    });
  }
  async function issues(append: boolean) {
    const projectId = project();
    const reviewSessionId = read().selectedReviewId;
    const previous = read().issues;
    if (!projectId || !reviewSessionId || previous.resource.status === "loading") return;
    const cursor = append ? historyNextCursor(previous) : undefined;
    if (append && !cursor) return;
    await requestHistoryPage(context, {
      method: RPC_METHODS.getReviewIssues,
      readResource: () => read().issues.resource,
      params: {
        projectId,
        reviewSessionId,
        limit: REVIEW_HISTORY_PAGE_LIMIT,
        ...(cursor ? { cursor } : {}),
      },
      previous,
      append,
      selected: () => selectionCurrent(reviewSessionId),
      commit: (issues) => update({ issues }),
    });
  }
  async function trace() {
    const projectId = project();
    const { selectedReviewId: reviewSessionId, selectedIssue: locator } = read();
    if (!projectId || !reviewSessionId || !locator || read().trace.status === "loading") return;
    await requestReviewHistory(context, {
      method: RPC_METHODS.getReviewTrace,
      readResource: () => read().trace,
      params: { projectId, reviewSessionId, ...locator, limit: 100 },
      selected: () => selectionCurrent(reviewSessionId) && read().selectedIssue === locator,
      commit: (trace) => update({ trace }),
    });
  }
  async function timeline(append: boolean) {
    const projectId = project();
    const reviewSessionId = read().selectedReviewId;
    const previous = read().timeline;
    if (!projectId || !reviewSessionId || previous.resource.status === "loading") return;
    const cursor = append ? historyNextCursor(previous) : undefined;
    if (append && !cursor) return;
    await requestHistoryPage(context, {
      method: RPC_METHODS.getReviewTimeline,
      readResource: () => read().timeline.resource,
      params: {
        projectId,
        reviewSessionId,
        limit: REVIEW_HISTORY_PAGE_LIMIT,
        ...(cursor ? { cursor } : {}),
      },
      previous,
      append,
      selected: () => selectionCurrent(reviewSessionId),
      commit: (timeline) => update({ timeline }),
    });
  }
  return {
    refreshReviews: () => reviews(false),
    loadMoreReviews: () => reviews(true),
    async selectHistoryReview(id) {
      context.assertActive();
      if (id !== null && !historyReviews(read()).some((review) => review.reviewSessionId === id)) {
        update({
          notice:
            "Review was not found in the loaded page. Load more Reviews or refresh, then select it explicitly.",
        });
        return;
      }
      clearSelection(id);
      if (id !== null) await Promise.all([detail(), issues(false)]);
    },
    refreshHistoryReview: detail,
    refreshReviewIssues: () => issues(false),
    loadMoreReviewIssues: () => issues(true),
    async selectReviewIssue(locator: ReviewIssueLocator | null) {
      context.assertActive();
      if (
        locator !== null &&
        (!read().selectedReviewId ||
          !locator.issueId ||
          !locator.runtimeSessionId ||
          locator.issueId.length > 256 ||
          locator.runtimeSessionId.length > 256)
      )
        return;
      // Direct correlated lookup permits a bounded URL hint; the Server proves Review membership.
      const selectedIssue = locator === null ? null : Object.freeze({ ...locator });
      update({ selectedIssue, trace: { status: "idle" } });
      if (selectedIssue) await trace();
    },
    refreshReviewTrace: trace,
    refreshReviewTimeline: () => timeline(false),
    loadMoreReviewTimeline: () => timeline(true),
  };
}
