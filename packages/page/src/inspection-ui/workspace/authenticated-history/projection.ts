/** @aiPurpose Project loaded canonical Review pages and original composite record identity. */
import type { DurableReviewSession, IssueSummary, TimelineEvent } from "@dancingai/inspection-contracts/protocol";
import {
  REVIEW_HISTORY_PAGE_CAP,
  type ReviewHistoryPage,
  type ReviewHistoryPageMethod,
  type ReviewHistoryState,
} from "./contracts.js";

export const historyReviews = (history: ReviewHistoryState) =>
  history.reviews.pages.flatMap((page) => page.items);
export const historyIssues = (history: ReviewHistoryState) =>
  history.issues.pages.flatMap((page) => page.items);
export const historyTimeline = (history: ReviewHistoryState) =>
  history.timeline.pages.flatMap((page) => page.items);

export function historyNextCursor<M extends ReviewHistoryPageMethod>(
  query: ReviewHistoryPage<M>,
): string | undefined {
  return query.pages.length < REVIEW_HISTORY_PAGE_CAP ? query.pages.at(-1)?.nextCursor : undefined;
}

/** Canonical identities may repeat in different original runtimes. */
export function historyItemOrder(
  item: DurableReviewSession | IssueSummary | TimelineEvent,
): readonly [number, string, string] {
  if ("reviewSessionId" in item) return [item.createdAt, item.reviewSessionId, ""];
  if ("scope" in item) return [item.createdAt, item.scope.sessionId, item.id];
  return [item.occurredAt, item.sessionId, item.id];
}
export function historyItemKey(item: DurableReviewSession | IssueSummary | TimelineEvent): string {
  return JSON.stringify(historyItemOrder(item).slice(1));
}
