export const MAX_BODY = 12 * 1024 * 1024;
export const MAX_BYTES = 8 * 1024 * 1024;
export class Refusal extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}
export function json(response, status, value) {
  if (response.destroyed || response.writableEnded) return;
  let body = JSON.stringify(value);
  if (Buffer.byteLength(body) > 16 * 1024 * 1024) {status = 503; body = '{"state":"unknown","code":"response-limit"}';}
  response.writeHead(status, {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff'});
  response.end(body);
}
export async function readJson(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] ?? '')) throw new Refusal('content-type', 415);
  let length = 0; const chunks = [];
  for await (const chunk of request) {
    length += chunk.length;
    if (length > MAX_BODY) throw new Refusal('body-limit', 413);
    chunks.push(chunk);
  }
  try {return JSON.parse(Buffer.concat(chunks).toString('utf8'));} catch {throw new Refusal('invalid-json');}
}
export function logicalKey(value) {
  if (typeof value !== 'string' || value.length > 1024 || !/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(value) || value.split('/').some(x => x === '.' || x === '..')) throw new Refusal('invalid-logical-key');
  return value;
}
export function bytes(response, value, mediaType) {
  if (response.destroyed || response.writableEnded) return;
  response.writeHead(200, {'content-type': mediaType || 'application/octet-stream', 'content-length': value.length, 'content-disposition': 'attachment', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox"});
  response.end(value);
}
