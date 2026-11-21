/** @aiPurpose Bind portable history reads to the host's exact advertised source and snapshot with bounded responses. */
import {validateHistoryResult} from './validation.js';
import {FEEDBACK_HISTORY_PREFIX} from './contract.js';
import type {FeedbackHistoryClient, FeedbackHistorySession, FeedbackHistorySource} from './contract.js';
import {isJsonObject, parseContract} from '@dancingai/feedback/history-model';
export type * from './contract.js';
const maxResponseBytes = 24 * 1024 * 1024;
async function json(response: Response): Promise<unknown> {
  if (!response.ok) throw new Error(`Original historical read was refused (${response.status}).`);
  const reader = response.body?.getReader(); if (!reader) throw new Error('Historical response has no body.');
  let length = 0; const chunks: Uint8Array[] = [];
  try {for (;;) {const next = await reader.read(); if (next.done) break; length += next.value.byteLength; if (length > maxResponseBytes) {await reader.cancel(); throw new Error('Historical response exceeds the byte budget.');} chunks.push(next.value);}} finally {reader.releaseLock();}
  const bytes = new Uint8Array(length); let offset = 0; for (const chunk of chunks) {bytes.set(chunk, offset); offset += chunk.length;}
  return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
}
/** @aiPurpose Discover only explicitly configured historical copies without directory or provider access in the browser. @aiUsage Origin is an exact loopback listener; the owning host handles credentials/admission. Discard this connection on host restart. */
export async function openFeedbackHistoryClient(options: {origin: string; fetch?: typeof globalThis.fetch; clientOrigin?: string}): Promise<FeedbackHistoryClient> {
  const origin = new URL(options.origin);
  if (origin.origin !== options.origin || origin.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(origin.hostname)) throw new TypeError('History client requires an exact local HTTP origin.');
  const get = (action: string, query = new URLSearchParams()) => (options.fetch ?? globalThis.fetch)(options.origin + FEEDBACK_HISTORY_PREFIX + action + '?' + query, {method: 'GET', cache: 'no-store', redirect: 'error', ...(options.clientOrigin ? {headers: {Origin: options.clientOrigin}} : {}), signal: AbortSignal.timeout(30000)}).then(json);
  const discovered = await get('sources');
  if (!isJsonObject(discovered) || discovered.protocol !== 'feedback-history/1' || typeof discovered.instanceId !== 'string' || !Array.isArray(discovered.sources) || discovered.sources.length > 16) throw new Error('Invalid history session.');
  const ids = new Set<string>();
  for (const source of discovered.sources) {
    if (!isJsonObject(source) || typeof source.sourceId !== 'string' || !source.sourceId || ids.has(source.sourceId) || typeof source.snapshotId !== 'string' || !['filesystem', 'sqlite'].includes(String(source.backend)) || !parseContract('project', source.project).ok) throw new Error('Invalid historical source.');
    ids.add(source.sourceId);
  }
  const session = structuredClone(discovered) as unknown as FeedbackHistorySession;
  async function call<T>(source: FeedbackHistorySource, action: string, input: Record<string, string | number | undefined>): Promise<T> {
    if (!session.sources.some(item => item.sourceId === source.sourceId && item.snapshotId === source.snapshotId)) throw new Error('Original historical source was not offered in this session.');
    const query = new URLSearchParams({source: source.sourceId, snapshot: source.snapshotId, instance: session.instanceId});
    for (const [key, value] of Object.entries(input)) if (value !== undefined) query.set(key, String(value));
    const result = await get(action, query);
    validateHistoryResult(result, action, input);
    return result as T;
  }
  return {session: structuredClone(session), list: (source, input) => call(source, 'list', {...input}), read: (source, address) => call(source, 'read', address), review: (source, address) => call(source, 'review', address), evidence: (source, input) => call(source, 'evidence', {...input.owner, evidence: input.ref.evidenceId, revision: input.ref.revisionId})};
}
