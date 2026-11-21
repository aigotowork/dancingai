/** Local progress values only; Feedback and Agents keep their own native contracts. */
export function canonical(value) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  }
  throw new TypeError('Receiver values must be finite JSON');
}
export function bytes(value) {return Buffer.byteLength(canonical(value));}
export function requireText(value, name) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError('Explicit ' + name + ' required');
  return value;
}
export function limits(input = {}) {
  const value = {maxItems: 1000, maxBytes: 16 * 1024 * 1024, maxInputBytes: 262144, maxResultBytes: 262144, maxActive: 1, ...input};
  for (const [key, count] of Object.entries(value)) if (!Number.isSafeInteger(count) || count < 1) throw new TypeError('Invalid receiver limit: ' + key);
  if (value.maxInputBytes > value.maxBytes || value.maxResultBytes > value.maxBytes) throw new TypeError('Per-item limits exceed total budget');
  return Object.freeze(value);
}
export class ReceiverCapacityError extends Error {
  constructor() {super('Receiver capacity reached; page and position were not committed'); this.code = 'RECEIVER_FULL';}
}
