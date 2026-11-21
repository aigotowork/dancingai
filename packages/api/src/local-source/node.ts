/** Source-owned text IO on the existing filesystem and borrowed focused listener. */
import {constants, type BigIntStats} from 'node:fs';
import {lstat, open, readdir, realpath, rename, unlink} from 'node:fs/promises';
import {createHash, randomUUID} from 'node:crypto';
import {dirname, join} from 'node:path';
import {implement} from '@orpc/server';
import {BodyLimitPlugin, RPCHandler} from '@orpc/server/node';
import type {HostBinding} from '../host.js';
import {equalIntent} from '../service/intent.js';
import {sourceFilesContract, SOURCE_FILES_PREFIX, SOURCE_TEXT_MAX_BYTES, isSourcePath, type SourceFilesClient, type SourceFileSaveInput, type SourceFileSaveResult} from './contract.js';
export type SourceFilesConfiguration = {id: string; directory: string; writable: boolean};
class Unavailable extends Error {}
const fail = () => {throw new Unavailable('Original Source path is unavailable, linked, excluded, or outside the UTF-8 text boundary');};
const message = (error: unknown) => error instanceof Unavailable ? error.message : 'Original Source file is unavailable';

/** Recheck the configured root and every parent; never accept an absolute/system path or a symbolic link. */
async function admittedPath(source: SourceFilesConfiguration, path: string): Promise<string> {
  if (path !== '.' && !isSourcePath(path)) fail();
  if (await realpath(source.directory) !== source.directory || (await lstat(source.directory)).isSymbolicLink()) fail();
  let current = source.directory;
  const parts = path === '.' ? [] : path.split('/');
  for (let index = 0; index < parts.length; index++) {
    current = join(current, parts[index]!);
    const info = await lstat(current);
    if (info.isSymbolicLink() || index < parts.length - 1 && !info.isDirectory()) fail();
  }
  return current;
}
function stamp(info: BigIntStats): string {return [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs, info.mode].join(':');}
async function snapshot(source: SourceFilesConfiguration, path: string) {
  const absolute = await admittedPath(source, path);
  const file = await open(absolute, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const before = await file.stat({bigint: true});
    if (!before.isFile() || before.nlink !== 1n || before.size > BigInt(SOURCE_TEXT_MAX_BYTES)) fail();
    const bytes = Buffer.alloc(SOURCE_TEXT_MAX_BYTES + 1); let size = 0;
    while (size < bytes.length) {const read = await file.read(bytes, size, bytes.length - size, size); if (!read.bytesRead) break; size += read.bytesRead;}
    const after = await file.stat({bigint: true});
    if (size > SOURCE_TEXT_MAX_BYTES || stamp(before) !== stamp(after)) fail();
    const retained = bytes.subarray(0, size);
    let content: string;
    try {content = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(retained);} catch {return fail();}
    if (content.includes('\0') || !Buffer.from(content, 'utf8').equals(retained)) fail();
    const current = await lstat(await admittedPath(source, path), {bigint: true});
    if (stamp(current) !== stamp(after) || !current.isFile()) fail();
    return {absolute, content, version: 'sha256:' + createHash('sha256').update(stamp(after)).update('\0').update(retained).digest('hex'), mode: Number(after.mode & 0o777n)};
  } finally {await file.close();}
}

