import test from 'node:test';
import assert from 'node:assert/strict';
import {feedbackServiceContract} from '@dancingai/api/feedback';
import {recoverMutation, recoverHandling} from '../../src/service-feedback/recovery/results.ts';

const reply = {kind: 'reply', request: {spaceId: 'space', feedbackId: 'feedback.yaml', requestId: 'reply-1', body: 'Keep the original reply'}};
const status = {kind: 'status', request: {spaceId: 'space', feedbackId: 'feedback.yaml', requestId: 'status-1', status: 'addressed'}};
const input = {spaceId: 'space', requestId: 'handling-1', author: 'Reviewer', explanation: 'Observed original requirement',
  basis: {schema: 'feedback-decision-basis/1', observedAt: '2026-11-04T01:00:00Z',
    feedback: {address: 'feedback.yaml', metadata: {schema: 'feedback-annotation', facts: {enabled: false, count: 0, absent: null, selectors: ['#save', '.primary']}}, content: 'Original requirement'},
    selectedMaterials: [], materials: [], coverage: {records: 'selected-and-declared-materials', attachmentBytes: 'not-retained', atomic: false}}};
const handling = (originalRequest = input, extra = {}) => ({state: 'unknown', serverId: 'server', spaceId: 'space', originalRequest, ...extra});

test('reply/status recovery accepts only the original operation input or its exact saved scope', () => {
  for (const attempt of [reply, status]) {
    const original = structuredClone(attempt);
    for (const state of ['unknown', 'refused']) {
      const value = {state, originalRequest: attempt.request, ...(state === 'refused' ? {effect: 'none', message: 'Not started'} : {})};
      assert.deepEqual(recoverMutation(attempt, value, 'server'), value);
      assert.equal(recoverMutation(attempt, {...value, originalRequest: {...attempt.request, requestId: 'other'}}, 'server'), undefined);
      assert.equal(recoverMutation(attempt, {...value, originalRequest: {...attempt.request, ...(attempt.kind === 'reply' ? {body: 'Changed'} : {status: 'resolved'})}}, 'server'), undefined);
      assert.equal(recoverMutation(attempt, {...value, originalRequest: attempt.kind === 'reply' ? status.request : reply.request}, 'server'), undefined);
    }
    const saved = {state: 'saved', serverId: 'server', spaceId: 'space', feedbackId: 'feedback.yaml', originalRequest: attempt.request};
    assert.deepEqual(recoverMutation(attempt, saved, 'server'), saved);
    for (const field of ['serverId', 'spaceId', 'feedbackId']) assert.equal(recoverMutation(attempt, {...saved, [field]: 'other'}, 'server'), undefined);
    assert.equal(recoverMutation(attempt, {...saved, originalRequest: {...attempt.request, requestId: 'other'}}, 'server'), undefined);
    for (const value of [handling(), handling(input, {state: 'refused', effect: 'none', message: 'Handling refused'}), null]) assert.equal(recoverMutation(attempt, value, 'server'), undefined);
    assert.deepEqual(attempt, original);
  }
});

test('handling recovery preserves exact JSON and accepts reordered keys without changing the original input', () => {
  const original = structuredClone(input), reordered = Object.fromEntries(Object.entries(input).reverse());
  const error = {code: 'io_error', message: 'Original record saved; status unavailable', address: 'feedback.yaml'};
  for (const extra of [{}, {state: 'refused', effect: 'none', message: 'Not started'},
    {state: 'returned', result: {ok: false, effect: 'partial', error, steps: [{kind: 'record', address: 'reply.yaml', effect: 'saved'}, {kind: 'status', address: 'feedback.yaml', effect: 'none', error}]}},
    {state: 'returned', result: {ok: false, effect: 'unknown', error, steps: [{kind: 'record', address: 'reply.yaml', effect: 'saved'}, {kind: 'status', address: 'feedback.yaml', effect: 'unknown', error}]}}]) {
    const value = handling(reordered, extra);
    assert.deepEqual(feedbackServiceContract.reportHandling['~orpc'].outputSchema.parse(value), value);
    const result = recoverHandling(input, value, 'server');
    assert.deepEqual(result, handling(input, extra));
    assert.deepEqual(input, original);
  }
});

test('handling lookup refuses other operations, request identities, bases, arrays and decision choices', () => {
  const original = structuredClone(input);
  const changedBasis = {...input.basis, feedback: {...input.basis.feedback, content: 'Changed requirement'}};
  const changedSelectors = structuredClone(input); changedSelectors.basis.feedback.metadata.facts.selectors.reverse();
  for (const value of [handling(input, {serverId: 'other'}), handling(input, {spaceId: 'other'}),
    handling({...input, requestId: 'other'}), handling({...input, basis: changedBasis}), handling(changedSelectors),
    {state: 'unknown', originalRequest: reply.request}, {state: 'refused', effect: 'none', message: 'Reply refused', originalRequest: reply.request}]) {
    assert.equal(recoverHandling(input, value, 'server'), undefined);
  }
  const decision = {...input, choice: 'confirm'};
  assert.deepEqual(recoverHandling(decision, handling(decision), 'server'), handling(decision));
  assert.equal(recoverHandling(decision, handling({...decision, choice: 'reopen'}), 'server'), undefined);
  assert.equal(recoverHandling(input, handling(decision), 'server'), undefined);
  assert.equal(recoverHandling(decision, handling(input), 'server'), undefined);
  assert.deepEqual(input, original);
});

test('creation lookup retains original payload and rejects another operation or authority', async () => {
  const {recoverCreation}=await import('../../src/service-feedback/recovery/results.ts');
  const create={spaceId:'space',requestId:'create-1',title:'Original title',body:'Original request',contextRefs:[],attachmentRefs:[]};
  const original=structuredClone(create),saved={state:'saved',serverId:'server',spaceId:'space',feedbackId:'new-feedback.yaml',originalRequest:create};
  assert.deepEqual(recoverCreation(create,saved,'server'),saved);
  assert.equal(recoverCreation(create,{...saved,serverId:'other'},'server'),undefined);
  assert.equal(recoverCreation(create,{...saved,spaceId:'other'},'server'),undefined);
  const unknown={state:'unknown',originalRequest:create};
  assert.deepEqual(recoverCreation(create,unknown,'server'),unknown);
  for(const input of [{...create,requestId:'different'},{...create,body:'different'},reply.request])assert.equal(recoverCreation(create,{...unknown,originalRequest:input},'server'),undefined);
  assert.deepEqual(create,original);
});
