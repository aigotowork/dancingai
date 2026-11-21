import test from 'node:test';
import assert from 'node:assert/strict';
import { parseContract } from '@dancingai/feedback/history-model';
import { selectObservedCandidate, SOURCE_SDK_CONTRACT_VERSION } from '@icomment/sources';

// Synthetic saved v1 plus current dirty-buffer facts; no persistent graph is built.
const time = '2026-09-23T00:00:00.000Z';
const originalRevision = {
  revisionId: 'saved-v1', resourceId: 'resource', sourceId: 'vscode-source', capturedAt: time,
  identity: { kind: 'file', workspaceId: 'workspace', relativePath: 'sample.txt', dirtyState: 'clean', contentRef: { evidenceId: 'saved-bytes', revisionId: 'saved-v1' } },
  availability: 'available', gaps: [],
};
const target = {
  targetId: 'target', resourceId: 'resource', revisionId: 'saved-v1', kind: 'text',
  selectors: [{ type: 'text-quote', exact: 'repeat' }], capturedLabel: 'repeat', sourceCapabilities: ['text-quote'],
};
const candidate = (key, start) => ({
  candidateKey: key, revisionKey: 'current-buffer', label: `Occurrence ${key}`,
  locators: [{ type: 'text-position', start, end: start + 6, unit: 'utf16' }, { type: 'text-quote', exact: 'repeat' }],
  reasons: [{ selectorType: 'text-position', reason: 'Observed landing' }, { selectorType: 'text-quote', reason: 'Matching text', score: 1 }],
});
function request() {
  return structuredClone({
    intent: 'observed-candidate', target, originalRevision,
    observation: {
      observationId: 'attempt-1', targetId: target.targetId, status: 'ambiguous', observedAt: time,
      revisionFacts: [{ revisionKey: 'current-buffer', capturedAt: time, identity: { kind: 'file', workspaceId: 'workspace', relativePath: 'sample.txt', dirtyState: 'modified', contentEvidenceKey: 'unbound-buffer-bytes' }, availability: 'available', gaps: [] }],
      candidateFacts: [candidate('A', 0), candidate('B', 20)],
      validity: { provider: 'vscode-test', version: '1', context: { document: 'sample.txt', bufferVersion: 4, session: 'session-1' } },
    },
    selection: { observationId: 'attempt-1', candidateKey: 'B' },
  });
}
function freeze(value) {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}
function invalid(input, pattern) {
  const result = selectObservedCandidate(input);
  assert.equal(result.ok, false, JSON.stringify(result));
  assert.equal(result.error.code, 'invalid-input');
  if (pattern) assert.match(result.error.message, pattern);
}

test('D-024 public export selects original B/revision facts without graph allocation or mutation', () => {
  assert.equal(SOURCE_SDK_CONTRACT_VERSION, '1.1');
  assert.equal(parseContract('target', target).ok, true);
  assert.equal(parseContract('revision', originalRevision).ok, true);
  const input = freeze(request()), before = JSON.stringify(input);
  const result = selectObservedCandidate(input);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.strictEqual(result.value.candidate, input.observation.candidateFacts[1]);
  assert.strictEqual(result.value.revision, input.observation.revisionFacts[0]);
  assert.equal(result.value.candidate.candidateKey, 'B');
  assert.deepEqual(Object.keys(result.value).sort(), ['candidate', 'revision']);
  assert.equal('revisionId' in result.value.revision, false);
  assert.equal('contentRef' in result.value.revision.identity, false);
  assert.equal(JSON.stringify(input), before);
});

test('reordering the complete candidate array keeps B and all grouped locator reasons', () => {
  const input = request(), b = input.observation.candidateFacts[1];
  input.observation.candidateFacts.reverse();
  const result = selectObservedCandidate(input);
  assert.equal(result.ok, true);
  assert.strictEqual(result.value.candidate, b);
  assert.equal(result.value.candidate.locators.length, 2);
  assert.equal(result.value.candidate.reasons.length, 2);
});

test('exact/candidate allow one explicit landing; ambiguous requires at least two', () => {
  for (const status of ['exact', 'candidate']) {
    const input = request(); input.observation.status = status; input.observation.candidateFacts = [input.observation.candidateFacts[1]];
    assert.equal(selectObservedCandidate(input).ok, true);
    input.observation.candidateFacts.push(candidate('C', 40));
    invalid(input, /cardinality/);
  }
  const input = request(); input.observation.candidateFacts.pop();
  invalid(input, /cardinality/);
});

