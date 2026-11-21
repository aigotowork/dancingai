import assert from 'node:assert/strict';
import test from 'node:test';
import {checkCurrentRecord} from '@dancingai/feedback/model';

test('nontext Annotation/Response accepts valid attachment refs while rejecting empty and malformed resource content', () => {
  const annotation = {address: 'comment.yaml', metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}, resources: ['./image.yaml']}, content: ''};
  assert.equal(checkCurrentRecord(annotation).valid, true);
  assert.equal(checkCurrentRecord({...annotation, metadata: {schema: 'feedback-response', reply_to: './comment.yaml', outputs: ['./image.yaml']}}).valid, true);
  for (const resources of [[], [''], ['https://example.test/image.png'], ['./image.yaml', './image.yaml']]) assert.equal(checkCurrentRecord({...annotation, metadata: {...annotation.metadata, resources}}).valid, false);
  assert.equal(checkCurrentRecord({...annotation, content: undefined}).valid, false);
});

test('Resource descriptive byte facts validate without requiring them on reference-only descriptors', () => {
  const record = {address: 'resource.yaml', metadata: {schema: 'feedback-resource', location: {file: './image.png'}}, content: ''};
  assert.equal(checkCurrentRecord(record).valid, true);
  const facts = {name: 'image.png', mediaType: 'image/png', byteLength: 0, digest: 'sha256:' + 'a'.repeat(64), source: {kind: 'capture'}};
  assert.equal(checkCurrentRecord({...record, metadata: {...record.metadata, ...facts}}).valid, true);
  for (const changed of [{name: '../bad.png'}, {name: ''}, {mediaType: 'image'}, {mediaType: 'image/png; charset=utf8'}, {byteLength: -1}, {byteLength: 1.2}, {digest: 'not-a-hash'}, {source: []}]) assert.equal(checkCurrentRecord({...record, metadata: {...record.metadata, ...facts, ...changed}}).valid, false, JSON.stringify(changed));
});
