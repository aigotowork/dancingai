/** @aiPurpose Check public lazy-owner composition and refresh policy without private imports or runtime effects. */
import {createFeedback, type FileFeedbackInput, type CurrentFileIndexOptions, type FileFeedbackOwner} from '@dancingai/feedback/node';
import type {CurrentFeedbackQueries, CurrentQueryOptions, EvidenceReference, InputWitness} from '@dancingai/feedback/service';
import type {ContextSpec, ContextConsistency} from '@icomment/xschema/contexts';

const canonical: Pick<ContextSpec, 'sourceCache' | 'discovery'> = {sourceCache: 'auto', discovery: {max_entries: 100000, max_input_bytes: 128 * 1024 * 1024}};
const policy: CurrentFileIndexOptions = {...canonical, refresh: {intervalMs: 300000}};
const query: CurrentQueryOptions = {refresh: 'force'};
const current: ContextConsistency = {kind: 'current', verification: 'changes'};
const input: FileFeedbackInput = {storage: {kind: 'files'}, cwd: '/workspace', configFile: false, query: policy, budgets: {max_file_bytes: 4096}};

async function consumer(queries: CurrentFeedbackQueries) {
  const owner: FileFeedbackOwner = await createFeedback({...input, storage: {kind: 'files'}});
  try {
    await owner.records.read('notes/a.md');
    await owner.bind({...input, storage: {kind: 'files'}});
    await queries.discussion('notes/a.md', query);
    await queries.summaries({kind: 'records', schema: 'feedback-annotation'}, {refresh: 'force'});
    await queries.fileContext('source.md', {refresh: 'force', onProgress(value) { value.progress.stage; }});
    await queries.responses('notes/a.md', {refresh: 'force', includeMembers: true});
  } finally { await owner.close(); }
}

const defaults: CurrentFileIndexOptions = {};
const disabled: CurrentFileIndexOptions = {sourceCache: 'off'};
const everyRequest: CurrentFileIndexOptions = {refresh: {intervalMs: 0}};
// @ts-expect-error Refresh is a per-call selection, not an index policy.
const badPolicy: CurrentFileIndexOptions = {refresh: 'force'};
// @ts-expect-error Context only supports auto/off source-cache selection.
const badCache: CurrentFileIndexOptions = {sourceCache: 'on'};
// @ts-expect-error A refresh interval is numeric.
const badInterval: CurrentFileIndexOptions = {refresh: {intervalMs: '300000'}};
// @ts-expect-error Query refresh does not accept booleans.
const badQuery: CurrentQueryOptions = {refresh: true};
// @ts-expect-error Query refresh does not accept an index policy.
const badQueryWindow: CurrentQueryOptions = {refresh: {intervalMs: 0}};
// @ts-expect-error Budgets belong to the owner input, not index policy.
const badBudgets: CurrentFileIndexOptions = {budgets: {max_file_bytes: 10}};
// @ts-expect-error The alternate ordinary cache executor was removed.
const oldCache: FileFeedbackInput = {storage: {kind: 'files'}, cwd: '/workspace', cache: 'off'};
// @ts-expect-error Nearby scanning was replaced by direct reads and explicit scan authority.
const oldReading: FileFeedbackInput = {storage: {kind: 'files'}, cwd: '/workspace', reading: {kind: 'nearby', directory: '.'}};
// @ts-expect-error Host-owned statistics callbacks are not an input contract.
const oldStats: FileFeedbackInput = {storage: {kind: 'files'}, cwd: '/workspace', stats() {}};

// @ts-expect-error Full-body list aliases were replaced by explicit summaries.
const removedList: keyof CurrentFeedbackQueries = 'listRecords';

// @ts-expect-error Source authority is fixed by file configuration, never query tuning.
const badAuthority: CurrentFileIndexOptions = {policy: {ignore: 'none', denied: [], symlinks: 'observe-only'}};
// @ts-expect-error Provider revisions belong to native registration.
const badCallback: CurrentFileIndexOptions = {index: {storage: 'persistent', callbacksRevision: 'legacy'}};

async function inputEvidence(owner: FileFeedbackOwner, reference: EvidenceReference) {
  const page = await owner.readInputs(reference, {limit: 2, maxBytes: 4096});
  if ('error' in page) return page.error.code; // Includes explicit snapshot_expired.
  const witnesses: InputWitness[] = page.inputs;
  return {publication: page.reference.publication, next: page.next, witnesses};
}
// @ts-expect-error A Context identity/generation is not a server-issued publication reference.
const oldReference: EvidenceReference = {kind: 'context-inputs', contextId: 'context', epoch: 'epoch', generation: 1, scopeKey: 'scope', dependencyKey: 'demand'};
