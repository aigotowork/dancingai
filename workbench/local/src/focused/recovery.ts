/** @aiPurpose Adapt explicitly selected original Workbench intent copies to finite read-only host routes. */
import type {IncomingMessage, ServerResponse} from 'node:http';
import {openProductIntentHistory} from '@dancingai/feedback/intent-history/node';
import {observeHistoryReceipt} from '@dancingai/feedback/intent-history';
import type {IntentHistoryTarget, ProductIntentHistory, IntentHistoryLimits} from '@dancingai/feedback/intent-history';
import type {FeedbackHistoryReader} from '@dancingai/feedback/history-reading';
export type FocusedRecoverySource = {sourceId: string; directory: string; target: IntentHistoryTarget; historySourceId?: string; limits?: Partial<IntentHistoryLimits>};
const prefix = '/api/feedback-recovery/';
/** @aiPurpose Pin original .native.json Workbench plans without executing or saving sidecars. @aiUsage Host config alone maps original target to a copied receipt source; browser selects only advertised source/reference/digest. */
export async function openFocusedRecovery(inputs: readonly FocusedRecoverySource[], histories: readonly FeedbackHistoryReader[], instanceId: string) {
  if (inputs.length > 16 || new Set(inputs.map(input => input.sourceId)).size !== inputs.length || inputs.some(input => typeof input.sourceId !== 'string' || !/^[\w.-]{1,120}$/u.test(input.sourceId))) throw new TypeError('Select at most sixteen distinct original intent source IDs.');
  const sources: {input: FocusedRecoverySource; reader: ProductIntentHistory; history?: FeedbackHistoryReader}[] = [];
  try {
    for (const input of inputs) {
      const history = input.historySourceId === undefined ? undefined : histories.find(reader => reader.selection.sourceId === input.historySourceId);
      if (input.historySourceId !== undefined && !history) throw new TypeError('Original receipt history source is not configured.');
      if (history && (history.selection.backend !== input.target.backend || history.selection.project.projectId !== input.target.projectId)) throw new TypeError('Original intent and receipt history scopes differ.');
      const limits = {maxEntries: 3000, maxFileBytes: 1048576, maxTotalBytes: 16777216, ...input.limits};
      if (limits.maxEntries > 3000 || limits.maxFileBytes > 1048576 || limits.maxTotalBytes > 16777216) throw new TypeError('Focused original intents exceed the host entry/file/total budget.');
      const result = await openProductIntentHistory({directory: input.directory, extension: '.native.json', target: input.target, limits});
      if (result.status !== 'available') throw new Error(`${input.sourceId}: ${result.reason}: ${result.message}`);
      sources.push({input, reader: result.value, history});
    }
  } catch (error) {await Promise.all(sources.map(source => source.reader.close())); throw error;}
  function send(response: ServerResponse, status: number, value: unknown) {
    let body = JSON.stringify(value);
    if (Buffer.byteLength(body) > 16777216) {status = 413; body = JSON.stringify({error: 'Original intent response exceeds its bound.'});}
    response.statusCode = status; response.setHeader('content-type', 'application/json; charset=utf-8'); response.end(body);
  }
  return {async handle(request: IncomingMessage, response: ServerResponse): Promise<boolean> {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith(prefix)) return false;
    if (request.method !== 'GET') {send(response, 405, {error: 'Original intents are read-only.'}); request.resume(); return true;}
    if (url.pathname === prefix + 'sources') {
      send(response, 200, {instanceId, sources: sources.map(({input, reader}) => {const records = reader.list(); return {sourceId: input.sourceId, target: input.target, records: records.status === 'available' ? {status: 'available', value: records.value.map(record => ({reference: record.key.clientMutationId, operation: record.key.operation, digest: record.source.digest, dispatch: record.inspection.dispatch}))} : records};})}); return true;
    }
    if (url.pathname !== prefix + 'read') {send(response, 404, {error: 'Unknown original intent route.'}); return true;}
    if (url.searchParams.get('instance') !== instanceId) {send(response, 409, {error: 'Original host instance changed. Reopen the selected source explicitly.'}); return true;}
    const source = sources.find(source => source.input.sourceId === url.searchParams.get('source'));
    if (!source) {send(response, 404, {error: 'Original intent source is not configured.'}); return true;}
    const reference = url.searchParams.get('reference') ?? '', result = source.reader.inspect(reference);
    if (result.status !== 'available') {send(response, 200, result); return true;}
    if (url.searchParams.get('digest') !== result.value.source.digest) {send(response, 409, {error: 'The original intent copy changed; retain the exact original reference and digest.'}); return true;}
    if (!source.history) send(response, 200, {status: 'available', value: {record: result.value, provider: {state: 'unavailable', reason: 'No original receipt copy is configured; execution remains unknown.'}}});
    else {
      const history = source.history, target = source.input.target;
      send(response, 200, await source.reader.observe(reference, {target, lookup: async key => observeHistoryReceipt(history, target, key)}));
    }
    return true;
  }, close: () => Promise.all(sources.map(source => source.reader.close())).then(() => undefined)};
}
