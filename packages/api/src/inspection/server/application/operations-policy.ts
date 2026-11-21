import { ServerServiceError } from "../domain/service-failure.js";
import type { ContextAuthority } from "./context.js";
import type { ServiceContext } from "./contracts.js";
import type { OperationsOptions } from "./operations-contracts.js";

export function operationsPolicy(options: OperationsOptions = {}) {
  const limits = {
    ioTimeoutMs: options.ioTimeoutMs ?? 10000,
    stagingGraceMs: options.stagingGraceMs ?? 60000,
    deliveryLeaseMs: options.deliveryLeaseMs ?? 30000,
    maxAttempts: options.maxAttempts ?? 5,
    retryBaseMs: options.retryBaseMs ?? 1000,
    retryMaxMs: options.retryMaxMs ?? 60000,
  };
  if (
    Object.values(limits).some((n) => !Number.isSafeInteger(n) || n < 1) ||
    limits.ioTimeoutMs > 60000 ||
    limits.stagingGraceMs <= limits.ioTimeoutMs * 2 ||
    limits.stagingGraceMs > 86400000 ||
    limits.deliveryLeaseMs <= limits.ioTimeoutMs ||
    limits.deliveryLeaseMs > 300000 ||
    limits.maxAttempts > 100 ||
    limits.retryMaxMs < limits.retryBaseMs ||
    limits.retryMaxMs > 86400000
  )
    throw new ServerServiceError("invalid-input", "Invalid operations bounds");
  return limits;
}
export function batchLimit(limit = 20): number {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
    throw new ServerServiceError("invalid-input");
  return limit;
}
export function operationSignal(
  authority: ContextAuthority,
  context: ServiceContext,
  timeoutMs: number,
  shutdown: AbortSignal,
): AbortSignal {
  const grant = authority.grant(context);
  return AbortSignal.any([
    shutdown,
    AbortSignal.timeout(Math.max(1, Math.min(timeoutMs, grant.deadline - authority.clock.now()))),
    ...(grant.signal ? [grant.signal] : []),
  ]);
}
export function diagnostic(
  options: OperationsOptions,
  entry: Parameters<NonNullable<OperationsOptions["diagnosticSink"]>>[0],
): void {
  try {
    options.diagnosticSink?.(entry);
  } catch {
    /* Diagnostics cannot alter committed work. */
  }
}
