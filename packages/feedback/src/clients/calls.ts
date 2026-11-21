import type * as C from "../model/index.js";
import type { CallOptions, ClientError, CommandKey, CommandResult, Commands, QueryResult } from "./index.js";
import { parseClientCommandResult, parseClientQueryResult, parseCommandKey } from "./boundary.js";

type DeliveryFailure = "cancelled-before" | "cancelled" | "transport" | "invalid-response";

function invoke<T>(dispatch: () => Promise<unknown>, decode: (input: unknown) => T, failure: (cause: DeliveryFailure) => T, signal?: AbortSignal): Promise<T> {
  return new Promise(resolve => {
    let settled = false;
    let dispatched = false;
    const finish = (result: T) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", abort);
      resolve(result);
    };
    const abort = () => finish(failure(dispatched ? "cancelled" : "cancelled-before"));
    if (signal?.aborted) { abort(); return; }
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) { abort(); return; }
    dispatched = true;
    try {
      // Attach both handlers even if dispatch synchronously aborts; a later rejection is still observed.
      Promise.resolve(dispatch()).then(input => {
        if (settled) return;
        try { finish(decode(input)); } catch { finish(failure("invalid-response")); }
      }, () => { if (!settled) finish(failure("transport")); });
    } catch { if (!settled) finish(failure("transport")); }
  });
}

function deliveryError(cause: DeliveryFailure): ClientError {
  const code = cause === "cancelled-before" || cause === "cancelled" ? "cancelled" : cause === "transport" ? "transport-unavailable" : "invalid-response";
  return { kind: "client", code, message: code === "cancelled" ? "The caller cancelled this wait." : code === "transport-unavailable" ? "The call did not return a confirmed result." : "The response did not match the Client contract." };
}

/** @aiPurpose Invokes one command and preserves uncertainty after dispatch. @aiUsage Supply Product's already-mapped operation; this helper never retries, persists a plan or treats cancellation as rollback. */
export function callClientCommand<K extends keyof Commands>(key: CommandKey<K>, dispatch: () => Promise<unknown>, options?: CallOptions): Promise<CommandResult<K>> {
  const checked = parseCommandKey(key);
  if (!checked.ok) return Promise.resolve({ status: "rejected", error: { kind: "domain", error: checked.error } });
  const originalKey = Object.freeze({ ...checked.value });
  const failure = (cause: DeliveryFailure): CommandResult<K> => cause === "cancelled-before"
    ? { status: "rejected", error: deliveryError(cause) }
    : { status: "unknown", key: originalKey, cause };
  return invoke(dispatch, input => {
    const result = parseClientCommandResult(originalKey, input);
    return result.ok ? result.value : failure("invalid-response");
  }, failure, options?.signal);
}

/** @aiPurpose Invokes one query with an explicit value decoder and preserved failure envelope. @aiUsage Cancellation ends the wait; provider/parse errors never become an absent value or an empty page. */
export function callClientQuery<T>(dispatch: () => Promise<unknown>, parseValue: (input: unknown) => C.DomainResult<T>, options?: CallOptions): Promise<QueryResult<T>> {
  const failure = (cause: DeliveryFailure): QueryResult<T> => ({ ok: false, error: deliveryError(cause) });
  return invoke(dispatch, input => {
    const result = parseClientQueryResult(input, parseValue);
    return result.ok ? result.value : failure("invalid-response");
  }, failure, options?.signal);
}
