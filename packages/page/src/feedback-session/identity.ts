/** @aiPurpose Generate local lease/request identities on HTTPS and ordinary HTTP alike. */
export function pageSessionId(document: Document): string {
  const crypto = document.defaultView!.crypto;
  return crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}
