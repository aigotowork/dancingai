/** @aiPurpose Bound JSON transport shared by generated application clients. */
export class ApiClientError extends Error {
  constructor(readonly code: 'forbidden' | 'invalid-response' | 'unavailable', message: string) {super(message); this.name = 'ApiClientError';}
}
export function boundedJsonFetch(fetcher: typeof globalThis.fetch, limit: number): (request: Request) => Promise<Response> {
  return async request => {
    const response = await fetcher(request);
    if (response.ok && !response.headers.get('content-type')?.startsWith('application/json')) {await response.body?.cancel(); throw new ApiClientError('invalid-response', 'The local API did not return JSON');}
    const reader = response.body?.getReader(), chunks: Uint8Array[] = []; let size = 0;
    if (reader) try {
      while (true) {
        const chunk = await reader.read(); if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > limit) throw new ApiClientError('invalid-response', `The local API response exceeds ${limit} bytes`);
        chunks.push(chunk.value);
      }
    } finally {await reader.cancel().catch(() => undefined); reader.releaseLock();}
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) {bytes.set(chunk, offset); offset += chunk.byteLength;}
    return new Response(size ? bytes : null, {status: response.status, statusText: response.statusText, headers: response.headers});
  };
}
