/** Actual source-file mapping without the retired Project capture writer. */
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {registerHooks} from 'node:module';
import {mkdtemp, rm, writeFile, readFile, readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const hooks = registerHooks({load(url, context, next) {
  assert.doesNotMatch(url, /\/application\/dist\/(?:application|testing|providers|journal)\/|\/cli\/src\/(?:index|runner|import-control|journal)\.js$|\/delivery\/node\.js$|\/\.archive\//);
  return next(url, context);
}});
after(() => hooks.deregister());
const {bindCaptureFacts} = await import('@icomment/sources');
const {createCliSource, runSourcePreview, CLI_MAPPING_VERSION, NATIVE_SCHEMA_VERSION} = await import('@icomment/sources/cli/preview');

for (const [name, text, selected] of [['inline Unicode/CRLF', '你好😀\r\nExact file\r\n', false], ['BOM blob', '\uFEFF你好😀\r\nExact file\r\n', false], ['selected inline', '你好😀\r\nExact file\r\n', true], ['selected with full BOM blob', '\uFEFF你好😀\r\nExact file\r\n', true]]) {
  test(`actual CLI native mapping preserves exact source facts without writes: ${name}`, async () => {
    const directory = await mkdtemp(join(tmpdir(), 'capture-source-preview-'));
    try {
      const bytes = Buffer.from(text, 'utf8');
      await writeFile(join(directory, 'input.txt'), bytes);
      const selection = {start: text.startsWith('\uFEFF') ? 1 : 0, end: text.startsWith('\uFEFF') ? 5 : 4};
      const manifest = {schemaVersion: NATIVE_SCHEMA_VERSION, provider: 'native.notes', collection: 'team-a', records: [{
        externalRecordId: 'record-1', resource: {externalId: 'resource-1', label: 'Actual file'},
        revision: {externalId: 'revision-1', capturedAt: null},
        text: {path: 'input.txt', digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`, byteLength: bytes.byteLength},
        body: 'Check actual frozen file', ...(selected ? {selection} : {}),
      }]};
      await writeFile(join(directory, 'manifest.json'), JSON.stringify(manifest));
      const adapter = createCliSource({externalIdentity: 'capture-source-preview', rootDirectory: directory});
      let captured;
      const recorder = {...adapter, async capture(request) {const result = await adapter.capture(request); if (result.ok) captured = result.value; return result;}};
      async function preview() {
        const report = await runSourcePreview(['import', '--dry-run', '--input', join(directory, 'manifest.json')], {source: recorder, input: {rootDirectory: directory}});
        assert.equal(report.exitCode, 0, JSON.stringify(report));
        assert.equal(report.domainWrites, 0); assert.equal(report.mappingVersion, CLI_MAPPING_VERSION);
        assert.equal(report.items[0].status, 'captured');
        const mapped = bindCaptureFacts(captured, {sourceId: 'capture-source-preview'});
        assert.equal(mapped.ok, true, JSON.stringify(mapped));
        const primary = captured.evidenceFacts.find(fact => fact.role === 'primary');
        if (selected) assert.equal(primary.content.text, text.slice(selection.start, selection.end));
        if (text.startsWith('\uFEFF')) {
          const attachment = captured.attachments[0];
          assert.deepEqual(Buffer.from(attachment.bytes), bytes);
          assert.equal(attachment.manifest.digest, manifest.records[0].text.digest);
          assert.equal(captured.evidenceFacts.some(f => f.state === 'acquired' && f.evidenceKey === attachment.evidenceKey), true);
        } else assert.ok(captured.evidenceFacts.some(fact => fact.state === 'inline' && fact.content.text === text));
        assert.ok(Object.values(report.items[0].external.upstreamCaptureTimes.revisions).every(time => time === null));
        return {graph: mapped.value, external: report.items[0].external};
      }
      const first = await preview(), again = await preview();
      assert.notEqual(again.graph.captureId, first.graph.captureId);
      assert.deepEqual(again.external, first.external);
      assert.deepEqual(await readFile(join(directory, 'input.txt')), bytes);
      assert.deepEqual((await readdir(directory)).sort(), ['input.txt', 'manifest.json']);
    } finally {await rm(directory, {recursive: true, force: true});}
  });
}
