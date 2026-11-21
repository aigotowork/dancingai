import type {
  AdapterFailure,
  AdapterFailureCode,
  AdapterFailureStage,
  AdapterKind,
  AdapterResult,
  ComponentAdapterContext,
  ComponentAdapterUnsupportedCode,
  ComponentAdapterUnsupportedDiagnostic,
} from "../contracts.js";
import { validateComponentContext } from "./adapter-contract-boundary.js";

/** The immutable identity needed by pure execution-result mapping. */
export interface AdapterFailureRecord {
  readonly adapterId: string;
  readonly kind: AdapterKind;
}

export type AdapterRunErrorCode = "aborted" | "timed-out" | "invalid-result";

export class AdapterRunError extends Error {
  constructor(
    readonly code: AdapterRunErrorCode,
    message: string,
    readonly stage?: AdapterFailureStage,
  ) {
    super(message);
    this.name = "AdapterRunError";
  }
}

const MAX_ERROR_MESSAGE_LENGTH = 1_000;

export function errorMessage(error: unknown): string {
  const message =
    error instanceof Error && error.message.trim().length > 0
      ? error.message
      : typeof error === "string" && error.trim().length > 0
        ? error
        : "Adapter failed without an error message";
  return message.length <= MAX_ERROR_MESSAGE_LENGTH
    ? message
    : `${message.slice(0, MAX_ERROR_MESSAGE_LENGTH)}...[truncated]`;
}

export function failure(
  record: AdapterFailureRecord,
  stage: AdapterFailureStage,
  code: AdapterFailureCode,
  error: unknown,
  durationMs?: number,
): AdapterFailure {
  return {
    adapterId: record.adapterId,
    kind: record.kind,
    stage,
    code,
    message: errorMessage(error),
    ...(durationMs === undefined ? {} : { durationMs }),
  };
}

export function failed<T>(error: AdapterFailure): AdapterResult<T> {
  return { ok: false, error };
}

export function failedAt<T>(
  record: AdapterFailureRecord,
  stage: AdapterFailureStage,
  code: AdapterFailureCode,
  error: unknown,
): AdapterResult<T> {
  return failed(failure(record, stage, code, error));
}

export function lookupFailure<T>(
  adapterId: string,
  kind: AdapterKind,
  code: AdapterFailureCode,
  error: unknown,
): AdapterResult<T> {
  return failedAt({ adapterId, kind }, "lookup", code, error);
}

export function recordFailure<T>(
  record: AdapterFailureRecord,
  stage: AdapterFailureStage,
  code: AdapterFailureCode,
  error: unknown,
): AdapterResult<T> {
  return failedAt(record, stage, code, error);
}

export function componentFailure<T>(
  record: AdapterFailureRecord,
  stage: AdapterFailureStage,
  code: AdapterFailureCode,
  error: unknown,
): AdapterResult<T> {
  return failedAt({ adapterId: record.adapterId, kind: "component" }, stage, code, error);
}

export function validateComponentRequestContext(
  record: AdapterFailureRecord,
  context: ComponentAdapterContext,
  stage: "detect" | "execute",
): AdapterResult<true> {
  try {
    validateComponentContext(context);
    if (context.signal?.aborted) {
      return componentFailure(record, stage, "ADAPTER_ABORTED", "adapter request was aborted");
    }
    return { ok: true, value: true };
  } catch (error) {
    return failedAt(record, stage, "ADAPTER_INVALID_CONTEXT", error);
  }
}

export function unsupported(
  code: ComponentAdapterUnsupportedCode,
  message: string,
): { readonly status: "unsupported"; readonly diagnostic: ComponentAdapterUnsupportedDiagnostic } {
  return { status: "unsupported", diagnostic: { code, message } };
}

export function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new AdapterRunError("aborted", "adapter request was aborted");
}

export function invalidResult<T>(read: () => T): T {
  try {
    return read();
  } catch (error) {
    throw new AdapterRunError("invalid-result", errorMessage(error));
  }
}

export function runFailure(
  record: AdapterFailureRecord,
  stage: "detect" | "execute",
  error: unknown,
  durationMs: number,
): AdapterFailure {
  const runError = error instanceof AdapterRunError ? error : undefined;
  const errorStage = runError?.stage ?? stage;
  const code: AdapterFailureCode =
    runError?.code === "timed-out"
      ? "ADAPTER_TIMED_OUT"
      : runError?.code === "aborted"
        ? "ADAPTER_ABORTED"
        : runError?.code === "invalid-result"
          ? "ADAPTER_INVALID_RESULT"
          : stage === "detect"
            ? "ADAPTER_DETECTION_FAILED"
            : "ADAPTER_EXECUTION_FAILED";
  return failure(record, errorStage, code, error, durationMs);
}

export function disposedFailure(
  record: AdapterFailureRecord,
  stage: AdapterFailureStage,
): AdapterFailure {
  return failure(record, stage, "ADAPTER_DISPOSED", "adapter registry is disposed");
}