/** Conditional replacement is serialized against this provider's writers. External editors are checked again before atomic rename, not locked by an OS-wide CAS. */
export function createSourceFilesBinding(options: {instanceId: string; sources: readonly SourceFilesConfiguration[]; origin(): string | undefined; prefix?: string; authorize?(request: import('node:http').IncomingMessage): Promise<boolean>}): HostBinding {
  if (!options.instanceId || new Set(options.sources.map(source => source.id)).size !== options.sources.length) throw new TypeError('Source files require an instance and distinct configured IDs');
  const sources = new Map(options.sources.map(source => [source.id, {...source}]));
  const lanes = new Map<string, Promise<unknown>>(), attempts = new Map<string, {input: SourceFileSaveInput; result: Promise<SourceFileSaveResult>}>();
  const pending = new Set<Promise<unknown>>(); let stopped = false;
  function admit(input: {instanceId: string; sourceId: string}, write = false) {
    const source = sources.get(input.sourceId);
    if (stopped || input.instanceId !== options.instanceId || !source) throw new Unavailable('Original host instance or configured Source changed; reconnect explicitly');
    if (write && !source.writable) throw new Unavailable('This Source is read-only');
    return source;
  }
  async function list(input: Parameters<SourceFilesClient['list']>[0]) {
    try {
      const source = admit(input), absolute = await admittedPath(source, input.directory);
      const entries = (await readdir(absolute, {withFileTypes: true})).filter(item => isSourcePath(item.name) && !item.isSymbolicLink() && (item.isFile() || item.isDirectory())).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
      await admittedPath(source, input.directory); admit(input);
      return {state: 'available' as const, entries: entries.slice(0, 500).map(item => ({name: item.name, path: input.directory === '.' ? item.name : input.directory + '/' + item.name, kind: item.isDirectory() ? 'directory' as const : 'file' as const})), complete: entries.length <= 500};
    } catch (error) {return {state: 'unavailable' as const, message: message(error)};}
  }
  async function read(input: Parameters<SourceFilesClient['read']>[0]) {
    try {const source = admit(input), found = await snapshot(source, input.path); admit(input); return {state: 'available' as const, content: found.content, version: found.version, writable: source.writable, digest: 'sha256:' + createHash('sha256').update(found.content, 'utf8').digest('hex'), capturedAt: new Date().toISOString()};}
    catch (error) {return {state: 'unavailable' as const, message: message(error)};}
  }
  async function replace(input: SourceFileSaveInput): Promise<SourceFileSaveResult> {
    let temporary: string | undefined, dispatched = false;
    try {
      const source = admit(input, true), before = await snapshot(source, input.path);
      if (before.version !== input.expectedVersion) return {state: 'conflict', effect: 'none', originalRequest: input, currentVersion: before.version};
      temporary = join(dirname(before.absolute), '.dancingai-source-' + randomUUID() + '.tmp');
      await admittedPath(source, input.path); admit(input, true);
      const staged = await open(temporary, 'wx', before.mode);
      try {await staged.writeFile(input.content, 'utf8'); await staged.chmod(before.mode); await staged.sync();} finally {await staged.close();}
      const current = await snapshot(source, input.path);
      if (current.version !== input.expectedVersion) return {state: 'conflict', effect: 'none', originalRequest: input, currentVersion: current.version};
      admit(input, true); await admittedPath(source, input.path);
      dispatched = true; await rename(temporary, current.absolute); temporary = undefined;
      const after = await snapshot(source, input.path);
      if (after.content !== input.content) return {state: 'unknown', originalRequest: input};
      return {state: 'saved', originalRequest: input, version: after.version};
    } catch (error) {return dispatched ? {state: 'unknown', originalRequest: input} : {state: 'refused', effect: 'none', originalRequest: input, message: message(error)};}
    finally {if (temporary) await unlink(temporary).catch(() => undefined);}
  }
  async function save(input: SourceFileSaveInput): Promise<SourceFileSaveResult> {
    try {admit(input, true);} catch (error) {return {state: 'refused', effect: 'none', originalRequest: input, message: message(error)};}
    const key = JSON.stringify([input.sourceId, input.requestId]), previous = attempts.get(key);
    if (previous) return equalIntent(previous.input, input) ? previous.result : {state: 'refused', effect: 'none', originalRequest: input, message: 'requestId belongs to a different frozen Source save'};
    if (attempts.size >= 64) return {state: 'refused', effect: 'none', originalRequest: input, message: 'Source save receipt capacity reached; retain original attempts'};
    const original = structuredClone(input), result = (lanes.get(input.sourceId) ?? Promise.resolve()).catch(() => undefined).then(() => replace(original));
    lanes.set(input.sourceId, result); attempts.set(key, {input: original, result}); return result;
  }
  async function lookupSave(input: Parameters<SourceFilesClient['lookupSave']>[0]) {
    try {admit(input); const attempt = attempts.get(JSON.stringify([input.sourceId, input.requestId])); return attempt ? {state: 'found' as const, result: await attempt.result} : {state: 'not-found' as const};}
    catch (error) {return {state: 'unavailable' as const, message: message(error)};}
  }
  const prefix = (options.prefix ?? SOURCE_FILES_PREFIX) as `/${string}`;
  if (!prefix.startsWith('/') || prefix.endsWith('/') || prefix.includes('?') || prefix.includes('#') || prefix.includes('\\')) throw new TypeError('Source files prefix must be an absolute route without a trailing slash');
  const native = implement(sourceFilesContract);
  const router = native.router({discover: native.discover.handler(() => ({instanceId: options.instanceId, sources: [...sources.values()].map(({id, writable}) => ({id, writable}))})), list: native.list.handler(({input}) => list(input)), read: native.read.handler(({input}) => read(input)), save: native.save.handler(({input}) => save(input)), lookupSave: native.lookupSave.handler(({input}) => lookupSave(input))});
  const handler = new RPCHandler(router, {plugins: [new BodyLimitPlugin({maxBodySize: 8 * 1024 * 1024})]});
  return {
    routes: [{path: prefix + '/', match: 'prefix'}],
    async handle(request, response) {
      if (!new URL(request.url ?? '/', 'http://localhost').pathname.startsWith(prefix + '/')) return false;
      const origin = options.origin();
      if (stopped || !origin || request.headers.host !== new URL(origin).host || request.headers.origin !== undefined && request.headers.origin !== origin || request.headers['sec-fetch-site'] === 'cross-site' || request.headers['content-encoding'] || request.method !== 'POST') {request.resume(); response.writeHead(403).end(); return true;}
      const work = (async () => {
        if (options.authorize && !await options.authorize(request) || stopped) {request.resume(); response.writeHead(403).end(); return;}
        response.setHeader('cache-control', 'no-store');
        const result = await handler.handle(request, response, {prefix});
        if (!result.matched) {request.resume(); response.writeHead(404).end();}
      })();
      pending.add(work);
      try {await work;} finally {pending.delete(work);} return true;
    },
    stopAdmission() {stopped = true;},
    async whenDrained() {while (pending.size) await Promise.allSettled([...pending]); await Promise.allSettled([...lanes.values()]);},
    async dispose() {stopped = true; await this.whenDrained(); attempts.clear();},
  };
}
