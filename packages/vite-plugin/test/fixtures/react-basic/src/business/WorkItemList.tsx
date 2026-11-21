import { useId, useReducer } from "react";
import { createInitialReviewState, type ReviewRisk, reviewReducer } from "./review-state";
export interface WorkItem {
  id: string;
  title: string;
  owner: string;
  status: "Ready" | "Queued";
}
const WORK_ITEMS: readonly WorkItem[] = [
  { id: "trace-connection", title: "Review connection trace", owner: "Runtime", status: "Ready" },
  { id: "confirm-source", title: "Confirm source mapping", owner: "Client", status: "Queued" },
];
export function WorkItemList() {
  return (
    <section className="work-items" aria-label="Readiness review items">
      <h3>Release checks</h3>
      <ul className="work-item-list">
        {WORK_ITEMS.map((item) => (
          <WorkItemRow key={item.id} item={item} />
        ))}
      </ul>
      <p className="queue-footnote">
        All checks must be committed before the release window opens.
      </p>
    </section>
  );
}

interface WorkItemRowProps {
  item: WorkItem;
}

export function WorkItemRow({ item }: WorkItemRowProps) {
  const [reviewState, dispatchReviewAction] = useReducer(
    reviewReducer,
    item,
    createInitialReviewState,
  );
  const fieldId = useId();

  return (
    <li
      className="work-item-row"
      aria-labelledby={`${fieldId}-title`}
      data-review-state={reviewState.outcome.toLowerCase()}
    >
      <div className="work-item-heading">
        <div>
          <strong id={`${fieldId}-title`}>{item.title}</strong>
          <span className="work-item-id">{item.id}</span>
        </div>
        <div className="work-item-facts">
          <span className="work-item-owner">{item.owner}</span>
          <span className="work-item-status" data-status={item.status.toLowerCase()}>
            {item.status}
          </span>
          <span>{reviewState.envelope.evidence.length} checks linked</span>
        </div>
      </div>

      <form
        className="review-form"
        aria-label={`${item.title} form`}
        onReset={(event) => {
          event.preventDefault();
          dispatchReviewAction({ type: "reset", item });
        }}
        onSubmit={(event) => {
          event.preventDefault();
          dispatchReviewAction({ type: "commit" });
        }}
      >
        <label className="review-note-field" htmlFor={`${fieldId}-note`}>
          Review note
          <textarea
            id={`${fieldId}-note`}
            name="reviewNote"
            required
            rows={3}
            value={reviewState.note}
            onChange={(event) =>
              dispatchReviewAction({ type: "edit-note", note: event.currentTarget.value })
            }
          />
        </label>

        <label htmlFor={`${fieldId}-risk`}>
          Release risk
          <select
            id={`${fieldId}-risk`}
            name="reviewRisk"
            value={reviewState.risk}
            onChange={(event) =>
              dispatchReviewAction({
                type: "set-risk",
                risk: event.currentTarget.value as ReviewRisk,
              })
            }
          >
            <option>Low</option>
            <option>Medium</option>
            <option>High</option>
          </select>
        </label>

        <div className="review-outcome" aria-live="polite">
          <span>Decision</span>
          <output data-outcome={reviewState.outcome.toLowerCase()}>{reviewState.outcome}</output>
        </div>

        <div className="review-actions">
          <button className="button-secondary" type="reset">
            Reset draft
          </button>
          <button type="submit">Commit review</button>
        </div>
      </form>
    </li>
  );
}
