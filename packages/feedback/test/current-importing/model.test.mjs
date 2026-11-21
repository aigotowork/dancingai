/** Fixed pre-migration vectors preserve import identity when the hash implementation changes. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {fingerprint, hashBytes, planImport} from '../../dist/services/importing/model.js';

test('portable import hashing preserves UTF-8 digests, canonical fingerprints and destination keys', async () => {
  const text = '中文🙂', bytes = new TextEncoder().encode(text);
  const digest = 'sha256:3f7e2b3029a16c844f54b308c8035842509a1a8d8a4f35a7548d2384f3b51901';
  assert.equal(await hashBytes(text), digest);
  assert.equal(await hashBytes(bytes), digest);
  const expected = 'sha256:68cc2f519be5e8a8e9cd3948f19f765d1463d5a9c9c6d7c00f241cced25febc7';
  assert.equal(await fingerprint({z: text, a: {b: 2, a: 1}, items: [3, 1]}), expected);
  assert.equal(await fingerprint({items: [3, 1], a: {a: 1, b: 2}, z: text}), expected);

  const recordKey = 'fb2867e81d7348f2866a356b35d20c568a0833546b566fdb0b8d7a5dc726a4f2';
  const resourceKey = '28552bb20054fc1b2eb4e410dc7f9e537d37ea7e7f7eda230b27242f4efd4797';
  const placement = {
    identity: {kind: 'vector'},
    place(input) {
      assert.deepEqual(input, {directory: 'imports', recordKey, resourceKey});
      return {address: `records/${input.recordKey}`, resource: `resources/${input.resourceKey}`, bytes: `bytes/${input.resourceKey}`};
    },
    reference: (_owner, target) => target,
    resourceLocation: (_resource, key) => ({blob: key}),
  };
  const plan = await planImport(placement, 'imports', {
    source: {provider: 'source', collection: 'review'},
    records: [{externalRecordId: 'record-1', resource: {externalId: 'resource-1', label: 'Original'},
      version: {externalId: 'version-1', capturedAt: null}, text: {name: 'source.txt', digest, byteLength: bytes.length},
      body: 'Original opinion', material: {state: 'bytes', bytes}}],
  });
  assert.equal(plan.items[0].item.address, `records/${recordKey}`);
  assert.equal(plan.items[0].item.resource, `resources/${resourceKey}`);
  assert.equal(plan.items[0].resource.metadata.digest, digest);
});
