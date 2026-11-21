import { useId } from "react";
import { formatRefundAmount, REFUND_CASE_SEED, type RefundState } from "./refund-domain";

interface RefundSummaryProps {
  state: RefundState;
}

function outcomeLabel(state: RefundState) {
  if (state.phase === "succeeded") {
    return "Submitted";
  }

  if (state.phase === "failed") {
    return "Retry required";
  }

  if (state.phase === "submitting") {
    return "Submitting";
  }

  if (state.phase === "validating") {
    return "Validating";
  }

  return state.validation.kind === "valid" ? "Ready to submit" : "Draft";
}

export function RefundSummary({ state }: RefundSummaryProps) {
  const titleId = useId();

  return (
    <section className="refund-summary" aria-labelledby={titleId}>
      <p className="eyebrow">Selected request</p>
      <h2 id={titleId}>Refund case</h2>
      <dl>
        <div>
          <dt>Case</dt>
          <dd>{REFUND_CASE_SEED.id}</dd>
        </div>
        <div>
          <dt>Customer</dt>
          <dd>{REFUND_CASE_SEED.customerName}</dd>
        </div>
        <div>
          <dt>Order</dt>
          <dd>{REFUND_CASE_SEED.orderReference}</dd>
        </div>
        <div>
          <dt>Amount</dt>
          <dd>{formatRefundAmount(REFUND_CASE_SEED.amountMinor)}</dd>
        </div>
      </dl>
      <p className="phase-badge" data-phase={state.phase}>
        {outcomeLabel(state)}
      </p>
    </section>
  );
}
