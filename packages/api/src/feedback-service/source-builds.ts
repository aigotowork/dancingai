/** @aiPurpose Store project-scoped, immutable Source Maps and resolve captured JS coordinates server-side. */
import {createHash, randomUUID, timingSafeEqual} from 'node:crypto';
import {link, mkdir, open, opendir, readFile, unlink, writeFile} from 'node:fs/promises';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {isAbsolute, join} from 'node:path';
import {sourceBuildPublicationSchema, sourceBuildSchema, sourceBuildSummarySchema, type SourceBuildPublication, type SourceBuildSummary, type SourceBuildCursor} from './source-position.js';
import {normalizedPublication, sourceBuildCatalogue, sourceBuildSummary, sourcePositionResolver, sourcePublicationHandler} from './source-build-registry.js';
import {nodeHttpInput} from '../service/node-http.js';

export type SourceBuildConfiguration = {projectId: string; directory: string} &
  ({publishToken: string} | {authorize(request: IncomingMessage): Promise<boolean>});
const storedPrefix = 'dancingai-source-build/1 ';
const sha256 = (value: string) => createHash('sha256').update(value).digest();
const errno = (error: unknown) => (error as NodeJS.ErrnoException).code;

/** @aiPurpose Open a private registry for one explicitly mapped project. @aiUsage Mount its CI route outside browser CORS and pass the resolver to that project's Feedback space. */
export async function createSourceBuildRegistry(configuration: SourceBuildConfiguration) {
  const {directory, projectId} = configuration;
  if (!isAbsolute(directory) || !sourceBuildSchema.safeParse({projectId, buildId: 'validate'}).success) throw new TypeError('Invalid source build registry configuration');
  const authorize = 'authorize' in configuration ? configuration.authorize : (() => {
    if (!/^[!-~]{32,4096}$/.test(configuration.publishToken)) throw new TypeError('Invalid source build registry configuration');
    const token = sha256(`Bearer ${configuration.publishToken}`);
    return (request: IncomingMessage) => typeof request.headers.authorization === 'string' && timingSafeEqual(token, sha256(request.headers.authorization));
  })();
  const root = join(directory, sha256(projectId).toString('hex'));
  await mkdir(root, {recursive: true, mode: 0o700});
  const fileFor = (buildId: string) => join(root, `${sha256(buildId).toString('hex')}.json`);

  function validateStored(summary: SourceBuildSummary, filename: string) {
    if (summary.projectId !== projectId || fileFor(summary.buildId) !== filename) throw new Error('Stored build identity changed');
    return summary;
  }

  function payload(raw: string) {
    if (!raw.startsWith(storedPrefix)) return raw;
    const end = raw.indexOf('\n');
    if (end < 0) throw new Error('Invalid stored build');
    return raw.slice(end + 1);
  }

  async function readSummary(filename: string, signal?: AbortSignal) {
    const file = await open(filename, 'r');
    try {
      const buffer = Buffer.alloc(1024);
      const {bytesRead} = await file.read(buffer, 0, buffer.length, 0);
      const start = buffer.toString('utf8', 0, bytesRead);
      signal?.throwIfAborted();
      if (start.startsWith(storedPrefix)) {
        const newline = start.indexOf('\n');
        if (newline < 0) throw new Error('Invalid build summary');
        return validateStored(sourceBuildSummarySchema.parse(JSON.parse(start.slice(storedPrefix.length, newline))), filename);
      }
      // Older stores contain only the publication; the first upload time was never recorded.
      const original = sourceBuildPublicationSchema.parse(JSON.parse(await file.readFile({encoding: 'utf8', signal})));
      return validateStored(sourceBuildSummary(original, null), filename);
    } finally {await file.close();}
  }

  async function publish(publication: SourceBuildPublication, recheck: () => boolean | Promise<boolean>) {
    const normalized = normalizedPublication(publication), contents = JSON.stringify(normalized);
    const target = fileFor(publication.buildId), candidate = join(root, `.${randomUUID()}.tmp`);
    const publishedAt = new Date().toISOString();
    await writeFile(candidate, storedPrefix + JSON.stringify(sourceBuildSummary(normalized, publishedAt)) + '\n' + contents, {flag: 'wx', mode: 0o600});
    try {
      if (!await recheck()) return 'unauthorized' as const;
      await link(candidate, target);
      return 'published' as const;
    } catch (error) {
      if (errno(error) !== 'EEXIST') throw error;
      try {return payload(await readFile(target, 'utf8')) === contents ? 'unchanged' as const : 'conflict' as const;}
      catch {return 'conflict' as const;}
    } finally {await unlink(candidate);}
  }

  async function readBuilds({buildId, limit = 50, cursor}: {buildId?: string; limit?: number; cursor?: SourceBuildCursor}, signal?: AbortSignal) {
    if (buildId) {
      try {return {projectId, items: [await readSummary(fileFor(buildId), signal)], unavailable: 0};}
      catch (error) {
        signal?.throwIfAborted();
        return {projectId, items: [], unavailable: errno(error) === 'ENOENT' ? 0 : 1};
      }
    }
    async function* entries() {
      for await (const entry of await opendir(root)) {
        signal?.throwIfAborted();
        if (!entry.isFile() || !/^[a-f0-9]{64}\.json$/.test(entry.name)) continue;
        try {yield await readSummary(join(root, entry.name), signal);}
        catch {signal?.throwIfAborted(); yield undefined;}
      }
    }
    return sourceBuildCatalogue(projectId, entries(), limit, cursor);
  }

  const publication = sourcePublicationHandler(projectId, publish);
  async function handle(request: IncomingMessage, response: ServerResponse) {
    const reply = await publication({...nodeHttpInput(request), body: () => request.iterator({destroyOnReturn: false})}, async () => request.headersDistinct.authorization?.length === 1 && await authorize(request));
    response.writeHead(reply.status, reply.headers).end(reply.body);
    return true;
  }
  const resolve = sourcePositionResolver(projectId, async buildId => {
    try {return sourceBuildPublicationSchema.parse(JSON.parse(payload(await readFile(fileFor(buildId), 'utf8'))));}
    catch (error) {if (errno(error) !== 'ENOENT') throw error; return undefined;}
  });
  return {handle, resolve, readBuilds};
}
