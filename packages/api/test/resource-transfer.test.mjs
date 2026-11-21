import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {prepareLocalFeedbackResource, localFeedbackImportIntent, decodeResourceTransfer, LOCAL_FEEDBACK_RESOURCE_LIMIT} from '../dist/local-feedback/resource-transfer.js';

test('browser upload envelope preserves arbitrary bytes, zero length and compact recovery identity', async () => {
  const bytes = Uint8Array.from([0, 1, 2, 127, 128, 254, 255]);
  const input = await prepareLocalFeedbackResource({name: 'report.bin', mediaType: 'application/octet-stream', bytes, requestId: 'one-import'});
  assert.deepEqual(decodeResourceTransfer(input.base64), bytes);
  assert.equal(input.digest, 'sha256:' + createHash('sha256').update(bytes).digest('hex'));
  assert.equal(input.byteLength, bytes.length);
  assert.deepEqual(localFeedbackImportIntent(input), {requestId: 'one-import', name: 'report.bin', mediaType: 'application/octet-stream', byteLength: 7, digest: input.digest});
  const empty = await prepareLocalFeedbackResource({name: 'empty.txt', mediaType: 'text/plain', bytes: new Uint8Array()});
  assert.equal(empty.base64, ''); assert.equal(decodeResourceTransfer(empty.base64).length, 0);
  await assert.rejects(prepareLocalFeedbackResource({name: 'huge', mediaType: 'application/octet-stream', bytes: new Uint8Array(LOCAL_FEEDBACK_RESOURCE_LIMIT + 1)}), /8 MiB/);
  assert.throws(() => decodeResourceTransfer('YQ'), /canonical/);
});

test('unknown page save intent retains provenance and hashes while discarding base64 payload', async () => {
  const {localFeedbackSaveIntent} = await import('../dist/local-feedback/resource-transfer.js');
  const input = {requestId: 'save-once', content: '', observation: {capturedAt: '2026-10-07T00:00:00Z', selection: {kind: 'page'}}, materials: [{name: 'image.png', state: 'available', mediaType: 'image/png', base64: 'AQID'}, {name: 'source', state: 'unavailable', reason: 'No source map'}]};
  const retained = await localFeedbackSaveIntent(input);
  assert.equal(retained.materials[0].byteLength, 3);
  assert.equal(retained.materials[0].digest, 'sha256:' + createHash('sha256').update(Buffer.from([1, 2, 3])).digest('hex'));
  assert.equal('base64' in retained.materials[0], false);
  assert.deepEqual(retained.observation, input.observation);
  assert.equal(input.materials[0].base64, 'AQID');
});

test('resource source is fixed before asynchronous hashing and compact intent retains an independent JSON copy', async () => {
  const source = {kind: 'original-material', locator: {runId: 'one', position: 3}, gaps: []};
  const preparing = prepareLocalFeedbackResource({name: 'material.json', mediaType: 'application/json', bytes: new Uint8Array([123, 125]), source});
  source.locator.position = 9;
  const input = await preparing;
  assert.equal(input.source.locator.position, 3);
  const intent = localFeedbackImportIntent(input);
  input.source.locator.position = 10;
  assert.equal(intent.source.locator.position, 3);
  assert.equal('base64' in intent, false);
  for (const invalid of [null, [], 'source', {value: undefined}, {value: NaN}, {value: () => {}}]) {
    await assert.rejects(prepareLocalFeedbackResource({name: 'invalid', mediaType: 'text/plain', bytes: new Uint8Array(), source: invalid}), /JSON object/);
  }
});
