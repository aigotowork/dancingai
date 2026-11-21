/** @aiPurpose Generate browser request/lease identities in secure and ordinary HTTP contexts. */
/** @aiPurpose Produce a cryptographically random UUIDv4 without secure-context-only randomUUID. @aiUsage This is identity only and never grants access or replaces a signed ticket. */
export function createBrowserId(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 15) | 64; bytes[8] = (bytes[8]! & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

/** 128 random bits as 22 alphanumeric characters; works on ordinary HTTP without randomUUID. */
export function createCompactId(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  let value = BigInt('0x'+Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('')), id = '';
  for (let index=0;index<22;index++) {id=alphabet[Number(value%62n)]+id;value/=62n;}
  return id;
}
