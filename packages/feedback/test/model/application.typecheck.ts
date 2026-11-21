import "./source-registration.typecheck.js";
import { asByteDigest, canonicalJson, parseContract } from "@dancingai/feedback/history-model";
import type {
  ApplicationError, ApplicationResult, ByteDigest, ByteManifest, CaptureCommitValue, CommitOutcome,
  DomainError, Evidence, EvidenceStore, FrozenAnnotation, JsonValue, Lookup, MetadataRepository,
  MutationKey, ProjectId, ProviderError, ReceiptLookup,
} from "@dancingai/feedback/history-model";
// @ts-expect-error The incomplete graph-persistence façade is removed, not a second authoritative saveDraft.
import type { CoreUseCases, HistoricalReadPort, EvidenceReadPort } from "@dancingai/feedback/history-model";

/** @aiPurpose Checks exact historical lookup and explicit outage branches. @aiUsage A successful absent is the only branch that can become a missing historical item. */
export async function historyConsumer(repo: MetadataRepository, projectId: ProjectId, snapshot: FrozenAnnotation) {
  const result = await repo.read(projectId, view => view.annotationVersion(snapshot));
  if (!result.ok) return { status: "failed" as const, error: result.error };
  if (result.value.status === "absent") return { status: "gap" as const, snapshot };
  return { status: "found" as const, value: result.value.value };
}

/** @aiPurpose Checks narrowing of provider, application and unchanged domain errors. @aiUsage These declarations do not implement recovery or a storage adapter. */
export function failureConsumer(result: ApplicationResult<Lookup<Evidence>>): string {
  if (result.ok) return result.value.status;
  if (!("kind" in result.error)) return `domain:${result.error.code}`;
  return `${result.error.kind}:${result.error.code}`;
}

/** @aiPurpose Exercises canonical ports and invalid combinations through the public entry. @aiUsage Compile only; no actual commit, upload or provider is created here. */
export function checkApplicationTypes(repo: MetadataRepository, store: EvidenceStore, key: MutationKey, manifest: ByteManifest, outcome: CommitOutcome<CaptureCommitValue>, receipt: ReceiptLookup<CaptureCommitValue>) {
  const provider: ProviderError = { kind: "provider", code: "unavailable", message: "Unavailable", retryable: true };
  const application: ApplicationError = { kind: "application", code: "stage-expired", message: "Restage same immutable attachment", retryable: true };
  const absent: ApplicationResult<Lookup<Evidence>> = { ok: true, value: { status: "absent" } };
  const outage: ApplicationResult<Lookup<Evidence>> = { ok: false, error: provider };
  const unknown: CommitOutcome<CaptureCommitValue> = { status: "unknown", key, reason: "Commit response lost" };
  if (outcome.status === "unknown") {
    // @ts-expect-error Unknown is not a successful receipt, regardless of retryable errors.
    outcome.receipt;
  }
  if (receipt.status === "expired") {
    // @ts-expect-error Expiry carries no rollback proof or permission to allocate a new mutation.
    receipt.notCommitted;
  }
  // @ts-expect-error Provider failure is not a pure domain failure.
  const domain: DomainError = provider;
  // @ts-expect-error Stage prerequisites are not provider failures.
  const stageProvider: ProviderError = application;
  // @ts-expect-error Bare digest templates do not validate 64 lowercase hexadecimal digits.
  const digest: ByteDigest = "sha256:deadbeef";
  // @ts-expect-error Byte arrays are not JSON values; providers must also check runtime receipts.
  const nonJson: JsonValue = new Uint8Array([1]);
  // @ts-expect-error Read outages cannot be authoritative Lookup.absent.
  const falseAbsence: Lookup<Evidence> = outage;
  // @ts-expect-error No bare saveDraft façade claims complete graph persistence.
  repo.saveDraft;
  // @ts-expect-error Adapter finalize/abandon/GC are not application-required port methods.
  store.finalize;
  const safe: JsonValue = { signature: canonicalJson({ test: true }), manifest };
  const parsed = parseContract("byteManifest", manifest);
  return { provider, application, absent, outage, unknown, domain, stageProvider, digest, nonJson, falseAbsence, safe, parsed, digestAgain: asByteDigest(manifest.digest) };
}
