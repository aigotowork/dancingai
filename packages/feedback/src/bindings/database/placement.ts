/** @aiPurpose Bind database record and blob keys without using file paths to locate storage. */
import {randomRecordKey} from '../../services/address-key.js';
import type {JsonValue} from '../../model/model/index.js';
import {isFeedbackAddress} from '../../model/model/index.js';
import type {FeedbackPlacement, FeedbackReferences} from '../../services/ports.js';
import type {ImportPlacement} from '../../services/importing/placement.js';

export function databaseKey(value: string, directory = false): string {
  if (directory && (value === '.' || value === '')) return '.';
  if (!isFeedbackAddress(value) || value.includes('#')) throw new Error('Expected a canonical logical storage key without a carrier fragment.');
  return value;
}
export const databaseFeedbackReferences: FeedbackReferences = {
  reference: (_owner, ref, directory) => databaseKey(ref, directory),
  authored: (_owner, canonical) => databaseKey(canonical, canonical === '.'),
};
const prefix = (directory: string) => databaseKey(directory, true) === '.' ? '' : directory + '/';
const named = (value?: string) => value === undefined ? randomRecordKey() : databaseKey(value);
export const databaseFeedbackPlacement: FeedbackPlacement = {
  annotation: input => {if (input.format !== undefined) throw new Error('Record format is a file storage option.'); return prefix(input.directory) + (input.name === undefined ? 'anno-' : '') + named(input.name);},
  reply: (root, _sequence, input) => {if (input.format !== undefined) throw new Error('Record format is a file storage option.'); const namespace = root.includes('/') ? root.slice(0, root.lastIndexOf('/') + 1) : ''; return namespace + (input.name === undefined ? 'resp-' : '') + named(input.name);},
  resource: (input, token) => ({address: prefix(input.directory) + 'resources/' + token, file: prefix(input.directory) + 'blobs/' + token, kind: 'blob'}),
  collection: () => undefined,
};
export function databaseImportPlacement(identity: JsonValue): ImportPlacement {
  return {
    identity,
    place: ({directory, recordKey, resourceKey}) => ({address: prefix(directory) + 'imports/records/' + recordKey,
      resource: prefix(directory) + 'imports/resources/' + resourceKey, bytes: prefix(directory) + 'imports/blobs/' + resourceKey}),
    reference: (_from, to) => databaseKey(to),
    resourceLocation: (_resource, bytes) => ({blob: databaseKey(bytes)}),
  };
}
