/** @aiPurpose Bind original Browser intent identities to independent read-only history sources. */
import type {BrowserRecoverySource, BrowserRecoverySession, BrowserRecoveryGrant, BrowserRecoveryReceipt, BrowserRecoveryEvidenceInput, BrowserRecoveryEvidence} from './contracts.js';
import type {FeedbackHistoryReader} from '@dancingai/feedback/history-reading';
import {boundedJsonFetch} from '../../http-transport.js';
import {validateRecoveryReadingResult} from '../reading-validators.js';
export type * from './contracts.js';
/** @aiPurpose Discover explicit recovery sources from trusted extension UI. @aiUsage Browser supplies Origin; a similar store or author never substitutes for the complete original target. */
export async function openBrowserRecoveryClient(options: {origin: string; fetch?: typeof fetch}) {
  const origin = new URL(options.origin).origin;
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error('Select an explicit loopback recovery service.');
  const transport = boundedJsonFetch(options.fetch ?? fetch, 24 * 1024 * 1024);
  async function call<T>(action: string, input?: unknown): Promise<T> {
    const response = await transport(new Request(`${origin}/api/v1/browser-recovery/${action}`, {method: 'POST', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: {'content-type': 'application/json'}, body: JSON.stringify(input ?? {})}));
    const value = await response.json(); if (!response.ok) throw new Error(typeof value.error === 'string' ? value.error : value.error?.message ?? 'Original recovery source unavailable.');
    if (!validateRecoveryReadingResult({action, value})) throw new Error('Invalid original historical response.'); return value as T;
  }
  const session = await call<BrowserRecoverySession>('session');
  if (session.protocol !== 'browser-recovery/1' || !session.instanceId || !Array.isArray(session.sources)) throw new Error('Invalid original recovery session.');
  return {session, async bind(source: BrowserRecoverySource) {
    const grant = await call<BrowserRecoveryGrant>('bind', {instanceId: session.instanceId, sourceId: source.sourceId, profileId: source.profileId, target: source.target});
    const handle = {instanceId: grant.instanceId, bindingId: grant.bindingId};
    return {grant,
      receipt: (key: {projectId: string; actorId: string; operation: string; clientMutationId: string}) => call<BrowserRecoveryReceipt>('receipt', {...handle, key}),
      read: (address: Parameters<FeedbackHistoryReader['read']>[0]) => call<ReturnType<FeedbackHistoryReader['read']>>('read', {...handle, address}),
      evidence: (selection: BrowserRecoveryEvidenceInput) => call<BrowserRecoveryEvidence>('evidence', {...handle, selection}),
    };
  }};
}
