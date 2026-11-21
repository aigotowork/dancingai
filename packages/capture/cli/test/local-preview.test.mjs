import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { SOURCE_SDK_CONTRACT_VERSION } from '@icomment/sources';
import { createCliSource, runSourceCli, NATIVE_SCHEMA_VERSION, CLI_MAPPING_VERSION } from '@icomment/sources/cli';
import { SOURCE_PACKAGE_VERSION } from '@icomment/sources/node';

const TEXT = '# Review\nStable resource IDs survive file moves.\nNext step: import.\n';
const hash = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
const policy = { context: 'full', maxInlineBytes: 262144, maxCaptureBytes: 16777216 };
const rawArgs = ['import', '--dry-run', '--input', '-', '--format', 'text', '--provider', 'native.notes', '--collection', 'team-a', '--record-id', 'note-1', '--resource-key', 'doc-42', '--revision-key', 'rev-7', '--label', 'Note', '--body', 'Keep the stable identity.'];

async function setup(t, text = TEXT) {
  const root = await mkdtemp(join(tmpdir(), 'icomment-cli-c01-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'bundle'));
  const bytes = Buffer.from(text);
  await writeFile(join(root, 'bundle', 'resource.txt'), bytes);
  const manifest = { schemaVersion: NATIVE_SCHEMA_VERSION, provider: 'native.notes', collection: 'team-a', records: [{ externalRecordId: 'note-1', resource: { externalId: 'doc-42', label: 'Resource identity note' }, revision: { externalId: 'rev-7', capturedAt: null }, text: { path: 'resource.txt', digest: hash(bytes), byteLength: bytes.length }, selection: { start: 9, end: 48 }, body: 'Preserve the resource link when renaming the file.' }] };
  const manifestPath = join(root, 'bundle', 'manifest.json');
  await writeFile(manifestPath, JSON.stringify(manifest));
  const source = createCliSource({ externalIdentity: 'native:team-a', rootDirectory: root });
  const context = { source, input: { rootDirectory: root } };
  const preview = (extra = [], override = {}) => runSourceCli(['import', '--dry-run', '--input', manifestPath, ...extra], { ...context, ...override });
  return { root, manifest, manifestPath, source, context, preview };
}

test('real package factory profiles before any project, without implicit root or fixture runtime version', async () => {
  assert.throws(() => createCliSource({ externalIdentity: '', rootDirectory: '/tmp' }));
  assert.throws(() => createCliSource({ externalIdentity: 'scope', rootDirectory: '.' }));
  const source = createCliSource({ externalIdentity: 'scope', rootDirectory: '/nonexistent-profile-only-scope' });
  const descriptor = await source.profile();
  assert.equal(descriptor.sourceVersion, SOURCE_PACKAGE_VERSION);
  assert.equal(descriptor.profile.sourceType, 'cli.bundle');
  assert.equal(descriptor.profile.version, 'cli-profile/1');
  assert.equal(descriptor.sdkContractVersion, SOURCE_SDK_CONTRACT_VERSION);
  descriptor.profile.sourceType = 'mutated consumer copy';
  assert.equal((await source.profile()).profile.sourceType, 'cli.bundle');
  assert.equal((await source.resolve({})).error.code, 'unsupported');
  assert.equal((await source.open({})).value.status, 'unsupported');
});

test('N1 real file preview preserves bytes, selectors, stable facts and null upstream time without writes', async t => {
  const env = await setup(t), stdout = [], stderr = [];
  const before = await readFile(join(env.root, 'bundle', 'resource.txt'));
  const report = await env.preview([], { output: { stdout: text => stdout.push(text), stderr: text => stderr.push(text) } });
  assert.equal(report.exitCode, 0);
  assert.equal(report.domainWrites, 0);
  assert.equal(report.mappingVersion, CLI_MAPPING_VERSION);
  assert.equal(report.items[0].status, 'captured');
  const { capture, external, applicationChecks } = report.items[0];
  assert.equal(capture.source.sourceVersion, report.descriptor.sourceVersion);
  assert.equal(capture.resourceHint.stableSourceIdentity, 'doc-42');
  assert.equal(capture.revisionFacts[0].contentDigest, hash(before));
  assert.deepEqual(capture.targetFact.selectors.find(x => x.type === 'text-position'), { type: 'text-position', start: 9, end: 48, unit: 'utf16' });
  assert.equal(capture.evidenceFacts.find(x => x.role === 'primary').content.text, 'Stable resource IDs survive file moves.');
  assert.deepEqual(external.resourceIdentity, { externalResourceId: 'doc-42' });
  assert.deepEqual(external.provenance, { provider: 'native.notes', collection: 'team-a', revisionExternalId: 'rev-7' });
  assert.ok(Object.values(external.upstreamCaptureTimes.revisions).every(value => value === null));
  assert.equal(Object.keys(external.upstreamCaptureTimes.evidence).length, capture.evidenceFacts.length);
  assert.equal(applicationChecks.status, 'not-performed');
  assert.deepEqual(await readFile(join(env.root, 'bundle', 'resource.txt')), before);
  assert.deepEqual((await readdir(env.root)).sort(), ['bundle']);
  assert.equal(JSON.parse(stdout[0]).exitCode, 0);
  assert.equal(stdout.length, 1);
  assert.equal(stderr.length, 0);
});

test('BOM, emoji and CRLF are preserved in real-file acquired bytes; invalid UTF-8 and surrogate selection reject', async t => {
  const env = await setup(t);
  const bytes = Buffer.from('\uFEFFA😀\r\nZ\n');
  const path = join(env.root, 'exact.txt');
  await writeFile(path, bytes);
  const selection = { input: { kind: 'file', path }, resource: { externalId: 'exact-text', label: 'Exact text' } };
  const result = await env.source.capture({ selection, policy });
  assert.equal(result.ok, true);
  const attachment = result.value.attachments.find(x => x.evidenceKey === 'full');
  assert.deepEqual(Buffer.from(attachment.bytes), bytes);
  assert.equal(attachment.manifest.digest, hash(bytes));
  assert.equal(attachment.manifest.representation.bom, true);
  assert.equal(attachment.manifest.representation.newline, 'mixed');
  assert.equal((await env.source.capture({ selection: { ...selection, range: { start: 3, end: 4 } }, policy })).ok, false);
  await writeFile(path, Uint8Array.from([0xc3, 0x28]));
  const invalid = await env.source.capture({ selection, policy });
  assert.equal(invalid.ok, false);
  assert.match(invalid.error.message, /UTF-8/);
});

test('stdin works without TTY/client, retains original time when provided, and inspect forces offline', async t => {
  const env = await setup(t);
  async function* stdin() { yield Buffer.from('A😀\r\n'); yield Buffer.from('B\n'); }
  const report = await runSourceCli([...rawArgs, '--captured-at', '2024-01-02T03:04:05.000Z'], { ...env.context, input: { rootDirectory: env.root, stdin: stdin() } });
  assert.equal(report.exitCode, 0);
  assert.equal(report.items[0].capture.targetFact.kind, 'whole-resource');
  assert.deepEqual(Object.values(report.items[0].external.upstreamCaptureTimes.revisions), ['2024-01-02T03:04:05.000Z']);
  assert.equal(report.items[0].capture.revisionFacts[0].contentDigest, hash(Buffer.from('A😀\r\nB\n')));
  const client = new Proxy({}, { get() { throw new Error('offline inspect must not use Client'); } });
  const inspected = await runSourceCli(['inspect', '--input', env.manifestPath], { ...env.context, client, sourceBinding: { sourceId: 'source-1' } });
  assert.equal(inspected.exitCode, 0);
  assert.equal(inspected.mode, 'offline-inspect');
});

test('malformed native data, unknown versions, duplicate identities and path collisions are explicit rejections', async t => {
  const env = await setup(t);
  const vectors = [
    ['{', 'invalid-json'],
    [{ ...env.manifest, schemaVersion: 'icomment.native/2' }, 'unsupported-schema'],
    [{ ...env.manifest, records: [env.manifest.records[0], env.manifest.records[0]] }, 'duplicate-external-id'],
    [{ ...env.manifest, records: [{ ...env.manifest.records[0], revision: { externalId: 'r' } }] }, 'invalid-schema'],
    [{ ...env.manifest, records: [{ ...env.manifest.records[0], text: { ...env.manifest.records[0].text, path: '../outside.txt' } }] }, 'unsafe-path'],
    [{ ...env.manifest, records: [{ ...env.manifest.records[0], text: { ...env.manifest.records[0].text, path: '/tmp/outside.txt' } }] }, 'unsafe-path'],
    [{ ...env.manifest, records: [{ ...env.manifest.records[0], text: { ...env.manifest.records[0].text, path: 'A.txt' } }, { ...env.manifest.records[0], externalRecordId: 'note-2', text: { ...env.manifest.records[0].text, path: 'a.txt' } }] }, 'path-collision'],
    [{ ...env.manifest, records: [{ ...env.manifest.records[0], text: { ...env.manifest.records[0].text, byteLength: 67108865 } }] }, 'budget-exceeded'],
  ];
  for (const [input, code] of vectors) {
    await writeFile(env.manifestPath, typeof input === 'string' ? input : JSON.stringify(input));
    const report = await env.preview();
    assert.equal(report.exitCode, 1, code);
    assert.equal(report.error.code, code);
    assert.equal(report.domainWrites, 0);
  }
});

test('real file changes, escaping symlinks, unreadable files and file budgets reject before graph publication', async t => {
  const env = await setup(t);
  const file = join(env.root, 'bundle', 'resource.txt');
  await writeFile(file, 'changed');
  let report = await env.preview();
  assert.equal(report.items[0].error.code, 'context-changed');
  await rm(file);
  await writeFile(join(env.root, 'outside.txt'), TEXT);
  await symlink(join(env.root, 'outside.txt'), file);
  report = await env.preview();
  assert.equal(report.items[0].status, 'rejected');
  assert.match(report.items[0].error.message, /outside/);
  await rm(file);
  report = await env.preview();
  assert.equal(report.items[0].error.code, 'unavailable');
  await writeFile(file, '');
  await truncate(file, 16777217);
  report = await env.preview();
  assert.match(report.items[0].error.message, /byte limit/);
});

test('requested report publishes exclusively, never overwrites an input or existing report, and cleans its temp directory', async t => {
  const env = await setup(t);
  const target = join(env.root, 'preview.json');
  const report = await env.preview(['--report', target]);
  assert.equal(report.exitCode, 0);
  const written = await readFile(target, 'utf8');
  assert.equal(JSON.parse(written).domainWrites, 0);
  const repeated = await env.preview(['--report', target]);
  assert.equal(repeated.error.code, 'report-unavailable');
  assert.equal(await readFile(target, 'utf8'), written);
  const before = await readFile(env.manifestPath);
  assert.equal((await env.preview(['--report', env.manifestPath])).exitCode, 1);
  assert.deepEqual(await readFile(env.manifestPath), before);
  assert.equal((await readdir(env.root)).some(name => name.startsWith('.icomment-preview-')), false);
});

test('only read-only Client calls are reached, and read failure downgrades the online claim', async t => {
  const env = await setup(t), calls = [];
  const client = {
    projectId: 'project-1',
    getProject: async () => { calls.push('getProject'); return { ok: true, value: { projectId: 'project-1', sourceIds: ['source-1'] } }; },
    previewCapture: async graph => { calls.push('previewCapture'); assert.equal(graph.source.sourceId, 'source-1'); return { ok: true, value: { resource: { status: 'unmatched' }, gaps: [] } }; },
    lookupExternalRecord: async key => { calls.push('lookupExternalRecord'); return { ok: true, value: { status: 'not-found', key } }; },
    initializeProject() { assert.fail('mutation forbidden'); },
    stageAttachment() { assert.fail('mutation forbidden'); },
    submitCapture() { assert.fail('mutation forbidden'); },
  };
  const online = await env.preview([], { client, sourceBinding: { sourceId: 'source-1' } });
  assert.equal(online.items[0].applicationChecks.status, 'checked');
  assert.deepEqual(calls, ['getProject', 'previewCapture', 'lookupExternalRecord']);
  const offline = await env.preview([], { client: { ...client, getProject: async () => ({ ok: false, error: { kind: 'client', code: 'transport-unavailable', message: 'offline' } }) }, sourceBinding: { sourceId: 'source-1' } });
  assert.equal(offline.exitCode, 2);
  assert.equal(offline.items[0].status, 'captured');
  assert.equal(offline.items[0].applicationChecks.status, 'unavailable');
});

test('cancellation returns 130, including a pending noninteractive stdin read', async t => {
  const env = await setup(t), abort = new AbortController();
  abort.abort();
  assert.equal((await env.preview([], { signal: abort.signal })).exitCode, 130);
  const pending = new AbortController();
  let released = false;
  const stdin = { [Symbol.asyncIterator]() { return { next: () => new Promise(() => {}), return: async () => { released = true; return { done: true }; } }; } };
  const operation = runSourceCli(rawArgs, { ...env.context, signal: pending.signal, input: { rootDirectory: env.root, stdin } });
  setImmediate(() => pending.abort());
  assert.equal((await operation).exitCode, 130);
  assert.equal(released, true);
});
