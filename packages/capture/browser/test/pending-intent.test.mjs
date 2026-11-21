import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runtime, codec, intent, memoryStore } from './fixtures/project-c04-fenu.mjs';

test('retains the full 8 MiB acquired boundary with independent exact bytes and manifests', async () => {
  const original = intent({ size: 8 * 1024 * 1024 });
  const store = memoryStore(), record = await store.add(original), expected = original.facts.attachments[0].bytes.slice();
  original.facts.attachments[0].bytes.fill(0); record.intent.facts.attachments[0].bytes.fill(1);
  const recovered = await store.get(original.id);
  assert.deepEqual(recovered.intent.facts.attachments[0].bytes, expected);
  const wire = codec.browserAttachmentToWire(recovered.intent.facts.attachments[0]);
  assert.deepEqual(codec.browserAttachmentFromWire(wire), recovered.intent.facts.attachments[0]);
});
test('rejects oversize acquired bytes visibly without truncating the input', async () => {
  const original = intent({ size: 8 * 1024 * 1024 + 1 });
  await assert.rejects(runtime.retainBrowserCaptureIntent(original), /8 MiB/);
  assert.equal(original.facts.attachments[0].bytes.length, 8 * 1024 * 1024 + 1);
});
test('rejects manifest mismatch, rewritten graph, changed target/key and missing acquired byte', async () => {
  const value = intent({ size: 32 });
  const modified = [structuredClone(value), structuredClone(value), structuredClone(value), structuredClone(value)];
  modified[0].facts.attachments[0].bytes[0] ^= 1;
  modified[1].request.graph.target.selectors[0].exact = 'rewritten';
  modified[2].key.actorId = 'different-actor';
  modified[3].facts.attachments = [];
  for (const item of modified) await assert.rejects(runtime.retainBrowserCaptureIntent(item));
});
test('unknown record and exact acquired bytes cannot be disposed by ordinary cleanup', async () => {
  const store = memoryStore(), value = intent({ size: 64 }), record = await store.add(value);
  await store.compare(value.id, record.revision, { status: 'unknown', stages: [], reason: 'worker died' });
  assert.equal(await store.remove(value.id), false);
  assert.deepEqual((await store.get(value.id)).intent, value);
});
