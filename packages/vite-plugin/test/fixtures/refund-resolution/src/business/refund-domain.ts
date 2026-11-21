export const REFUND_CASE_ID = "refund-retry-001";
export const REFUND_SEED_VERSION = "examples-scenario-suite/v1";

export type RefundPhase = "idle" | "validating" | "submitting" | "succeeded" | "failed";

export type ValidationState =
  | { kind: "untouched" }
  | { kind: "invalid"; reasonError?: string; amountError?: string }
  | { kind: "valid"; amountMinor: number };

export interface RefundFailure {
  code: "UPSTREAM_UNAVAILABLE" | "NETWORK_UNAVAILABLE" | "RESPONSE_INVALID";
  retryable: boolean;
}

export interface RefundHistoryEntry {
  label: string;
}

export interface RefundCaseSeed {
  id: typeof REFUND_CASE_ID;
  customerName: string;
  orderReference: string;
  amountMinor: number;
  currency: "USD";
  defaultReason: string;
  paymentAccessToken: string;
}

export const REFUND_CASE_SEED: RefundCaseSeed = {
  id: REFUND_CASE_ID,
  customerName: "Mira Chen",
  orderReference: "order-48219",
  amountMinor: 4860,
  currency: "USD",
  defaultReason: "Duplicate charge after cancellation",
  paymentAccessToken: "refund-retry-001-payment-access-token",
};

export interface RefundState {
  amountInput: string;
  failure: RefundFailure | null;
  idempotencyKey: typeof REFUND_CASE_ID;
  noteHistory: RefundHistoryEntry[];
  phase: RefundPhase;
  reason: string;
  requestEpoch: number;
  selectedCaseId: typeof REFUND_CASE_ID;
  submissionId: string | null;
  timeline: "unavailable";
  validation: ValidationState;
}

export type RefundAction =
  | { type: "edit-reason"; reason: string }
  | { type: "edit-amount"; amountInput: string }
  | { type: "begin-validation"; epoch: number }
  | { type: "complete-validation"; epoch: number }
  | { type: "begin-submission"; epoch: number }
  | { type: "submission-failed"; epoch: number; failure: RefundFailure }
  | { type: "submission-succeeded"; epoch: number; submissionId: string }
  | { type: "reset" };

const maximumHistoryEntries = 6;

function appendHistory(history: RefundHistoryEntry[], label: string) {
  return [...history, { label }].slice(-maximumHistoryEntries);
}

function nextEditablePhase(phase: RefundPhase): RefundPhase {
  return phase === "succeeded" || phase === "failed" ? "idle" : phase;
}

export function createInitialRefundState(requestEpoch = 0): RefundState {
  return {
    amountInput: String(REFUND_CASE_SEED.amountMinor),
    failure: null,
    idempotencyKey: REFUND_CASE_ID,
    noteHistory: [{ label: "Seeded case restored" }],
    phase: "idle",
    reason: REFUND_CASE_SEED.defaultReason,
    requestEpoch,
    selectedCaseId: REFUND_CASE_ID,
    submissionId: null,
    timeline: "unavailable",
    validation: { kind: "untouched" },
  };
}

export function validateRefundFields(reason: string, amountInput: string): ValidationState {
  const trimmedReason = reason.trim();
  const reasonError =
    trimmedReason.length === 0
      ? "Enter a refund reason."
      : trimmedReason.length > 160
        ? "Refund reason must be 160 characters or fewer."
        : undefined;
  const amountError =
    !/^\d+$/.test(amountInput) || Number(amountInput) < 1 || Number(amountInput) > 999999
      ? "Refund amount must be a whole number from 1 to 999999."
      : undefined;

  if (reasonError || amountError) {
    const invalid: Extract<ValidationState, { kind: "invalid" }> = { kind: "invalid" };
    if (amountError) invalid.amountError = amountError;
    if (reasonError) invalid.reasonError = reasonError;
    return invalid;
  }

  return { kind: "valid", amountMinor: Number(amountInput) };
}

export function formatRefundAmount(amountMinor: number) {
  return new Intl.NumberFormat("en-US", {
    currency: REFUND_CASE_SEED.currency,
    currencyDisplay: "symbol",
    style: "currency",
  }).format(amountMinor / 100);
}

export function refundReducer(state: RefundState, action: RefundAction): RefundState {
  switch (action.type) {
    case "edit-reason":
      return {
        ...state,
        failure: null,
        noteHistory: appendHistory(state.noteHistory, "Refund reason edited"),
        phase: nextEditablePhase(state.phase),
        reason: action.reason,
        requestEpoch: state.requestEpoch + 1,
        submissionId: null,
        validation: { kind: "untouched" },
      };
    case "edit-amount":
      return {
        ...state,
        amountInput: action.amountInput,
        failure: null,
        noteHistory: appendHistory(state.noteHistory, "Refund amount edited"),
        phase: nextEditablePhase(state.phase),
        requestEpoch: state.requestEpoch + 1,
        submissionId: null,
        validation: { kind: "untouched" },
      };
    case "begin-validation":
      if (action.epoch <= state.requestEpoch || state.phase === "submitting") {
        return state;
      }

      return {
        ...state,
        failure: null,
        phase: "validating",
        requestEpoch: action.epoch,
        validation: { kind: "untouched" },
      };
    case "complete-validation": {
      if (action.epoch !== state.requestEpoch || state.phase !== "validating") {
        return state;
      }

      const validation = validateRefundFields(state.reason, state.amountInput);

      return {
        ...state,
        noteHistory: appendHistory(
          state.noteHistory,
          validation.kind === "valid"
            ? "Refund validation passed"
            : "Refund validation needs attention",
        ),
        phase: "idle",
        validation,
      };
    }
    case "begin-submission":
      if (
        action.epoch <= state.requestEpoch ||
        state.validation.kind !== "valid" ||
        (state.phase !== "idle" && state.phase !== "failed")
      ) {
        return state;
      }

      return {
        ...state,
        failure: null,
        noteHistory: appendHistory(state.noteHistory, "Refund submission started"),
        phase: "submitting",
        requestEpoch: action.epoch,
        submissionId: null,
      };
    case "submission-failed":
      if (action.epoch !== state.requestEpoch || state.phase !== "submitting") {
        return state;
      }

      return {
        ...state,
        failure: action.failure,
        noteHistory: appendHistory(state.noteHistory, "Refund submission needs retry"),
        phase: "failed",
      };
    case "submission-succeeded":
      if (action.epoch !== state.requestEpoch || state.phase !== "submitting") {
        return state;
      }

      return {
        ...state,
        noteHistory: appendHistory(state.noteHistory, "Refund submission succeeded"),
        phase: "succeeded",
        submissionId: action.submissionId,
      };
    case "reset":
      return createInitialRefundState(state.requestEpoch + 1);
  }
}
