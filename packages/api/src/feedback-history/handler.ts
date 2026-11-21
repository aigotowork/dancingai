/** @aiPurpose Bind read-only history queries to explicit source and snapshot identities in the focused host. */
import type {IncomingMessage, ServerResponse} from 'node:http';
import type {FeedbackHistoryReader, HistoryAddress, HistoryKind} from '@dancingai/feedback/history-reading';
import type {EvidenceRef} from '@dancingai/feedback/history-model';
import {FEEDBACK_HISTORY_PREFIX as prefix} from './contract.js';
export function historyHandler(readers: readonly FeedbackHistoryReader[], instanceId: string) {
  function send(response: ServerResponse, status: number, value: unknown) {
    const body = JSON.stringify(value);
    response.statusCode = Buffer.byteLength(body) > 24 * 1024 * 1024 ? 413 : status;
    response.setHeader('content-type', 'application/json; charset=utf-8'); response.setHeader('cache-control', 'no-store');
    response.end(response.statusCode === 413 ? JSON.stringify({status: 'unavailable', reason: 'limit', description: 'History response exceeds the host byte budget.'}) : body);
  }
  return async function handle(request: IncomingMessage, response: ServerResponse): Promise<boolean> {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith(prefix)) return false;
    const allowed = new Set(['source', 'snapshot', 'instance', 'kind', 'id', 'version', 'annotationId', 'resourceId', 'workflow', 'offset', 'limit', 'versions', 'evidence', 'revision']);
    if (request.url!.length > 8192 || [...url.searchParams.keys()].some(key => !allowed.has(key) || url.searchParams.getAll(key).length !== 1)) {send(response, 400, {status: 'unavailable', reason: 'invalid', description: 'Historical query contains an unsupported, repeated or oversized selector.'}); request.resume(); return true;}
    if (request.method !== 'GET') {send(response, 405, {error: 'Historical sources are read-only.'}); request.resume(); return true;}
    if (url.pathname === prefix + 'sources') {send(response, 200, {protocol: 'feedback-history/1', instanceId, sources: readers.map(reader => reader.selection)}); return true;}
    const reader = readers.find(item => item.selection.sourceId === url.searchParams.get('source'));
    if (!reader || url.searchParams.get('instance') !== instanceId || url.searchParams.get('snapshot') !== reader.selection.snapshotId) {send(response, 409, {status: 'unavailable', reason: 'invalid', description: 'Original source, snapshot or host instance is unavailable. Select it explicitly.'}); return true;}
    const address = {kind: url.searchParams.get('kind') as HistoryKind, id: url.searchParams.get('id') ?? '', version: Number(url.searchParams.get('version'))};
    switch (url.pathname.slice(prefix.length)) {
      case 'list': send(response, 200, reader.list({...(url.searchParams.has('kind') ? {kind: address.kind} : {}), ...(address.id ? {id: address.id} : {}), ...(url.searchParams.has('resourceId') ? {resourceId: url.searchParams.get('resourceId')!} : {}), ...(url.searchParams.has('annotationId') ? {annotationId: url.searchParams.get('annotationId')!} : {}), ...(url.searchParams.has('workflow') ? {workflow: url.searchParams.get('workflow')!} : {}), ...(url.searchParams.has('versions') ? {versions: url.searchParams.get('versions') as 'all' | 'heads'} : {}), offset: Number(url.searchParams.get('offset') ?? 0), limit: Number(url.searchParams.get('limit') ?? 100)})); break;
      case 'read': send(response, 200, reader.read(address)); break;
      case 'review': send(response, 200, reader.review({...address, kind: 'review'})); break;
      case 'evidence': {
        const owner = address as HistoryAddress & {kind: 'annotation' | 'packetBundle' | 'resolutionRecord'};
        const ref = {evidenceId: url.searchParams.get('evidence'), revisionId: url.searchParams.get('revision')} as EvidenceRef;
        const result = await reader.evidence({owner, ref});
        if (result.status === 'available' && result.value.representation.kind === 'bytes') {
          const {bytes, manifest} = result.value.representation;
          send(response, 200, {...result, value: {...result.value, representation: {kind: 'bytes', manifest, base64: Buffer.from(bytes).toString('base64')}}});
        } else send(response, 200, result);
        break;
      }
      default: send(response, 404, {error: 'Unknown historical read.'});
    }
    return true;
  };
}
