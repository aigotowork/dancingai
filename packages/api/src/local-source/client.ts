/** Browser-safe native RPC client. A host generation is mandatory and no write is retried. */
import {createORPCClient} from '@orpc/client';
import {RPCLink} from '@orpc/client/fetch';
import {boundedJsonFetch} from '../http-transport.js';
import {equalIntent} from '../service/intent.js';
import {sourceFilesContract, SOURCE_FILES_PREFIX, type SourceFilesClient, type SourceFileSaveInput, type SourceFileSaveResult, type SourceSnapshot} from './contract.js';
export * from './contract.js';
export {sourceSnapshotAttachment} from './snapshot.js';
import {jsonSourceAttachment} from './snapshot.js';
import {isSourcePath} from './contract.js';
import {parseServiceEndpoint} from '../service/endpoint.js';

/** Borrow an explicitly discovered focused host instance. Callers retain original input/drafts after conflict or unknown. */
export function createSourceFilesClient(options: {origin: string; instanceId: string; prefix?: string; allowNonLoopback?: boolean; fetch?: typeof globalThis.fetch}) {
  const origin = new URL(options.origin);
  const prefix = options.prefix ?? SOURCE_FILES_PREFIX;
  if (!prefix.startsWith('/') || prefix.startsWith('//') || /[?#\\]/.test(prefix) || prefix.endsWith('/')) throw new TypeError('Invalid Source route');
  if (origin.origin !== options.origin || !(options.allowNonLoopback ? ['http:', 'https:'].includes(origin.protocol) : origin.protocol === 'http:') || !options.allowNonLoopback && !['127.0.0.1', 'localhost'].includes(origin.hostname) || !options.instanceId) throw new TypeError('Select the exact focused origin and discovered instance');
  const client = createORPCClient<SourceFilesClient>(new RPCLink({url: options.origin + prefix, fetch: (request, init) => boundedJsonFetch(options.fetch ?? globalThis.fetch, 8 * 1024 * 1024)(new Request(request, {...init, cache: 'no-store', redirect: 'error', signal: AbortSignal.any([request.signal, AbortSignal.timeout(15000)])}))}));
  type Input<K extends keyof SourceFilesClient> = Omit<Parameters<SourceFilesClient[K]>[0], 'instanceId'>;
  const scoped = <K extends keyof SourceFilesClient>(input: Input<K>) => ({...input, instanceId: options.instanceId});
  return {
    discover: async () => sourceFilesContract.discover['~orpc'].outputSchema!.parse(await client.discover({})),
    list: async (input: Input<'list'>) => sourceFilesContract.list['~orpc'].outputSchema!.parse(await client.list(scoped<'list'>(input))),
    read: async (input: Input<'read'>) => sourceFilesContract.read['~orpc'].outputSchema!.parse(await client.read(scoped<'read'>(input))),
    lookupSave: async (input: Input<'lookupSave'>) => {
      const result = sourceFilesContract.lookupSave['~orpc'].outputSchema!.parse(await client.lookupSave(scoped<'lookupSave'>(input)));
      if (result.state === 'found' && (result.result.originalRequest.sourceId !== input.sourceId || result.result.originalRequest.instanceId !== options.instanceId || result.result.originalRequest.requestId !== input.requestId)) throw new Error('Original Source save receipt scope changed');
      return result;
    },
    async save(input: Input<'save'>): Promise<SourceFileSaveResult> {
      // Validation failure is a definite local refusal before dispatch; transport uncertainty is separate.
      const originalRequest: SourceFileSaveInput = sourceFilesContract.save['~orpc'].inputSchema!.parse(scoped<'save'>(input));
      try {
        const result = sourceFilesContract.save['~orpc'].outputSchema!.parse(await client.save(originalRequest));
        return equalIntent(result.originalRequest, originalRequest) ? result : {state: 'unknown', originalRequest};
      }
      catch {return {state: 'unknown', originalRequest};}
    },
  };
}

/** Discover only an explicitly selected same-origin development service. No caller filesystem path is accepted. */
export async function openProjectSourceClient(options: {endpoint: string; fetch?: typeof globalThis.fetch}) {
  const endpoint = parseServiceEndpoint(options.endpoint), prefix = endpoint.basePath + 'api/workbench/source-files';
  if (typeof location !== 'undefined' && endpoint.origin !== location.origin) throw new TypeError('Project Source requires the current page origin');
  const initial = createSourceFilesClient({origin: endpoint.origin, prefix, instanceId: 'discovery', allowNonLoopback: true, ...(options.fetch ? {fetch: options.fetch} : {})});
  const session = await initial.discover();
  return {session, client: createSourceFilesClient({origin: endpoint.origin, prefix, instanceId: session.instanceId, allowNonLoopback: true, ...(options.fetch ? {fetch: options.fetch} : {})})};
}

/** Best-effort, bounded evidence. Missing files/provider are explicit gaps, never reconstructed source. */
export async function collectProjectSourceSnapshots(options: {endpoint: string; paths: readonly string[]; maxFiles?: number; fetch?: typeof globalThis.fetch}) {
  const unique = [...new Set(options.paths)];
  if (!unique.length) return;
  const paths = unique.slice(0, Math.max(0, Math.min(4, options.maxFiles ?? 4)));
  const gaps: {path?: string; message: string}[] = [];
  const files: SourceSnapshot['files'] = [];
  if (unique.length > paths.length) gaps.push({message: 'Source snapshot file budget reached; some referenced files were not captured'});
  if (!paths.length) return jsonSourceAttachment({format: 'dancingai-source-snapshot/1', basis: 'current-filesystem', buildMatch: 'unverified', files, gaps});
  try {
    const {session, client} = await openProjectSourceClient(options);
    const source = session.sources.find(item => item.id === 'project');
    if (!source) throw new Error('Project Source is not available');
    const observations = await Promise.all(paths.map(async path => {
      if (!isSourcePath(path)) return {path, error: 'Only canonical project-relative source paths are supported'};
      try {return {path, value: await client.read({sourceId: source.id, path})};}
      catch {return {path, error: 'Source read failed'};}
    }));
    let bytes = 0;
    for (const observation of observations) {
      const value = observation.value;
      if (!value || value.state !== 'available') {gaps.push({path: observation.path, message: observation.error ?? (value?.state === 'unavailable' ? value.message : 'Source unavailable')}); continue;}
      const size = new TextEncoder().encode(value.content).byteLength;
      if (bytes + size > 256 * 1024) {gaps.push({path: observation.path, message: 'Source snapshot exceeds the 256 KiB comment budget'}); continue;}
      bytes += size;
      const {content, version, digest, capturedAt} = value;
      files.push({instanceId: session.instanceId, sourceId: source.id, path: observation.path, content, version, digest, capturedAt});
    }
  } catch {gaps.push({message: 'Project Source provider is unavailable for this endpoint'});}
  return jsonSourceAttachment({format: 'dancingai-source-snapshot/1', basis: 'current-filesystem', buildMatch: 'unverified', files, gaps});
}
