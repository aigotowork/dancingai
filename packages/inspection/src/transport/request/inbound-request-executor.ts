import type { RpcRequest, RpcResponse } from "@dancingai/inspection-contracts/protocol";
import { MAX_RPC_REQUEST_TIMEOUT_MS, rpcFailure } from "@dancingai/inspection-contracts/protocol";
import { type RuntimeRpcHandlerContext, readRuntimeRpcHandlerFailure } from "../contracts.js";

/**
 * @aiPurpose Configure bounded serial execution.
 * @aiUsage Supply a timeout and dispatcher.
 */
export interface InboundRequestExecutorOptions {
  readonly timeoutMs: number;
  readonly maxQueuedRequests?: number;
  readonly dispatch: (
    request: RpcRequest,
    context: RuntimeRpcHandlerContext,
  ) => Promise<RpcResponse>;
}

/**
 * @aiPurpose Own inbound request lifetime.
 * @aiUsage Enqueue on arrival and dispose on close.
 */
export interface InboundRequestExecutor {
  enqueue(
    request: RpcRequest,
    receivedAt?: number,
    receivedWallTime?: number,
  ): Promise<RpcResponse | undefined>;
  cancel(requestId: string): void;
  dispose(): void;
}

/**
 * @aiPurpose Bound waiting and actual concurrent handler execution independently.
 * @aiUsage Enqueue with the monotonic socket arrival time; cancellation never undoes effects.
 */
export function createInboundRequestExecutor(
  options: InboundRequestExecutorOptions,
): InboundRequestExecutor {
  if (!Number.isFinite(options.timeoutMs) || options.timeoutMs <= 0) {
    throw new RangeError("inboundRequestTimeoutMs must be a positive finite number");
  }

  const maxQueuedRequests = options.maxQueuedRequests ?? 64;
  if (!Number.isSafeInteger(maxQueuedRequests) || maxQueuedRequests < 1) {
    throw new RangeError("maxQueuedRequests must be a positive safe integer");
  }
  const queued: QueueEntry[] = [];
  let active: QueueEntry | undefined;
  let disposed = false;

  return { enqueue, cancel, dispose };

  function enqueue(
    request: RpcRequest,
    receivedAt = performance.now(),
    receivedWallTime = Date.now(),
  ): Promise<RpcResponse | undefined> {
    if (disposed) return Promise.resolve(undefined);
    const budget = request.budget;
    const timeout = Math.min(
      options.timeoutMs,
      MAX_RPC_REQUEST_TIMEOUT_MS,
      budget?.timeoutMs ?? Infinity,
      budget ? budget.expiresAt - receivedWallTime : Infinity,
    );
    const deadline = receivedAt + timeout;
    if (deadline <= performance.now()) {
      return Promise.resolve(requestEnded(request.id, "expired", false));
    }
    if (queued.length >= maxQueuedRequests) {
      return Promise.resolve(
        rpcFailure(request.id, "RESOURCE_LIMIT", "Runtime request queue is full", {
          execution: "not-started",
        }),
      );
    }
    return new Promise((resolve) => {
      const entry: QueueEntry = {
        request,
        resolve,
        deadline,
        controller: new AbortController(),
        settled: false,
        dispatched: false,
        timer: setTimeout(() => terminate(entry, "expired"), deadline - performance.now()),
      };
      queued.push(entry);
      startNext();
    });
  }

  function cancel(requestId: string): void {
    const entry =
      active?.request.id === requestId
        ? active
        : queued.find((item) => item.request.id === requestId);
    if (entry) terminate(entry, "cancelled");
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;

    const running = active;
    active = undefined;
    if (running) {
      settle(running, undefined);
      running.controller.abort();
    }

    for (const entry of queued.splice(0)) settle(entry, undefined);
  }

  function startNext(): void {
    if (disposed || active || queued.length === 0) return;
    const entry = queued.shift();
    if (!entry) return;

    active = entry;

    void Promise.resolve()
      .then(() => {
        if (disposed || entry.settled) return undefined;
        if (performance.now() >= entry.deadline) {
          terminate(entry, "expired");
          return undefined;
        }
        entry.dispatched = true;
        return options.dispatch(entry.request, { signal: entry.controller.signal });
      })
      .then(
        (response) => finish(entry, response),
        (error: unknown) => finish(entry, serializeHandlerFailure(entry.request.id, error)),
      );
  }

  function terminate(entry: QueueEntry, reason: "expired" | "cancelled"): void {
    if (entry.settled) return;
    const index = queued.indexOf(entry);
    if (index !== -1) queued.splice(index, 1);
    settle(entry, requestEnded(entry.request.id, reason, entry.dispatched));
    entry.controller.abort();
    // An abort-ignoring handler still owns the slot until its promise actually settles.
  }

  function finish(entry: QueueEntry, response: RpcResponse | undefined): void {
    if (active !== entry) return;
    if (performance.now() >= entry.deadline) terminate(entry, "expired");
    settle(entry, response);
    active = undefined;
    startNext();
  }

  function settle(entry: QueueEntry, response: RpcResponse | undefined): void {
    if (entry.settled) return;
    entry.settled = true;
    clearTimeout(entry.timer);
    entry.resolve(disposed ? undefined : response);
  }
}

function serializeHandlerFailure(requestId: string, value: unknown): RpcResponse {
  const error = readRuntimeRpcHandlerFailure(value);
  if (!error) return safeHandlerFailure(requestId);
  return rpcFailure(requestId, error.code, error.message, error.data);
}

function safeHandlerFailure(requestId: string): RpcResponse {
  return rpcFailure(requestId, "INTERNAL_ERROR", "Runtime handler failed");
}

interface QueueEntry {
  readonly request: RpcRequest;
  readonly resolve: (response: RpcResponse | undefined) => void;
  readonly deadline: number;
  readonly controller: AbortController;
  readonly timer: ReturnType<typeof setTimeout>;
  settled: boolean;
  dispatched: boolean;
}

function requestEnded(
  id: string,
  reason: "expired" | "cancelled",
  dispatched: boolean,
): RpcResponse {
  return rpcFailure(id, "REQUEST_TIMEOUT", "Runtime request ended before a result was available", {
    reason,
    execution: dispatched ? "unknown" : "not-started",
  });
}
