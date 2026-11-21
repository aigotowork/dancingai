/** @aiPurpose Define read-only authenticated Review history and its borrowed authority/state ports. */
import type { SaasParams, SaasResult } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsConnectionSnapshot } from "@dancingai/api/inspection/transport";
import type { DevtoolsResource } from "../model.js";

export type ReviewHistoryPageMethod =
  | "server.list_review_sessions"
  | "server.get_review_issues"
  | "server.get_review_timeline";
export interface ReviewHistoryPage<M extends ReviewHistoryPageMethod> {
  readonly params: SaasParams<M> | null;
  readonly pages: readonly SaasResult<M>[];
  readonly resource: DevtoolsResource<SaasResult<M>>;
}
export interface ReviewIssueLocator {
  readonly runtimeSessionId: string;
  readonly issueId: string;
}
export interface ReviewHistoryState {
  readonly notice: string | null;
  readonly reviews: ReviewHistoryPage<"server.list_review_sessions">;
  readonly selectedReviewId: string | null;
  readonly review: DevtoolsResource<SaasResult<"server.get_review_session">>;
  readonly issues: ReviewHistoryPage<"server.get_review_issues">;
  readonly selectedIssue: ReviewIssueLocator | null;
  readonly trace: DevtoolsResource<SaasResult<"server.get_review_trace">>;
  readonly timeline: ReviewHistoryPage<"server.get_review_timeline">;
}
export interface ReviewHistoryCommands {
  refreshReviews(): Promise<void>;
  loadMoreReviews(): Promise<void>;
  selectHistoryReview(reviewSessionId: string | null): Promise<void>;
  refreshHistoryReview(): Promise<void>;
  refreshReviewIssues(): Promise<void>;
  loadMoreReviewIssues(): Promise<void>;
  selectReviewIssue(locator: ReviewIssueLocator | null): Promise<void>;
  refreshReviewTrace(): Promise<void>;
  refreshReviewTimeline(): Promise<void>;
  loadMoreReviewTimeline(): Promise<void>;
}
export type ReviewHistoryAction = {
  readonly type: "review-history.changed";
  readonly patch: Partial<ReviewHistoryState>;
};
export const REVIEW_HISTORY_PAGE_LIMIT = 50;
export const REVIEW_HISTORY_PAGE_CAP = 10;

export type ReviewHistoryConnection = Pick<DevtoolsConnectionSnapshot, "status" | "authentication">;

/** Only canonical no-session reads; trusted host retains acquisition, connection and ticket ownership. */
export type ReviewHistoryMethod =
  | ReviewHistoryPageMethod
  | "server.get_review_session"
  | "server.get_review_trace";
export interface ReviewHistoryTransport {
  getConnectionSnapshot(): import("@dancingai/api/inspection/transport").DevtoolsConnectionSnapshot;
  request<M extends ReviewHistoryMethod>(request: {
    readonly method: M;
    readonly params: SaasParams<M>;
  }): Promise<unknown>;
}
export interface ReviewHistoryContext {
  readonly transport: ReviewHistoryTransport;
  getHistory(): ReviewHistoryState;
  getConnection(): ReviewHistoryConnection;
  update(patch: Partial<ReviewHistoryState>): void;
  assertActive(): void;
  isDisposed(): boolean;
  now(): number;
}
export interface AuthenticatedHistorySnapshot {
  readonly connection: import("@dancingai/api/inspection/transport").DevtoolsConnectionSnapshot;
  readonly history: ReviewHistoryState;
}
