/** @aiPurpose Reject forged payload/source/authority and distinguish historical unknown preview coverage. */
import { expect, it } from "vitest";
import {
  isNetworkEvidencePayload,
  isReadNetworkEvidenceParams,
  isReadNetworkEvidenceResult,
  isReviewPreviewFact,
  RPC_METHODS,
  validateReadNetworkEvidenceRequest,
} from "../../../src/protocol/index.js";

const scope = { type: "page" as const };
it("rejects cross-scope continuation and injected authority/body", () => {
  expect(isReadNetworkEvidenceParams({ scope, projectId: "injected" })).toBe(false);
  expect(
    isReadNetworkEvidenceParams({
      scope,
      cursor: { sourceId: "s", scope: { type: "component", componentId: "c" }, afterSequence: 0 },
    }),
  ).toBe(false);
  expect(
    isNetworkEvidencePayload({
      id: "n",
      transport: "fetch",
      method: "GET",
      url: "/",
      startedAt: 0,
      outcome: "succeeded",
      body: "secret",
    }),
  ).toBe(false);
  expect(
    validateReadNetworkEvidenceRequest({
      type: "request",
      id: "r",
      method: RPC_METHODS.readNetworkEvidence,
      params: { scope },
    }).ok,
  ).toBe(false);
});
it("correlates empty finite pages and rejects false coverage or changed original source", () => {
  const authority = { projectId: "p", sessionId: "s" };
  const result = {
    status: "read",
    ...authority,
    scope,
    sourceId: "source",
    afterSequence: 0,
    throughSequence: 0,
    limit: 50,
    events: [],
    coverage: {
      partial: false,
      truncated: false,
      evicted: 0,
      oldestRetainedSequence: 1,
      limitations: ["fetch-xhr-metadata-only", "producer-redacted-and-bounded"],
    },
    nextCursor: null,
    resumeCursor: { sourceId: "source", scope, afterSequence: 0 },
  };
  expect(isReadNetworkEvidenceResult(result, { scope }, authority)).toBe(true);
  expect(isReadNetworkEvidenceResult({ ...result, sessionId: "other" }, { scope }, authority)).toBe(
    false,
  );
  expect(
    isReadNetworkEvidenceResult(
      result,
      { scope, cursor: { sourceId: "different", scope, afterSequence: 0 } },
      authority,
    ),
  ).toBe(false);
  expect(
    isReadNetworkEvidenceResult(
      { ...result, coverage: { ...result.coverage, partial: true } },
      { scope },
      authority,
    ),
  ).toBe(false);
});
it("keeps legacy coverage absence and checks every new field strictly", () => {
  const fact = { status: "captured", capturedAt: 1, value: [] };
  expect(isReviewPreviewFact(fact)).toBe(true);
  expect(
    isReviewPreviewFact({
      ...fact,
      coverage: { partial: false, truncated: true, limitations: [] },
    }),
  ).toBe(false);
  expect(
    isReviewPreviewFact({
      ...fact,
      coverage: { partial: true, truncated: false, limitations: ["evicted"], secret: 1 },
    }),
  ).toBe(false);
});
