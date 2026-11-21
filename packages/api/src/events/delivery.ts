/** @aiPurpose Own delivery lease and retry transitions while callers retain atomic persistence and event meaning. */

/**
 * @aiPurpose Describe the persisted delivery lifecycle independently of identity, payload and failure taxonomy.
 * @aiUsage Supply validated domain records; all times are epoch milliseconds and attempts count acquired claims.
 * @aiBehavior A sending record without leaseUntil cannot be reclaimed. This preserves historical compatibility.
 */
export interface DeliveryState {
  readonly status: "pending" | "sending" | "delivered" | "failed";
  readonly attempts: number;
  readonly nextAttemptAt: number;
  readonly leaseToken?: string;
  readonly leaseUntil?: number;
  readonly deliveredAt?: number;
}

/**
 * @aiPurpose Bound attempts, lease duration and exponential retry delay.
 * @aiUsage Supply positive safe integer bounds with retryMaxMs >= retryBaseMs; bound external I/O below deliveryLeaseMs.
 */
export interface DeliveryPolicy {
  readonly deliveryLeaseMs: number;
  readonly maxAttempts: number;
  readonly retryBaseMs: number;
  readonly retryMaxMs: number;
}

/**
 * @aiPurpose Preserve caller-owned fields while allowing a lifecycle transition to change its state.
 * @aiUsage Retain event/delivery identity, domain metadata and failure details on the same authoritative row.
 */
export type DeliveryTransition<T extends DeliveryState> = Omit<T, keyof DeliveryState> &
  DeliveryState;

/**
 * @aiPurpose Represent one acquired attempt with an explicit fencing token and expiry.
 * @aiUsage Persist atomically before external I/O; retain this token for settlement against the latest stored row.
 */
export type DeliveryClaim<T extends DeliveryState> = DeliveryTransition<T> & {
  readonly status: "sending";
  readonly leaseToken: string;
  readonly leaseUntil: number;
};

/**
 * @aiPurpose Select pending or expired sending records eligible for domain admission checks.
 * @aiUsage Apply domain authorization, retention and destination policy separately; terminal rows are never due.
 */
export function isDeliveryDue(state: DeliveryState, now: number): boolean {
  if (state.status === "pending") return state.nextAttemptAt <= now;
  return state.status === "sending" && (state.leaseUntil ?? Infinity) <= now;
}

/**
 * @aiPurpose Acquire a due delivery attempt or reclaim an expired one without mutating the input.
 * @aiUsage Call within the caller's atomic read/write transaction with a fresh nonempty token for each attempt.
 * @aiBehavior Undefined means not due or attempts exhausted; caller owns terminal failure classification and persistence.
 */
export function claimDelivery<T extends DeliveryState>(
  state: T,
  now: number,
  leaseToken: string,
  policy: DeliveryPolicy,
): DeliveryClaim<T> | undefined {
  if (!isDeliveryDue(state, now) || state.attempts >= policy.maxAttempts) return undefined;
  return {
    ...state,
    status: "sending",
    attempts: state.attempts + 1,
    leaseToken,
    leaseUntil: now + policy.deliveryLeaseMs,
  };
}

/**
 * @aiPurpose Fence completion and calculate a terminal result or capped retry after one external attempt.
 * @aiUsage Read the latest row and persist the returned value in one transaction; classify/clear failure details in the domain.
 * @aiBehavior Missing rows or stale tokens return undefined. Expiry alone does not invalidate completion until reclaimed. Success means the adapter accepted delivery, not business processing.
 */
export function settleDelivery<T extends DeliveryState>(
  current: T | undefined,
  leaseToken: string,
  now: number,
  succeeded: boolean,
  policy: DeliveryPolicy,
): DeliveryTransition<T> | undefined {
  if (current?.status !== "sending" || current.leaseToken !== leaseToken) return undefined;
  const {
    status: _status,
    attempts,
    nextAttemptAt,
    deliveredAt,
    leaseToken: _token,
    leaseUntil: _until,
    ...metadata
  } = current;
  const base = {
    ...metadata,
    attempts,
    nextAttemptAt,
    ...(deliveredAt === undefined ? {} : { deliveredAt }),
  };
  if (succeeded) return { ...base, status: "delivered", deliveredAt: now };
  return {
    ...base,
    status: current.attempts >= policy.maxAttempts ? "failed" : "pending",
    nextAttemptAt:
      now +
      Math.min(policy.retryMaxMs, policy.retryBaseMs * 2 ** Math.min(30, current.attempts - 1)),
  };
}
