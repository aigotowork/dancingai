import test from 'node:test';
import assert from 'node:assert/strict';
import {feedbackShareJson, feedbackShareContentJson} from '@dancingai/feedback/model/sharing';

test('fixed version keeps authored order and excludes only query attempt identities', () => {
  const evidence = {coverage: {complete: true}, diagnostics: [], relations: {validity: 'valid'}, observations: [{receipt: 'attempt-1'}]};
  const value = {selection: {kind: 'addresses', addresses: ['a.yaml', 'b.yaml']}, members: [], resources: [],
    coverage: {complete: true, observation: 'sequential', targets: 'references-only', gaps: []}, discussions: [{owner: 'a.yaml', responses: [], complete: true, evidence}]};
  const version = feedbackShareContentJson(value);
  const changedAttempt = structuredClone(value); changedAttempt.discussions[0].evidence.observations[0].receipt = 'attempt-2';
  assert.equal(feedbackShareContentJson(changedAttempt), version);
  assert.notEqual(feedbackShareJson(changedAttempt), feedbackShareJson(value));
  const changedCoverage = structuredClone(value); changedCoverage.discussions[0].evidence.coverage.complete = false;
  assert.notEqual(feedbackShareContentJson(changedCoverage), version);
  const changedOrder = structuredClone(value); changedOrder.selection.addresses.reverse();
  assert.notEqual(feedbackShareContentJson(changedOrder), version);
  assert.equal(feedbackShareJson({b: 1, a: {z: '汉字', q: 2}}), feedbackShareJson({a: {q: 2, z: '汉字'}, b: 1}));
  assert.throws(() => feedbackShareJson({bad: undefined}), /only JSON/);
});
