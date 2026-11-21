/** @aiPurpose Share the exact persisted Capture intent codec without opening journals or executing delivery. */
import {createHash} from 'node:crypto';
import {canonicalJson, type JsonValue} from '@dancingai/feedback/history-model';
import {parseClientCommandRequest} from '@dancingai/feedback/clients';
import type {CapturedAttachment} from '../src/index.js';
import type {CaptureIntent, CaptureTarget} from './contracts.js';
export type EncodedIntent = Omit<CaptureIntent, 'attachments'> & { attachments: Array<Omit<CapturedAttachment, 'bytes'> & { base64: string }> };
export const json = (value: unknown) => canonicalJson(value as JsonValue);
export const digest = (value: string | Uint8Array) => `sha256:${createHash('sha256').update(value).digest('hex')}`;
export const bytes = (value: string) => Buffer.byteLength(value, 'utf8');

export function encode(intent: CaptureIntent): string {
  return json({ ...intent, attachments: intent.attachments.map(({ bytes, ...attachment }) => ({ ...attachment, base64: Buffer.from(bytes).toString('base64') })) });
}
export function validateIntent(intent: CaptureIntent, target: CaptureTarget): void {
  if (!intent.id || intent.id.length > 1024 || intent.request.clientMutationId !== intent.id || intent.request.stages.length ||
    json(intent.target) !== json(target) || json(intent.key) !== json({ projectId: target.projectId, actorId: target.actor.actorId, operation: 'submitCapture', clientMutationId: intent.id })) throw new Error('Capture intent scope, original mutation or empty stages is invalid.');
  const parsed = parseClientCommandRequest('submitCapture', intent.request, intent.key);
  if (!parsed.ok) throw new Error(parsed.error.message);
  const acquired = intent.request.graph.evidence.filter(item => item.state === 'acquired');
  if (acquired.length !== intent.attachments.length || new Set(intent.attachments.map(item => item.evidenceKey)).size !== acquired.length) throw new Error('Each acquired evidence item requires exactly one original attachment.');
  for (const attachment of intent.attachments) {
    const fact = acquired.find(item => item.evidenceKey === attachment.evidenceKey);
    if (!fact || fact.state !== 'acquired' || !(attachment.bytes instanceof Uint8Array) ||
      fact.bytes.byteLength !== attachment.bytes.byteLength || attachment.manifest.byteLength !== attachment.bytes.byteLength ||
      attachment.manifest.digest !== digest(attachment.bytes) || attachment.manifest.digest !== `sha256:${fact.bytes.digest.value}` ||
      fact.bytes.digest.algorithm !== 'sha256' || attachment.manifest.mediaType !== fact.mediaType ||
      json(attachment.manifest.representation) !== json(fact.bytes.representation)) throw new Error('Original attachment bytes, graph and manifest disagree.');
  }
}

