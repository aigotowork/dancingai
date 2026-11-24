/** @aiPurpose Recover explicitly issued submit credentials under a host-owned encryption key. */
import {randomBytes, webcrypto} from 'node:crypto';

export function projectTokenVault(key: string, endpoint: string) {
  if (!/^[a-f0-9]{64}$/i.test(key)) throw new TypeError('DANCINGAI_PROJECT_TOKEN_KEY must be 32 bytes encoded as hex');
  let imported: ReturnType<typeof webcrypto.subtle.importKey> | undefined;
  const aesKey = () => imported ??= webcrypto.subtle.importKey('raw', Buffer.from(key,'hex'), 'AES-GCM', false, ['encrypt','decrypt']);
  const algorithm = (storageId: string, iv: Buffer) => ({name:'AES-GCM',iv,additionalData:Buffer.from(JSON.stringify(['submit-v1',endpoint,storageId]))});
  return {
    async seal(storageId: string, token: string) {
      const iv = randomBytes(12);
      const bytes = await webcrypto.subtle.encrypt(algorithm(storageId,iv),await aesKey(),Buffer.from(token));
      return 'v1.' + iv.toString('hex') + '.' + Buffer.from(bytes).toString('hex');
    },
    async open(storageId: string, value: string) {
      const match = /^v1\.([a-f0-9]{24})\.([a-f0-9]{32,8300})$/.exec(value);
      if (!match) throw new TypeError('Invalid submit token envelope');
      const clear = await webcrypto.subtle.decrypt(algorithm(storageId,Buffer.from(match[1]!,'hex')),await aesKey(),Buffer.from(match[2]!,'hex'));
      return Buffer.from(clear).toString('utf8');
    },
  };
}
