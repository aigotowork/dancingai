import {canonicalJson} from '../canonical-json.js';
import {hashBytes} from './hash.js';
import type {CurrentDocument} from './records.js';
import type {CurrentFailure} from './ports.js';

/** Fingerprint one logical record, independent of carrier formatting and siblings. */
export const currentDocumentVersion = ({address, metadata, content}: CurrentDocument): string => canonicalJson([address, metadata, content]);
export const currentDocumentFingerprint = (document: CurrentDocument): Promise<string> => hashBytes(currentDocumentVersion(document));
export const currentBasisConflict = (address: string): CurrentFailure => ({
  code: 'basis_conflict', address, message: 'The original record changed before the status write.',
});
