import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {exportAttachmentFile, readAttachmentInput} from '../../dist/current-files/resource-io.js';
import {runResourceCommand} from '../../dist/current-files/resource-command.js';

test('explicit input handles zero/non-text bytes and refuses size, directory, cancellation and export conflicts', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-cli-resource-io-'));
  t.after(() => rm(root, {recursive:true, force:true}));
  const signal = new AbortController().signal;
  const bytes = Buffer.from([0, 255, 192, 128, 10]);
  const input = join(root, 'input.bin'); await writeFile(input, bytes);
  const read = await readAttachmentInput(input, bytes.length, signal);
  assert.equal(read.name, 'input.bin'); assert.deepEqual(Buffer.from(read.bytes), bytes);
  await assert.rejects(readAttachmentInput(input, bytes.length - 1, signal), /exceeds/);
  await assert.rejects(readAttachmentInput(root, 100, signal), /ordinary/);
  const output = join(root, 'output.bin');
  assert.equal((await exportAttachmentFile(output, read.bytes, signal)).ok, true);
  assert.deepEqual(await readFile(output), bytes);
  const conflict = await exportAttachmentFile(output, Buffer.from('replacement'), signal);
  assert.equal(conflict.ok, false); assert.equal(conflict.effect, 'none');
  assert.deepEqual(await readFile(output), bytes);
  await writeFile(input, Buffer.alloc(0));
  assert.equal((await readAttachmentInput(input, 10, signal)).bytes.length, 0);
  const cancelled = new AbortController(); cancelled.abort(new Error('stop'));
  assert.equal((await exportAttachmentFile(join(root, 'cancelled'), bytes, cancelled.signal)).effect, 'none');
  await assert.rejects(readAttachmentInput(input, 10, cancelled.signal), /stop/);
});

test('resource get preserves blob keys and verification without inventing file paths or exposing bytes', async () => {
  const key = 'blobs/original';
  const resource = {address: 'resources/original', location: {kind: 'blob', key}, record: {
    address: 'resources/original', content: '', metadata: {schema: 'feedback-resource', location: {blob: key}},
  }};
  const bytes = Uint8Array.of(0, 255);
  const content = {state: 'bytes', resource, key, bytes, byteLength: bytes.byteLength,
    digest: 'sha256:' + createHash('sha256').update(bytes).digest('hex'), verification: {byteLength: true, digest: true}};
  let reads = 0;
  const resources = {
    describeResource: async address => {assert.equal(address, resource.address); return {ok: true, value: resource};},
    readResource: async address => {assert.equal(address, resource.address); reads++; return {ok: true, value: content};},
  };
  const {result, code} = await runResourceCommand({command: 'resource get', operands: [resource.address], values: {}, format: 'json'}, resources,
    {workspace: '/descriptive-workspace', directory: '', address: resource.address}, new AbortController().signal);
  assert.equal(code, 0); assert.equal(reads, 1); assert.equal(result.ok, true);
  assert.equal(result.value.key, key);
  assert.equal(result.value.digest, content.digest);
  assert.deepEqual(result.value.verification, content.verification);
  for (const value of [result.value, result.value.resource]) {
    assert.equal('file' in value, false); assert.equal('localPath' in value, false); assert.equal('bytes' in value, false);
  }
});
