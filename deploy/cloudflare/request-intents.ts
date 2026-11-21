import type {FeedbackBytesStore} from '@dancingai/feedback/model';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', {fatal: true});
const prefix = 'project-request-intents/2/';
const digest = async (bytes: Uint8Array) => Buffer.from(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))).toString('hex');

/** Private content-addressed originals. Only the D1 journal can claim public request identity. */
export function createRequestIntents(bytes: FeedbackBytesStore, inlineLimit: number, byteLimit: number) {
  async function original(key: string) {
    if (!/^[a-f0-9]{64}$/.test(key)) throw Error('Invalid original request reference');
    const result = await bytes.readBytes(prefix + key, byteLimit);
    if (!result.ok || await digest(result.value) !== key) throw Error('Original request unavailable');
    return result.value;
  }
  return {
    async retain(input: unknown) {
      const body = encoder.encode(JSON.stringify(input));
      if (body.byteLength <= inlineLimit) return;
      const key = await digest(body);
      const written = await bytes.createBytes(prefix + key, body, byteLimit);
      if (!written.ok) {
        if (written.error.code !== 'already_exists') throw Error('Original request retention unconfirmed');
        await original(key);
      }
      return key;
    },
    async read(key: string): Promise<unknown> {return JSON.parse(decoder.decode(await original(key)));},
  };
}
