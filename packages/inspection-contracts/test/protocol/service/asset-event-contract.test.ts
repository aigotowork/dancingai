import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  createExternalActivitySigningInput,
  EXTERNAL_ACTIVITY_HEADERS,
  type ExternalActivityEvent,
  isExternalActivityEvent,
  isExternalActivityHeaders,
  isGetIssueScreenshotResult,
  isIssueAssetProducerResult,
  isPersistedIssueAsset,
  isSaasResponse,
  isSaasResult,
  MAX_ISSUE_ASSET_BYTES,
  MAX_ISSUE_SCREENSHOT_BASE64_LENGTH,
  MAX_RPC_MESSAGE_LENGTH,
  type PersistedIssueAsset,
  parseRpcMessage,
  RPC_METHODS,
  type SaasRequest,
  serializeExternalActivityEvent,
  validateSaasHttpRequest,
  validateSaasRequest,
} from "../../../src/protocol/index.js";

const locator = {
  projectId: "project:one",
  reviewSessionId: "review:one",
  runtimeSessionId: "runtime:original",
  issueId: "issue:one",
  referenceId: "screenshot:one",
};
const asset: PersistedIssueAsset = {
  ...locator,
  assetId: "asset:opaque",
  availability: "ready",
  mimeType: "image/png",
  sha256: "a".repeat(64),
  byteLength: 3,
  width: 1,
  height: 1,
  capturedAt: 10,
};
const selector = { ...locator, assetId: asset.assetId };
const context = { projectId: locator.projectId, asset };
const read = { ...selector, status: "found", asset, base64: "AAAA" };
const request: SaasRequest<"server.read_issue_asset"> = {
  id: "read:one",
  type: "request",
  method: RPC_METHODS.readIssueAsset,
  params: selector,
};
const producer = {
  status: "found",
  projectId: locator.projectId,
  sessionId: locator.runtimeSessionId,
  issueId: locator.issueId,
  referenceId: locator.referenceId,
  mimeType: "image/png",
  width: 1,
  height: 1,
  capturedAt: 10,
  base64: "AAAA",
};

