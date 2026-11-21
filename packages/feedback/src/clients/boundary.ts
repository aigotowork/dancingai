/** @aiPurpose Validates portable command/query envelopes while preserving original scope, outcomes and Core value contracts. */
import * as C from "../model/index.js";
import type { ClientError, QueryResult, Commands, CommandRequest, CommandKey, CommandResult, ReceiptLookup } from "./index.js";
import { object, list, oneOf, text, nonempty, positive, json, jsonObject, via, core, variant, runCheck, fail, type Check } from "./boundary-checks.js";
import { bodyCheck, aliasCheck, submitCaptureCheck, captureSubmissionCheck } from "./capture-boundary.js";

const domainCodes = { validation: true, "version-conflict": true, "invalid-transition": true, "idempotency-conflict": true, "evidence-gap": true, "not-found": true, "permission-denied": true, unsupported: true, "packet-expired": true } satisfies Record<C.DomainErrorCode, true>;
const applicationCodes = { "stage-expired": true, "stage-not-ready": true, "query-snapshot-expired": true, "query-cursor-invalid": true, "external-record-conflict": true, "alias-conflict": true, "resource-conflict": true, "identity-insufficient": true, "signature-profile-unsupported": true, "signature-profile-conflict": true } satisfies Record<C.ApplicationError["code"], true>;
const providerCodes = { unavailable: true, "schema-unsupported": true, "migration-incomplete": true, integrity: true } satisfies Record<C.ProviderError["code"], true>;
const clientCodes = { "transport-unavailable": true, "invalid-response": true, cancelled: true, "unsupported-contract": true } satisfies Record<Extract<ClientError, { kind: "client" }>["code"], true>;
const boolean = oneOf(true, false);
const domainError = object({ code: oneOf(...Object.keys(domainCodes)), message: text, retryable: boolean }, { details: json });
const clientError: Check = (input, path) => {
  json(input, path);
  const head = input as { kind?: unknown } | null;
  switch (head?.kind) {
    case "domain": return object({ kind: oneOf("domain"), error: domainError })(input, path);
    case "application": return object({ kind: oneOf("application"), code: oneOf(...Object.keys(applicationCodes)), message: text, retryable: boolean }, { details: json })(input, path);
    case "provider": return object({ kind: oneOf("provider"), code: oneOf(...Object.keys(providerCodes)), message: text, retryable: boolean })(input, path);
    case "client": return object({ kind: oneOf("client"), code: oneOf(...Object.keys(clientCodes)), message: text })(input, path);
    default: fail(path, "ClientError");
  }
};

/** @aiPurpose Validates a query envelope while preserving its exact error category. @aiUsage Supply the canonical value parser; binary values are validated by that parser without JSON coercion. */
export function parseClientQueryResult<T>(input: unknown, parseValue: (input: unknown) => C.DomainResult<T>): C.DomainResult<QueryResult<T>> {
  let parsed: T;
  const result = runCheck<QueryResult<T>>(input, (value, path) => {
    const flag = value && typeof value === "object" ? Object.getOwnPropertyDescriptor(value, "ok")?.value : undefined;
    if (flag === false) return object({ ok: oneOf(false), error: clientError })(value, path);
    object({ ok: oneOf(true), value: (raw, valuePath) => {
      const decoded = parseValue(raw);
      if (!decoded.ok) fail(valuePath, decoded.error.message);
      parsed = decoded.value;
    } })(value, path);
  }, false);
  return result.ok && result.value.ok ? { ok: true, value: { ok: true, value: parsed! } } : result;
}

