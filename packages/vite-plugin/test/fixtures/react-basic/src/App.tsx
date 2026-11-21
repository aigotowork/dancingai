import { useId, useState } from "react";
import { WorkQueuePage } from "./business/WorkQueuePage";

export function App() {
  const [reviewRound, setReviewRound] = useState(1);
  const [queueMounted, setQueueMounted] = useState(true);
  const pageTitleId = useId();
  const counterTitleId = useId();

  return (
    <main className="app-shell">
      <section className="intro" aria-labelledby={pageTitleId}>
        <p className="eyebrow">Release operations</p>
        <h1 id={pageTitleId}>Deployment review workspace</h1>
      </section>

      <section className="control-bar" aria-labelledby={counterTitleId}>
        <div>
          <p className="section-label">Active review</p>
          <h2 id={counterTitleId}>Readiness round</h2>
        </div>
        <output className="review-round" aria-live="polite">
          Round {reviewRound}
        </output>
        <button type="button" onClick={() => setReviewRound((current) => current + 1)}>
          Advance review round
        </button>
        <button type="button" onClick={() => setQueueMounted((current) => !current)}>
          {queueMounted ? "Unmount work queue" : "Remount work queue"}
        </button>
      </section>

      {queueMounted ? <WorkQueuePage /> : <p className="empty-state">Work queue unmounted.</p>}
    </main>
  );
}
