/** @aiPurpose Validate the finite current-native envelope independently of domain values. */
import {record} from '../validation.js';
import type {NativeFileMethods, NativeFileProfile, NativeFileResult, NativeFileTarget} from './contracts.js';
/** @aiPurpose Identify mutating calls for conservative unknown-effect reporting. @aiUsage This is transport classification, not permission to replay. */
export const fileMutations = new Set<string>(['createAnnotation', 'createReply', 'importResource', 'attachResource', 'detachResource']);
/** @aiPurpose Limit dispatch to the public current session. @aiUsage Unknown names never reach a provider. */
export const fileMethods: ReadonlyArray<keyof NativeFileMethods> = ['createAnnotation', 'createReply', 'listDirectory', 'materials', 'importResource', 'describeResource', 'readResource', 'resources', 'attachResource', 'detachResource', 'read', 'responses'];
/** @aiPurpose Check original root identity without browser-side path resolution. @aiUsage Native separately verifies physical identity before opening. */
export function fileTarget(raw: unknown): NativeFileTarget {
  const value = record(raw, ['workspaceRoot']);
  if (typeof value.workspaceRoot !== 'string' || !value.workspaceRoot || value.workspaceRoot.includes('\0')) throw new TypeError('Invalid current root');
  return Object.freeze({workspaceRoot: value.workspaceRoot});
}
/** @aiPurpose Snapshot configured profiles without acquiring files. @aiUsage Reject duplicate or malformed identities. */
export function fileProfiles(raw: unknown): ReadonlyArray<NativeFileProfile> {
  if (!Array.isArray(raw) || raw.length > 64) throw new TypeError('Invalid current profiles');
  const ids = new Set<string>();
  return Object.freeze(raw.map(item => {
    const value = record(item, ['id', 'label', 'target']);
    if (typeof value.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value.id) || ids.has(value.id) || typeof value.label !== 'string' || value.label.length > 256) throw new TypeError('Invalid current profile identity');
    ids.add(value.id); return Object.freeze({id: value.id, label: value.label, target: fileTarget(value.target)});
  }));
}
/** @aiPurpose Preserve finite transport failures without implying a business receipt. @aiUsage Domain results remain inside the successful wrapper. */
export function fileFailure(message: string, effect: 'none' | 'unknown' = 'none'): NativeFileResult<never> {return {ok: false, error: {message, effect}};}

/** @aiPurpose Omit absent optional object fields while preserving typed bytes. @aiUsage Domain JSON results use omitted optionals; no byte or error semantics are transformed. */
export function fileWireValue(value: unknown): unknown {
  if (value === undefined) return null;
  if (value instanceof Uint8Array) return value;
  if (Array.isArray(value)) return value.map(fileWireValue);
  if (value && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value)))
    return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => [key, fileWireValue(item)]));
  return value;
}