const mutationId = via(C.asClientMutationId);
const annotationId = via(C.asAnnotationId);
const reviewId = via(C.asReviewId);
const evidenceIds = list(via(C.asEvidenceId));
const precondition = { reviewId, expectedVersion: positive, observedMembers: list(object({ annotationId, version: positive, targetRevisionId: via(C.asRevisionId) })) };
const basis = object({ packetId: via(C.asPacketId), itemId: via(C.asItemId), annotationVersion: positive });
const initialReview: Check = (input, path) => {
  core("review")(input, path);
  const review = input as C.Review;
  if (review.status !== "draft" || review.version !== 1 || review.annotationIds.length !== 0) fail(path, "empty draft Review at version 1");
  if (["submittedSnapshot", "submittedAt", "submittedBy"].some(field => Object.hasOwn(review, field))) fail(path, "Review without submission fields");
};
const commands = {
  initializeProject: object({ clientMutationId: mutationId, initialization: core("projectInitialization") }),
  registerSource: object({ clientMutationId: mutationId, source: core("sourceRegistration") }),
  createReview: object({ clientMutationId: mutationId, review: initialReview }),
  submitCapture: submitCaptureCheck,
  editBody: object({ clientMutationId: mutationId, annotationId, expectedVersion: positive, body: bodyCheck }),
  setReviewMembers: object({ clientMutationId: mutationId, ...precondition }),
  submitReview: object({ clientMutationId: mutationId, ...precondition }),
  createPacket: object({ clientMutationId: mutationId, reviewId, readPolicy: oneOf("embedded-evidence", "on-demand-evidence", "hybrid") }),
  appendMessage: (value: unknown, path: string) => {
    const common = { clientMutationId: mutationId, threadId: via(C.asThreadId), expectedVersion: positive, text };
    const optional = { inReplyTo: via(C.asMessageId), evidenceIds };
    variant("kind", {
      "ai-response": object({ ...common, kind: oneOf("ai-response"), basis }, optional),
      comment: object({ ...common, kind: oneOf("comment") }, { ...optional, basis }),
      "processing-note": object({ ...common, kind: oneOf("processing-note") }, { ...optional, basis }),
      system: object({ ...common, kind: oneOf("system") }, { ...optional, basis }),
    })(value, path);
  },
  transitionAnnotation: object({ clientMutationId: mutationId, annotationId, expectedVersion: positive, action: oneOf("submit", "start-processing", "processing-succeeded", "processing-failed", "archive") }),
  recordResolution: object({ clientMutationId: mutationId, annotationId, expectedVersion: positive, outcome: oneOf("verified", "reopened"), summary: text, evidenceIds }),
  applyTargetResolution: object({ clientMutationId: mutationId, annotationId, expectedVersion: positive, resolution: core("resolution"), observedRevision: core("revision") }),
  appendResourceAlias: object({ clientMutationId: mutationId, resourceId: via(C.asResourceId), claim: aliasCheck, alias: nonempty, continuity: jsonObject }),
} satisfies Record<keyof Commands, Check>;

const values = {
  initializeProject: core("projectInitialization"),
  registerSource: core("sourceRegistration"),
  createReview: initialReview,
  submitCapture: captureSubmissionCheck,
  editBody: core("annotation"),
  setReviewMembers: core("review"),
  submitReview: object({ review: core("review"), annotations: list(core("annotation")) }),
  createPacket: core("packet"),
  appendMessage: core("thread"),
  transitionAnnotation: core("annotation"),
  recordResolution: object({ annotation: core("annotation"), record: core("resolutionRecord") }),
  applyTargetResolution: core("annotation"),
  appendResourceAlias: object({ resource: core("resourceRef"), bindingVersion: positive }),
} satisfies Record<keyof Commands, Check>;

const keyCheck = object({ projectId: via(C.asProjectId), actorId: via(C.asActorId), operation: oneOf(...Object.keys(commands)), clientMutationId: mutationId });

/** @aiPurpose Validates a command key for internal invocation helpers. @aiUsage It checks identity shape only; facade binding and permissions belong to Product. */
export function parseCommandKey<K extends keyof Commands>(key: CommandKey<K>): C.DomainResult<CommandKey<K>> { return runCheck(key, keyCheck); }

function matchingKey<K extends keyof Commands>(expected: CommandKey<K>): Check {
  return (input, path) => {
    keyCheck(input, path);
    const actual = input as CommandKey<K>;
    if (actual.projectId !== expected.projectId || actual.actorId !== expected.actorId || actual.operation !== expected.operation || actual.clientMutationId !== expected.clientMutationId) fail(path, "the original command key");
  };
}

