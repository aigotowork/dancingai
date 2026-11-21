import { useId } from "react";

export function PaymentTimeline() {
  const titleId = useId();

  return (
    <section className="payment-timeline" aria-labelledby={titleId}>
      <p className="eyebrow">Payment context</p>
      <h2 id={titleId}>Payment timeline</h2>
      <output className="timeline-state" aria-live="polite">
        Timeline unavailable for the selected refund case.
      </output>
      <p className="timeline-copy">
        This seeded retryable case has no retained payment events. The unavailable state is part of
        the normal support workflow, not a generated error marker.
      </p>
    </section>
  );
}