function reads(value: unknown, captured = context) {
  return isSaasResult(RPC_METHODS.readIssueAsset, value, selector, captured);
}
describe("persisted original Issue assets", () => {
  it("routes explicit server methods without a live session and rejects runtime/route mismatch", () => {
    const cases = [
      [RPC_METHODS.persistIssueScreenshot, "persist", { ...locator, mutationId: "persist:one" }],
      [RPC_METHODS.getIssueAsset, "get", locator],
      [RPC_METHODS.readIssueAsset, "read", selector],
      [RPC_METHODS.removeIssueAsset, "remove", { ...selector, mutationId: "remove:one" }],
    ] as const;
    for (const [method, path, params] of cases) {
      const input = { ...request, method, params };
      expect(validateSaasRequest(input, "client").ok).toBe(true);
      expect(validateSaasHttpRequest(input, "POST", `/api/v1/issue-assets/${path}`).ok).toBe(true);
      expect(validateSaasRequest(input, "runtime").ok).toBe(false);
      expect(validateSaasRequest({ ...input, sessionId: "replacement" }, "client").ok).toBe(false);
      expect(validateSaasHttpRequest(input, "GET", `/api/v1/issue-assets/${path}`).ok).toBe(false);
      expect(validateSaasHttpRequest(input, "POST", "/api/v1/projects/get").ok).toBe(false);
      for (const key of Object.keys(params)) {
        expect(
          validateSaasRequest({ ...input, params: { ...params, [key]: "" } }, "client").ok,
        ).toBe(false);
        expect(
          validateSaasRequest({ ...input, params: { ...params, [key]: "x".repeat(257) } }, "client")
            .ok,
        ).toBe(false);
      }
      expect(
        validateSaasRequest({ ...input, params: { ...params, base64: "AAAA" } }, "client").ok,
      ).toBe(false);
    }
  });
  it("preserves all original selectors, immutable descriptors and pending request identity", () => {
    expect(reads(read)).toBe(true);
    expect(
      isSaasResult(RPC_METHODS.readIssueAsset, read, selector, { projectId: locator.projectId }),
    ).toBe(false);
    for (const key of Object.keys(locator)) {
      expect(reads({ ...read, [key]: "foreign" })).toBe(false);
      expect(reads({ ...read, asset: { ...asset, [key]: "foreign" } })).toBe(false);
    }
    const changes = {
      assetId: "other",
      availability: "staging",
      mimeType: "image/webp",
      sha256: "b".repeat(64),
      byteLength: 6,
      width: 2,
      height: 2,
      capturedAt: 11,
    };
    for (const [key, value] of Object.entries(changes))
      expect(reads({ ...read, asset: { ...asset, [key]: value } })).toBe(false);
    expect(reads(read, { ...context, projectId: "other" })).toBe(false);
    expect(reads({ ...read, assetId: "other" })).toBe(false);
    const response = { id: request.id, type: "response", ok: true, result: read };
    expect(isSaasResponse(response, request, context)).toBe(true);
    expect(isSaasResponse({ ...response, id: "stale" }, request, context)).toBe(false);
    expect(isSaasResponse({ ...response, sessionId: "replacement" }, request, context)).toBe(false);
  });
  it("keeps metadata, typed absence and unavailable storage distinct from successful bytes", () => {
    const persist = { ...locator, mutationId: "m" };
    expect(
      isSaasResult(
        RPC_METHODS.persistIssueScreenshot,
        { ...persist, status: "stored", asset },
        persist,
        context,
      ),
    ).toBe(true);
    for (const reason of ["session-unavailable", "artifact-unavailable", "storage-unavailable"]) {
      expect(
        isSaasResult(
          RPC_METHODS.persistIssueScreenshot,
          { ...persist, status: "unavailable", reason },
          persist,
          context,
        ),
      ).toBe(true);
    }
    expect(
      isSaasResult(
        RPC_METHODS.persistIssueScreenshot,
        { ...persist, status: "stored", asset, mutationId: "wrong" },
        persist,
        context,
      ),
    ).toBe(false);
    expect(
      isSaasResult(
        RPC_METHODS.getIssueAsset,
        { ...locator, status: "found", asset },
        locator,
        context,
      ),
    ).toBe(true);
    expect(
      isSaasResult(
        RPC_METHODS.getIssueAsset,
        { ...locator, status: "not-found" },
        locator,
        context,
      ),
    ).toBe(true);
    for (const value of [
      { ...selector, status: "not-found" },
      { ...selector, status: "unavailable", reason: "object-unavailable" },
      { ...selector, status: "unavailable", reason: "storage-unavailable" },
    ]) {
      expect(reads(value)).toBe(true);
      expect(reads({ ...value, asset })).toBe(false);
    }
    expect(reads({ ...selector, status: "unavailable", reason: "session-unavailable" })).toBe(
      false,
    );
    const remove = { ...selector, mutationId: "remove" };
    expect(
      isSaasResult(RPC_METHODS.removeIssueAsset, { ...remove, status: "removed" }, remove, context),
    ).toBe(true);
    expect(
      isSaasResult(
        RPC_METHODS.removeIssueAsset,
        { ...remove, status: "removed", mutationId: "wrong" },
        remove,
        context,
      ),
    ).toBe(false);
  });
  it("enforces exact descriptor keys and finite media/size/dimension bounds", () => {
    expect(isPersistedIssueAsset(asset)).toBe(true);
    for (const change of [
      { byteLength: 0 },
      { byteLength: MAX_ISSUE_ASSET_BYTES + 1 },
      { width: 4097 },
      { height: 0 },
      { width: 4096, height: 4096 },
      { capturedAt: -1 },
      { capturedAt: Infinity },
      { sha256: "A".repeat(64) },
      { mimeType: "image/jpeg" },
      { availability: "deleting" },
      { url: "https://bucket/image" },
      { key: "/private/image" },
    ])
      expect(isPersistedIssueAsset({ ...asset, ...change })).toBe(false);
    let getterReads = 0;
    const hostile = { ...asset };
    Object.defineProperty(hostile, "width", {
      get() {
        getterReads++;
        return 1;
      },
    });
    expect(isPersistedIssueAsset(hostile)).toBe(false);
    expect(getterReads).toBe(0);
    const symbol = { ...asset, [Symbol("private")]: "secret" };
    expect(isPersistedIssueAsset(symbol)).toBe(false);
  });
  it("rejects malformed, noncanonical padding, length mismatch and oversized base64", () => {
    for (const base64 of [
      "",
      "A",
      "A===",
      "AA=A",
      "AA A",
      "AAAA\n",
      "AA-_",
      "AB==",
      "AAB=",
      "AAAA====",
      "A".repeat(MAX_ISSUE_SCREENSHOT_BASE64_LENGTH + 4),
    ])
      expect(reads({ ...read, base64 })).toBe(false);
    for (const [base64, byteLength] of [
      ["AA==", 1],
      ["AAA=", 2],
      ["AAAA", 3],
    ] as const) {
      const expected = { ...asset, byteLength };
      expect(reads({ ...read, asset: expected, base64 }, { ...context, asset: expected })).toBe(
        true,
      );
    }
    expect(reads({ ...read, base64: "AAA=" })).toBe(false);
  });
  it("roundtrips the maximal byte result through the unchanged RPC envelope budget", () => {
    const expected = { ...asset, byteLength: MAX_ISSUE_ASSET_BYTES, width: 2048, height: 2048 };
    const result = {
      ...read,
      asset: expected,
      base64: "A".repeat(MAX_ISSUE_SCREENSHOT_BASE64_LENGTH),
    };
    const response = { id: request.id, type: "response", ok: true, result };
    const wire = JSON.stringify(response);
    expect(wire.length).toBeLessThan(MAX_RPC_MESSAGE_LENGTH);
    expect(parseRpcMessage(wire).ok).toBe(true);
    expect(isSaasResponse(JSON.parse(wire), request, { ...context, asset: expected })).toBe(true);
  });
  it("reuses the original live getter and adds project correlation without accepting replacement evidence", () => {
    const params = { issueId: locator.issueId, referenceId: locator.referenceId };
    expect(isGetIssueScreenshotResult(producer, params, locator.runtimeSessionId)).toBe(true);
    expect(isIssueAssetProducerResult(producer, locator)).toBe(true);
    for (const change of [
      { projectId: "wrong" },
      { sessionId: "replacement" },
      { referenceId: "wrong" },
      { issueId: "wrong" },
      { status: "unavailable" },
    ])
      expect(isIssueAssetProducerResult({ ...producer, ...change }, locator)).toBe(false);
    expect(
      isGetIssueScreenshotResult(
        { ...producer, assetId: "extra" },
        params,
        locator.runtimeSessionId,
      ),
    ).toBe(false);
  });
});
const event: ExternalActivityEvent = {
  version: 1,
  deliveryId: "delivery:one",
  eventId: "activity:one",
  projectId: "project:one",
  type: "issue-retained",
  committedAt: 1700000000000,
  reviewSessionId: "review:one",
};
const canonicalBody =
  '{"version":1,"deliveryId":"delivery:one","eventId":"activity:one","projectId":"project:one","type":"issue-retained","committedAt":1700000000000,"reviewSessionId":"review:one"}';
