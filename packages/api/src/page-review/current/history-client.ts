/** @aiPurpose Read original journal and provider observations without any execution method. */
import type {PageReviewHistory} from '../../page-review-workflow/current/index.js';
import {boundedJsonFetch} from '../../http-transport.js';
import {validatePageReviewHistoryResult} from '../reading-validators.js';
/** @aiPurpose Open one explicitly selected same-origin journal source. @aiUsage Retain reference/digest/full target; missing or unknown receipt never means safe to replay. */
export async function openPageReviewHistoryClient(options: {origin: string; fetch?: typeof fetch}) {
  const origin = new URL(options.origin).origin, transport = boundedJsonFetch(options.fetch ?? fetch, 24 * 1024 * 1024);
  async function request<T>(action: string, body?: unknown): Promise<T> {
    const response = await transport(new Request(`${origin}/api/v1/page-review-history/${action}`, {method: body === undefined ? 'GET' : 'POST', headers: {origin, ...(body === undefined ? {} : {'content-type': 'application/json'})}, ...(body === undefined ? {} : {body: JSON.stringify(body)}), redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000)}));
    const value = await response.json(); if (!response.ok) throw new Error(typeof value.error === 'string' ? value.error : value.error?.message ?? 'Original journal unavailable.');
    if (!validatePageReviewHistoryResult({action, value})) throw new Error('Invalid original journal response.'); return value as T;
  }
  const session = await request<{protocol: 'page-review-history/1'; instanceId: string; source: PageReviewHistory['source']}>('session');
  if (session.protocol !== 'page-review-history/1' || !session.instanceId || !session.source?.snapshotId) throw new Error('Invalid original journal session.');
  return {session, list: () => request<ReturnType<PageReviewHistory['list']>>('list', {instanceId: session.instanceId}),
    inspect: (reference: string) => request<ReturnType<PageReviewHistory['inspect']>>('inspect', {instanceId: session.instanceId, reference}),
    observe: (reference: string) => request<Awaited<ReturnType<PageReviewHistory['observe']>>>('observe', {instanceId: session.instanceId, reference}),
  };
}
