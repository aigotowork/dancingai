/** @aiPurpose Read the original CLI import envelopes, requests and byte files without execution or writer ownership. */
import {constants} from 'node:fs';
import {open} from 'node:fs/promises';
import {isAbsolute, join} from 'node:path';
import {canonicalJson, isJsonValue, parseContract} from '@dancingai/feedback/history-model';
import type {ActorRef, ByteManifest, ProjectId} from '@dancingai/feedback/history-model';
import {parseClientCommandRequest} from '@dancingai/feedback/clients';
import type {CommandKey, CommandRequest, CommandReceipt} from '@dancingai/feedback/clients';
import {SOURCE_SDK_CONTRACT_VERSION} from '../../src/index.js';
import type {SourceBinding, SourceDescriptor} from '../../src/index.js';
import {hashBytes} from '../../src/node.js';
import {InputFailure} from './native-input.js';
type Submit = CommandRequest<"submitCapture">;
type Receipt = CommandReceipt<"submitCapture">;

/** @aiPurpose Describes one fixed command and its owned frozen byte files. @aiUsage Delivery stages may change, but this original semantic request and mutation key never do. */
export type PlanItem = { readonly externalRecordId: string; readonly key: CommandKey<"submitCapture">; readonly request: Submit; readonly attachments: readonly { readonly evidenceKey: string; readonly filename: string; readonly manifest: ByteManifest }[] };
/** @aiPurpose Holds the local immutable import intent. @aiUsage It is not domain truth; revalidate public requests and compare caller scope before every application write. */
export type ImportPlan = { readonly version: "icomment.cli-import/1"; readonly planId: string; readonly projectId: ProjectId; readonly actor: ActorRef; readonly sourceBinding: SourceBinding; readonly descriptor: SourceDescriptor; readonly mappingVersion: string; readonly items: readonly PlanItem[] };
/** @aiPurpose Records mutable delivery progress without replacing the original command. @aiUsage dispatching after restart is unknown until a verified authoritative receipt resolves it. */
export type DeliveryItem = { phase: "ready" | "dispatching" | "unknown" | "committed" | "rejected"; request?: Submit; receipt?: Receipt; reason?: string };
/** @aiPurpose Binds local progress to one immutable plan digest. @aiUsage Update under the exclusive lock with synchronized atomic replacement. */
export type DeliveryJournal = { readonly version: "icomment.cli-delivery/1"; readonly planDigest: string; approved: boolean; items: DeliveryItem[] };

/** @aiPurpose Uses the canonical Core JSON serializer for local integrity only. @aiUsage This does not calculate Product's command or external-import signatures. */
export function canonical(value: unknown): string {
  if (!isJsonValue(value)) throw new InputFailure("invalid-plan", "plan values must be JSON without undefined or runtime handles");
  return canonicalJson(value);
}

export function envelope(value: unknown): string {
  const serialized = canonical(value);
  const encoded = JSON.stringify({ digest: hashBytes(new TextEncoder().encode(serialized)), value });
  if (Buffer.byteLength(encoded) > 134_217_728) throw new InputFailure("budget-exceeded", "plan or delivery envelope exceeds 128 MiB");
  return encoded;
}

export async function readRegular(path: string, maximum: number): Promise<Uint8Array> {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > maximum) throw new InputFailure("invalid-journal", "journal entry is not a bounded regular file");
    const bytes = await handle.readFile();
    if (bytes.length > maximum) throw new InputFailure("invalid-journal", "journal entry exceeded its size limit");
    return bytes;
  } finally { await handle.close(); }
}