test('empty resolution states never select a candidate or silently fall back', () => {
  for (const status of ['not-found', 'unsupported', 'not-attempted']) {
    const input = request(); input.observation.status = status;
    invalid(input, /cardinality/);
    input.observation.candidateFacts = []; input.observation.revisionFacts = [];
    invalid(input, /unknown/);
  }
});

const mutations = {
  'different original revision': input => { input.originalRevision.revisionId = 'wrong'; input.originalRevision.identity.contentRef.revisionId = 'wrong'; },
  'different original resource': input => { input.originalRevision.resourceId = 'wrong'; },
  'different observed target': input => { input.observation.targetId = 'wrong'; },
  'cross-observation choice': input => { input.selection.observationId = 'attempt-2'; },
  'unknown candidate': input => { input.selection.candidateKey = 'absent'; },
  'empty local choice': input => { input.selection.candidateKey = ''; },
  'duplicate candidate key': input => { input.observation.candidateFacts[0].candidateKey = 'B'; },
  'duplicate revision key': input => { input.observation.revisionFacts.push(structuredClone(input.observation.revisionFacts[0])); },
  'missing revision fact': input => { input.observation.revisionFacts = []; },
  'unselected candidate dangling revision': input => { input.observation.candidateFacts[0].revisionKey = 'absent'; },
  'unknown parent': input => { input.observation.revisionFacts[0].parentRevisionKeys = ['absent']; },
  'self parent': input => { input.observation.revisionFacts[0].parentRevisionKeys = ['current-buffer']; },
  'duplicate landing with reversed selector ordering': input => { input.observation.candidateFacts[0].locators = structuredClone(input.observation.candidateFacts[1].locators).reverse(); },
  'indistinguishable labels': input => { input.observation.candidateFacts[0].label = input.observation.candidateFacts[1].label; },
  'malformed unselected locator': input => { input.observation.candidateFacts[0].locators[0].start = -1; },
  'incomplete landing': input => { input.observation.candidateFacts[0].locators = []; },
  'missing reasons': input => { input.observation.candidateFacts[0].reasons = []; },
  'unmatched reason type': input => { input.observation.candidateFacts[0].reasons[0].selectorType = 'dom'; },
  'bad score': input => { input.observation.candidateFacts[0].reasons[0].score = 2; },
  'invalid state': input => { input.observation.status = 'resolved'; },
  'invalid timestamp': input => { input.observation.observedAt = 'yesterday'; },
  'host object instead of JSON validity': input => { input.observation.validity.context = new Date(); },
  'empty validity provider': input => { input.observation.validity.provider = ''; },
  'canonical candidate ID smuggling': input => { input.observation.candidateFacts[0].candidateId = 'B'; },
  'canonical revision ID smuggling': input => { input.observation.revisionFacts[0].revisionId = 'current-buffer'; },
  'canonical evidence ref smuggling': input => { input.observation.revisionFacts[0].identity.contentRef = { evidenceId: 'unbound-buffer-bytes', revisionId: 'current-buffer' }; },
  'malformed local revision': input => { input.observation.revisionFacts[0].identity = { kind: 'git' }; },
  'partial revision without gap': input => { input.observation.revisionFacts[0].availability = 'partial'; },
  'nonfinite size': input => { input.observation.revisionFacts[0].sizeBytes = Infinity; },
};
for (const [name, mutate] of Object.entries(mutations)) test(`invalid-input: ${name}`, () => { const input = request(); mutate(input); invalid(input); });

test('local snapshot content key and complete closed parent references need no EvidenceRef', () => {
  const input = request();
  const current = input.observation.revisionFacts[0];
  input.observation.revisionFacts.push({ ...structuredClone(current), revisionKey: 'parent-buffer' });
  current.parentRevisionKeys = ['parent-buffer'];
  current.identity = { kind: 'snapshot', snapshotEvidenceKey: 'snapshot-bytes', mediaType: 'text/plain' };
  assert.equal(selectObservedCandidate(input).ok, true);
});

test('structural validation is deliberately not observation authenticity or host freshness', () => {
  const input = request();
  const copy = structuredClone(input);
  copy.observation.validity.context.bufferVersion = 999;
  assert.equal(selectObservedCandidate(copy).ok, true);
  // Only the real host can compare its retained immutable observation and current buffer.
  // VSC-C03 must reject a forged copy and expire an originally valid stale choice.
  assert.equal(input.observation.validity.context.bufferVersion, 4);
});

test('malformed runtime values return invalid-input rather than throwing', () => {
  for (const input of [undefined, null, {}, { ...request(), observation: null }, { ...request(), selection: null }]) invalid(input);
});
