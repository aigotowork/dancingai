/** Compact names only; full fingerprints remain authoritative for integrity and immutable intent. */
import {fingerprint} from './importing/model.js';
const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
function encode(value: bigint): string {
  let key = '';
  for (let index=0;index<22;index++) {key=alphabet[Number(value%62n)]+key;value/=62n;}
  return key;
}
/** 128 digest bits as 22 alphanumeric characters. Names do not grant access or reserve addresses. */
export async function compactAddressKey(value: unknown): Promise<string> {
  return encode(BigInt('0x'+(await fingerprint(value)).slice(7,39)));
}
/** Eight base62 digits within the selected directory and record-type namespace. Exclusive create owns collisions. */
export function randomRecordKey(): string {
  const bytes=globalThis.crypto.getRandomValues(new Uint8Array(16));
  return encode(BigInt('0x'+Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join(''))).slice(-8);
}
