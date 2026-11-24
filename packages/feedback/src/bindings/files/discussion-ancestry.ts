import {checkCurrentRecord, type CurrentDocument, type CurrentFailure, type CurrentRecord, type CurrentResult} from '../../model/model/index.js';
import {walkDiscussion} from '../../services/discussion.js';
import type {DiscussionAncestorObserver} from '../../services/facade-contracts.js';
import {fileFeedbackReferences} from './references.js';
import type {CurrentDirectReader} from './direct.js';

type Observer = DiscussionAncestorObserver;
const isFingerprint = (value: string) => /^sha256:[a-f0-9]{64}$/.test(value);
const limited = (failure: CurrentFailure) => failure.diagnostics?.some(item => /(?:budget_exceeded|resource_too_large)$/.test(item.code));
const changed = (failure: CurrentFailure) => failure.diagnostics?.some(item => item.code === 'changed_resource');

/** Observe a finite set of files once. Each logical ancestor independently passes the same caller policy. */
export async function observeFileDiscussion(direct: CurrentDirectReader, {subject, responses}: Parameters<Observer>[0],
    {admits, signal}: Parameters<Observer>[1]): ReturnType<Observer> {
  signal?.throwIfAborted();
  if (responses.length > 1000 || !isFingerprint(subject.fingerprint) || responses.some(item => !isFingerprint(item.fingerprint)))
    return {state: 'strict'};

  type Observation = CurrentResult<{record: CurrentRecord; fingerprint: string}>;
  // Only observations are shared; a traversal cannot inherit another traversal's authorization.
  const observations = new Map<string, Promise<Observation>>();
  function observe(address: string): Promise<Observation> {
    signal?.throwIfAborted();
    let current = observations.get(address);
    if (!current) {
      current = direct.exact(address).then(value => {
        if (!value.ok) return value;
        const checked = checkCurrentRecord(value.value.document);
        return checked.valid && checked.record.address === address
          ? {ok: true, value: {record: checked.record, fingerprint: value.value.fingerprint}}
          : {ok: false, error: {code: 'invalid_document', address, message: 'Invalid discussion record.'}};
      });
      observations.set(address, current);
    }
    return current;
  }
  const original = await observe(subject.address);
  if (!original.ok) return {state: limited(original.error) ? 'strict' : 'changed'};
  if (original.value.fingerprint !== subject.fingerprint) return {state: 'changed'};

  const accepted: string[] = [];
  let steps = 0, overLimit = false, refused = false;
  const read = async (address: string): Promise<CurrentResult<CurrentDocument>> => {
    if (++steps > 5000) {
      overLimit = true;
      return {ok: false, error: {code: 'invalid_input', address, message: 'Discussion observation exceeds its step budget.'}};
    }
    const observation = await observe(address);
    if (!observation.ok) return observation;
    signal?.throwIfAborted();
    const record = observation.value.record;
    const allowed = await admits(structuredClone(record));
    signal?.throwIfAborted();
    return allowed ? {ok: true, value: record} : {ok: false, error: {code: 'out_of_scope', address, message: 'Reply ancestry leaves the admitted discussion scope.'}};
  };
  for (const item of responses) {
    const original = await observe(item.address);
    if (!original.ok) return {state: limited(original.error) && !refused ? 'strict' : 'changed'};
    if (original.value.fingerprint !== item.fingerprint) return {state: 'changed'};
    if (original.value.record.metadata.schema !== 'feedback-response') {refused = true; continue;}
    const root = await walkDiscussion({read}, item.address, fileFeedbackReferences);
    if (overLimit || !root.ok && limited(root.error)) return {state: refused ? 'changed' : 'strict'};
    if (!root.ok && changed(root.error)) return {state: 'changed'};
    if (root.ok && root.value.metadata.schema === 'feedback-annotation') accepted.push(item.address);
    else refused = true;
  }
  const verified = await direct.reader.verifyObserved(signal);
  signal?.throwIfAborted();
  return verified.ok ? {state: 'observed', accepted} : {state: 'changed'};
}
