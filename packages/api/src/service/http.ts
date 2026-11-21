/** HTTP rules shared by the Node listener and the Worker Fetch entry. */
export type HttpInput = {
  method: string;
  header(name: string): string | undefined;
  body(): AsyncIterable<Uint8Array | string>;
  discard(): void;
};
export type HttpReply = {status: number; headers?: Record<string, string>; body?: string | Uint8Array<ArrayBuffer>};
export const jsonReply = (status: number, value: unknown): HttpReply => ({
  status, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'}, body: JSON.stringify(value),
});

export class BodyLimitError extends Error {}
export async function readJsonBody(request: HttpInput, maxBytes: number, fatal = false): Promise<unknown> {
  const declared = request.header('content-length');
  if (declared && Number(declared) > maxBytes) {request.discard(); throw new BodyLimitError('Body too large');}
  const decoder = new TextDecoder('utf-8', {fatal});
  const encoder = new TextEncoder();
  let size = 0, value = '';
  for await (const chunk of request.body()) {
    const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk;
    size += bytes.byteLength;
    if (size > maxBytes) throw new BodyLimitError('Body too large');
    value += decoder.decode(bytes, {stream: true});
  }
  return JSON.parse(value + decoder.decode());
}

export function isPageOrigin(value: string): boolean {
  if (/^chrome-extension:\/\/[a-p]{32}$/.test(value)) return true;
  try {const url = new URL(value); return url.origin === value && /^https?:$/.test(url.protocol);}
  catch {return false;}
}

/** Match a browser origin; callers may opt in to wildcard for bearer-only project APIs. */
export function allowsPageOrigin(value: string, origin: string, allowed: readonly string[], allowWildcard = false): boolean {
  return value === origin || value !== '*' && allowed.includes(value) ||
    allowWildcard && allowed.includes('*') && (value === 'null' || isPageOrigin(value));
}

/** Origin checks and preflight for the public Feedback and Context paths. */
export function portableCors(request: Pick<HttpInput, 'method' | 'header'>, origin: string, allowedOrigins: readonly string[], credentials = false): {status?: 403 | 204; headers: Record<string, string>} {
  const supplied = request.header('origin');
  const vary = {vary: 'Origin'};
  if (supplied !== undefined && !allowsPageOrigin(supplied, origin, allowedOrigins, !credentials) ||
      !supplied && request.header('sec-fetch-site') === 'cross-site') return {status: 403, headers: vary};
  const headers: Record<string, string> = {...vary};
  if (supplied) {
    headers['access-control-allow-origin'] = supplied;
    headers['access-control-expose-headers'] = 'x-feedback-request-id, x-feedback-actor-id';
    if (credentials) headers['access-control-allow-credentials'] = 'true';
  }
  if (request.method !== 'OPTIONS') return {headers};
  const allowed = ['authorization', 'content-type', 'x-feedback-server-id', 'x-feedback-actor-id', 'x-feedback-upload'];
  if (!supplied || !['GET', 'POST'].includes(request.header('access-control-request-method') ?? '') ||
      (request.header('access-control-request-headers') ?? '').split(',').some(header => header.trim() && !allowed.includes(header.trim().toLowerCase()))) return {status: 403, headers};
  return {status: 204, headers: {...headers, 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': allowed.join(', '),
    vary: 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers'}};
}
