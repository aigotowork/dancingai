/** Private R2 storage for the shared source-build registry. */
import {sourceBuildPublicationSchema, sourceBuildSchema, sourceBuildSummarySchema} from './source-position.js';
import {maxSourceBuildBytes, normalizedPublication, sourceBuildCatalogue, sourceBuildSummary, sourcePositionResolver,
  sourcePublicationHandler} from './source-build-registry.js';
import type {SourceBuildQuery} from './contract.js';

type R2Summary = {key: string; customMetadata?: Record<string, string>};
export interface CloudflareSourceBuildBucket {
  head(key: string): Promise<R2Summary | null>;
  get(key: string): Promise<{size: number; body: {cancel(): Promise<void>}; text(): Promise<string>} | null>;
  put(key: string, value: Uint8Array, options: {onlyIf: {etagDoesNotMatch: '*'}; customMetadata: Record<string, string>}): Promise<object | null>;
  list(options: {prefix: string; limit: number; include: ['customMetadata']; cursor?: string}):
    Promise<{objects: R2Summary[]; truncated: boolean; cursor?: string}>;
}
const encoder = new TextEncoder();

export function createCloudflareSourceBuildRegistry(bucket: CloudflareSourceBuildBucket, {serverId, storageId, projectId}: {
  serverId: string; storageId: string; projectId: string;
}) {
  if (!sourceBuildSchema.safeParse({projectId, buildId: 'validate'}).success) throw new TypeError('Invalid source build project');
  let prefix: Promise<string> | undefined;
  const root = () => prefix ??= crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify([serverId, storageId])))
    .then(hash => 'source-build-v1/' + Buffer.from(hash).toString('hex') + '/');
  const key = async (buildId: string) => await root() + buildId;
  async function readContents(key: string) {
    const object = await bucket.get(key);
    if (!object) return;
    if (!Number.isSafeInteger(object.size) || object.size < 0 || object.size > maxSourceBuildBytes) {
      await object.body.cancel().catch(() => {});
      throw Error('Invalid stored source build size');
    }
    return object.text();
  }
  function summaryFor(object: R2Summary, prefix: string) {
    const summary = sourceBuildSummarySchema.parse(JSON.parse(object.customMetadata?.summary ?? ''));
    if (summary.projectId !== projectId || object.key !== prefix + summary.buildId) throw Error('Stored source build identity changed');
    return summary;
  }

  const handle = sourcePublicationHandler(projectId, async (publication, authorize) => {
    const normalized = normalizedPublication(publication), contents = JSON.stringify(normalized);
    const bytes = encoder.encode(contents), target = await key(publication.buildId);
    if (bytes.byteLength > maxSourceBuildBytes) throw Error('Normalized build exceeds byte budget');
    const summary = JSON.stringify(sourceBuildSummary(normalized, new Date().toISOString()));
    if (!await authorize()) return 'unauthorized';
    const result = await bucket.put(target, bytes, {onlyIf: {etagDoesNotMatch: '*'}, customMetadata: {summary}});
    if (result !== null) return 'published';
    const existing = await readContents(target);
    if (existing === undefined) throw Error('Existing source build unavailable');
    return existing === contents ? 'unchanged' : 'conflict';
  });

  async function readBuilds({buildId, limit = 50, cursor}: SourceBuildQuery, signal?: AbortSignal) {
    const prefix = await root();
    signal?.throwIfAborted();
    if (buildId) {
      try {
        const item = await bucket.head(prefix + buildId);
        return {projectId, items: item ? [summaryFor(item, prefix)] : [], unavailable: 0};
      } catch {signal?.throwIfAborted(); return {projectId, items: [], unavailable: 1};}
    }
    async function* entries() {
      let cursor: string | undefined;
      for (;;) {
        signal?.throwIfAborted();
        const page = await bucket.list({prefix, limit: 1000, include: ['customMetadata'], ...(cursor ? {cursor} : {})});
        for (const item of page.objects) {
          signal?.throwIfAborted();
          try {yield summaryFor(item, prefix);} catch {yield undefined;}
        }
        if (!page.truncated) return;
        if (!page.cursor || page.cursor === cursor) throw Error('Source build catalogue could not advance');
        cursor = page.cursor;
      }
    }
    return sourceBuildCatalogue(projectId, entries(), limit, cursor);
  }
  const resolve = sourcePositionResolver(projectId, async buildId => {
    const contents = await readContents(await key(buildId));
    return contents === undefined ? undefined : sourceBuildPublicationSchema.parse(JSON.parse(contents));
  });
  return {handle, resolve, readBuilds};
}
