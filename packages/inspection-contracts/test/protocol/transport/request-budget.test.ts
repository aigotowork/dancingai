import { describe, expect, it } from "vitest";
import {
  isRpcRequestBudget,
  isRuntimeCancelRequestEvent,
  isRuntimeRegistration,
  MAX_RPC_REQUEST_TIMEOUT_MS,
  PROTOCOL_VERSION,
  parseRpcMessage,
  RPC_EVENTS,
} from "../../../src/protocol/index.js";

describe("request budget wire boundary", () => {
  const budget = { timeoutMs: 25, expiresAt: 1_800_000_000_000 };
  it("accepts a bounded budget and round trips a request", () => {
    expect(isRpcRequestBudget(budget)).toBe(true);
    expect(isRpcRequestBudget({ ...budget, timeoutMs: MAX_RPC_REQUEST_TIMEOUT_MS })).toBe(true);
    const request = { id: "one", type: "request", method: "mutation", budget };
    expect(parseRpcMessage(JSON.stringify(request))).toEqual({ ok: true, message: request });
    expect(
      parseRpcMessage({ id: "registration", type: "request", method: "runtime.register" }).ok,
    ).toBe(true);
  });
  it.each([
    null,
    {},
    { ...budget, timeoutMs: 0 },
    { ...budget, timeoutMs: -1 },
    { ...budget, timeoutMs: Infinity },
    { ...budget, timeoutMs: MAX_RPC_REQUEST_TIMEOUT_MS + 1 },
    { ...budget, expiresAt: 0 },
    { ...budget, expiresAt: 1.5 },
    { ...budget, expiresAt: Number.MAX_SAFE_INTEGER + 1 },
    { ...budget, extra: true },
  ])("rejects malformed or unbounded timing: %j", (value) => {
    expect(isRpcRequestBudget(value)).toBe(false);
    expect(
      parseRpcMessage({ id: "one", type: "request", method: "mutation", budget: value }).ok,
    ).toBe(false);
  });
  it("requires current registration version and exact connection-local cancellation", () => {
    const registration = { role: "runtime", protocolVersion: PROTOCOL_VERSION, appName: "budget" };
    expect(isRuntimeRegistration(registration)).toBe(true);
    expect(isRuntimeRegistration({ ...registration, protocolVersion: 4 })).toBe(false);
    const event = {
      type: "event",
      event: RPC_EVENTS.runtimeCancelRequest,
      payload: { requestId: "forward_1" },
    };
    expect(isRuntimeCancelRequestEvent(event)).toBe(true);
    expect(isRuntimeCancelRequestEvent({ ...event, sessionId: "foreign" })).toBe(false);
    expect(isRuntimeCancelRequestEvent({ ...event, payload: { requestId: "" } })).toBe(false);
    expect(
      isRuntimeCancelRequestEvent({
        ...event,
        payload: { requestId: "forward_1", scope: "foreign" },
      }),
    ).toBe(false);
  });
});
