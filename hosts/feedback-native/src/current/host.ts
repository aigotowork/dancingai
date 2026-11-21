/** @aiPurpose Dispatch current file services under one exact native root and bounded resource lifetime. */
import {realpath, stat} from 'node:fs/promises';
import {ownNativeFileRoot} from './ownership.js';
import {createFeedbackProvider, type FeedbackProvider} from '@dancingai/feedback/node';
import {annotationDraftSchema, jsonObjectSchema} from '@dancingai/feedback/contract/schemas';
import {createNativeLogicalPeer} from '../transport.js';
import type {NativeJsonChannel} from '../transport.js';
import {equal, record} from '../validation.js';
import {fileFailure, fileMethods, fileMutations, fileTarget, fileWireValue} from './protocol.js';
import {validateNativeFileConfiguration} from './configuration.js';
import type {NativeFileConfiguration} from './configuration.js';
import type {NativeFileMethods, NativeFileResult} from './contracts.js';

/** @aiPurpose Own one current-file provider without a historical provider or background listener. @aiUsage Await cleanup and prove OS exit separately; admission never replays repeated requests. */
export async function serveNativeFiles(channel: NativeJsonChannel, supplied: NativeFileConfiguration, origin: string): Promise<NativeFileResult<void>> {
  const config = validateNativeFileConfiguration(supplied);
  if (origin !== `chrome-extension://${config.extensionId}/`) {channel.close(); return fileFailure('Native extension origin differs');}
  const peer = createNativeLogicalPeer(channel, config.transport, config.limits);
  let state: 'initial' | 'opening' | 'ready' | 'closing' = 'initial', lastId = 0;
  let owner: FeedbackProvider | undefined, opening = Promise.resolve();
  let releaseRoot: (() => Promise<void>) | undefined;
  let closing: Promise<NativeFileResult<void>> | undefined;
  const active = new Set<Promise<unknown>>();
  let finish!: (value: NativeFileResult<void>) => void;
  const done = new Promise<NativeFileResult<void>>(resolve => {finish = resolve;});
  const openingTimer = setTimeout(() => peer.close(), config.limits.requestTimeoutMs);
  const send = async (id: number, result: NativeFileResult<unknown>) => {
    try {await peer.send({kind: 'files-result', id, result: fileWireValue(result)});} catch {peer.close();}
  };
  const close = () => closing ??= (async () => {
    state = 'closing'; clearTimeout(openingTimer);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cleanup = (async (): Promise<NativeFileResult<void>> => {
      try {await opening; await Promise.allSettled([...active]); await owner?.close(); await releaseRoot?.(); return {ok: true, value: undefined};}
      catch (error) {return fileFailure(`Native cleanup failed: ${String(error)}`);}
    })();
    const timeout = new Promise<NativeFileResult<void>>(resolve => {timer = setTimeout(() => resolve(fileFailure('Native cleanup deadline; original operations may remain unknown')), config.limits.closeTimeoutMs);});
    const result = await Promise.race([cleanup, timeout]); if (timer) clearTimeout(timer); return result;
  })();
  peer.onClose(() => {void close().then(finish);});
  const acquire = async (id: number, raw: unknown) => {
    try {
      const input = record(raw, ['profileId', 'target', 'limits', 'transport']);
      const target = fileTarget(input.target), profile = config.profiles.find(profile => profile.id === input.profileId);
      if (!profile || !equal(profile.target, target) || !equal(config.limits, record(input.limits, Object.keys(config.limits))) || !equal(config.transport, record(input.transport, Object.keys(config.transport)))) throw new TypeError('Original profile, root or policy differs');
      const path = profile.target.workspaceRoot;
      if (await realpath(path) !== path || !(await stat(path)).isDirectory()) throw new TypeError('Original root must exist with exact physical identity');
      if (state !== 'opening') return;
      releaseRoot = await ownNativeFileRoot(path);
      if (state !== 'opening') return;
      owner = await createFeedbackProvider({storage: {kind: 'files'}, cwd: path, workspaceRoot: path, configFile: false, query: {index: 'memory'},
        budgets: {max_file_bytes: config.limits.maxBinaryBytes, max_total_bytes: config.limits.maxBinaryBytes * 4,
          max_response_bytes: Math.floor(config.limits.maxMetadataBytes / 2), max_result_bytes: Math.floor(config.limits.maxMetadataBytes / 2)}});
      if (state !== 'opening') return;
      state = 'ready'; clearTimeout(openingTimer); await send(id, {ok: true, value: profile.target});
    } catch (error) {await send(id, fileFailure(String(error))); peer.close();}
  };
  const dispatch = async (method: keyof NativeFileMethods, args: unknown[]): Promise<unknown> => {
    const client = owner!.client;
    // Preserve the native positional/byte protocol while every domain call uses the validated Client.
    const methods: NativeFileMethods = {
      createAnnotation: input => client.annotations.create({...input, draft: annotationDraftSchema.parse(input.draft)}),
      createReply: input => client.discussion.reply(input),
      listDirectory: input => client.directory.list(input),
      materials: (address, options) => client.materials.read({address, ...(options ? {options} : {})}),
      importResource: input => {
        const {bytes, source, ...fields} = input;
        return client.resources.import({...fields, bytes: Array.from(bytes), ...(source === undefined ? {} : {source: jsonObjectSchema.parse(source)})});
      },
      describeResource: address => client.resources.describe({address}),
      readResource: async (address, options) => {
        const result = await client.resources.read({address, ...(options ? {options} : {})});
        if (!result.ok) return result;
        const value = result.value;
        return {ok: true, value: value.state === 'bytes' ? {...value, bytes: Uint8Array.from(value.bytes)} : value};
      },
      resources: owner => client.resources.list({owner}),
      attachResource: (owner, resource) => client.resources.attach({owner, resource}),
      detachResource: (owner, resource) => client.resources.detach({owner, resource}),
      read: (address, options) => client.records.read({address, ...(options ? {options} : {})}),
      responses: (to, options) => client.discussion.responses({to, ...(options ? {options} : {})}),
    };
    return Reflect.apply(methods[method], undefined, args);
  };
  peer.onMessage(raw => {
    try {
      const input = record(raw, ['kind', 'id', 'method', 'input']);
      if (input.kind !== 'files-request' || !Number.isSafeInteger(input.id) || Number(input.id) <= lastId) throw new TypeError('Invalid or repeated native request');
      const id = Number(input.id); lastId = id;
      if (input.method === 'profiles' && state === 'initial') {
        const policy = record(input.input, ['limits', 'transport']);
        if (!equal(record(policy.limits, Object.keys(config.limits)), config.limits) || !equal(record(policy.transport, Object.keys(config.transport)), config.transport)) throw new TypeError('Native policy differs');
        void send(id, {ok: true, value: config.profiles}); return;
      }
      if (input.method === 'acquire' && state === 'initial') {state = 'opening'; opening = acquire(id, input.input); return;}
      if (input.method === 'close') {
        void close().then(async result => {await send(id, result); peer.close(); finish(result);}); return;
      }
      if (input.method !== 'call' || state !== 'ready') {void send(id, fileFailure('Native file session is not ready')); return;}
      const call = record(input.input, ['method', 'args']);
      if (typeof call.method !== 'string' || !fileMethods.includes(call.method as keyof NativeFileMethods) || !Array.isArray(call.args) || call.args.length > 2) throw new TypeError('Unsupported native file call');
      if (active.size >= config.limits.maxInFlight) {void send(id, fileFailure('Native admission at capacity')); return;}
      const method = call.method as keyof NativeFileMethods, args = call.args;
      // Resource byte policy cannot be raised by browser parameters.
      if (method === 'importResource') {
        const resource = args[0] as {bytes?: unknown; maxBytes?: number};
        if (!resource || !(resource.bytes instanceof Uint8Array) || resource.bytes.byteLength > config.limits.maxBinaryBytes) throw new TypeError('Resource exceeds native policy');
        resource.maxBytes = Math.min(resource.maxBytes ?? config.limits.maxBinaryBytes, config.limits.maxBinaryBytes);
      }
      if (method === 'readResource') {
        const options = args[1] as {owner?: string; maxBytes?: number} | undefined;
        args[1] = {...options, maxBytes: Math.min(options?.maxBytes ?? config.limits.maxBinaryBytes, config.limits.maxBinaryBytes)};
      }
      const work = Promise.resolve().then(() => dispatch(method, args)); active.add(work);
      void work.then(value => send(id, {ok: true, value}), error => send(id, fileFailure(String(error), fileMutations.has(method) ? 'unknown' : 'none')))
        .finally(() => active.delete(work));
    } catch {peer.close();}
  });
  return done;
}
