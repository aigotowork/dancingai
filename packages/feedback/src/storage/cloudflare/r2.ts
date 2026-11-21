/** @aiPurpose Store original bounded attachment bytes under the admitted private R2 binding. */
import type {CurrentBytesStore} from '../../model/model/index.js';
import {checkByteLimit, StorageError} from '../document-values.js';
import type {CloudflareFeedbackScope, R2FeedbackBinding} from './contracts.js';
import {checkedAddress, hash, MAX_R2_FEEDBACK_BYTES, namespaceOf, reading, writing} from './values.js';

function tooLarge(): never {
  throw new StorageError('invalid_input', 'Attachment exceeds the R2 Feedback byte budget.', 'resource_too_large');
}

/** @aiPurpose Bind private R2 to an exact Feedback authority. @aiUsage The full key is hashed to fit R2's key limit. R2 conditionally creates the object in one call. */
export function createR2FeedbackBytes(bucket: R2FeedbackBinding, scope: CloudflareFeedbackScope): CurrentBytesStore {
  const namespace = namespaceOf(scope);
  const objectKey = async (address: string) => 'feedback-v1/' + await hash(JSON.stringify([namespace, address]));
  return {
    readBytes: (address, maxBytes) => reading(async () => {
      checkedAddress(address);
      checkByteLimit(maxBytes);
      const object = await bucket.get(await objectKey(address));
      if (!object) throw new StorageError('not_found', `No bytes exist at ${address}.`);
      const {size} = object;
      if (!Number.isSafeInteger(size) || size < 0 || size > Math.min(maxBytes, MAX_R2_FEEDBACK_BYTES)) {
        await object.body.cancel().catch(() => {});
        if (!Number.isSafeInteger(size) || size < 0) throw new StorageError('io_error', 'Invalid R2 attachment size.');
        tooLarge();
      }
      const bytes = new Uint8Array(await object.arrayBuffer());
      if (bytes.byteLength !== size) throw new StorageError('io_error', 'R2 attachment did not match its stored size.');
      return bytes;
    }, 'Could not read R2 attachment bytes.', address),
    createBytes: (address, bytes, maxBytes) => writing(address, async uncertain => {
      checkByteLimit(maxBytes);
      if (!(bytes instanceof Uint8Array)) throw new StorageError('invalid_input', 'Expected Uint8Array attachment bytes.');
      if (bytes.byteLength > Math.min(maxBytes, MAX_R2_FEEDBACK_BYTES)) tooLarge();
      const snapshot = new Uint8Array(bytes);
      const key = await objectKey(address);
      uncertain(true);
      const object = await bucket.put(key, snapshot, {onlyIf: {etagDoesNotMatch: '*'}});
      if (object !== null && (!object || typeof object !== 'object')) throw new Error('Invalid R2 write result.');
      uncertain(false);
      if (object === null) throw new StorageError('already_exists', `Bytes already exist at ${address}.`);
    }, 'Could not confirm the R2 attachment write.'),
  };
}
