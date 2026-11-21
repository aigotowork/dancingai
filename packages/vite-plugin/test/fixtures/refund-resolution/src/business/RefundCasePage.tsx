import { useCallback, useEffect, useReducer, useRef } from "react";
import { PaymentTimeline } from "./PaymentTimeline";
import { RefundForm } from "./RefundForm";
import { RefundSummary } from "./RefundSummary";
import { createInitialRefundState, type RefundFailure, refundReducer } from "./refund-domain";
import { submitRefund } from "./refund-service";

function isAbortError(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

/**
 * @aiPurpose Owns the seeded refund case state and composes its business regions.
 * @aiUsage Render once as the normal consumer page entry for the refund-resolution example.
 * @aiBehavior Coordinates validation, submission, retry and epoch-invalidating reset transitions.
 */
export function RefundCasePage() {
  const [refundState, dispatchRefundAction] = useReducer(
    refundReducer,
    undefined,
    createInitialRefundState,
  );
  const activeRequestRef = useRef<AbortController | null>(null);
  const reasonInputRef = useRef<HTMLInputElement | null>(null);
  const validationTimerRef = useRef<number | null>(null);

  const clearValidationTimer = useCallback(() => {
    if (validationTimerRef.current !== null) {
      window.clearTimeout(validationTimerRef.current);
      validationTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      activeRequestRef.current?.abort();
      clearValidationTimer();
    };
  }, [clearValidationTimer]);

  const validateRefund = useCallback(() => {
    if (refundState.phase === "submitting") {
      return;
    }

    clearValidationTimer();
    const epoch = refundState.requestEpoch + 1;
    dispatchRefundAction({ type: "begin-validation", epoch });
    validationTimerRef.current = window.setTimeout(() => {
      dispatchRefundAction({ type: "complete-validation", epoch });
      validationTimerRef.current = null;
    }, 120);
  }, [clearValidationTimer, refundState.phase, refundState.requestEpoch]);

  const submitCurrentRefund = useCallback(async () => {
    if (
      refundState.validation.kind !== "valid" ||
      (refundState.phase !== "idle" && refundState.phase !== "failed")
    ) {
      return;
    }

    const epoch = refundState.requestEpoch + 1;
    const controller = new AbortController();
    activeRequestRef.current?.abort();
    activeRequestRef.current = controller;
    dispatchRefundAction({ type: "begin-submission", epoch });

    try {
      const result = await submitRefund(
        {
          amountMinor: refundState.validation.amountMinor,
          idempotencyKey: refundState.idempotencyKey,
          reason: refundState.reason.trim(),
        },
        { signal: controller.signal },
      );

      if (result.kind === "succeeded") {
        dispatchRefundAction({
          type: "submission-succeeded",
          epoch,
          submissionId: result.submissionId,
        });
      } else {
        dispatchRefundAction({ type: "submission-failed", epoch, failure: result.failure });
      }
    } catch (error) {
      if (!isAbortError(error)) {
        const failure: RefundFailure = { code: "NETWORK_UNAVAILABLE", retryable: true };
        dispatchRefundAction({ type: "submission-failed", epoch, failure });
      }
    } finally {
      if (activeRequestRef.current === controller) {
        activeRequestRef.current = null;
      }
    }
  }, [refundState]);

  const resetRefund = useCallback(() => {
    activeRequestRef.current?.abort();
    activeRequestRef.current = null;
    clearValidationTimer();
    dispatchRefundAction({ type: "reset" });
    window.requestAnimationFrame(() => reasonInputRef.current?.focus());
  }, [clearValidationTimer]);

  function submitAfterValidation() {
    if (refundState.validation.kind !== "valid") {
      validateRefund();
      return;
    }

    void submitCurrentRefund();
  }

  return (
    <main className="refund-shell">
      <header className="page-header">
        <p className="eyebrow">Support operations</p>
        <h1>Refund resolution workbench</h1>
        <p>
          Validate a customer refund, submit the decision, and recover through the published payment
          service retry path.
        </p>
      </header>

      <div className="refund-workspace">
        <RefundSummary state={refundState} />
        <RefundForm
          onAmountChange={(amountInput) =>
            dispatchRefundAction({ type: "edit-amount", amountInput })
          }
          onReasonChange={(reason) => dispatchRefundAction({ type: "edit-reason", reason })}
          onReset={resetRefund}
          onRetry={() => void submitCurrentRefund()}
          onSubmit={submitAfterValidation}
          onValidate={validateRefund}
          reasonInputRef={reasonInputRef}
          state={refundState}
        />
        <PaymentTimeline />
      </div>
    </main>
  );
}