async function readEnvelope(path: string): Promise<{ value: unknown; digest: string }> {
  const bytes = await readRegular(path, 134_217_728);
  let data;
  try { data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch { throw new InputFailure("invalid-journal", "journal JSON is truncated or invalid"); }
  if (!data || typeof data !== "object" || typeof data.digest !== "string" || hashBytes(new TextEncoder().encode(canonical(data.value))) !== data.digest) throw new InputFailure("invalid-journal", "journal integrity does not match its contents");
  return data;
}

/** @aiPurpose Loads a fixed plan and validates all original requests through Clients. @aiUsage Corruption is terminal for this invocation and never authorizes a replacement mutation ID. */
export async function loadPlan(directory: string): Promise<{ plan: ImportPlan; digest: string; state: DeliveryJournal }> {
  if (!isAbsolute(directory)) throw new InputFailure("explicit-plan-required", "plan directory must be absolute");
  const saved = await readEnvelope(join(directory, "plan.json"));
  const plan = saved.value as ImportPlan;
  if (!plan || plan.version !== "icomment.cli-import/1" || !plan.planId || !plan.projectId || !plan.actor?.actorId || !plan.sourceBinding?.sourceId || !plan.descriptor?.sourceVersion || !Array.isArray(plan.items) || !plan.items.length) throw new InputFailure("invalid-plan", "plan header is invalid");
  const supportedSdkVersion = plan.descriptor.sdkContractVersion === SOURCE_SDK_CONTRACT_VERSION || plan.descriptor.sdkContractVersion === "1";
  if (!parseContract("actor", plan.actor).ok || !parseContract("sourceProfile", plan.descriptor.profile).ok || !supportedSdkVersion) throw new InputFailure("invalid-plan", "plan actor/profile/SDK contract is invalid");
  const keys = new Set<string>();
  const filenames = new Set<string>();
  for (const item of plan.items as readonly PlanItem[]) {
    const parsed = parseClientCommandRequest("submitCapture", item.request);
    if (!parsed.ok || !item.key || item.key.projectId !== plan.projectId || item.key.actorId !== plan.actor.actorId || item.key.operation !== "submitCapture" || item.key.clientMutationId !== item.request.clientMutationId || item.request.graph.source.sourceId !== plan.sourceBinding.sourceId || !Array.isArray(item.attachments)) throw new InputFailure("invalid-plan", "command or scope does not match the fixed plan");
    const { graph, resourceChoice, external, acceptedGaps, acceptedMissingEvidenceKeys } = item.request;
    if (item.request.stages.length || graph.source.sourceVersion !== plan.descriptor.sourceVersion || graph.source.sourceType !== plan.descriptor.profile.sourceType || graph.resourceHint.sourceId !== plan.sourceBinding.sourceId || !external || external.key.projectId !== plan.projectId || external.key.externalRecordId !== item.externalRecordId || external.mappingVersion !== plan.mappingVersion) throw new InputFailure("invalid-plan", "fixed descriptor, external identity or source disagrees with the command");
    if ((plan.sourceBinding.knownResourceId && graph.resourceHint.knownResourceId !== plan.sourceBinding.knownResourceId) || (graph.resourceHint.knownResourceId && (resourceChoice.kind !== "existing" || resourceChoice.resourceId !== graph.resourceHint.knownResourceId))) throw new InputFailure("invalid-plan", "explicit resource binding disagrees with its choice");
    const requiredGaps = [...graph.gaps, ...graph.evidence.flatMap(fact => fact.state === "missing" ? [fact.gap] : [])];
    if ([...requiredGaps, ...acceptedGaps].some(gap => !gap.canContinue || gap.severity === "blocking") || requiredGaps.some(gap => !acceptedGaps.some(accepted => canonical(accepted) === canonical(gap))) || graph.evidence.some(fact => fact.state === "missing" && !acceptedMissingEvidenceKeys.includes(fact.evidenceKey))) throw new InputFailure("invalid-plan", "fixed gaps or missing evidence were not explicitly accepted");
    if (keys.has(canonical(item.key))) throw new InputFailure("invalid-plan", "plan repeats a mutation key");
    keys.add(canonical(item.key));
    for (const attachment of item.attachments) {
      if (!/^bytes-\d+-\d+\.bin$/.test(attachment.filename) || filenames.has(attachment.filename) || !parseContract("byteManifest", attachment.manifest).ok) throw new InputFailure("invalid-plan", "invalid frozen byte filename or manifest");
      filenames.add(attachment.filename);
    }
  }
  const loaded = await readEnvelope(join(directory, "delivery.json"));
  const state = loaded.value as DeliveryJournal;
  if (!state || state.version !== "icomment.cli-delivery/1" || state.planDigest !== saved.digest || typeof state.approved !== "boolean" || !Array.isArray(state.items) || state.items.length !== plan.items.length) throw new InputFailure("invalid-journal", "delivery state belongs to a different plan");
  for (let index = 0; index < state.items.length; index++) {
    const item = state.items[index]!;
    if (!item || !["ready", "dispatching", "unknown", "committed", "rejected"].includes(item.phase)) throw new InputFailure("invalid-journal", "unknown delivery phase");
    if (!state.approved && item.phase !== "ready") throw new InputFailure("invalid-journal", "an unapproved plan cannot have dispatched items");
    if (item.receipt && item.phase !== "committed") throw new InputFailure("invalid-journal", "receipt is not in a confirmed state");
    if (item.phase !== "ready" && !item.request) throw new InputFailure("invalid-journal", "dispatched state lacks its original request");
    if (item.request) {
      const parsed = parseClientCommandRequest("submitCapture", item.request);
      if (!parsed.ok || canonical({ ...item.request, stages: [] }) !== canonical(plan.items[index]!.request)) throw new InputFailure("invalid-journal", "delivery state changes the original semantic request");
    }
    if (item.phase === "committed" && !item.receipt) throw new InputFailure("invalid-journal", "committed state lacks its receipt");
  }
  return { plan, digest: saved.digest, state };
}

/** @aiPurpose Reads and verifies only frozen plan bytes, never current source files. @aiUsage A wrong digest/length or missing file blocks dispatch instead of recapturing data. */
export async function frozenBytes(directory: string, item: PlanItem): Promise<ReadonlyMap<string, Uint8Array>> {
  const result = new Map<string, Uint8Array>();
  for (const attachment of item.attachments) {
    const bytes = await readRegular(join(directory, attachment.filename), 67_108_864);
    if (bytes.length !== attachment.manifest.byteLength || hashBytes(bytes) !== attachment.manifest.digest) throw new InputFailure("invalid-plan", "frozen attachment bytes changed; original identity is retained");
    if (result.has(attachment.evidenceKey)) throw new InputFailure("invalid-plan", "duplicate attachment evidence key");
    result.set(attachment.evidenceKey, bytes);
  }
  return result;
}

/** @aiPurpose Converts typed serializable values into a checked JSON snapshot. @aiUsage Only JSON-compatible commands may enter the durable plan; this deliberately strips optional undefined fields. */
export function jsonSnapshot<T>(value: T): T {
  const json: unknown = JSON.parse(JSON.stringify(value));
  if (!isJsonValue(json)) throw new InputFailure("invalid-plan", "input is not serializable JSON");
  return json as T;
}
