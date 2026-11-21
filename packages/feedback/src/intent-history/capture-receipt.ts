/** @aiPurpose Shares the original capture projection and receipt validation without Node dependencies. */
import * as C from "../model/index.js";
import type * as Client from "../clients/index.js";
import { parseClientCommandRequest, parseClientCommandResult } from "../clients/index.js";
import type { ProjectScope } from "../scope.js";
import { commandKey } from "./command-values.js";

class CaptureFailure extends Error {
  constructor(readonly failure: C.OperationError) {
    super(failure.message);
  }
}

function invalid(message: string, code: C.DomainErrorCode = "validation"): never {
  throw new CaptureFailure({ code, message, retryable: false });
}

function value<T>(result: C.ApplicationResult<T>): T {
  if (!result.ok) throw new CaptureFailure(result.error);
  return result.value;
}

function json(input: unknown): C.JsonObject {
  if (!C.isJsonObject(input)) invalid("Capture facts must be plain JSON objects");
  return input;
}
function equal(a: unknown, b: unknown): boolean {
  return C.canonicalJson(json(a)) === C.canonicalJson(json(b));
}
function indexBy<T>(facts: ReadonlyArray<T>, key: (fact: T) => string): Map<string, T> {
  const result = new Map<string, T>();
  for (const fact of facts) {
    const local = key(fact);
    if (typeof local !== "string" || !local.trim() || result.has(local))
      invalid("Capture keys must be nonempty and unique");
    result.set(local, fact);
  }
  return result;
}

function byteManifest(mediaType: string, representation: Client.ByteRepresentation): C.ByteManifest {
  if (representation.digest.algorithm !== "sha256") invalid("Only sha256 manifests are supported");
  return value(
    C.parseContract("byteManifest", {
      digest: `sha256:${representation.digest.value}`,
      mediaType,
      byteLength: representation.byteLength,
      representation: representation.representation,
    }),
  );
}

function scopeStage(scope: ProjectScope, key: Client.AttachmentStageKey): void {
  json(key);
  if (
    key.mutation.projectId !== scope.projectId ||
    key.mutation.actorId !== scope.actor.actorId ||
    key.mutation.operation !== "submitCapture"
  )
    invalid("Attachment scope differs from the project, actor or operation");
  C.asClientMutationId(key.mutation.clientMutationId);
  if (!key.captureId?.trim() || !key.evidenceKey?.trim()) invalid("Attachment capture/evidence keys are required");
}

function claims(
  input: Client.CommandRequest<"submitCapture">,
  scope: ProjectScope,
): Map<string, Client.AttachmentStageReceipt> {
  const result = indexBy(input.stages, (receipt) => receipt.evidenceKey);
  const acquired = input.graph.evidence.filter((fact) => fact.state === "acquired");
  if (result.size !== acquired.length) invalid("Exactly one stage receipt is required per acquired evidence");
  for (const fact of acquired) {
    const receipt = result.get(fact.evidenceKey);
    if (!receipt) invalid("Acquired evidence is not staged");
    scopeStage(scope, receipt.stageKey);
    if (
      receipt.stageKey.mutation.clientMutationId !== input.clientMutationId ||
      receipt.stageKey.captureId !== input.graph.captureId ||
      receipt.stageKey.evidenceKey !== fact.evidenceKey ||
      receipt.projectId !== scope.projectId ||
      receipt.captureId !== input.graph.captureId ||
      receipt.evidenceKey !== fact.evidenceKey
    )
      invalid("Attachment receipt does not belong to this frozen command");
    if (!equal(receipt.manifest, byteManifest(fact.mediaType, fact.bytes)))
      invalid("Attachment receipt manifest differs from captured bytes");
    if (!equal({ redactions: fact.redactions ?? [] }, { redactions: fact.bytes.redactions }))
      invalid("Evidence and byte redactions differ");
  }
  return result;
}

/** @aiPurpose Validates original attachment claims for both capture execution and receipt recovery. @aiUsage Preserve the frozen command and scope; validation does not inspect providers or bytes. */
export function captureClaims(
  input: Client.CommandRequest<"submitCapture">,
  scope: ProjectScope,
): C.ApplicationResult<Map<string, Client.AttachmentStageReceipt>> {
  try {
    return { ok: true, value: claims(input, scope) };
  } catch (error) {
    if (error instanceof CaptureFailure) return { ok: false, error: error.failure };
    throw error;
  }
}

/** @aiPurpose Projects the one existing submitCapture semantic payload. @aiUsage Exclude only the mutation ID and replaceable stage receipts; every other frozen fact remains signed. */
export function capturePayload(input: Client.CommandRequest<"submitCapture">): C.JsonObject {
  const { stages: _stages, clientMutationId: _mutation, ...semantic } = input;
  return json(semantic);
}

/** @aiPurpose Verifies a capture receipt against its original frozen command and bound scope. @aiUsage Inject a scope-bound callback into recovery consumers; share the mutation projection instead of copying its stage-exclusion policy. */
export function verifyCaptureReceipt(
  scope: ProjectScope,
  input: Client.CommandRequest<"submitCapture">,
  receipt: Client.CommandReceipt<"submitCapture">,
): C.DomainResult<void> {
  const parsed = parseClientCommandRequest("submitCapture", input);
  if (!parsed.ok) return parsed;
  try {
    claims(parsed.value, scope);
  } catch (error) {
    return {
      ok: false,
      error: {
        code: "validation",
        message: error instanceof Error ? error.message : "Invalid original attachment scope",
        retryable: false,
      },
    };
  }
  const expected = commandKey(scope, "submitCapture", parsed.value.clientMutationId);
  const decoded = parseClientCommandResult(expected, { status: "committed", receipt });
  if (!decoded.ok) return decoded;
  if (receipt.requestSignature !== C.canonicalJson(capturePayload(parsed.value)))
    return {
      ok: false,
      error: {
        code: "idempotency-conflict",
        message: "Capture receipt does not match the original frozen command",
        retryable: false,
      },
    };
  return { ok: true, value: undefined };
}
