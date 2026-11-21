/** @aiPurpose Forward bounded optional work profiles without coupling diagnostics to business settlement. */
import type {WorkProfile} from '@icomment/xschema';
import {packWorkPaths} from '@icomment/xschema';
import {gzipSync} from 'node:zlib';

type Identity = {id: number; traceId: string; operationId: string};
type Sink = {write(line: string): boolean};

/** @aiPurpose Own one request's finite profile transport and explicit loss counters.
 * @aiUsage A sink must return false on backpressure and never await writes. Root end counts callbacks seen at root settlement, not future shared work. */
export function profileTransport(identity: Identity, sink: Sink): (profile: WorkProfile) => void {
  const limits = {profiles: 128, profileBytes: 64 * 1024, frames: 256, bytes: 512 * 1024, fragmentCharacters: 3072, queuedBytes: 32 * 1024};
  const dropped = {oversize: 0, capacity: 0, transport: 0, serialization: 0};
  const causal = {seen: 0, emitted: 0};
  const paths = {seen: 0, emitted: 0};
  let seen = 0, emitted = 0, frames = 0, bytes = 0, observerMs = 0;
  const emit = (event: 'profile' | 'causal' | 'paths' | 'end', value: object): boolean => {
    try {return sink.write(`[iComment] query.work.${event} ${JSON.stringify({...identity, ...value})}\n`);}
    catch {return false;}
  };
  const payload = (event: 'profile' | 'causal' | 'paths', sequence: number, value: object, causalExpected = false, pathsExpected = false): boolean => {
      const data = Buffer.from(JSON.stringify(value));
      if (data.length > limits.profileBytes) {dropped.oversize++; return false;}
      // Encoding depends on payload size, not whether path tracing is enabled.
      // The decoded and shared request bounds still apply before any emission.
      const compressed = gzipSync(data, {level: 1});
      const useGzip = compressed.length < data.length;
      const encoded = (useGzip ? compressed : data).toString('base64'), parts = Math.ceil(encoded.length / limits.fragmentCharacters);
      if (frames + parts > limits.frames || bytes + encoded.length > limits.bytes) {dropped.capacity++; return false;}
      frames += parts; bytes += encoded.length;
      for (let part = 0; part < parts; part++) {
        if (!emit(event, {sequence, part, parts, ...(useGzip ? {encoding: 'gzip', decodedBytes: data.length} : {}), ...(causalExpected ? {causalExpected: true} : {}), ...(pathsExpected ? {pathsExpected: true} : {}), data: encoded.slice(part * limits.fragmentCharacters, (part + 1) * limits.fragmentCharacters)})) {
          dropped.transport++; return false;
        }
      }
      return true;
  };
  return (profile: WorkProfile): void => {
    const started = performance.now(), sequence = ++seen;
    try {
      if (sequence > limits.profiles) {dropped.capacity++; return;}
      const {causal: detail, paths: callPaths, ...base} = profile;
      if (callPaths) paths.seen++;
      if (!payload('profile', sequence, base, !!detail, !!callPaths)) return;
      emitted++;
      if (detail) {causal.seen++; if (payload('causal', sequence, detail)) causal.emitted++;}
      if (callPaths && payload('paths', sequence, packWorkPaths(callPaths))) paths.emitted++;
    } catch {dropped.serialization++;}
    finally {
      observerMs += performance.now() - started;
      if (profile.operationId === identity.operationId) emit('end', {seen, emitted, frames, bytes, causal: {...causal}, ...(paths.seen ? {paths: {...paths}} : {}), dropped: {...dropped}, limits,
        observerMs, overheadScope: 'profile encode and sink calls before root terminal; excludes async OS drain and late callbacks'});
    }
  };
}
