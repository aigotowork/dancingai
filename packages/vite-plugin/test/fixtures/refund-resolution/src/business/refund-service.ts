import { REFUND_CASE_ID, REFUND_SEED_VERSION, type RefundFailure } from "./refund-domain";

export const refundSubmissionPath =
  "/api/examples/v1/refund-resolution/cases/refund-retry-001/submissions";

export interface RefundSubmissionInput {
  amountMinor: number;
  idempotencyKey: typeof REFUND_CASE_ID;
  reason: string;
}

export type RefundSubmissionResult =
  | { kind: "failed"; failure: RefundFailure }
  | { kind: "succeeded"; submissionId: string };

type FetchImplementation = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface RefundServiceOptions {
  fetchImplementation?: FetchImplementation;
  signal?: AbortSignal;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isRetryableFailure(value: unknown) {
  return (
    isRecord(value) &&
    value.scenario === "refund-resolution" &&
    value.seedVersion === REFUND_SEED_VERSION &&
    value.code === "UPSTREAM_UNAVAILABLE" &&
    value.retryable === true
  );
}

function isSuccess(value: unknown): value is { submissionId: string } {
  return (
    isRecord(value) &&
    value.scenario === "refund-resolution" &&
    value.seedVersion === REFUND_SEED_VERSION &&
    value.caseId === REFUND_CASE_ID &&
    value.status === "succeeded" &&
    typeof value.submissionId === "string" &&
    value.submissionId.length > 0
  );
}

async function parseBody(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

export async function submitRefund(
  input: RefundSubmissionInput,
  { fetchImplementation = fetch, signal }: RefundServiceOptions = {},
): Promise<RefundSubmissionResult> {
  let response: Response;

  try {
    const requestInit: RequestInit = {
      body: JSON.stringify(input),
      headers: {
        "Content-Type": "application/json",
      },
      method: "POST",
    };
    if (signal) requestInit.signal = signal;
    response = await fetchImplementation(refundSubmissionPath, requestInit);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw error;
    }

    return {
      kind: "failed",
      failure: { code: "NETWORK_UNAVAILABLE", retryable: true },
    };
  }

  const body = await parseBody(response);

  if (response.status === 503 && isRetryableFailure(body)) {
    return {
      kind: "failed",
      failure: { code: "UPSTREAM_UNAVAILABLE", retryable: true },
    };
  }

  if (response.status === 200 && isSuccess(body)) {
    return { kind: "succeeded", submissionId: body.submissionId };
  }

  return {
    kind: "failed",
    failure: { code: "RESPONSE_INVALID", retryable: response.status >= 500 },
  };
}
