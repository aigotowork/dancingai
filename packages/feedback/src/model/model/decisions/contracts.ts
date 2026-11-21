/** @aiPurpose Preserve processing statements and human decisions independently of current status and ordinary replies. */
import type {CurrentDocument, CurrentRecord, CurrentResponse} from '../records.js';
import type {CurrentFailure} from '../ports.js';

/** @aiPurpose Retain one selected material's descriptor and bounded byte observation. @aiUsage Verified content has exactly one original file address or blob key; validation rejects ambiguity. Bytes are not copied; a digest describes observed content, never future availability or execution success. */
export type CurrentDecisionMaterial = {
  owner: string; ref: string; address?: string; document?: CurrentDocument;
  content: ({state: 'verified'; digest: string; byteLength: number} & ({file: string} | {key: string}))
    | {state: 'external'; uri: string}
    | {state: 'unavailable'; error: CurrentFailure};
};

/** @aiPurpose Preserve the precise editable records considered for one action. @aiUsage This is a finite semantic-content observation, not a workspace snapshot, access token or immutable evidence store. */
export type CurrentDecisionBasis = {
  schema: 'feedback-decision-basis/1'; observedAt: string;
  feedback: CurrentDocument; processing?: CurrentDocument;
  selectedMaterials: string[]; materials: CurrentDecisionMaterial[];
  coverage: {records: 'selected-and-declared-materials'; attachmentBytes: 'not-retained'; atomic: false};
};

/** @aiPurpose Express a person's explicit conclusion separately from an implementer's processing claim. @aiUsage Host authorization stays external; the author string is descriptive and cannot authenticate a human. */
export type CurrentHandling = {
  schema: 'feedback-handling/1'; basis: CurrentDecisionBasis;
} & ({kind: 'processing'; statusIntent: 'addressed'}
  | {kind: 'verification'; choice: 'confirm'; statusIntent: 'resolved'}
  | {kind: 'verification'; choice: 'reopen'; statusIntent: 'open'});

/** @aiPurpose Store one explicit handling fact in a normal Response carrier. @aiUsage content is the explanation, author is the stated decision maker, created_at is recording time; statusIntent does not prove a status write. */
export type CurrentHandlingRecord = CurrentRecord<CurrentResponse> & {metadata: {handling: CurrentHandling}};

/** @aiPurpose Distinguish ordinary discussion from validated and malformed handling records. @aiUsage External editing is allowed; malformed extensions must not be presented as verified decisions. */
export type CurrentHandlingRead = {kind: 'handling'; record: CurrentHandlingRecord}
  | {kind: 'ordinary'; document: CurrentDocument}
  | {kind: 'invalid'; document: CurrentDocument; reason: string};

/** @aiPurpose Bound retained basis size and material work. @aiUsage Oversized inputs are refused, never silently truncated; character limits count JSON UTF-16 code units. */
export const CURRENT_DECISION_LIMITS = Object.freeze({materials: 32, basisChars: 1024 * 1024, recordChars: 3 * 1024 * 1024, materialBytes: 8 * 1024 * 1024});
