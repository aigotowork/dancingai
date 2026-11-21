import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {createFeedback} from '@dancingai/feedback/node';
import {composeDatabaseFeedback} from '@dancingai/feedback/database';
import {openSqliteFeedbackStore} from '@dancingai/feedback/storage/sqlite';

const value = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;};
const draft = {content: 'Review this.', metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'file', ref: 'target.md'}}};
const attachment = {name: 'evidence.txt', mediaType: 'text/plain', bytes: [65, 66]};
const missing = address => ({ok: false, error: {code: 'not_found', message: 'Missing bytes.', address}});

test('SQLite uses only the injected bytes provider while it is selected and never repeats uncertain writes', async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'feedback-injected-bytes-'));
  const database = join(cwd, 'test.sqlite'), input = {cwd, storage: {kind: 'sqlite', database}};
  let owner = await createFeedback(input);
  let sqlite;
  t.after(async () => {await owner.close(); await sqlite?.close(); await rm(cwd, {recursive: true, force: true});});
  const original = value(await owner.importResource({directory: '.', ...attachment, bytes: Uint8Array.of(76, 69, 71)}));
  const annotation = value(await owner.createAnnotation({directory: '.', draft})).address;
  await owner.close();
  sqlite = await openSqliteFeedbackStore({database});

  const external = new Map();
  let uncertain, writes = 0;
  const bytes = {
    async readBytes(address, maxBytes) {
      if (!external.has(address)) return missing(address);
      const saved = external.get(address);
      return saved.length <= maxBytes ? {ok: true, value: new Uint8Array(saved)}
        : {ok: false, error: {code: 'invalid_input', message: 'Exceeded maxBytes.', address}};
    },
    async createBytes(address, input) {
      writes++;
      assert.equal(external.has(address), false);
      external.set(address, new Uint8Array(input));
      return uncertain ? {ok: false, effect: 'unknown', error: {code: 'io_error', message: 'Lost write acknowledgement.', address}} : {ok: true, value: {address}};
    },
  };
  owner = await createFeedback(input, {bytes});
  assert.equal((await owner.readResource(original.address)).error.code, 'not_found');
  assert.deepEqual(value(await sqlite.readBytes(original.location.key, 3)), Uint8Array.of(76, 69, 71));

  const request = {requestId: 'external-bytes', directory: '.', to: annotation, content: 'Inspect the original.', attachments: [attachment]};
  const saved = value(await owner.conversations.reply(request));
  assert.equal(saved.state, 'complete');
  const key = saved.steps.find(step => step.kind === 'bytes').address;
  const resource = saved.steps.find(step => step.kind === 'resource').address;
  const response = saved.steps.find(step => step.kind === 'reply').address;
  assert.deepEqual(external.get(key), Uint8Array.from(attachment.bytes));
  assert.equal((await sqlite.readBytes(key, 8)).error.code, 'not_found');
  assert.deepEqual(value(await owner.readResource(resource, {owner: response})).bytes, Uint8Array.from(attachment.bytes));
  const materials = await owner.materials(response);
  assert.equal(materials.items.find(item => item.address === key)?.content, 'AB');

  uncertain = true;
  const lost = {...request, requestId: 'unknown-bytes'};
  const unknown = value(await owner.conversations.reply(lost));
  assert.equal(unknown.state, 'unknown');
  assert.equal(unknown.steps.find(step => step.kind === 'bytes').effect, 'unknown');
  assert.equal(writes, 2);
  await owner.close();
  owner = await createFeedback(input, {bytes});
  assert.deepEqual(value(await owner.conversations.reply(lost)), unknown);
  assert.equal(writes, 2);
  assert.deepEqual(value(await owner.conversations.lookup({requestId: request.requestId, directory: '.'})), saved);
});

test('portable database owner leaves file targets unscanned and drains caller-scheduled writes', async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'feedback-logical-'));
  const documents = await openSqliteFeedbackStore({database: join(cwd, 'data.sqlite')});
  let scheduled = 0, disposed = 0, unblock;
  const gate = new Promise(resolve => {unblock = resolve;});
  const bytes = {readBytes: async address => missing(address), createBytes: async () => assert.fail('Unexpected byte write')};
  const owner = composeDatabaseFeedback({documents, bytes, workspaceRoot: 'space', source: 'test:space',
    async write(action) {scheduled++; await gate; return action();},
    async close() {disposed++; await documents.close();},
  });
  t.after(async () => {unblock(); await owner.close(); await rm(cwd, {recursive: true, force: true});});
  value(await documents.create({address: 'seed', ...draft}));
  value(await documents.create({address: 'file-resource', content: '', metadata: {schema: 'feedback-resource', location: {file: 'target.md'}}}));
  const query = await owner.service.queries.forFile('target.md');
  assert.equal(query.items[0].target.resolution, 'unscanned');
  assert.equal((await owner.readResource('file-resource')).error.code, 'out_of_scope');
  assert.equal((await owner.observeCurrent()).items[0].address, 'seed');
  const admitted = owner.service.setStatus('seed', 'resolved');
  const closing = owner.close();
  await assert.rejects(owner.records.read('seed'), /closed/);
  assert.equal(disposed, 0);
  unblock();
  value(await admitted);
  await Promise.all([closing, owner.close()]);
  assert.equal(scheduled, 1);
  assert.equal(disposed, 1);
});
