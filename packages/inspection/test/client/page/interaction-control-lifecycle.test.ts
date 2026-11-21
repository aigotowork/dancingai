/** @aiPurpose Exercise finite external interaction leases across retries, expiry and successor ownership. */
import { afterEach, expect, it, vi } from "vitest";
import { createClientInteractionControlLifecycle } from "../../../src/client/page/interaction-control-lifecycle.js";
import { createClientRuntimeReviewSessionLifecycle } from "../../../src/client/review/runtime-review-session-lifecycle.js";
afterEach(() => vi.useRealTimers());
it("does not extend a repeated acquisition and releases after the holder disappears", async () => {
  vi.useFakeTimers();
  const sessions = createClientRuntimeReviewSessionLifecycle();
  sessions.replace("runtime");
  const expired = vi.fn(),
    control = createClientInteractionControlLifecycle(sessions, expired);
  const params = {
    action: "acquire" as const,
    clientMutationId: "one",
    ttlMs: 60_000,
  };
  const first = control.apply(params);
  if (first.status !== "acquired") throw new Error("not acquired");
  await vi.advanceTimersByTimeAsync(30_000);
  expect(control.apply(params)).toEqual(first);
  expect(control.apply({ ...params, ttlMs: 60_001 })).toEqual({
    status: "controlled-elsewhere",
  });
  await vi.advanceTimersByTimeAsync(30_000);
  expect(control.isCurrentLease(first.leaseId)).toBe(false);
  expect(expired).toHaveBeenCalledOnce();
  expect(control.apply(params)).toEqual({ status: "controlled-elsewhere" });
  expect(control.apply({ action: "acquire", clientMutationId: "one" })).toEqual({
    status: "controlled-elsewhere",
  });
  const next = control.apply({ ...params, clientMutationId: "next" });
  if (next.status !== "acquired") throw new Error("not acquired");
  expect(control.apply({ action: "release", leaseId: first.leaseId })).toEqual({
    status: "lease-lost",
    leaseId: first.leaseId,
  });
  expect(control.isCurrentLease(next.leaseId)).toBe(true);
  sessions.replace("replaced");
  expect(control.isCurrentLease(next.leaseId)).toBe(false);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(expired).toHaveBeenCalledOnce();
  control.dispose();
  sessions.dispose();
});
it("lazily expires a delayed timer and keeps old timer/release away from a new lease", () => {
  vi.useFakeTimers();
  const sessions = createClientRuntimeReviewSessionLifecycle();
  sessions.replace("runtime");
  const control = createClientInteractionControlLifecycle(sessions);
  const first = control.apply({
    action: "acquire",
    clientMutationId: "one",
    ttlMs: 100,
  });
  if (first.status !== "acquired") throw new Error("not acquired");
  vi.setSystemTime(Date.now() + 101);
  expect(control.isCurrentLease(first.leaseId)).toBe(false);
  const next = control.apply({ action: "acquire", clientMutationId: "two" });
  if (next.status !== "acquired") throw new Error("not acquired");
  vi.advanceTimersByTime(200);
  expect(control.isCurrentLease(next.leaseId)).toBe(true);
  control.dispose();
  expect(vi.getTimerCount()).toBe(0);
  sessions.dispose();
});
