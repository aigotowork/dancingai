import {DocumentAssociationChallengeSchema} from "../schema/transport.js";
import type { EvidenceScope } from "../evidence.js";
import {
  hasOnlyKeys,
  isCanonicalBoundedString,
  isNonNegativeSafeInteger,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import type { ReviewUnavailableReason } from "../review/availability.js";
import {
  isAbsentReviewResult,
  isReviewRecord,
  isReviewResultScope,
  matchesReviewScope,
} from "../review/validation.js";
import { RPC_ERROR_CODES, RPC_METHODS } from "./catalog.js";
import { isRpcRequest, type RpcRequest } from "./envelope.js";
import { invalidParamsResult, type RpcError } from "./errors.js";

export const DOCUMENT_ASSOCIATION_BRIDGE_VERSION = 1 as const;
export const DOCUMENT_ASSOCIATION_CHALLENGE_TTL_MS = 5000;
export const DOCUMENT_ASSOCIATION_MESSAGES = {
  challenge: "dancingai.document_challenge",
  observed: "dancingai.document_observed",
} as const;
export const DOCUMENT_PROOF_RECEIPT_VERSION = 1 as const;
export const DOCUMENT_PROOF_RECEIPT_TTL_MS = DOCUMENT_ASSOCIATION_CHALLENGE_TTL_MS;
export const MAX_DOCUMENT_PROOF_TOKEN_LENGTH = 256;
export const MAX_DOCUMENT_PROOF_ORIGIN_LENGTH = 256;
export const MAX_DOCUMENT_PROOF_DOCUMENT_ID_LENGTH = 256;

export type DocumentAssociationChallenge = import("zod").infer<typeof import("../schema/transport.js").DocumentAssociationChallengeSchema>;

/** A bounded page observation correlated to one challenge; it carries no trusted session scope. */
export interface DocumentProofObservedReceipt {
  version: typeof DOCUMENT_PROOF_RECEIPT_VERSION;
  challengeId: string;
  issuedAt: number;
  token: string;
  generation: number;
  origin: string;
  expiresAt: number;
  documentId?: string;
}

export type DocumentAssociationChallengeBridgeMessage = DocumentAssociationChallenge & {
  type: typeof DOCUMENT_ASSOCIATION_MESSAGES.challenge;
  version: typeof DOCUMENT_ASSOCIATION_BRIDGE_VERSION;
};

export type DocumentAssociationObservedBridgeMessage = DocumentAssociationChallenge & {
  type: typeof DOCUMENT_ASSOCIATION_MESSAGES.observed;
  version: typeof DOCUMENT_ASSOCIATION_BRIDGE_VERSION;
  receipt?: DocumentProofObservedReceipt;
};

export type DocumentAssociationBridgeMessage =
  | DocumentAssociationChallengeBridgeMessage
  | DocumentAssociationObservedBridgeMessage;

export type ProveRuntimeDocumentParams = DocumentAssociationChallenge;

export type ProveRuntimeDocumentResult = import("zod").infer<typeof import("../schema/transport.js").ProveRuntimeDocumentResultSchema>;

export type ProveRuntimeDocumentRequestValidation =
  | { ok: true; method: "prove_runtime_document"; params: ProveRuntimeDocumentParams }
  | { ok: false; error: RpcError };

export function checkDocumentAssociationChallengeConstraints(
  value: unknown,
): value is DocumentAssociationChallenge {
  try {
    return (
      isReviewRecord(value) &&
      hasOnlyKeys(value, ["challengeId", "issuedAt"]) &&
      hasChallengeFields(value)
    );
  } catch {
    return false;
  }
}

export function isDocumentAssociationBridgeMessage(
  value: unknown,
): value is DocumentAssociationBridgeMessage {
  try {
    if (
      !isReviewRecord(value) ||
      value.version !== DOCUMENT_ASSOCIATION_BRIDGE_VERSION ||
      !hasChallengeFields(value)
    )
      return false;
    if (value.type === DOCUMENT_ASSOCIATION_MESSAGES.challenge)
      return hasOnlyKeys(value, ["type", "version", "challengeId", "issuedAt"]);
    if (value.type !== DOCUMENT_ASSOCIATION_MESSAGES.observed) return false;
    if (hasOnlyKeys(value, ["type", "version", "challengeId", "issuedAt"])) return true;
    return (
      hasOnlyKeys(value, ["type", "version", "challengeId", "issuedAt", "receipt"]) &&
      isDocumentProofObservedReceipt(value.receipt) &&
      value.receipt.challengeId === value.challengeId &&
      value.receipt.issuedAt === value.issuedAt
    );
  } catch {
    return false;
  }
}

export function isDocumentProofObservedReceipt(
  value: unknown,
): value is DocumentProofObservedReceipt {
  try {
    if (!isReviewRecord(value) || !hasReceiptKeys(value) || !hasChallengeFields(value))
      return false;
    const issuedAt = value.issuedAt;
    if (!isNonNegativeSafeInteger(issuedAt)) return false;
    return (
      value.version === DOCUMENT_PROOF_RECEIPT_VERSION &&
      isBoundedToken(value.token) &&
      isNonNegativeSafeInteger(value.generation) &&
      isBoundedOrigin(value.origin) &&
      isNonNegativeSafeInteger(value.expiresAt) &&
      value.expiresAt > issuedAt &&
      value.expiresAt <= issuedAt + DOCUMENT_PROOF_RECEIPT_TTL_MS &&
      (!Object.hasOwn(value, "documentId") || isBoundedDocumentId(value.documentId))
    );
  } catch {
    return false;
  }
}

/** Checks expiry and the owner-supplied document generation/origin fence. */
export function isDocumentProofObservedReceiptCurrent(
  receipt: DocumentProofObservedReceipt,
  now: number,
  generation: number,
  origin: string,
): boolean {
  return (
    isDocumentProofObservedReceipt(receipt) &&
    isNonNegativeSafeInteger(now) &&
    isNonNegativeSafeInteger(generation) &&
    isBoundedOrigin(origin) &&
    receipt.generation === generation &&
    receipt.origin === origin &&
    receipt.issuedAt <= now &&
    now < receipt.expiresAt
  );
}

export function isDocumentAssociationChallengeCurrent(
  challenge: DocumentAssociationChallenge,
  now: number,
): boolean {
  return (
    checkDocumentAssociationChallengeConstraints(challenge) &&
    isNonNegativeSafeInteger(now) &&
    challenge.issuedAt <= now &&
    now - challenge.issuedAt < DOCUMENT_ASSOCIATION_CHALLENGE_TTL_MS
  );
}

export function isProveRuntimeDocumentParams(value: unknown): value is ProveRuntimeDocumentParams {
  return checkDocumentAssociationChallengeConstraints(value);
}

export function isProveRuntimeDocumentResult(
  value: unknown,
  params: ProveRuntimeDocumentParams,
  scope: EvidenceScope,
): value is ProveRuntimeDocumentResult {
  try {
    if (
      !isProveRuntimeDocumentParams(params) ||
      !isReviewResultScope(scope) ||
      !isReviewRecord(value) ||
      value.challengeId !== params.challengeId ||
      value.issuedAt !== params.issuedAt
    )
      return false;
    if (value.status === "matched")
      return (
        hasOnlyKeys(value, ["status", "projectId", "sessionId", "challengeId", "issuedAt"]) &&
        matchesReviewScope(value, scope)
      );
    return isAbsentReviewResult(value, scope, ["challengeId", "issuedAt"], true);
  } catch {
    return false;
  }
}

export function validateProveRuntimeDocumentRequest(
  request: RpcRequest,
): ProveRuntimeDocumentRequestValidation {
  try {
    if (!isRpcRequest(request)) return invalidParamsResult("Request is not valid");
    if (request.method !== RPC_METHODS.proveRuntimeDocument)
      return {
        ok: false,
        error: {
          code: RPC_ERROR_CODES.methodNotFound,
          message: "Method is not a document proof RPC",
        },
      };
    if (!isCanonicalBoundedString(request.sessionId, MAX_IDENTIFIER_LENGTH))
      return invalidParamsResult("Document proof RPC requires a canonical sessionId");
    const params: unknown = request.params;
    if (!isProveRuntimeDocumentParams(params))
      return invalidParamsResult("Invalid document proof params");
    return { ok: true, method: request.method, params };
  } catch {
    return invalidParamsResult("Invalid document proof request");
  }
}

function hasChallengeFields(value: Record<string, unknown>): boolean {
  return (
    typeof value.challengeId === "string" &&
    value.challengeId.length === 32 &&
    /^[0-9a-f]{32}$/.test(value.challengeId) &&
    isNonNegativeSafeInteger(value.issuedAt) &&
    value.issuedAt <= Number.MAX_SAFE_INTEGER - DOCUMENT_ASSOCIATION_CHALLENGE_TTL_MS
  );
}

function hasReceiptKeys(value: Record<string, unknown>): boolean {
  return hasOnlyKeys(value, [
    "version",
    "challengeId",
    "issuedAt",
    "token",
    "generation",
    "origin",
    "expiresAt",
    "documentId",
  ]);
}

function isBoundedToken(value: unknown): value is string {
  return isCanonicalBoundedString(value, MAX_DOCUMENT_PROOF_TOKEN_LENGTH);
}

function isBoundedOrigin(value: unknown): value is string {
  return isCanonicalBoundedString(value, MAX_DOCUMENT_PROOF_ORIGIN_LENGTH);
}

function isBoundedDocumentId(value: unknown): value is string {
  return isCanonicalBoundedString(value, MAX_DOCUMENT_PROOF_DOCUMENT_ID_LENGTH);
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isDocumentAssociationChallenge(value: unknown): value is DocumentAssociationChallenge {
  try {return checkDocumentAssociationChallengeConstraints(value) && DocumentAssociationChallengeSchema.safeParse(value).success;} catch {return false;}
}
