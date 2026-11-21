/** @aiPurpose Keep Cloudflare key, size and failure policy at the storage boundary. */
import type {CurrentFailure, CurrentResult, CurrentWriteResult} from '../../model/model/index.js';
import {StorageError} from '../document-values.js';
import type {CloudflareFeedbackScope} from './contracts.js';

const encoder = new TextEncoder();
const malformed = /[\uD800-\uDFFF]/u;
export const byteLength = (text: string) => encoder.encode(text).byteLength;
export const MAX_D1_DOCUMENT_BYTES = 1_000_000;
export const MAX_R2_FEEDBACK_BYTES = 32 * 1024 * 1024;

export function checkedAddress(address: string): string {
  if (typeof address !== 'string' || !address.length || malformed.test(address) || byteLength(address) > 16384) {
    throw new StorageError('invalid_input', 'Expected a nonempty UTF-8 key of at most 16384 bytes.');
  }
  return address;
}

export function namespaceOf(scope: CloudflareFeedbackScope): string {
  const {serverId, spaceId} = scope;
  if ([serverId, spaceId].some(key => typeof key !== 'string' || !key || malformed.test(key) || byteLength(key) > 1024)) {
    throw new StorageError('invalid_input', 'Expected nonempty Feedback server and space identities of at most 1024 UTF-8 bytes each.');
  }
  return JSON.stringify([serverId, spaceId]);
}

export async function hash(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
  return Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
}

function failure(error: unknown, fallback: string, address?: string): CurrentFailure {
  const code = error instanceof StorageError ? error.code : 'io_error';
  const detail = error instanceof StorageError ? error.detail : code;
  const message = error instanceof StorageError ? error.message : fallback;
  return {code, message, ...(address === undefined ? {} : {address, diagnostics: [{code: detail, message, address}]})};
}

export async function reading<T>(action: () => Promise<T>, fallback: string, address?: string): Promise<CurrentResult<T>> {
  try { return {ok: true, value: await action()}; }
  catch (error) { return {ok: false, error: failure(error, fallback, address)}; }
}

export async function writing(address: string, action: (uncertain: (pending: boolean) => void) => Promise<void>,
  fallback: string): Promise<CurrentWriteResult<{address: string}>> {
  let pending = false;
  try {
    checkedAddress(address);
    await action(value => {pending = value;});
    return {ok: true, value: {address}};
  } catch (error) {
    return {ok: false, error: failure(error, fallback, address), effect: pending ? 'unknown' : 'none'};
  }
}
