/** @aiPurpose Preserve file carrier-relative reference semantics for file compositions. */
import {posix} from 'node:path';
import {currentRecordLocation, isFeedbackAddress, isFeedbackRef} from '../../model/model/index.js';
import {fileFeedbackRef} from '../../storage/files/index.js';
import type {FeedbackReferences} from '../../services/ports.js';

/** @aiPurpose Resolve an authored local relation against its carrier. @aiUsage Internal to current use cases; normalization never grants filesystem access. */
export function currentReference(owner: string, ref: string, directory = false): string {
  if (!isFeedbackAddress(owner) || !(directory && ref === '.') && !isFeedbackRef(ref)) throw new Error('Expected a canonical owner and a local authored reference.');
  const location = currentRecordLocation(ref), file = /^\.\.?\//.test(location.file) ? posix.join(posix.dirname(currentRecordLocation(owner).file), location.file) : location.file;
  // Carrier-relative directory refs such as ../ retain a trailing slash after join.
  const path = directory && !location.field.length ? file.replace(/\/+$/, '') : file;
  const result = path + (location.field.length ? '#' + location.field.join('/') : '');
  if (!(directory && result === '.') && !isFeedbackAddress(result)) throw new Error('Reference leaves the workspace or is malformed.');
  return result;
}
/** @aiPurpose Bind canonical and authored file references without acquiring filesystem access. @aiUsage Borrow this policy only for the file backend; address resolution does not admit I/O. */
export const fileFeedbackReferences: FeedbackReferences = {reference: currentReference, authored: fileFeedbackRef};
