import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openFileClient} from '../../dist/current-files/client.js';

function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

test('original file facade accepts readonly JSON through native public input validation', async t => {
  const root = await mkdtemp(join(tmpdir(), 'icomment-client-contract-'));
  let runtime;
  t.after(async () => {await runtime?.close(); await rm(root, {recursive: true, force: true});});
  await writeFile(join(root, 'report.txt'), 'review target');
  const config = join(root, 'connection.json');
  await writeFile(config, JSON.stringify({mode: 'in-process', feedback: {
    cwd: root, workspaceRoot: root, configFile: false, storage: {kind: 'files'},
  }}));
  runtime = await openFileClient({command: 'workspace', operands: [], format: 'json',
    values: {connection: 'local', 'connection-config': '@' + config}}, async () => {throw new Error('explicit configuration owns acquisition');});
  const extension = freeze({observations: [{labels: ['original', null, 3], accepted: true}]});
  const draft = freeze({metadata: {schema: 'feedback-annotation', status: 'open',
    target: {kind: 'file', ref: 'report.txt'}, extension}, content: 'original feedback'});
  assert.equal((await runtime.service.create('note.md', draft)).ok, true);
  const replacement = freeze({observations: [{labels: ['edited'], accepted: false}]});
  assert.equal((await runtime.service.edit('note.md', freeze({metadata: {set: {extension: replacement}}}))).ok, true);
  const read = await runtime.service.queries.read('note.md');
  assert.equal(read.items[0].state, 'valid');
  assert.deepEqual(read.items[0].record.metadata.extension, replacement);
  const omitted = await runtime.service.queries.read('note.md', {refresh: undefined, limit: undefined});
  assert.equal(omitted.items[0].record.address, 'note.md');
  assert.equal((await runtime.service.queries.read('note.md', {limit: 1})).items[0].record.address, 'note.md');
  assert.deepEqual(draft.metadata.extension, extension);
  const allocated = await runtime.createAnnotation(freeze({directory: '.', draft}));
  assert.equal(allocated.ok, true, JSON.stringify(allocated));
  assert.deepEqual((await runtime.service.queries.read(allocated.value.address)).items[0].record.metadata.extension, extension);

  const imported = await runtime.importResource({directory: '.', name: 'proof.bin', mediaType: 'application/octet-stream',
    bytes: Uint8Array.of(0, 255, 128), source: extension});
  assert.equal(imported.ok, true);
  assert.deepEqual(imported.value.record.metadata.source, extension);
  const content = await runtime.readResource(imported.value.address);
  assert.equal(content.ok, true);
  assert.deepEqual(content.value.bytes, Uint8Array.of(0, 255, 128));

  const observed = await runtime.decisions.observe({feedback: 'note.md'});
  assert.equal(observed.ok, true);
  const basis = freeze(observed.value);
  assert.equal((await runtime.decisions.compare(basis)).value.unchanged, true);
  const report = await runtime.decisions.report({address: 'handling.md', basis, author: 'reviewer', explanation: 'Handled against this exact basis.'});
  assert.equal(report.ok, true);
  assert.deepEqual(report.steps.map(step => step.effect), ['saved', 'saved']);
});

test('untrusted non-JSON share replies are rejected by the public input schema', async t => {
  const root = await mkdtemp(join(tmpdir(), 'icomment-client-json-'));
  let runtime;
  t.after(async () => {await runtime?.close(); await rm(root, {recursive: true, force: true});});
  const config = join(root, 'connection.json');
  await writeFile(config, JSON.stringify({mode: 'in-process', feedback: {
    cwd: root, workspaceRoot: root, configFile: false, storage: {kind: 'files'},
  }}));
  runtime = await openFileClient({command: 'workspace', operands: [], format: 'json',
    values: {connection: 'local', 'connection-config': '@' + config}}, async () => ({}));
  for (const response of [{replies: [undefined]}, {replies: [() => 'untrusted']}]) {
    const input = {share: 'missing-share', author: 'reviewer', destinations: ['reply.md'], response};
    await assert.rejects(async () => runtime.responses.preview(input), {name: 'ZodError'});
    await assert.rejects(async () => runtime.responses.import({...input, expectedVersion: 'untrusted'}), {name: 'ZodError'});
  }
});
