/** @aiPurpose Bound read-only migration HTTP adapters with their owning listener lifetime. */
import type {HostBinding} from '../host.js';

/** @aiPurpose Share finite transport mechanics between retained and original-history readers. @aiUsage Each adapter owns input semantics; only explicitly admitted exact origins may read. */
export function finiteReadingBinding(options: {
  prefix: string; actions: string[]; origin(): string; allowOrigin?(origin: string): boolean; postSession?: boolean;
  handle(action: string, input: any, origin: string): Promise<unknown>; dispose?(): Promise<void>;
}): HostBinding {
  const routes = options.actions.map(action => ({path: options.prefix + action, match: 'exact' as const}));
  const pending = new Set<Promise<void>>(); let stopping = false;
  return {routes,
    async handle(request, response) {
      if (!routes.some(route => request.url === route.path)) return false;
      const send = (status: number, value: unknown) => {if (response.destroyed || response.headersSent) return; const body = JSON.stringify(value);
        if (Buffer.byteLength(body) > 24 * 1024 * 1024) throw new Error('Read response exceeds the 24 MiB budget.');
        response.writeHead(status, {'content-type': 'application/json', 'cache-control': 'no-store'}).end(body);};
      if (stopping || pending.size >= 8) {send(503, {error: 'Reader closing or at capacity.'}); request.resume(); return true;}
      const operation = (async () => {
        try {
          const origin = options.origin(), caller = request.headers.origin ?? origin;
          if (request.headers.host !== new URL(origin).host || caller !== origin && !options.allowOrigin?.(caller) || request.headers['sec-fetch-site'] === 'cross-site' && !options.allowOrigin?.(caller)) {send(403, {error: 'Original reader origin is not admitted.'}); request.resume(); return;}
          const action = request.url!.slice(options.prefix.length);
          let input: unknown;
          if (action === 'session' && !options.postSession) {if (request.method !== 'GET') throw new Error('Session uses GET.');}
          else {
            if (request.method !== 'POST' || request.headers.origin !== caller || request.headers['content-type']?.split(';')[0] !== 'application/json') throw new Error('Use the declared JSON read operation.');
            const chunks: Buffer[] = []; let bytes = 0;
            for await (const chunk of request) {const part = Buffer.from(chunk); bytes += part.byteLength; if (bytes > 65536) throw new Error('Read input exceeds 64 KiB.'); chunks.push(part);}
            input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Read input must be an object.');
          }
          send(200, await options.handle(action, input, caller));
        } catch (error) {send(400, {error: error instanceof Error ? error.message : 'Original read unavailable.'}); request.resume();}
      })();
      pending.add(operation); try {await operation;} finally {pending.delete(operation);} return true;
    },
    stopAdmission() {stopping = true;}, async whenDrained() {await Promise.allSettled([...pending]);},
    async dispose() {stopping = true; await Promise.allSettled([...pending]); await options.dispose?.();},
  };
}
