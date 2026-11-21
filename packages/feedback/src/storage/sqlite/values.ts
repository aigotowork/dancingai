/** @aiPurpose Validate and encode storage values without interpreting Feedback business rules. */
import type {CurrentFailure} from '../../model/model/index.js';
import {StorageError} from '../document-values.js';
export {StorageError, checkByteLimit, encodeContent, encodeMetadata, patchedValues} from '../document-values.js';

/** @aiPurpose Preserve one opaque, finite UTF-8 record key. @aiUsage No path, extension, traversal or fragment interpretation is performed. */
export function checkedAddress(address: string): string {
  if (typeof address !== 'string' || !address.length || Buffer.byteLength(address, 'utf8') > 16384 || Buffer.from(address).toString('utf8') !== address) {
    throw new StorageError('invalid_input', 'Expected a nonempty UTF-8 key of at most 16384 bytes.');
  }
  return address;
}

/** @aiPurpose Map storage and SQLite failures to the existing public result. @aiUsage Preserve diagnostic causes without interpreting a storage failure as domain validation. */
export function failure(error: unknown, address?: string): CurrentFailure {
  const sqlite = error instanceof Error && 'errcode' in error ? error.errcode : undefined;
  const code = error instanceof StorageError ? error.code : sqlite === 1555 || sqlite === 2067 ? 'already_exists' : 'io_error';
  const message = error instanceof Error ? error.message : 'SQLite operation failed.';
  const detail = error instanceof StorageError ? error.detail : typeof sqlite === 'number' ? `sqlite_${sqlite}` : code;
  return {code, message, ...(address === undefined ? {} : {address, diagnostics: [{code: detail, message, address}]})};
}
