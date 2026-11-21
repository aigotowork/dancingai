/** @aiPurpose Prove public preview and Packet leaves retain real work while refusing/loading no legacy import writer. */
import assert from 'node:assert/strict';
import test, {after} from 'node:test';
import {registerHooks} from 'node:module';
import {mkdtemp, rm, writeFile, readFile, readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {packetFixture} from './packet-bundle-support.mjs';

const forbidden = /\/cli\/src\/(?:index|runner|import-control|journal)\.js$/;
const loaded = new Set();
const hooks = registerHooks({load(url, context, next) {
  assert.equal(forbidden.test(url), false, 'read-only entry loaded legacy import chain: ' + url);
  loaded.add(url); return next(url, context);
}});
after(() => hooks.deregister());
const previewApi = await import('@icomment/sources/cli/preview');
const {exportPacketBundle} = await import('@icomment/sources/cli/packet-export');
const {inspectPacketBundle} = await import('@icomment/sources/cli/packet-bundle');
const {createCliSource, runSourcePreview} = previewApi;
const hash = bytes => 'sha256:' + createHash('sha256').update(bytes).digest('hex');
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'capture-pure-preview-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const bytes = Buffer.from('\uFEFFA😀\r\nSecond line\n');
  await writeFile(join(root, 'original.txt'), bytes);
  const row = {externalRecordId: 'note-1', resource: {externalId: 'resource-1', label: 'Original'},
    revision: {externalId: 'version-1', capturedAt: null}, text: {path: 'original.txt', digest: hash(bytes), byteLength: bytes.length},
    selection: {start: 2, end: 4}, body: 'Original note'};
  await writeFile(join(root, 'native.json'), JSON.stringify({schemaVersion: 'icomment.native/1', provider: 'native.test', collection: 'test', records: [row]}));
  const source = createCliSource({externalIdentity: 'test:preview', rootDirectory: root});
  return {root, bytes, source, context: {source, input: {rootDirectory: root}}};
}

test('pure native inspect and native/text dry-run retain frozen evidence, exact selectors and original diagnostics', async t => {
  const {root, bytes, context} = await fixture(t);
  for (const args of [['inspect', '--input', 'native.json'], ['import', '--dry-run', '--input', 'native.json']]) {
    const result = await runSourcePreview(args, context);
    assert.equal(result.exitCode, 0, JSON.stringify(result)); assert.equal(result.domainWrites, 0);
    assert.equal(result.items[0].capture.evidenceFacts.find(item => item.role === 'primary').content.text, '😀');
    assert.equal(result.items[0].capture.attachments[0].manifest.digest, hash(bytes));
    assert.equal(result.items[0].external.provenance.revisionExternalId, 'version-1');
  }
  const text = await runSourcePreview(['import', '--dry-run', '--format', 'text', '--input', 'original.txt', '--provider', 'test', '--collection', 'text',
    '--record-id', 'text-1', '--resource-key', 'resource-1', '--revision-key', 'version-1', '--label', 'Text', '--body', '--prepare'], context);
  assert.equal(text.exitCode, 0, JSON.stringify(text)); assert.equal(text.items[0].body, '--prepare');
  assert.equal(text.schemaVersion, 'utf8-text/1'); assert.equal(text.domainWrites, 0);
  assert.deepEqual((await readdir(root)).sort(), ['native.json', 'original.txt']);
  assert.deepEqual(await readFile(join(root, 'original.txt')), bytes);
  await writeFile(join(root, 'original.txt'), 'changed source');
  const changed = await runSourcePreview(['inspect', '--input', 'native.json'], context);
  assert.equal(changed.exitCode, 1); assert.equal(changed.items[0].status, 'rejected');
  assert.equal(changed.items[0].error.code, 'context-changed');
});

test('delivery flags cannot acquire files, load writers or invoke host mutations through the preview-only entry', async t => {
  const {context} = await fixture(t);
  for (const option of ['--prepare', '--apply-plan', '--resume']) {
    const result = await runSourcePreview(['import', option, 'plan'], {...context, source: new Proxy({}, {get() {throw new Error('unexpected acquisition');}})});
    assert.equal(result.exitCode, 1); assert.equal(result.domainWrites, 0); assert.deepEqual(result.items, []);
    assert.equal(result.error.code, 'invalid-arguments');
  }
  assert.equal('runSourceCli' in previewApi, false);
  assert.equal('runImportControl' in previewApi, false);
});

test('pure Packet export and inspection complete a real local roundtrip with only borrowed read calls', async t => {
  const {root} = await fixture(t), packet = packetFixture();
  const output = join(root, 'packet');
  const exported = await exportPacketBundle({packetId: packet.packet.packetId, outputDirectory: output, pageSize: 2}, {client: packet.client});
  assert.equal(exported.exitCode, 0, JSON.stringify(exported));
  const read = await inspectPacketBundle({bundleDirectory: output});
  assert.equal(read.exitCode, 0); assert.deepEqual(read.report.slots, packet.slots);
  assert.ok(packet.calls.every(call => ['header', 'page', 'evidence'].includes(call[0])));
  assert.ok([...loaded].some(url => url.endsWith('/preview.js')));
  assert.ok([...loaded].every(url => !forbidden.test(url)));
});

test('built Capture dependency closure for every pure leaf excludes the broad index and original import-control/journal', async () => {
  const visited = new Set();
  async function visit(url) {
    if (visited.has(url)) return; visited.add(url);
    assert.equal(forbidden.test(url), false, url);
    const source = await readFile(fileURLToPath(url), 'utf8');
    for (const match of source.matchAll(/(?:from\s*|import\s*\(\s*)['"]([^'"]+)['"]/g)) {
      const specifier = match[1];
      if (specifier.startsWith('.')) await visit(new URL(specifier, url).href);
      else if (specifier.startsWith('@icomment/sources')) await visit(import.meta.resolve(specifier));
    }
  }
  for (const specifier of ['@icomment/sources/cli/preview', '@icomment/sources/cli/packet-export', '@icomment/sources/cli/packet-bundle', '@icomment/sources/cli/current-import']) await visit(import.meta.resolve(specifier));
  assert.ok(visited.size > 8);
});
