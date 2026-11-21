import assert from 'node:assert/strict';
import test, {mock} from 'node:test';
import * as fs from 'node:fs/promises';
import {constants} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

let mode, attempted = 0;
mock.module('node:fs/promises', {exports: {...fs, open: async (...args) => {
  const writing = typeof args[1] === 'number' && (args[1] & constants.O_CREAT) !== 0;
  const path = String(args[0]), selected = writing && (mode?.startsWith('bytes') ? path.includes('/attachments/') : mode?.startsWith('resource') ? path.includes('/resources/') : false);
  if (selected && mode.endsWith('refusal')) {attempted++; throw Object.assign(new Error('Injected write refusal.'), {code: 'ENOSPC'});}
  const handle = await fs.open(...args);
  if (!selected) return handle;
  return {close: () => handle.close(), writeFile: async value => {
    attempted++;
    await handle.writeFile(mode.endsWith('partial') ? value.slice(0, 1) : value);
    throw new Error('Injected lost write result.');
  }};
}}});
async function open(t, input) {
  const owner = await createFeedback({...input, storage: {kind: 'files'}});
  t.after(() => owner.close());
  return owner;
}

const {createFeedback} = await import('@dancingai/feedback/node');

for (const selected of ['bytes-refusal', 'bytes-partial', 'bytes-unknown', 'resource-refusal', 'resource-unknown']) {
  test(`F12: ${selected} preserves each real effect and never retries or removes earlier bytes`, async t => {
    const root = await fs.mkdtemp(join(tmpdir(), 'resource-effects-'));
    t.after(() => fs.rm(root, {recursive: true, force: true}));
    const files = await open(t, {cwd: root, configFile: false});
    mode = selected; attempted = 0;
    const result = await files.importResource({directory: '.', name: 'proof.bin', mediaType: 'application/octet-stream', bytes: new Uint8Array([1, 2, 3])});
    mode = undefined;
    assert.equal(result.ok, false); assert.equal(attempted, 1);
    const [bytes, resource] = result.steps;
    if (selected === 'bytes-refusal') {
      assert.equal(result.effect, 'none'); assert.equal(bytes.effect, 'none'); assert.equal(resource.effect, 'not_attempted');
      await assert.rejects(fs.stat(join(root, bytes.address)), {code: 'ENOENT'});
    } else if (selected.startsWith('bytes')) {
      assert.equal(result.effect, 'unknown'); assert.equal(bytes.effect, 'unknown'); assert.equal(resource.effect, 'not_attempted');
      assert.equal((await fs.readFile(join(root, bytes.address))).length, selected === 'bytes-partial' ? 1 : 3);
      await assert.rejects(fs.stat(join(root, resource.address)), {code: 'ENOENT'});
    } else {
      assert.equal(bytes.effect, 'saved'); assert.equal((await fs.readFile(join(root, bytes.address))).length, 3);
      if (selected === 'resource-refusal') {
        assert.equal(result.effect, 'partial'); assert.equal(resource.effect, 'none');
        await assert.rejects(fs.stat(join(root, resource.address)), {code: 'ENOENT'});
      } else {
        assert.equal(result.effect, 'unknown'); assert.equal(resource.effect, 'unknown');
        const read = await files.readResource(resource.address);
        assert.equal(read.ok, true, JSON.stringify(read)); assert.deepEqual(read.value.bytes, new Uint8Array([1, 2, 3]));
      }
    }
    assert.equal(result.error.address, selected.startsWith('bytes') ? bytes.address : resource.address);
  });
}