describe("minimized signed external activity", () => {
  it("produces exact deterministic bytes and stable retry identities", () => {
    expect(serializeExternalActivityEvent(event)).toBe(canonicalBody);
    expect(
      serializeExternalActivityEvent(
        Object.fromEntries(Object.entries(event).reverse()) as unknown as ExternalActivityEvent,
      ),
    ).toBe(canonicalBody);
    const input = createExternalActivitySigningInput(event, 1700000001000);
    expect(input).toBe(`1700000001000.${canonicalBody}`);
    expect(createHmac("sha256", "fixture-signing-key").update(input, "utf8").digest("hex")).toBe(
      "a67482c8863f788fc735b33c1c6401e6e6bc927807b901b02e102c6c60a01c46",
    );
    const retry = createExternalActivitySigningInput(event, 1700000002000);
    expect(retry).toBe(`1700000002000.${canonicalBody}`);
    expect(retry).not.toBe(input);
    expect(() => createExternalActivitySigningInput(event, event.committedAt - 1)).toThrow();
  });
  it("rejects secret/body injection, malformed version/types and oversized identities", () => {
    for (const change of [
      { actorId: "actor" },
      { requestId: "request" },
      { secret: "secret" },
      { base64: "AAAA" },
      { url: "https://destination" },
      { version: 2 },
      { type: "Bad Type" },
      { type: "x".repeat(65) },
      { committedAt: Infinity },
      { deliveryId: "x".repeat(257) },
      { reviewSessionId: undefined },
    ]) {
      expect(isExternalActivityEvent({ ...event, ...change })).toBe(false);
      expect(() =>
        serializeExternalActivityEvent({ ...event, ...change } as ExternalActivityEvent),
      ).toThrow();
    }
    expect(isExternalActivityEvent({ ...event, type: "future.valid-event" })).toBe(true);
  });
  it("validates exact normalized signature headers without claiming authenticity", () => {
    const headers = {
      [EXTERNAL_ACTIVITY_HEADERS.timestamp]: "1700000001000",
      [EXTERNAL_ACTIVITY_HEADERS.keyId]: "key_1",
      [EXTERNAL_ACTIVITY_HEADERS.signature]: `v1=${"a".repeat(64)}`,
    };
    expect(isExternalActivityHeaders(headers)).toBe(true);
    for (const timestamp of ["01700000001000", "+1", "-1", "1.0", "1e3", "9007199254740992", "1,2"])
      expect(
        isExternalActivityHeaders({ ...headers, [EXTERNAL_ACTIVITY_HEADERS.timestamp]: timestamp }),
      ).toBe(false);
    for (const signature of [
      `v2=${"a".repeat(64)}`,
      `v1=${"A".repeat(64)}`,
      "v1=abc",
      "a".repeat(64),
    ])
      expect(
        isExternalActivityHeaders({ ...headers, [EXTERNAL_ACTIVITY_HEADERS.signature]: signature }),
      ).toBe(false);
    expect(
      isExternalActivityHeaders({
        ...headers,
        [EXTERNAL_ACTIVITY_HEADERS.keyId]: "key\r\ninjected",
      }),
    ).toBe(false);
    expect(isExternalActivityHeaders({ ...headers, extra: "secret" })).toBe(false);
  });
});
