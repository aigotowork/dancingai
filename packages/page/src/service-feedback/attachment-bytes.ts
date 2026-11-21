import {FEEDBACK_ATTACHMENT_MAX_BYTES} from '@dancingai/api/feedback';

/** Validate and decode the original browser-local material for the binary upload port. */
export function decodeAttachmentBytes(base64: string): Uint8Array<ArrayBuffer> {
  const length = attachmentByteLength(base64);
  const binary = atob(base64);
  if (binary.length !== length) throw new Error('附件字节格式无效。');
  const bytes = new Uint8Array(length);
  for (let index = 0; index < length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function attachmentByteLength(base64: string): number {
  if (typeof base64 !== 'string' || base64.length > Math.ceil(FEEDBACK_ATTACHMENT_MAX_BYTES / 3) * 4 || base64.length % 4 !== 0 || /[^A-Za-z0-9+/]/.test(base64.replace(/={1,2}$/, ''))) throw new Error('附件字节格式无效或超过 8 MiB。');
  const length = base64.length / 4 * 3 - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
  if (length > FEEDBACK_ATTACHMENT_MAX_BYTES) throw new Error('附件超过 8 MiB，请保留原件。');
  return length;
}

export async function matchesAttachmentDigest(bytes: Uint8Array<ArrayBuffer>, digest: string, crypto?: SubtleCrypto): Promise<boolean> {
  if (!crypto) return true; // Non-secure pages still use the scope-checked server receipt.
  const hash = new Uint8Array(await crypto.digest('SHA-256', bytes));
  return digest === Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
}