function checkValueScope(operation: keyof Commands, input: unknown, key: CommandKey<keyof Commands>, path: string): void {
  let scopes: ReadonlyArray<C.ProjectId>;
  switch (operation) {
    case "initializeProject": {
      const result = C.parseContract("initializeProjectInput", { key, initialization: input });
      if (!result.ok) fail(path, result.error.message);
      return;
    }
    case "createReview": {
      const review = input as C.Review;
      scopes = [review.projectId];
      if (review.createdBy.actorId !== key.actorId) fail(path, "Review created by the bound actor");
      break;
    }
    case "submitCapture": {
      const value = input as Commands["submitCapture"]["value"];
      scopes = [value.capture.resource.projectId, value.capture.draft.annotation.projectId];
      break;
    }
    case "submitReview": {
      const value = input as Commands["submitReview"]["value"];
      scopes = [value.review.projectId, ...value.annotations.map(annotation => annotation.projectId)];
      break;
    }
    case "recordResolution": {
      const value = input as Commands["recordResolution"]["value"];
      scopes = [value.annotation.projectId];
      if (value.record.annotationId !== value.annotation.annotationId) fail(path, "resolution record for returned annotation");
      break;
    }
    case "appendResourceAlias": scopes = [(input as Commands["appendResourceAlias"]["value"]).resource.projectId]; break;
    default: scopes = [(input as { projectId: C.ProjectId }).projectId];
  }
  if (scopes.some(scope => scope !== key.projectId)) fail(path, "command value in original project scope");
}

function receiptCheck<K extends keyof Commands>(key: CommandKey<K>): Check {
  return object({ key: matchingKey(key), requestSignature: nonempty, value: (input, path) => {
    values[key.operation](input, path);
    checkValueScope(key.operation, input, key, path);
  }, expiresAt: via(C.asIsoDateTime), replayed: boolean });
}

/** @aiPurpose Validates a fixed command request and optionally its original bound key. @aiUsage Supply expectedKey at scoped creation/registration boundaries; the two-argument form checks shape/initial state only, and Product still owns permission and authoritative prerequisites. */
export function parseClientCommandRequest<K extends keyof Commands>(operation: K, input: unknown, expectedKey?: CommandKey<NoInfer<K>>): C.DomainResult<CommandRequest<K>> {
  return runCheck(input, (value, path) => {
    if (!Object.hasOwn(commands, operation)) fail(path, "known command");
    commands[operation](value, path);
    if (expectedKey !== undefined) {
      keyCheck(expectedKey, "$expectedKey");
      const request = value as CommandRequest<K>;
      if (expectedKey.operation !== operation || expectedKey.clientMutationId !== request.clientMutationId) fail(path, "request matching the original command key");
      if (operation === "createReview") checkValueScope(operation, (value as CommandRequest<"createReview">).review, expectedKey, `${path}.review`);
      if (operation === "registerSource") checkValueScope(operation, (value as CommandRequest<"registerSource">).source, expectedKey, `${path}.source`);
      if (operation === "initializeProject") checkValueScope(operation, (value as CommandRequest<"initializeProject">).initialization, expectedKey, `${path}.initialization`);
    }
  });
}

/** @aiPurpose Validates committed/rejected/unknown responses against the original command identity. @aiUsage A failed parse after dispatch means an invalid response, never proof that a write was rejected. */
export function parseClientCommandResult<K extends keyof Commands>(expectedKey: CommandKey<K>, input: unknown): C.DomainResult<CommandResult<K>> {
  return runCheck(input, (value, path) => {
    keyCheck(expectedKey, "$expectedKey");
    variant("status", {
      committed: object({ status: oneOf("committed"), receipt: receiptCheck(expectedKey) }),
      rejected: object({ status: oneOf("rejected"), error: clientError }),
      unknown: object({ status: oneOf("unknown"), key: matchingKey(expectedKey), cause: oneOf("transport", "cancelled", "invalid-response", "commit-unconfirmed") }),
    })(value, path);
  });
}

/** @aiPurpose Validates operation-specific receipt lookup without treating absence as rollback. @aiUsage Compose with parseClientQueryResult and retain the original request/key for every inconclusive result. */
export function parseClientReceiptLookup<K extends keyof Commands>(expectedKey: CommandKey<K>, input: unknown): C.DomainResult<ReceiptLookup<K>> {
  return runCheck(input, (value, path) => {
    keyCheck(expectedKey, "$expectedKey");
    variant("status", {
      found: object({ status: oneOf("found"), receipt: receiptCheck(expectedKey) }),
      "not-found": object({ status: oneOf("not-found"), key: matchingKey(expectedKey) }, { replaySafeUntil: via(C.asIsoDateTime) }),
      expired: object({ status: oneOf("expired"), key: matchingKey(expectedKey) }),
      unavailable: object({ status: oneOf("unavailable"), key: matchingKey(expectedKey), reason: text }),
    })(value, path);
  });
}
