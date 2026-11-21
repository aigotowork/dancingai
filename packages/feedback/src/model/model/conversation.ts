/** Conversation identity is its original Review; membership commands never copy member state. */
import type {CurrentRecord, CurrentReview, CurrentDocument} from './records.js';
import type {CurrentResult} from './ports.js';
import {checkCurrentRecord, classifyCurrentStatus, logicalFeedbackIdentity} from './validation.js';
export class FeedbackConversation {
  readonly #review: CurrentRecord<CurrentReview>;
  constructor(record: CurrentDocument) {
    const checked = checkCurrentRecord(record, logicalFeedbackIdentity);
    if (!checked.valid || checked.record.metadata.schema !== 'feedback-review') throw new Error('Expected a valid Review conversation.');
    this.#review = structuredClone(checked.record as CurrentRecord<CurrentReview>);
  }
  snapshot(): CurrentRecord<CurrentReview> {return structuredClone(this.#review);}
  /** References must already use this Review carrier basis. Preserve all prior slots and authored extensions. */
  append(members: readonly string[]): CurrentResult<FeedbackConversation> {
    const document = {...this.#review, metadata: {...this.#review.metadata, members: [...this.#review.metadata.members, ...members]}};
    const checked = checkCurrentRecord(document, logicalFeedbackIdentity);
    return checked.valid ? {ok: true, value: new FeedbackConversation(document)} : {ok: false, error: {code: 'invalid_input', address: this.#review.address, message: 'Invalid or duplicate conversation membership.', diagnostics: checked.diagnostics}};
  }
  /** Observations stay aligned with ordered slots, including absent/invalid members. */
  progress(members: readonly (CurrentRecord | undefined)[]) {
    const result = {open: 0, addressed: 0, resolved: 0, closed: 0, unclassified: 0, unavailable: 0};
    for (let position = 0; position < this.#review.metadata.members.length; position++) {
      const member = members[position];
      if (member?.metadata.schema === 'feedback-annotation') result[classifyCurrentStatus(member.metadata.status)]++;
      else result.unavailable++;
    }
    return result;
  }
}
