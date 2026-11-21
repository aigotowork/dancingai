/** @aiPurpose Validate ordinary JSON documents, patches and byte budgets across database stores. */
import type {CurrentFailure, CurrentPatch, JsonObject, JsonValue} from '../model/model/index.js';

/** @aiPurpose Carry a storage boundary failure. @aiUsage Private to this binding; callers receive the existing Core result vocabulary. */
export class StorageError extends Error {
  constructor(readonly code: CurrentFailure['code'], message: string, readonly detail: string = code) {super(message);}
}

function plainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && [null, Object.prototype].includes(Object.getPrototypeOf(value));
}

function jsonValue(value: unknown, parents: Set<object>): void {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return;
  if (typeof value !== 'object' || parents.has(value) || (!Array.isArray(value) && !plainObject(value))) {
    throw new StorageError('invalid_input', 'Metadata must contain only finite JSON values, without cycles.');
  }
  parents.add(value);
  const keys = Reflect.ownKeys(value);
  if (Array.isArray(value) && (keys.length !== value.length + 1 || keys.some(key => key !== 'length' && (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key))))) {
    throw new StorageError('invalid_input', 'Metadata arrays must be dense JSON arrays without extra properties.');
  }
  for (const key of keys) {
    if (Array.isArray(value) && key === 'length') continue;
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
    if (typeof key !== 'string' || !descriptor.enumerable || !('value' in descriptor)) {
      throw new StorageError('invalid_input', 'Metadata must contain ordinary enumerable JSON fields.');
    }
    jsonValue(descriptor.value, parents);
  }
  parents.delete(value);
}

/** @aiPurpose Snapshot a plain metadata object with lossless JSON fields. @aiUsage Reject values JSON.stringify would silently drop or reinterpret. */
export function encodeMetadata(metadata: unknown): string {
  if (!plainObject(metadata)) throw new StorageError('invalid_input', 'Expected a plain JSON metadata object.');
  jsonValue(metadata, new Set());
  return JSON.stringify(metadata);
}

/** @aiPurpose Encode ordinary body text, including zero bytes and escaped Unicode. @aiUsage JSON storage avoids lossy UTF-8 conversion of JavaScript body strings. */
export function encodeContent(content: unknown): string {
  if (typeof content !== 'string') throw new StorageError('invalid_input', 'Expected string content.');
  return JSON.stringify(content);
}

/** @aiPurpose Apply a top-level storage patch. @aiUsage Removal precedes assignment; unspecified fields and empty body semantics follow the Core port. */
export function patchedValues(metadata: JsonObject, content: string, patch: CurrentPatch): {metadata: string; content: string} {
  if (!plainObject(patch) || (patch.metadata !== undefined && !plainObject(patch.metadata))) throw new StorageError('invalid_input', 'Expected an ordinary document patch.');
  const remove = patch.metadata?.remove === undefined ? [] : patch.metadata.remove;
  if (!Array.isArray(remove) || remove.some(key => typeof key !== 'string')) throw new StorageError('invalid_input', 'Patch removal keys must be strings.');
  const set: JsonObject = JSON.parse(encodeMetadata(patch.metadata?.set === undefined ? {} : patch.metadata.set));
  // A null prototype preserves ordinary authored keys such as __proto__ without invoking setters.
  const next: Record<string, JsonValue> = Object.assign(Object.create(null), metadata);
  for (const key of remove) delete next[key];
  for (const [key, value] of Object.entries(set)) next[key] = value;
  return {metadata: encodeMetadata(next), content: encodeContent(patch.content === undefined ? content : patch.content)};
}

/** @aiPurpose Require a real positive byte budget. @aiUsage Empty byte arrays remain valid; a zero budget does not. */
export function checkByteLimit(maxBytes: number): void {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new StorageError('invalid_input', 'maxBytes must be a positive safe integer.');
}

