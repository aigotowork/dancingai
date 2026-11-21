/** Controlled DOM/bitmap/encoder bytes exercise the real project capture and generic policy; this is not an actual Chrome PNG witness. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { codec } from './fixtures/project-c04-fenu.mjs';

const acquiredLimit = 8 * 1024 * 1024, metadataLimit = 1024 * 1024;
const metadataBytes = facts => new TextEncoder().encode(JSON.stringify({ ...facts, attachments: facts.attachments.map(({ evidenceKey, manifest }) => ({ evidenceKey, manifest })) })).byteLength;

function controlledCapture({ size, title = '', artifactVersion = '0.1.0' }) {
  const encoded = Uint8Array.from({ length: size }, (_, index) => index % 251);
  const calls = { host: 0, encoded: 0, wire: 0, bitmapClosed: 0, observers: 0 };
  const listeners = new Set(), documentListeners = new Set();
  const window = { location: new URL('https://c04-budget.invalid/original'), performance: { timeOrigin: 1704067200000 },
    innerWidth: 100, innerHeight: 80, devicePixelRatio: 1, scrollX: 0, scrollY: 0,
    addEventListener(_event, listener) { listeners.add(listener); }, removeEventListener(_event, listener) { listeners.delete(listener); } };
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage() {}, fillRect() {} }),
    toBlob(callback, mediaType) { assert.equal(mediaType, 'image/png'); calls.encoded++; callback(new Blob([encoded], { type: mediaType })); } };
  const document = { defaultView: window, title, documentElement: {}, getElementById: () => null,
    createElement(tag) { assert.equal(tag, 'canvas'); return canvas; },
    addEventListener(_event, listener) { documentListeners.add(listener); }, removeEventListener(_event, listener) { documentListeners.delete(listener); } };
  window.document = document; window.top = window;
  // Only the bounded native header is inspected; decoding and final canvas encoding are controlled here.
  const header = new Uint8Array(24); header.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const dimensions = new DataView(header.buffer); dimensions.setUint32(16, 100); dimensions.setUint32(20, 80);
  const originalBtoa = globalThis.btoa;
  const replacements = {
    document,
    chrome: { runtime: { id: 'c04-budget-test', async sendMessage(message) {
      assert.deepEqual(message, { type: 'icomment:capture-visible' }); calls.host++;
      return { ok: true, value: { dataUrl: `data:image/png;base64,${Buffer.from(header).toString('base64')}`, capturedAt: '2026-01-01T00:00:00.000Z', zoom: 1 } };
    } } },
    MutationObserver: class { constructor() { calls.observers++; } observe() {} takeRecords() { return []; } disconnect() { calls.observers--; } },
    async createImageBitmap() { return { width: 100, height: 80, close() { calls.bitmapClosed++; } }; },
    btoa(value) { calls.wire++; return originalBtoa(value); },
  };
  const originals = Object.keys(replacements).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
  for (const [key, value] of Object.entries(replacements)) Object.defineProperty(globalThis, key, { configurable: true, value });
  return { encoded, calls,
    async run() {
      try { return await codec.captureProjectDocument({ artifactVersion, selection: { kind: 'viewport' } }); }
      finally {
        for (const [key, value] of originals) { if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key]; }
        assert.equal(calls.observers, 0); assert.equal(calls.bitmapClosed, 1);
        assert.equal(listeners.size + documentListeners.size, 0);
        assert.equal(canvas.width + canvas.height, 0);
      }
    },
  };
}

test('trusted capture accepts exact 8 MiB acquired bytes plus metadata without changing bytes or manifest', async () => {
  const capture = controlledCapture({ size: acquiredLimit, title: 'Controlled exact byte boundary' });
  const wire = await capture.run(), attachment = codec.browserAttachmentFromWire(wire.attachments[0]);
  assert.equal(attachment.bytes.byteLength, acquiredLimit);
  assert.deepEqual(attachment.bytes, capture.encoded);
  assert.equal(attachment.manifest.digest, `sha256:${createHash('sha256').update(capture.encoded).digest('hex')}`);
  assert.equal(attachment.manifest.byteLength, acquiredLimit);
  assert.ok(metadataBytes(wire) > 0 && metadataBytes(wire) < metadataLimit);
  assert.equal(capture.calls.wire, 1); assert.equal(capture.calls.host, 1);
});

test('trusted capture rejects 8 MiB plus one acquired byte before wire conversion without truncation', async () => {
  const capture = controlledCapture({ size: acquiredLimit + 1 });
  const originalDigest = createHash('sha256').update(capture.encoded).digest('hex');
  await assert.rejects(capture.run(), /Acquired evidence exceeds the full 8 MiB boundary/);
  assert.equal(capture.calls.encoded, 1); assert.equal(capture.calls.wire, 0);
  assert.equal(capture.encoded.byteLength, acquiredLimit + 1);
  assert.equal(createHash('sha256').update(capture.encoded).digest('hex'), originalDigest);
});

test('trusted capture independently accepts exact 1 MiB metadata and rejects one extra UTF-8 byte before wire', async () => {
  const baseline = await controlledCapture({ size: 64 }).run();
  const remaining = metadataLimit - metadataBytes(baseline);
  // The title occurs twice; the artifact version occurs once and supplies any odd byte.
  const title = 'x'.repeat(Math.floor(remaining / 2));
  const artifactVersion = `0.1.0${remaining % 2 ? 'x' : ''}`;
  const exact = controlledCapture({ size: 64, title, artifactVersion });
  const wire = await exact.run();
  assert.equal(metadataBytes(wire), metadataLimit);
  assert.equal(exact.calls.wire, 1);
  const excess = controlledCapture({ size: 64, title, artifactVersion: `${artifactVersion}x` });
  await assert.rejects(excess.run(), /Capture metadata exceeds the finite 1 MiB boundary/);
  assert.equal(excess.calls.encoded, 1); assert.equal(excess.calls.wire, 0);
});
