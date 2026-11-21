import type { FormEvent, RefObject } from "react";
import { useId } from "react";
import type { RefundState } from "./refund-domain";

interface RefundFormProps {
  onAmountChange: (value: string) => void;
  onReasonChange: (value: string) => void;
  onReset: () => void;
  onRetry: () => void;
  onSubmit: () => void;
  onValidate: () => void;
  reasonInputRef: RefObject<HTMLInputElement | null>;
  state: RefundState;
}

function phaseMessage(state: RefundState) {
  switch (state.phase) {
    case "validating":
      return "Validating refund details.";
    case "submitting":
      return "Submitting refund request.";
    case "failed":
      return state.failure?.code === "UPSTREAM_UNAVAILABLE"
        ? "Payment service is temporarily unavailable. Retry the refund."
        : "Refund request could not be completed. Retry the refund when ready.";
    case "succeeded":
      return `Refund submitted as ${state.submissionId ?? "the fixed submission"}.`;
    case "idle":
      return state.validation.kind === "valid"
        ? "Refund details are ready to submit."
        : "Validate the refund before submitting it.";
  }
}

/**
 * @aiPurpose Renders the public refund fields and ordinary form operations.
 * @aiUsage Provide controlled RefundState and page-owned callbacks for validation, submission, retry and reset.
 * @aiBehavior Uses native submit/reset semantics while delegating business transitions to the page.
 */
export function RefundForm({
  onAmountChange,
  onReasonChange,
  onReset,
  onRetry,
  onSubmit,
  onValidate,
  reasonInputRef,
  state,
}: RefundFormProps) {
  const fieldId = useId();
  const amountErrorId = `${fieldId}-amount-error`;
  const amountId = `${fieldId}-amount`;
  const formTitleId = `${fieldId}-title`;
  const reasonErrorId = `${fieldId}-reason-error`;
  const reasonId = `${fieldId}-reason`;
  const isBusy = state.phase === "submitting" || state.phase === "validating";
  const hasRetry = state.phase === "failed" && state.failure?.retryable === true;
  const canSubmit = !isBusy && state.validation.kind === "valid";
  const validation = state.validation.kind === "invalid" ? state.validation : null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit();
  }

  function handleReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onReset();
  }

  return (
    <section className="refund-form-region" aria-labelledby={formTitleId}>
      <div className="region-heading">
        <div>
          <p className="eyebrow">Resolution</p>
          <h2 id={formTitleId}>Refund decision</h2>
        </div>
        <p className="seed-version">Seed {"examples-scenario-suite/v1"}</p>
      </div>

      <form
        className="refund-form"
        aria-busy={isBusy}
        noValidate
        onReset={handleReset}
        onSubmit={handleSubmit}
      >
        <label className="reason-field" htmlFor={reasonId}>
          <span>Refund reason</span>
          <input
            aria-describedby={validation?.reasonError ? reasonErrorId : undefined}
            id={reasonId}
            maxLength={160}
            onChange={(event) => onReasonChange(event.target.value)}
            ref={reasonInputRef}
            type="text"
            value={state.reason}
          />
        </label>
        {validation?.reasonError ? (
          <p className="field-error" id={reasonErrorId}>
            {validation.reasonError}
          </p>
        ) : null}

        <label className="amount-field" htmlFor={amountId}>
          <span>Refund amount</span>
          <input
            aria-describedby={validation?.amountError ? amountErrorId : undefined}
            id={amountId}
            inputMode="numeric"
            min="1"
            onChange={(event) => onAmountChange(event.target.value)}
            step="1"
            type="number"
            value={state.amountInput}
          />
        </label>
        {validation?.amountError ? (
          <p className="field-error" id={amountErrorId}>
            {validation.amountError}
          </p>
        ) : null}

        <fieldset className="form-actions">
          <legend className="visually-hidden">Refund actions</legend>
          <button disabled={isBusy} onClick={onValidate} type="button">
            Validate refund
          </button>
          <button disabled={!canSubmit} type="submit">
            Submit refund
          </button>
          <span className="retry-slot">
            {hasRetry ? (
              <button onClick={onRetry} type="button">
                Retry refund
              </button>
            ) : null}
          </span>
          <button className="button-secondary" type="reset">
            Reset refund
          </button>
        </fieldset>

        <p
          className="form-status"
          data-phase={state.phase}
          role={state.phase === "failed" ? "alert" : "status"}
        >
          {phaseMessage(state)}
        </p>
      </form>
    </section>
  );
}
