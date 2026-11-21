/** @aiPurpose Validate immutable Browser intent facts and bytes without opening or changing storage. */
import { canonicalJson, type JsonValue, type SourceConnection } from '@dancingai/feedback/history-model';
import { parseClientCommandRequest, type CommandKey, type CommandRequest } from '@dancingai/feedback/clients';
import { bindCaptureFacts, type CaptureFacts, type CapturedAttachment } from '../../src/index.js';
import type { BrowserProjectActionOperation, BrowserProjectTarget } from './project-contract.js';

/** @aiPurpose Names immutable Browser approval material independently from changing delivery state. @aiUsage Preserve this complete value through restart; acquired bytes are never replaced by a recapture. */
export type BrowserCaptureIntent = {
  readonly version: 1;
  readonly id: string;
  readonly profileId: string;
  readonly target: BrowserProjectTarget;
  readonly source: SourceConnection;
  readonly key: CommandKey<'submitCapture'>;
  readonly facts: CaptureFacts;
  readonly request: CommandRequest<'submitCapture'>;
  readonly createdAt: string;
};

/** @aiPurpose Separates dispatch uncertainty from confirmed receipt and rejection. @aiUsage Dispatched or unknown records never become prepared on restart. */
export type BrowserIntentDelivery = import('../../delivery/index.js').CaptureDeliveryState;

/** @aiPurpose Couples immutable approval with compare-state delivery revision. @aiUsage Compare revision in the same transaction as every delivery update. */
export type BrowserIntentRecord = { readonly intent: BrowserCaptureIntent; readonly revision: number; readonly delivery: BrowserIntentDelivery; readonly retainedBytes: number };

/** @aiPurpose Retains only the stable reference and target of a Product-owned action. @aiUsage No input, executable action plan or receipt projection is duplicated here. */
export type BrowserActionReference = { readonly reference: string; readonly target: BrowserProjectTarget; readonly operation: BrowserProjectActionOperation };

const captureByteLimit = 8 * 1024 * 1024;
const metadataLimit = 1024 * 1024;
const json = (value: unknown) => canonicalJson(value as JsonValue);

async function validateAttachment(attachment: CapturedAttachment): Promise<void> {
  if (!(attachment.bytes instanceof Uint8Array) || attachment.bytes.byteLength !== attachment.manifest.byteLength) throw new Error('Acquired attachment length differs from its original manifest.');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', attachment.bytes.slice().buffer));
  const hex = Array.from(digest, part => part.toString(16).padStart(2, '0')).join('');
  if (attachment.manifest.digest !== `sha256:${hex}`) throw new Error('Acquired attachment digest differs from its original manifest.');
}

/** @aiPurpose Validates and clones the complete approval before opening a finite write transaction. @aiUsage This checks actual bytes and canonical Client input; it does not implement Product receipt projection. */
export async function retainBrowserCaptureIntent(input: BrowserCaptureIntent): Promise<BrowserIntentRecord> {
  const intent = structuredClone(input);
  if (intent.version !== 1 || !intent.id || !intent.profileId || intent.id !== intent.key.clientMutationId ||
    intent.key.operation !== 'submitCapture' || intent.key.projectId !== intent.target.projectId || intent.key.actorId !== intent.target.actor.actorId ||
    intent.request.clientMutationId !== intent.key.clientMutationId || intent.source.sourceId !== intent.request.graph.source.sourceId ||
    intent.source.projectId !== intent.target.projectId || intent.source.status !== 'active' || intent.source.sourceType !== 'browser' ||
    intent.facts.captureId !== intent.request.graph.captureId || intent.request.stages.length !== 0) throw new Error('Invalid immutable Browser capture scope or original command key.');
  const bound = bindCaptureFacts(intent.facts, { sourceId: intent.source.sourceId, ...(intent.request.graph.resourceHint.knownResourceId ? { knownResourceId: intent.request.graph.resourceHint.knownResourceId } : {}) });
  if (!bound.ok || json(bound.value) !== json(intent.request.graph)) throw new Error('The approved graph must retain the exact original capture facts.');
  const parsed = parseClientCommandRequest('submitCapture', intent.request, intent.key);
  if (!parsed.ok) throw new Error(parsed.error.message);
  let acquiredBytes = 0;
  const acquired = intent.request.graph.evidence.filter(item => item.state === 'acquired');
  if (acquired.length !== intent.facts.attachments.length || new Set(intent.facts.attachments.map(item => item.evidenceKey)).size !== acquired.length) throw new Error('Every acquired evidence item must retain exactly one original attachment.');
  for (const attachment of intent.facts.attachments) {
    const evidence = acquired.find(item => item.evidenceKey === attachment.evidenceKey);
    if (!evidence || evidence.state !== 'acquired' || evidence.bytes.byteLength !== attachment.bytes.byteLength ||
      `sha256:${evidence.bytes.digest.value}` !== attachment.manifest.digest || evidence.mediaType !== attachment.manifest.mediaType ||
      json(evidence.bytes.representation) !== json(attachment.manifest.representation)) throw new Error('Captured graph and original attachment manifest differ.');
    acquiredBytes += attachment.bytes.byteLength;
    if (acquiredBytes > captureByteLimit) throw new Error('Acquired evidence exceeds the explicit 8 MiB Browser limit; bytes were not truncated.');
    await validateAttachment(attachment);
  }
  const metadata = new TextEncoder().encode(JSON.stringify({ ...intent, facts: { ...intent.facts, attachments: intent.facts.attachments.map(({ evidenceKey, manifest }) => ({ evidenceKey, manifest })) } })).byteLength;
  if (metadata > metadataLimit) throw new Error('Capture metadata exceeds the finite 1 MiB retention budget.');
  return { intent, revision: 0, delivery: { status: 'prepared' }, retainedBytes: acquiredBytes + metadata };
}

