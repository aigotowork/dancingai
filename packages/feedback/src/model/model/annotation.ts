/** Annotation owns content validity, independent handling status and optimistic revision changes. */
import type {CurrentAnnotation, CurrentRecord} from './records.js';
import type {CurrentResult} from './ports.js';
import {checkCurrentRecord, logicalFeedbackIdentity} from './validation.js';
import {currentDecisionActions} from './decisions/validation.js';

export class FeedbackAnnotationState {
  readonly #record: CurrentRecord<CurrentAnnotation>;
  readonly #revision: number;
  constructor(record: CurrentRecord<CurrentAnnotation>, revision = 0) {
    if (!Number.isSafeInteger(revision) || revision < 0 || !checkCurrentRecord(record, logicalFeedbackIdentity).valid || record.metadata.schema !== 'feedback-annotation') throw new Error('Expected a valid Annotation and nonnegative safe revision.');
    this.#record = structuredClone(record); this.#revision = revision;
  }
  get revision() {return this.#revision;}
  get address() {return this.#record.address;}
  get status() {return this.#record.metadata.status;}
  get actions() {return currentDecisionActions(this.status);}
  snapshot(): CurrentRecord<CurrentAnnotation> {return structuredClone(this.#record);}
  /** Compatibility command preserves custom status words. The owner must persist the returned revision atomically or serialize the complete use case. */
  setStatus(input: {status: string; expectedRevision: number}): CurrentResult<FeedbackAnnotationState> {
    if (input.expectedRevision !== this.revision) return {ok: false, error: {code: 'invalid_input', address: this.address, message: 'Annotation revision conflict.'}};
    if (typeof input.status !== 'string' || !/\S/.test(input.status)) return {ok: false, error: {code: 'invalid_input', address: this.address, message: 'Status must be nonblank.'}};
    if (input.status === this.status) return {ok: true, value: this};
    if (this.revision === Number.MAX_SAFE_INTEGER) return {ok: false, error: {code: 'invalid_input', address: this.address, message: 'Annotation revision exhausted.'}};
    return {ok: true, value: new FeedbackAnnotationState({...this.#record, metadata: {...this.#record.metadata, status: input.status}}, this.revision + 1)};
  }
  /** Native workflow commands require the caller's exact current basis. Confirm additionally requires an observed processing statement. */
  transition(input: {action: 'report' | 'confirm' | 'reopen'; expectedRevision: number; processingBasis?: boolean}): CurrentResult<FeedbackAnnotationState> {
    if (!this.actions.includes(input.action) || input.action === 'confirm' && input.processingBasis !== true) return {ok: false, error: {code: 'invalid_input', address: this.address, message: 'Handling action is unavailable for this Annotation and basis.'}};
    return this.setStatus({status: input.action === 'report' ? 'addressed' : input.action === 'confirm' ? 'resolved' : 'open', expectedRevision: input.expectedRevision});
  }
}
