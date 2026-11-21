import test from 'node:test';
import assert from 'node:assert/strict';
import {currentDecisionActions, isCurrentDecisionBasis, readCurrentHandling, sameCurrentDecisionSource} from '@dancingai/feedback/model/decisions';

const source = () => ({address: 'feedback.yaml', metadata: {schema: 'feedback-annotation', target: {kind: 'file', ref: 'main.ts'}, status: 'open'}, content: 'Explain the result.'});
const basis = () => ({schema: 'feedback-decision-basis/1', observedAt: '2026-10-11T00:00:00.000Z', feedback: source(), selectedMaterials: [], materials: [],
  coverage: {records: 'selected-and-declared-materials', attachmentBytes: 'not-retained', atomic: false}});
const processing = () => ({address: 'processing.yaml', metadata: {schema: 'feedback-response', reply_to: 'feedback.yaml', thread: 'feedback.yaml', author: 'Implementer', created_at: '2026-10-11T00:00:00.000Z',
  handling: {schema: 'feedback-handling/1', kind: 'processing', statusIntent: 'addressed', basis: basis()}}, content: 'Added an explanation.'});

test('ordinary replies/status do not create handling facts; malformed author, relationship and basis remain visible', () => {
  assert.equal(readCurrentHandling(source()).kind, 'ordinary');
  const reply = processing(); delete reply.metadata.handling;
  assert.equal(readCurrentHandling(reply).kind, 'ordinary');
  assert.equal(readCurrentHandling(processing()).kind, 'handling');
  for (const mutate of [value => delete value.metadata.author, value => value.metadata.reply_to = 'elsewhere.yaml', value => value.metadata.handling.schema = 'future',
    value => value.metadata.handling.statusIntent = 'resolved', value => value.metadata.handling.basis.feedback.metadata.status = '',
    value => value.metadata.handling.basis.feedback.metadata.resources = ['missing.yaml']]) {
    const value = processing(); mutate(value); assert.equal(readCurrentHandling(value).kind, 'invalid');
  }
});

test('confirmation retains an explicit processing source, decision maker and explanation', () => {
  const record = processing(); record.address = 'decision.yaml'; record.metadata.handling = {schema: 'feedback-handling/1', kind: 'verification', choice: 'confirm', statusIntent: 'resolved',
    basis: {...basis(), processing: processing()}};
  assert.equal(readCurrentHandling(record).kind, 'handling');
  delete record.metadata.handling.basis.processing;
  assert.equal(readCurrentHandling(record).kind, 'invalid');
  record.metadata.handling.choice = 'reopen'; record.metadata.handling.statusIntent = 'open';
  assert.equal(readCurrentHandling(record).kind, 'handling');
  record.content = '';
  assert.equal(readCurrentHandling(record).kind, 'invalid');
});

test('content comparison is format/order-independent; selected coverage and finite bounds are enforced', () => {
  const a = source(), b = source(); b.metadata = {status: 'open', target: {ref: 'main.ts', kind: 'file'}, schema: 'feedback-annotation'};
  assert.equal(sameCurrentDecisionSource(a, b), true); b.content += ' changed'; assert.equal(sameCurrentDecisionSource(a, b), false);
  const value = basis(); value.selectedMaterials = ['missing.yaml'];
  assert.equal(isCurrentDecisionBasis(value), false);
  value.materials.push({owner: 'feedback.yaml', ref: 'missing.yaml', address: 'missing.yaml', content: {state: 'unavailable', error: {code: 'not_found', message: 'Missing'}}});
  assert.equal(isCurrentDecisionBasis(value), true);
  value.feedback.content = 'x'.repeat(1024 * 1024);
  assert.equal(isCurrentDecisionBasis(value), false);
  assert.deepEqual(currentDecisionActions('needs-investigation'), []);
  assert.deepEqual(currentDecisionActions('addressed'), ['report', 'confirm', 'reopen']);
});

test('retained material basis distinguishes original file evidence from blob keys and rejects ambiguous representations', () => {
  const withMaterial = (kind, address) => {
    const value = basis(); value.feedback.address = 'feedback/one'; value.feedback.metadata.resources = ['materials/result'];
    value.materials = [{owner: 'feedback/one', ref: 'materials/result', address: 'materials/result',
      document: {address: 'materials/result', metadata: {schema: 'feedback-resource', location: {[kind]: address}}, content: ''},
      content: {state: 'verified', [kind === 'blob' ? 'key' : 'file']: address, digest: `sha256:${'a'.repeat(64)}`, byteLength: 0}}];
    return value;
  };
  const file = withMaterial('file', 'original/result.txt'), blob = withMaterial('blob', 'bytes/result');
  assert.equal(isCurrentDecisionBasis(file), true); assert.equal(isCurrentDecisionBasis(blob), true);
  assert.equal(Object.hasOwn(blob.materials[0].content, 'file'), false);
  for (const mutate of [
    value => value.materials[0].content.file = 'bytes/result',
    value => delete value.materials[0].content.key,
    value => value.materials[0].content.key = '',
    value => value.materials[0].content.key = '../outside',
    value => value.materials[0].content.byteLength = -1,
    value => value.materials[0].content.digest = 'not-a-digest',
    value => value.materials[0].document.metadata.location = {file: 'bytes/result'},
  ]) {
    const changed = structuredClone(blob); mutate(changed); assert.equal(isCurrentDecisionBasis(changed), false);
  }
  const fakeFile = structuredClone(file); fakeFile.materials[0].document.metadata.location = {blob: 'original/result.txt'};
  assert.equal(isCurrentDecisionBasis(fakeFile), false);
});
