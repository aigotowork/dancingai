/** @aiPurpose Store project-scoped, immutable Source Maps and resolve captured JS coordinates server-side. */
import {createHash, randomUUID, timingSafeEqual} from 'node:crypto';
import {directResolution} from './source-position.js';
import {link, mkdir, open, opendir, readFile, unlink, writeFile} from 'node:fs/promises';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {isAbsolute, join} from 'node:path';
import {TraceMap, originalPositionFor} from '@jridgewell/trace-mapping';
import {sourceBuildPublicationSchema, sourceBuildSchema, sourceBuildSummarySchema, sourceBuildCursorSchema, originalSourceLocationSchema, type FeedbackSourceCapture, type FeedbackSourceResolution, type SourceBuildPublication, type SourceBuildSummary, type SourceBuildCursor} from './source-position.js';

export type SourceBuildConfiguration = {projectId: string; directory: string; publishToken: string};
const storedPrefix = 'dancingai-source-build/1 ';
const maxBytes = 16 * 1024 * 1024;
const sha256 = (value: string) => createHash('sha256').update(value).digest();
const errno = (error: unknown) => (error as NodeJS.ErrnoException).code;

/** @aiPurpose Open a private registry for one explicitly mapped project. @aiUsage Mount its CI route outside browser CORS and pass the resolver to that project's Feedback space. */
export async function createSourceBuildRegistry(configuration: SourceBuildConfiguration) {
  const {directory, projectId, publishToken} = configuration;
  if (!isAbsolute(directory) || !sourceBuildSchema.safeParse({projectId, buildId: 'validate'}).success || !/^[!-~]{32,4096}$/.test(publishToken)) throw new TypeError('Invalid source build registry configuration');
  const root = join(directory, sha256(projectId).toString('hex'));
  await mkdir(root, {recursive: true, mode: 0o700});
  const token = sha256(`Bearer ${publishToken}`);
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
      return validateStored(summary(original, null), filename);
    } finally {await file.close();}
  }

  async function publish(publication: SourceBuildPublication) {
    const scripts = [...publication.scripts].sort((a, b) => a.url.localeCompare(b.url));
    const normalized = {...publication, scripts}, contents = JSON.stringify(normalized);
    const target = fileFor(publication.buildId), candidate = join(root, `.${randomUUID()}.tmp`);
    const publishedAt = new Date().toISOString();
    await writeFile(candidate, storedPrefix + JSON.stringify(summary(normalized, publishedAt)) + '\n' + contents, {flag: 'wx', mode: 0o600});
    try {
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
    const values: SourceBuildSummary[] = []; let unavailable = 0;
    const normalizedCursor = cursor && sourceBuildCursorSchema.parse(cursor);
    // Keep only the best candidates for this page while scanning the project.
    for await (const entry of await opendir(root)) {
      signal?.throwIfAborted();
      if (!entry.isFile() || !/^[a-f0-9]{64}\.json$/.test(entry.name)) continue;
      try {
        const record = await readSummary(join(root, entry.name), signal);
        if (!normalizedCursor || compareBuilds(record, normalizedCursor) > 0) values.push(record);
      } catch {signal?.throwIfAborted(); unavailable++;}
      if (values.length === limit + 64) {
        values.sort(compareBuilds);
        values.length = limit + 1;
      }
    }
    values.sort(compareBuilds);
    const items = values.slice(0, limit), last = items.at(-1);
    const nextCursor = last && values.length > limit ? {buildId: last.buildId, publishedAt: last.publishedAt} : undefined;
    return {projectId, items, unavailable, ...(nextCursor ? {nextCursor} : {})};
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    if (request.method !== 'POST') return refuse(request, response, 405, 'method-not-allowed');
    const bearer = request.headers.authorization;
    if (request.headers.origin || request.headers['sec-fetch-site'] || typeof bearer !== 'string' || !timingSafeEqual(token, sha256(bearer))) return refuse(request, response, 401, 'publication-not-authorized');
    let publication: SourceBuildPublication;
    try {publication = sourceBuildPublicationSchema.parse(await readBody(request));}
    catch {return refuse(request, response, 400, 'invalid-source-build');}
    if (publication.projectId !== projectId) return refuse(request, response, 403, 'project-not-admitted');
    try {
      const state = await publish(publication);
      if (state === 'conflict') return refuse(request, response, 409, 'build-already-published');
      return send(response, 200, {projectId, buildId: publication.buildId, state, scripts: publication.scripts.length});
    } catch {return refuse(request, response, 503, 'source-publication-unavailable');}
  }

  async function resolve(capture: FeedbackSourceCapture) {
    const pending = new Map<string, Promise<SourceBuildPublication | undefined>>();
    const maps = new Map<string, TraceMap>();
    return await Promise.all(capture.positions.map(async ({markerId, evidence}): Promise<FeedbackSourceResolution> => {
      if (evidence.kind !== 'generated') return directResolution(markerId, evidence);
      const {build} = evidence;
      if (!build) return {markerId, outcome: {state: 'no-build'}};
      if (build.projectId !== projectId) return {markerId, build, outcome: {state: 'unregistered-project'}};
      const identity = {markerId, build}, buildId = build.buildId;
      try {
        if (!pending.has(buildId)) pending.set(buildId, readFile(fileFor(buildId), 'utf8').then(value => sourceBuildPublicationSchema.parse(JSON.parse(payload(value))), error => {
          if (errno(error) !== 'ENOENT') throw error;
          return undefined;
        }));
        const publication = await pending.get(buildId);
        if (!publication) return {...identity, outcome: {state: 'missing-build'}};
        if (publication.projectId !== projectId || publication.buildId !== buildId) return {...identity, outcome: {state: 'unavailable'}};
        const script = publication.scripts.find(item => item.url === evidence.script);
        if (!script) return {...identity, outcome: {state: 'unknown-script'}};
        const key = JSON.stringify([buildId, script.url]);
        let map = maps.get(key);
        if (!map) {map = new TraceMap(script.map); maps.set(key, map);}
        const original = originalPositionFor(map, {line: evidence.line, column: evidence.column});
        const position = originalSourceLocationSchema.safeParse({file: original.source, line: original.line, column: original.column});
        return {...identity, outcome: position.success ? {state: 'located', basis: 'source-map', location: position.data} : {state: 'unmapped'}};
      } catch {return {...identity, outcome: {state: 'unavailable'}};}
    }));
  }
  return {handle, resolve, readBuilds};
}

function compareBuilds(a: SourceBuildCursor, b: SourceBuildCursor) {
  const date = (b.publishedAt ? Date.parse(b.publishedAt) : -Infinity) - (a.publishedAt ? Date.parse(a.publishedAt) : -Infinity);
  return date || (a.buildId < b.buildId ? 1 : a.buildId > b.buildId ? -1 : 0);
}
function summary(publication: SourceBuildPublication, publishedAt: string | null): SourceBuildSummary {
  return {projectId: publication.projectId, buildId: publication.buildId, ...(publication.commit ? {commit: publication.commit} : {}),
    publishedAt, scripts: publication.scripts.length};
}

async function readBody(request: IncomingMessage) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json' || request.headers['content-encoding'] || Number(request.headers['content-length']) > maxBytes) throw new Error('Expected bounded JSON');
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request.iterator({destroyOnReturn: false})) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('Source build exceeds body budget');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}
function refuse(request: IncomingMessage, response: ServerResponse, status: number, error: string) {request.resume(); return send(response, status, {error});}
function send(response: ServerResponse, status: number, value: unknown) {
  response.writeHead(status, {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'}).end(JSON.stringify(value));
  return true;
}
