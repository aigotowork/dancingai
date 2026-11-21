/** @aiPurpose Present current-authority Review navigation and original retained Issue detail. */
import { type IssueSummary, RPC_METHODS } from "@dancingai/inspection-contracts/protocol";
import { Button } from "../../../presentation/foundation/index.js";
import { useEffect, useRef, useState } from "react";
import type { ReviewIssueLocator } from "../../authenticated-history/contracts.js";
import {
  historyIssues,
  historyItemKey,
  historyReviews,
  historyTimeline,
} from "../../authenticated-history/projection.js";
import { RetainedIssueDetail } from "../history/detail.js";
import { formatTimestamp, ResourceState } from "../resource.js";
import type { ReviewHistoryWorkspaceProps } from "./contracts.js";
import { ReviewPageStatus, ReviewReadState } from "./resource.js";

/**
 * @aiPurpose Compose durable Review discovery, original Issue detail and explicit timeline reads.
 * @aiUsage Supply the existing application slice and read-only commands under a current authority boundary.
 * @aiLayout Wide master/detail becomes narrow Reviews to Issues to detail with focus return.
 */
export function ReviewHistoryWorkspace(props: ReviewHistoryWorkspaceProps) {
  const authority = props.connection.authentication;
  if (props.connection.status !== "connected" || !authority || authority.expiresAt <= Date.now())
    return (
      <ResourceState
        status={props.connection.status === "connecting" ? "loading" : "unavailable"}
        message="Review History requires current authenticated access."
      />
    );
  if (!authority.methods.includes(RPC_METHODS.listReviewSessions))
    return (
      <ResourceState
        status="unavailable"
        message="Review discovery is not available to the current connection."
      />
    );
  return <ReviewHistoryScene key={JSON.stringify(authority)} {...props} />;
}
function ReviewHistoryScene({ history, commands, narrow, active }: ReviewHistoryWorkspaceProps) {
  const [level, setLevel] = useState<"reviews" | "issues" | "detail">("reviews");
  const root = useRef<HTMLElement>(null);
  const focusNext = useRef<string | null>(null);
  const previous = useRef({ review: history.selectedReviewId, issue: history.selectedIssue });
  const selectedReview = history.selectedReviewId;
  const locator = history.selectedIssue;
  useEffect(() => {
    if (selectedReview === null) setLevel("reviews");
    else if (previous.current.issue !== locator && locator !== null) setLevel("detail");
    else if (previous.current.review !== selectedReview) setLevel(locator ? "detail" : "issues");
    previous.current = { review: selectedReview, issue: locator };
  }, [selectedReview, locator]);
  useEffect(() => {
    if (!active || !focusNext.current) return;
    const key = focusNext.current;
    focusNext.current = null;
    const nodes = [...(root.current?.querySelectorAll<HTMLElement>("[data-review-focus]") ?? [])];
    const visible = (node: HTMLElement) => !node.closest("[hidden]");
    const fallback = key.startsWith("review:")
      ? "reviews-heading"
      : key.startsWith("issue:")
        ? "issues-heading"
        : key;
    const target =
      nodes.find((node) => node.dataset.reviewFocus === key && visible(node)) ??
      nodes.find((node) => node.dataset.reviewFocus === fallback && visible(node));
    target?.focus();
  });
  function selectReview(id: string) {
    setLevel("issues");
    focusNext.current = "issues-heading";
    commands.selectHistoryReview(id);
  }
  function selectIssue(issue: IssueSummary) {
    setLevel("detail");
    focusNext.current = "detail-heading";
    commands.selectReviewIssue({ runtimeSessionId: issue.scope.sessionId, issueId: issue.id });
  }
  function back(destination: "reviews" | "issues") {
    setLevel(destination);
    focusNext.current =
      destination === "reviews" ? `review:${selectedReview}` : locatorFocus(locator);
  }
  const reviews = historyReviews(history).map((review) => (
    <li key={review.reviewSessionId}>
      <button
        type="button"
        data-review-focus={`review:${review.reviewSessionId}`}
        aria-pressed={review.reviewSessionId === selectedReview}
        onClick={() => selectReview(review.reviewSessionId)}
      >
        <strong>{review.label}</strong>
        <span>
          {review.status} · {formatTimestamp(review.createdAt)}
        </span>
        <code>{review.reviewSessionId}</code>
      </button>
    </li>
  ));
  const issues = historyIssues(history).map((issue) => (
    <li key={historyItemKey(issue)}>
      <button
        type="button"
        data-review-focus={locatorFocus({
          runtimeSessionId: issue.scope.sessionId,
          issueId: issue.id,
        })}
        aria-pressed={
          locator?.issueId === issue.id && locator.runtimeSessionId === issue.scope.sessionId
        }
        onClick={() => selectIssue(issue)}
      >
        <strong>{issue.annotation?.content ?? issue.id}</strong>
        <span>
          {issue.status} · {issue.type}
        </span>
        <span>Original runtime: {issue.scope.sessionId}</span>
      </button>
    </li>
  ));
  const review = history.review.status === "ready" ? history.review.data.review : null;
  const trace = history.trace.status === "ready" ? history.trace.data.trace : null;
  const events = historyTimeline(history).map((event) => (
    <li key={historyItemKey(event)}>
      <strong>{event.type}</strong> · {formatTimestamp(event.occurredAt)} · original runtime{" "}
      <code>{event.sessionId}</code> · event <code>{event.id}</code>
      <details>
        <summary>Retained event JSON</summary>
        <pre>{JSON.stringify(event, null, 2)}</pre>
      </details>
    </li>
  ));
  return (
    <section aria-label="Review History" className="dai-history" ref={root}>
      <h2>Review History</h2>
      <p>
        Read-only retained JSON. No online runtime is required. Original identities remain
        unchanged.
      </p>
      {history.notice && <output aria-live="polite">{history.notice}</output>}
      <div className="dai-history-columns">
        <section className="dai-history-scopes" hidden={narrow && level !== "reviews"}>
          <h3 tabIndex={-1} data-review-focus="reviews-heading">
            Reviews
          </h3>
          <Button
            onClick={commands.refreshReviews}
            disabled={history.reviews.resource.status === "loading"}
          >
            Refresh Reviews
          </Button>
          <ul className="dai-history-rows">{reviews}</ul>
          <ReviewPageStatus
            query={history.reviews}
            label="Reviews"
            onMore={commands.loadMoreReviews}
          />
        </section>
        <div className="dai-history-queue-detail" hidden={narrow && level === "reviews"}>
          <section hidden={narrow && level !== "issues"}>
            {narrow && <Button onClick={() => back("reviews")}>← Reviews</Button>}
            <h3 tabIndex={-1} data-review-focus="issues-heading">
              Retained Issues
            </h3>
            {selectedReview === null ? (
              <p>Select a Review to read its retained Issues.</p>
            ) : (
              <>
                <p>
                  Review <code>{selectedReview}</code>
                </p>
                <ReviewReadState resource={history.review} label="Review metadata" />
                {review && (
                  <p>
                    {review.label} · {review.status} · revision {review.revision}
                  </p>
                )}
                <Button
                  onClick={commands.refreshHistoryReview}
                  disabled={history.review.status === "loading"}
                >
                  Refresh Review metadata
                </Button>
                <Button
                  onClick={commands.refreshReviewIssues}
                  disabled={history.issues.resource.status === "loading"}
                >
                  Refresh retained Issues
                </Button>
                <ul className="dai-history-rows">{issues}</ul>
                <ReviewPageStatus
                  query={history.issues}
                  label="Issues"
                  onMore={commands.loadMoreReviewIssues}
                />
                <section aria-label="Review timeline">
                  <h4>Review timeline</h4>
                  <Button
                    onClick={commands.refreshReviewTimeline}
                    disabled={history.timeline.resource.status === "loading"}
                  >
                    Load / refresh Review timeline
                  </Button>
                  <ol>{events}</ol>
                  <ReviewPageStatus
                    query={history.timeline}
                    label="Timeline events"
                    onMore={commands.loadMoreReviewTimeline}
                  />
                </section>
              </>
            )}
          </section>
          <section hidden={narrow && level !== "detail"}>
            {narrow && <Button onClick={() => back("issues")}>← Retained Issues</Button>}
            <h3 tabIndex={-1} data-review-focus="detail-heading">
              Original Issue evidence
            </h3>
            {locator === null ? (
              <p>Select an Issue to read its original trace.</p>
            ) : (
              <>
                <ReviewReadState resource={history.trace} label="Original Issue trace" />
                <Button
                  onClick={commands.refreshReviewTrace}
                  disabled={history.trace.status === "loading"}
                >
                  Refresh retained trace
                </Button>
                {trace && (
                  <RetainedIssueDetail
                    key={locatorFocus(locator)}
                    trace={trace}
                    liveNavigation={false}
                  />
                )}
              </>
            )}
          </section>
        </div>
      </div>
    </section>
  );
}

function locatorFocus(locator: ReviewIssueLocator | null): string {
  return `issue:${JSON.stringify([locator?.runtimeSessionId, locator?.issueId])}`;
}
