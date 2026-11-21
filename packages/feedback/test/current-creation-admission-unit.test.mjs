/** Pure controlled ports exercise asynchronous preparation and partial/unknown boundaries without disk effects. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {composeFeedbackCreation, composeFeedbackRecords} from '../dist/services/index.js';
import {admitFeedbackCreation} from '../dist/services/creation-admission.js';

const references = {reference: (_owner, ref) => ref, authored: (_owner, ref) => ref};
const draft = {content: 'An opinion', metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'file', ref: 'target'}, resources: ['resource']}};
const resource = {address: 'resource', content: '', metadata: {schema: 'feedback-resource', location: {file: 'basis'}}};
const deferred = () => {let resolve; const promise = new Promise(done => {resolve = done;}); return {promise, resolve};};
for (const collection of [false, true]) test(`late Resource read revocation gates ${collection ? 'collection' : 'writer'} and leaves no write`, async () => {
  const entered = deferred(), release = deferred(), writes = [];
  let allowed = true;
  const reader = {async read() {entered.resolve(); await release.promise; return {ok: true, value: resource};}};
  const original = {create: async document => {writes.push(document); return {ok: true, value: {address: document.address}};}, update() {throw Error('Unexpected');}, remove() {throw Error('Unexpected');}};
  const admitted = admitFeedbackCreation(original, {createAnnotation: async () => {writes.push('collection'); return {ok: true, value: {address: 'carrier#comments/c100'}};}}, async () => {if (!allowed) throw Error('Revoked after Resource read');});
  const service = composeFeedbackRecords({reader, writer: admitted.writer, queries: {}, references});
  const creation = composeFeedbackCreation({reader, writer: admitted.writer, collections: admitted.collections, service, references,
    placement: {annotation: () => collection ? 'carrier#comments/temporary' : 'annotation', collection: () => collection ? 'carrier' : undefined}});
  const pending = creation.createAnnotation({directory: '.', draft});
  await entered.promise; allowed = false; release.resolve();
  const result = await pending;
  assert.equal(result.ok, false); assert.equal(result.effect, 'none'); assert.equal(result.error.code, 'out_of_scope'); assert.deepEqual(writes, []);
});

test('original Response reservation remains a separate admitted step; late body refusal retains the reservation', async () => {
  const root = {address: 'root', content: 'Original', metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'file', ref: 'target'}}};
  const calls = [], writes = [];
  const reader = {read: async () => ({ok: true, value: root})};
  const writer = {create: async document => {writes.push(document); return {ok: true, value: {address: document.address}};},
    update: async (address, patch) => {writes.push({address, patch}); return {ok: true, value: {address}};}, remove() {throw Error('Unexpected');}};
  const admitted = admitFeedbackCreation(writer, undefined, async operation => {calls.push(operation); if (operation.kind === 'create') throw Error('Body refused');});
  const service = composeFeedbackRecords({reader, writer: admitted.writer, queries: {}, references});
  const result = await service.create('reply', {content: 'Reply', metadata: {schema: 'feedback-response', reply_to: 'root'}});
  assert.equal(result.effect, 'none'); assert.equal(result.error.address, 'reply');
  assert.deepEqual(calls.map(value => value.kind), ['reserveReply', 'create']);
  assert.equal(writes.length, 1); assert.equal(writes[0].patch.metadata.set.next_reply, 2);
});

test('collection original unknown is preserved and is attempted once', async () => {
  let attempts = 0;
  const original = {ok: false, effect: 'unknown', error: {code: 'io_error', address: 'carrier', message: 'Original uncertain save'}};
  const writer = {create() {throw Error('Wrong lane');}, update() {throw Error('Unexpected');}, remove() {throw Error('Unexpected');}};
  const ports = admitFeedbackCreation(writer, {createAnnotation: async () => {attempts++; return original;}}, async () => {});
  const reader = {read: async () => ({ok: true, value: resource})};
  const service = composeFeedbackRecords({reader, writer: ports.writer, queries: {}, references});
  const creation = composeFeedbackCreation({reader, writer: ports.writer, collections: ports.collections, service, references,
    placement: {annotation: () => 'carrier#comments/temporary', collection: () => 'carrier'}});
  assert.equal(await creation.createAnnotation({directory: '.', draft}), original);
  assert.equal(attempts, 1);
});
