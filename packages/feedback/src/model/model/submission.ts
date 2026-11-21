/** Submission owns ordered effect knowledge; it never treats a retained request as permission to dispatch again. */
import type {FeedbackConversationSubmission, FeedbackConversationStep} from './conversations.js';
import type {CurrentFailure} from './ports.js';
export class FeedbackSubmission {
  readonly #value: FeedbackConversationSubmission;
  constructor(value: FeedbackConversationSubmission) {
    if (![value.requestId, value.address, value.signature].every(text => typeof text === 'string' && /\S/.test(text)) || !Array.isArray(value.steps)) throw new Error('Expected a request identity, signature and finite effect plan.');
    if (!['pending', 'complete', 'partial', 'unknown', 'rejected'].includes(value.state) || value.steps.some(step =>
      !['annotation', 'conversation', 'reply', 'sequence', 'bytes', 'resource'].includes(step.kind) ||
      !['none', 'saved', 'unknown'].includes(step.effect) || ![step.id, step.address].every(text => typeof text === 'string' && /\S/.test(text)))) throw new Error('Invalid request effect state.');
    if (value.state === 'complete' && value.steps.some(step => step.effect !== 'saved')) throw new Error('A completed request must retain all saved effects.');
    this.#value = structuredClone(value);
  }
  static claim(input: Omit<FeedbackConversationSubmission, 'state'>): FeedbackSubmission {
    if (input.steps.some(step => step.effect !== 'none')) throw new Error('A new request cannot claim prior effects.');
    return new FeedbackSubmission({...input, state: 'pending'});
  }
  snapshot(): FeedbackConversationSubmission {return structuredClone(this.#value);}
  /** Observe interrupted pending claims conservatively; never change their stored facts or dispatch. */
  observation(): FeedbackConversationSubmission {
    const value = this.snapshot();
    if (value.state === 'pending') value.state = value.steps.some(step => step.effect === 'unknown') ? 'unknown' : value.steps.some(step => step.effect === 'saved') ? 'partial' : 'pending';
    return value;
  }
  matches(signature: string) {return this.#value.signature === signature;}
  arm(index: number): void {
    const step = this.#value.steps[index];
    if (this.#value.state !== 'pending' || !step || step.effect !== 'none' || this.#value.steps.slice(0, index).some(prior => prior.effect !== 'saved')) throw new Error('Only the next undispatched effect of this original execution may be armed.');
    step.effect = 'unknown';
  }
  record(index: number, outcome: {effect: FeedbackConversationStep['effect']; error?: CurrentFailure}): void {
    const step = this.#value.steps[index];
    if (!['none', 'saved', 'unknown'].includes(outcome.effect) || outcome.effect !== 'saved' && !outcome.error) throw new Error('A refused or unknown effect requires its original failure.');
    if (this.#value.state !== 'pending' || !step || step.effect !== 'unknown') throw new Error('An effect must be armed before its result is recorded.');
    step.effect = outcome.effect;
    if (outcome.error) {
      step.error = structuredClone(outcome.error); this.#value.error = structuredClone(outcome.error);
      this.#value.state = outcome.effect === 'unknown' ? 'unknown' : this.#value.steps.some(item => item.effect === 'saved') ? 'partial' : 'rejected';
    }
  }
  complete(): void {
    if (this.#value.state !== 'pending' || this.#value.steps.some(step => step.effect !== 'saved')) throw new Error('Completion requires every planned effect to be known saved.');
    this.#value.state = 'complete';
  }
  journalFailed(error: CurrentFailure): void {this.#value.state = 'unknown'; this.#value.error = structuredClone(error);}
  interrupt(error: CurrentFailure): void {
    this.#value.error = structuredClone(error);
    const active = this.#value.steps.find(step => step.effect === 'unknown');
    if (active) active.error = structuredClone(error);
    this.#value.state = active ? 'unknown' : this.#value.steps.some(step => step.effect === 'saved') ? 'partial' : 'rejected';
  }
}
