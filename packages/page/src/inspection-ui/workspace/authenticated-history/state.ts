/** @aiPurpose Initialize and reduce the single authenticated Review history slice. */
import type {
  ReviewHistoryPage,
  ReviewHistoryPageMethod,
  ReviewHistoryState,
} from "./contracts.js";

export function emptyReviewHistoryPage<M extends ReviewHistoryPageMethod>(
  status: "idle" | "disconnected" = "idle",
): ReviewHistoryPage<M> {
  return { params: null, pages: [], resource: { status } };
}
export function createInitialReviewHistory(
  status: "idle" | "disconnected" = "idle",
): ReviewHistoryState {
  return {
    notice: null,
    reviews: emptyReviewHistoryPage(status),
    selectedReviewId: null,
    review: { status },
    issues: emptyReviewHistoryPage(status),
    selectedIssue: null,
    trace: { status },
    timeline: emptyReviewHistoryPage(status),
  };
}
export function reduceReviewHistory(
  history: ReviewHistoryState,
  patch: Partial<ReviewHistoryState>,
): ReviewHistoryState {
  return { ...history, ...patch };
}
