import {
  type JsonValue,
  type RpcRequest,
  type RpcResponse,
  rpcFailure,
  rpcSuccess,
} from "@dancingai/inspection-contracts/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RuntimeRpcHandlerContext } from "../../src/transport/contracts.js";
import { RuntimeRpcHandlerFailure } from "../../src/transport/contracts.js";
import { createInboundRequestExecutor } from "../../src/transport/request/inbound-request-executor.js";

afterEach(() => {
  vi.useRealTimers();
});

describe("inbound request executor", () => {
  it("starts requests in serialized order", async () => {
    const started: string[] = [];
    let finishFirst: ((response: RpcResponse) => void) | undefined;
    const executor = createInboundRequestExecutor({
      timeoutMs: 1_000,
      dispatch: async (request) => {
        started.push(request.id);
        if (request.id === "first") {
          return new Promise<RpcResponse>((resolve) => {
            finishFirst = resolve;
          });
        }
        return success(request.id, { value: request.id });
      },
    });

    const first = executor.enqueue(request("first"));
    const second = executor.enqueue(request("second"));
    await Promise.resolve();
    expect(started).toEqual(["first"]);

    finishFirst?.(success("first", { value: "first" }));
    await expect(first).resolves.toEqual(rpcSuccess("first", { value: "first" }));
    await expect(second).resolves.toEqual(rpcSuccess("second", { value: "second" }));
    expect(started).toEqual(["first", "second"]);
  });

  it("expires queued work without dispatch and retains a noncooperative running slot", async () => {
    vi.useFakeTimers({ toFake: ["Date", "performance", "setTimeout", "clearTimeout"] });
    let signal: AbortSignal | undefined;
    const started: string[] = [];
    const executor = createInboundRequestExecutor({
      timeoutMs: 25,
      dispatch: async (entry, context) => {
        started.push(entry.id);
        if (entry.id === "slow") {
          signal = context.signal;
          return new Promise(() => undefined);
        }
        return success(entry.id, { continued: true });
      },
    });

    const slow = executor.enqueue(request("slow"));
    const next = executor.enqueue(request("next"));
    await Promise.resolve();

    await vi.advanceTimersByTimeAsync(25);
    await expect(slow).resolves.toEqual(
      expect.objectContaining({
        error: expect.objectContaining({
          code: "REQUEST_TIMEOUT",
          data: { reason: "expired", execution: "unknown" },
        }),
      }),
    );
    await expect(next).resolves.toMatchObject({
      error: { code: "REQUEST_TIMEOUT", data: { execution: "not-started" } },
    });
    expect(signal?.aborted).toBe(true);
    expect(started).toEqual(["slow"]);
    for (let batch = 0; batch < 3; batch++) {
      const later = executor.enqueue(request(`batch-${batch}`));
      await vi.advanceTimersByTimeAsync(25);
      await expect(later).resolves.toMatchObject({ error: { data: { execution: "not-started" } } });
    }
    expect(started).toEqual(["slow"]);
    executor.dispose();
  });

  it("bounds admission and frees cancelled waiting capacity without starting commands", async () => {
    const dispatch = vi.fn(() => new Promise<RpcResponse>(() => undefined));
    const executor = createInboundRequestExecutor({
      timeoutMs: 1000,
      maxQueuedRequests: 1,
      dispatch,
    });
    const active = executor.enqueue(request("active"));
    const waiting = executor.enqueue(request("waiting"));
    await Promise.resolve();
    await expect(executor.enqueue(request("overflow"))).resolves.toMatchObject({
      error: { code: "RESOURCE_LIMIT", data: { execution: "not-started" } },
    });
    executor.cancel("waiting");
    executor.cancel("waiting");
    executor.cancel("foreign");
    await expect(waiting).resolves.toMatchObject({
      error: { data: { reason: "cancelled", execution: "not-started" } },
    });
    const replacement = executor.enqueue(request("replacement"));
    expect(dispatch).toHaveBeenCalledTimes(1);
    executor.dispose();
    await expect(active).resolves.toBeUndefined();
    await expect(replacement).resolves.toBeUndefined();
  });

  it("charges parsing and queue time and rejects arrival after absolute expiry", async () => {
    vi.useFakeTimers({ toFake: ["Date", "performance", "setTimeout", "clearTimeout"] });
    const dispatch = vi.fn(async (entry: RpcRequest) => rpcSuccess<JsonValue>(entry.id));
    const executor = createInboundRequestExecutor({ timeoutMs: 100, dispatch });
    const receivedAt = performance.now();
    const receivedWallTime = Date.now();
    await vi.advanceTimersByTimeAsync(101);
    await expect(
      executor.enqueue(request("parse-expired"), receivedAt, receivedWallTime),
    ).resolves.toMatchObject({ error: { data: { execution: "not-started" } } });
    await expect(
      executor.enqueue({
        ...request("wire-expired"),
        budget: { timeoutMs: 100, expiresAt: Date.now() - 1 },
      }),
    ).resolves.toMatchObject({
      error: { code: "REQUEST_TIMEOUT", data: { execution: "not-started" } },
    });
    expect(dispatch).not.toHaveBeenCalled();
    executor.dispose();
  });

  it("suppresses a late success after cancellation and starts new work only after release", async () => {
    let release: ((response: RpcResponse) => void) | undefined;
    const started: string[] = [];
    const executor = createInboundRequestExecutor({
      timeoutMs: 1000,
      dispatch: async (entry) => {
        started.push(entry.id);
        if (entry.id === "active")
          return new Promise<RpcResponse>((resolve) => {
            release = resolve;
          });
        return rpcSuccess(entry.id);
      },
    });
    const active = executor.enqueue(request("active"));
    await Promise.resolve();
    executor.cancel("active");
    await expect(active).resolves.toMatchObject({ error: { data: { execution: "unknown" } } });
    const next = executor.enqueue(request("next"));
    await Promise.resolve();
    expect(started).toEqual(["active"]);
    release?.(rpcSuccess("active", { late: true }));
    await expect(next).resolves.toMatchObject({ ok: true });
    await expect(active).resolves.toMatchObject({ ok: false });
    executor.dispose();
  });

  it("contains unexpected dispatcher failures behind the fixed fallback", async () => {
    const executor = createInboundRequestExecutor({
      timeoutMs: 1_000,
      dispatch: async () => {
        throw new Error("private handler detail");
      },
    });

    await expect(executor.enqueue(request("throws"))).resolves.toEqual(
      rpcFailure("throws", "INTERNAL_ERROR", "Runtime handler failed"),
    );
  });

  it("serializes only explicit Protocol-valid handler failures", async () => {
    const explicit = createInboundRequestExecutor({
      timeoutMs: 1_000,
      dispatch: async () => {
        throw new RuntimeRpcHandlerFailure({
          code: "INTERNAL_ERROR",
          message: "mutation-scope-mismatch",
          data: { reason: "mutation-scope-mismatch" },
        });
      },
    });
    await expect(explicit.enqueue(request("explicit"))).resolves.toEqual(
      rpcFailure("explicit", "INTERNAL_ERROR", "mutation-scope-mismatch", {
        reason: "mutation-scope-mismatch",
      }),
    );

    const forged = createInboundRequestExecutor({
      timeoutMs: 1_000,
      dispatch: async () => {
        throw Object.create(RuntimeRpcHandlerFailure.prototype);
      },
    });
    await expect(forged.enqueue(request("forged"))).resolves.toEqual(
      rpcFailure("forged", "INTERNAL_ERROR", "Runtime handler failed"),
    );

    expect(
      () =>
        new RuntimeRpcHandlerFailure({
          code: "INTERNAL_ERROR",
          message: "",
        }),
    ).toThrow("Runtime RPC handler failure must be a valid RPC error");
  });

  it("aborts active work, drains queued work, and suppresses late completion on disposal", async () => {
    let resolveSlow: ((response: RpcResponse) => void) | undefined;
    let signal: AbortSignal | undefined;
    const dispatch = vi.fn(
      (entry: RpcRequest, context: RuntimeRpcHandlerContext): Promise<RpcResponse> => {
        signal = context.signal;
        if (entry.id === "slow") {
          return new Promise<RpcResponse>((resolve) => {
            resolveSlow = resolve;
          });
        }
        return Promise.resolve(success(entry.id, { unexpected: true }));
      },
    );
    const executor = createInboundRequestExecutor({ timeoutMs: 1_000, dispatch });

    const slow = executor.enqueue(request("slow"));
    const queued = executor.enqueue(request("queued"));
    await Promise.resolve();
    executor.dispose();
    executor.dispose();

    await expect(slow).resolves.toBeUndefined();
    await expect(queued).resolves.toBeUndefined();
    expect(signal?.aborted).toBe(true);
    expect(dispatch).toHaveBeenCalledTimes(1);

    resolveSlow?.(success("slow", { leaked: true }));
    await Promise.resolve();
    await expect(executor.enqueue(request("after-dispose"))).resolves.toBeUndefined();
  });
});

function request(id: string): RpcRequest {
  return { id, type: "request", method: "custom.test" };
}

function success(id: string, result: JsonValue): RpcResponse {
  return rpcSuccess<JsonValue>(id, result);
}
