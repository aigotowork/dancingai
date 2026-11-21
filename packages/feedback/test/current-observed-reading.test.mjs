/** Finite mapping checks; public Context runtime acceptance belongs to the integrated candidate. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
const dist = process.env.HARNESS_FEEDBACK_DIST ? pathToFileURL(process.env.HARNESS_FEEDBACK_DIST + '/') : new URL('../dist/', import.meta.url);
const {absorb, readRow} = await import(new URL('bindings/files/query/read.js', dist));
const publication = {index: {workspace: 'workspace', formatRevision: '1'}, incarnation: 'first', generation: 1};
const reference = planId => ({publication, bindingRevision: 'binding', planId, id: `evidence:${planId}`});
const coverage = () => ({complete: true, truncated: false, omissions: []});

test('combined observations retain distinct dependency identities and hidden failure counts', () => {
  const first = {receipt: {contextId: 'context', epoch: 'epoch', generation: 1}, inputReference: reference('record'), evidence: {sources: 5},
    read: 'current-observation', publication, invalidationRevision: 0, stale: false};
  const second = {...first, inputReference: reference('relations')};
  const result = {items: [], diagnostics: [], coverage: coverage(), observations: [first]};
  absorb(result, {coverage: coverage(), diagnostics: [], observation: second,
    inputQuality: {diagnostics: 8, omissions: 3, omittedDiagnostics: 8, omittedOmissions: 3}});
  assert.deepEqual(result.observations.map(value => value.inputReference.planId), ['record', 'relations']);
  assert.equal(result.inputQuality.omittedDiagnostics, 8); assert.equal(result.inputQuality.omittedOmissions, 3);
});

test('indexed hydration keeps the original whole-file fingerprint and refuses a changed body', async () => {
  const calls = [], row = {path: 'comment.md', kind: 'file', model: 'supported', fingerprint: 'original-whole-file', metadata: JSON.stringify({schema: 'feedback-annotation', target: {kind: 'file', ref: 'source.md'}, status: 'open'})};
  const response = await readRow(row, {hydrate: async (address, fingerprint) => {calls.push({address, fingerprint}); return {error: {code: 'stale_observation', message: 'source changed'}};}});
  assert.equal(calls.length, 1); assert.equal(calls[0].fingerprint, 'original-whole-file');
  assert.equal(response.read.state, 'unavailable'); assert.equal(response.read.reason, 'stale_observation');
});
