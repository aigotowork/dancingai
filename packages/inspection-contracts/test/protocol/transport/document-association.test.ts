import { describe, expect, it } from "vitest";
import {
  DOCUMENT_ASSOCIATION_BRIDGE_VERSION,
  DOCUMENT_ASSOCIATION_CHALLENGE_TTL_MS,
  DOCUMENT_ASSOCIATION_MESSAGES,
  DOCUMENT_PROOF_RECEIPT_TTL_MS,
  DOCUMENT_PROOF_RECEIPT_VERSION,
  isDocumentAssociationBridgeMessage,
  isDocumentAssociationChallenge,
  isDocumentAssociationChallengeCurrent,
  isDocumentProofObservedReceipt,
  isDocumentProofObservedReceiptCurrent,
  isProveRuntimeDocumentParams,
  isProveRuntimeDocumentResult,
  RPC_METHODS,
  type RpcRequest,
  validateProveRuntimeDocumentRequest,
} from "../../../src/protocol/index.js";

const challenge = { challengeId: "0123456789abcdef0123456789abcdef", issuedAt: 1_000 };
const scope = { projectId: "project:a", sessionId: "session:a" };
const request: RpcRequest = {
  id: "request:a",
  type: "request",
  sessionId: scope.sessionId,
  method: RPC_METHODS.proveRuntimeDocument,
  params: challenge,
};
const receipt = {
  version: DOCUMENT_PROOF_RECEIPT_VERSION,
  ...challenge,
  token: "opaque-receipt-token",
  generation: 3,
  origin: "https://app.example.test",
  expiresAt: challenge.issuedAt + DOCUMENT_PROOF_RECEIPT_TTL_MS,
  documentId: "chrome-document-1",
};

