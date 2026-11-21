/** @aiPurpose Separate native scope/cancellation policy from the serializable current-observation contract. */
import type {Diagnostic} from '@icomment/xschema';
import type {FeedbackCoverage, CurrentQueryObservation, CurrentRecordSummary} from '../contracts.js';
import type {FeedbackObservationInput, FeedbackObservationResult} from '../../contract/index.js';
export type {FeedbackObservationInput, FeedbackObservationResult} from '../../contract/index.js';

/** @aiPurpose Borrow current host authorization without exposing credentials in a continuation. @aiUsage scope is a non-secret stable identity for effective authority, changed on revocation/rebind; admit rechecks individual candidates. Omitting scope selects this owner's local authority. */
export type FeedbackObservationOptions = {signal?: AbortSignal; scope?: string; admit?: (address: string) => boolean | Promise<boolean>};
/** @aiPurpose Read one short page while retaining actual work until it returns. @aiUsage A cancellation drains the already admitted finite source read, stops further candidate checks and returns cancelled; it does not detach background work. */
export type FeedbackCurrentObserver = (input?: FeedbackObservationInput, options?: FeedbackObservationOptions) => Promise<FeedbackObservationResult>;
/** @aiPurpose Carry one literal source-order candidate, including invalid or unreadable input. @aiUsage matches reflects the complete exact status, independently of display-field omission. */
export type FeedbackObservationCandidate = {summary: CurrentRecordSummary; matches: boolean};
/** @aiPurpose Borrow bounded enumeration from a selected source. @aiUsage after is exclusive in SQLite BINARY text order; limit includes one look-ahead candidate. Source discovery limits remain in coverage. */
export type FeedbackObservationRead = (request: {after: string; prefix: string; statuses: string[]; limit: number; signal: AbortSignal}) => Promise<{
  candidates: FeedbackObservationCandidate[]; exhausted: boolean; coverage: FeedbackCoverage; diagnostics: Diagnostic[]; observations?: CurrentQueryObservation[];
} | {error: string}>;
