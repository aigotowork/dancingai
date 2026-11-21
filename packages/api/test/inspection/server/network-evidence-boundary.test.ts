/** @aiPurpose Reject unscoped reads and forged runtime responses before crossing the relay boundary. */

import { RPC_METHODS, type RpcRequest } from "@dancingai/inspection-contracts/protocol";
import { expect, it } from "vitest";
import {
  prepareRuntimeReviewRequest,
  validateRuntimeReviewResult,
} from "../../../src/inspection/server/runtime/review-boundary.js";

it("requires explicit scope/session and validates the original result authority", () => {
  const request: RpcRequest = {
    type: "request",
    id: "read",
    method: RPC_METHODS.readNetworkEvidence,
    sessionId: "s",
    params: { scope: { type: "page" } },
  };
  expect(prepareRuntimeReviewRequest(request)).toEqual({ ok: true, request });
  expect(
    prepareRuntimeReviewRequest({
      ...request,
      params: { scope: { type: "page" }, projectId: "injected" },
    }).ok,
  ).toBe(false);
  const { sessionId: _session, ...unscoped } = request;
  expect(prepareRuntimeReviewRequest(unscoped).ok).toBe(false);
  const scope = { projectId: "p", sessionId: "s" };
  expect(
    validateRuntimeReviewResult(
      request,
      { status: "unavailable", ...scope, reason: "source-changed" },
      scope,
    ),
  ).toBeUndefined();
  expect(
    validateRuntimeReviewResult(
      request,
      { status: "unavailable", ...scope, sessionId: "other", reason: "source-changed" },
      scope,
    ),
  ).toMatchObject({ code: "INTERNAL_ERROR" });
});