describe("document association public boundary", () => {
  it("validates a bounded observed receipt without accepting trusted scope", () => {
    expect(isDocumentProofObservedReceipt(receipt)).toBe(true);
    expect(isDocumentProofObservedReceiptCurrent(receipt, 1_001, 3, receipt.origin)).toBe(true);
    expect(
      isDocumentProofObservedReceiptCurrent(receipt, receipt.expiresAt, 3, receipt.origin),
    ).toBe(false);
    for (const changes of [
      { version: 2 },
      { token: "" },
      { generation: -1 },
      { origin: "" },
      { expiresAt: challenge.issuedAt + DOCUMENT_PROOF_RECEIPT_TTL_MS + 1 },
      { sessionId: "page-authored" },
      { projectId: "page-authored" },
    ])
      expect(isDocumentProofObservedReceipt({ ...receipt, ...changes })).toBe(false);
  });

  it("requires the owner generation and origin fence for currentness", () => {
    expect(isDocumentProofObservedReceiptCurrent(receipt, 1_001, 4, receipt.origin)).toBe(false);
    expect(
      isDocumentProofObservedReceiptCurrent(receipt, 1_001, 3, "https://other.example.test"),
    ).toBe(false);
    expect(
      isDocumentProofObservedReceiptCurrent(receipt, receipt.issuedAt - 1, 3, receipt.origin),
    ).toBe(false);
    expect(isDocumentProofObservedReceiptCurrent(receipt, 1_001, 3, receipt.origin)).toBe(true);
  });

  it("admits only the fixed bridge messages without scope, credentials or commands", () => {
    expect(isDocumentAssociationChallenge(challenge)).toBe(true);
    expect(isProveRuntimeDocumentParams(challenge)).toBe(true);
    for (const type of Object.values(DOCUMENT_ASSOCIATION_MESSAGES)) {
      const message = { type, version: DOCUMENT_ASSOCIATION_BRIDGE_VERSION, ...challenge };
      expect(isDocumentAssociationBridgeMessage(message)).toBe(true);
      expect(isDocumentAssociationBridgeMessage({ ...message, version: 2 })).toBe(false);
      expect(isDocumentAssociationBridgeMessage({ ...message, type: "page.proof" })).toBe(false);
      for (const field of ["scope", "projectId", "sessionId", "documentId", "token", "execute"])
        expect(isDocumentAssociationBridgeMessage({ ...message, [field]: "injected" })).toBe(false);
    }
  });

  it("accepts a correlated receipt only on the observed bridge message", () => {
    const observed = {
      type: DOCUMENT_ASSOCIATION_MESSAGES.observed,
      version: DOCUMENT_ASSOCIATION_BRIDGE_VERSION,
      ...challenge,
      receipt,
    };
    expect(isDocumentAssociationBridgeMessage(observed)).toBe(true);
    expect(
      isDocumentAssociationBridgeMessage({
        ...observed,
        type: DOCUMENT_ASSOCIATION_MESSAGES.challenge,
      }),
    ).toBe(false);
    expect(
      isDocumentAssociationBridgeMessage({
        ...observed,
        receipt: { ...receipt, challengeId: "f".repeat(32) },
      }),
    ).toBe(false);
    expect(
      isDocumentAssociationBridgeMessage({
        ...observed,
        receipt: { ...receipt, issuedAt: challenge.issuedAt + 1 },
      }),
    ).toBe(false);
    expect(
      isDocumentAssociationBridgeMessage({
        ...observed,
        receipt: { ...receipt, sessionId: "page-authored" },
      }),
    ).toBe(false);
  });

  it("rejects noncanonical challenges and timestamps that cannot have a bounded deadline", () => {
    for (const challengeId of [
      "",
      "a".repeat(31),
      "a".repeat(33),
      "A".repeat(32),
      "g".repeat(32),
      `${"a".repeat(32)}\n`,
      ` ${"a".repeat(32)}`,
    ])
      expect(isDocumentAssociationChallenge({ ...challenge, challengeId })).toBe(false);
    for (const issuedAt of [undefined, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER])
      expect(isDocumentAssociationChallenge({ ...challenge, issuedAt })).toBe(false);
    expect(isDocumentAssociationChallenge({ challengeId: challenge.challengeId })).toBe(false);
    expect(isProveRuntimeDocumentParams({ ...challenge, projectId: scope.projectId })).toBe(false);
    expect(
      isDocumentAssociationChallenge({
        ...challenge,
        issuedAt: Number.MAX_SAFE_INTEGER - DOCUMENT_ASSOCIATION_CHALLENGE_TTL_MS,
      }),
    ).toBe(true);
  });

  it("uses the original fixed deadline and rejects future, expired or invalid clock values", () => {
    expect(isDocumentAssociationChallengeCurrent(challenge, challenge.issuedAt)).toBe(true);
    expect(isDocumentAssociationChallengeCurrent(challenge, challenge.issuedAt + 4999)).toBe(true);
    expect(isDocumentAssociationChallengeCurrent(challenge, challenge.issuedAt - 1)).toBe(false);
    expect(isDocumentAssociationChallengeCurrent(challenge, challenge.issuedAt + 5000)).toBe(false);
    for (const now of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])
      expect(isDocumentAssociationChallengeCurrent(challenge, now)).toBe(false);
  });

  it("requires a canonical envelope session and exact params for the public method", () => {
    expect(validateProveRuntimeDocumentRequest(request)).toEqual({
      ok: true,
      method: RPC_METHODS.proveRuntimeDocument,
      params: challenge,
    });
    const { sessionId: _sessionId, ...unscoped } = request;
    expect(validateProveRuntimeDocumentRequest(unscoped).ok).toBe(false);
    expect(validateProveRuntimeDocumentRequest({ ...request, sessionId: " padded " }).ok).toBe(
      false,
    );
    expect(
      validateProveRuntimeDocumentRequest({ ...request, params: { ...challenge, scope } }).ok,
    ).toBe(false);
    expect(
      validateProveRuntimeDocumentRequest({
        ...request,
        method: RPC_METHODS.serverSetEventAssociation,
      }),
    ).toMatchObject({ ok: false, error: { code: "METHOD_NOT_FOUND" } });
  });

  it("correlates every outcome to the original challenge and independently trusted scope", () => {
    const outcomes = [
      { status: "matched", ...challenge, ...scope },
      { status: "not-found", ...challenge, ...scope },
      { status: "unavailable", reason: "provider-unavailable", ...challenge, ...scope },
    ];
    for (const result of outcomes) {
      expect(isProveRuntimeDocumentResult(result, challenge, scope)).toBe(true);
      for (const changes of [
        { projectId: "project:other" },
        { sessionId: "session:replacement" },
        { challengeId: "f".repeat(32) },
        { issuedAt: challenge.issuedAt + 1 },
        { documentId: "page-claimed" },
        { authorized: true },
      ])
        expect(isProveRuntimeDocumentResult({ ...result, ...changes }, challenge, scope)).toBe(
          false,
        );
      expect(
        isProveRuntimeDocumentResult(result, challenge, { ...scope, projectId: "forged" }),
      ).toBe(false);
    }
    expect(
      isProveRuntimeDocumentResult(
        { ...outcomes[0], reason: "provider-unavailable" },
        challenge,
        scope,
      ),
    ).toBe(false);
    expect(
      isProveRuntimeDocumentResult({ ...outcomes[2], reason: "page-said-so" }, challenge, scope),
    ).toBe(false);
  });

  it("keeps serialized proof correlation separate from owner freshness", () => {
    const result = { status: "matched", ...challenge, ...scope };
    expect(isProveRuntimeDocumentResult(result, challenge, scope)).toBe(true);
    expect(isDocumentAssociationChallengeCurrent(challenge, challenge.issuedAt + 5000)).toBe(false);
  });

  it("rejects hostile properties and cyclic payloads without invoking accessors", () => {
    let reads = 0;
    const hostile = { ...challenge };
    Object.defineProperty(hostile, "challengeId", {
      enumerable: true,
      get() {
        reads += 1;
        return challenge.challengeId;
      },
    });
    expect(isDocumentAssociationChallenge(hostile)).toBe(false);
    expect(isDocumentAssociationChallengeCurrent(hostile, 1000)).toBe(false);
    expect(isProveRuntimeDocumentResult({ status: "matched", ...scope }, hostile, scope)).toBe(
      false,
    );
    expect(reads).toBe(0);
    const cyclic: Record<string, unknown> = { ...challenge };
    cyclic.self = cyclic;
    expect(isDocumentAssociationChallenge(cyclic)).toBe(false);
    expect(isDocumentAssociationChallenge({ ...challenge, [Symbol("hidden")]: true })).toBe(false);
    expect(isDocumentAssociationChallenge(Object.create(challenge))).toBe(false);
  });
});
