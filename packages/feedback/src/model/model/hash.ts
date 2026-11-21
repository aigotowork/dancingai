/** @aiPurpose Hash exact UTF-8 text or original bytes with portable Web Crypto. */
export const hashBytes = async (bytes: Uint8Array | string): Promise<string> => {
  const value = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : new Uint8Array(bytes);
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', value));
  return 'sha256:' + Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
};
