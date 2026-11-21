/** Actual focused HTTP + native Source contract: original-version saves, refusals and lost receipts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, symlink, link, rm, readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSourceFilesClient, sourceFilesContract, SOURCE_TEXT_MAX_BYTES} from '@dancingai/api/local-source';
import {describeContract} from '@dancingai/service-contract';
import {openFocusedFeedbackWorkbench} from '../dist/focused/index.js';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'workbench-source-text-')), writable = join(root, 'work'), readonly = join(root, 'reference');
  await mkdir(writable); await mkdir(readonly); await mkdir(join(writable, 'nested'));
  await writeFile(join(writable, 'notes.md'), '\ufeff# Original\r\n中文\r\n');
  await writeFile(join(readonly, 'notes.md'), 'Read-only source');
  const options = {roots: [], history: [], assets: new Map([['/index.html', {contentType: 'text/html', body: Buffer.from('same focused shell')}]]), sources: [{id: 'work', label: 'Work', directory: writable, writable: true}, {id: 'reference', label: 'Reference', directory: readonly, writable: false}]};
  const hosts = [];
  t.after(async () => {for (const host of hosts.reverse()) await host.close(); await rm(root, {recursive: true, force: true});});
  async function start() {const host = await openFocusedFeedbackWorkbench(options); hosts.push(host); const session = await fetch(host.address + '/api/focused/session').then(response => response.json()); assert.equal(session.sourceFiles, true); return {host, client: createSourceFilesClient({origin: host.address, instanceId: session.instanceId})};}
  return {root, writable, readonly, start, ...await start()};
}

test('native Source discovery, exact UTF-8 roundtrip, conditional atomic replacement and competing saves', async t => {
  const f = await fixture(t), client = f.client;
  const config = await fetch(f.host.address + '/api/governance/config').then(response => response.json());
  assert.deepEqual(config.sources.map(source => source.id), ['work', 'reference']);
  for (const route of ['/overview', '/feedback', '/contexts', '/inspection', '/files', '/resources', '/connections', '/current', '/reviews', '/history', '/recovery', '/projects/original/review']) assert.equal(await fetch(f.host.address + route).then(response => response.text()), 'same focused shell');
  const listing = await client.list({sourceId: 'work', directory: '.'});
  assert.equal(listing.state, 'available'); assert.equal(listing.complete, true);
  assert.deepEqual(listing.entries.map(entry => [entry.path, entry.kind]), [['nested', 'directory'], ['notes.md', 'file']]);
  const before = await client.read({sourceId: 'work', path: 'notes.md'});
  assert.equal(before.content, '\ufeff# Original\r\n中文\r\n'); assert.equal(before.writable, true);
  const input = {sourceId: 'work', path: 'notes.md', requestId: 'first', expectedVersion: before.version, content: '# Saved\n新版本\n'};
  const saved = await client.save(input); assert.equal(saved.state, 'saved');
  assert.equal(await readFile(join(f.writable, 'notes.md'), 'utf8'), input.content);
  assert.notEqual(saved.version, before.version);
  assert.deepEqual(await client.save(input), saved);
  assert.equal((await client.save({...input, content: 'Changed immutable input'})).state, 'refused');
  const stale = await client.save({...input, requestId: 'stale'}); assert.equal(stale.state, 'conflict'); assert.equal(stale.effect, 'none');
  assert.equal(stale.currentVersion, saved.version);
  const competing = await Promise.all(['one', 'two'].map(requestId => client.save({...input, requestId, expectedVersion: saved.version, content: requestId})));
  assert.deepEqual(competing.map(result => result.state), ['saved', 'conflict']);
  assert.equal(await readFile(join(f.writable, 'notes.md'), 'utf8'), 'one');
  assert.deepEqual((await readdir(f.writable)).sort(), ['nested', 'notes.md']);
  const latest = await client.read({sourceId: 'work', path: 'notes.md'});
  await writeFile(join(f.writable, 'notes.md'), 'External editor');
  const external = await client.save({...input, requestId: 'external-change', expectedVersion: latest.version});
  assert.equal(external.state, 'conflict'); assert.equal(await readFile(join(f.writable, 'notes.md'), 'utf8'), 'External editor');
  const contract = describeContract(sourceFilesContract);
  assert.equal(contract.operations.length, 5); assert.ok(contract.operations.every(operation => operation.metadata.description));
  await Promise.all(Array.from({length: 501}, (_, index) => writeFile(join(f.writable, 'nested', index + '.md'), '')));
  const bounded = await client.list({sourceId: 'work', directory: 'nested'}); assert.equal(bounded.complete, false); assert.equal(bounded.entries.length, 500);
});

test('provider enforces readonly, original instance, canonical paths, symlinks, hardlinks and bounded UTF-8', async t => {
  const f = await fixture(t), client = f.client;
  const ref = await client.read({sourceId: 'reference', path: 'notes.md'}); assert.equal(ref.writable, false);
  const refusal = await client.save({sourceId: 'reference', path: 'notes.md', requestId: 'denied', expectedVersion: ref.version, content: 'Must never write'});
  assert.equal(refusal.state, 'refused'); assert.equal(refusal.effect, 'none'); assert.equal(await readFile(join(f.readonly, 'notes.md'), 'utf8'), 'Read-only source');
  await symlink(f.readonly, join(f.writable, 'linked-directory'));
  await symlink(join(f.readonly, 'notes.md'), join(f.writable, 'linked-file.md'));
  await link(join(f.readonly, 'notes.md'), join(f.writable, 'hardlink.md'));
  await mkdir(join(f.writable, '.local')); await writeFile(join(f.writable, '.local', 'private.md'), 'private');
  await writeFile(join(f.writable, 'binary.md'), Buffer.from([0xff, 0x00]));
  await writeFile(join(f.writable, 'nul.md'), Buffer.from('before\0after'));
  await writeFile(join(f.writable, 'large.md'), 'x'.repeat(SOURCE_TEXT_MAX_BYTES + 1));
  for (const path of ['linked-directory/notes.md', 'linked-file.md', 'hardlink.md', 'binary.md', 'nul.md', 'large.md']) assert.equal((await client.read({sourceId: 'work', path})).state, 'unavailable', path);
  for (const path of ['../reference/notes.md', '/etc/passwd', '.local/private.md', 'nested/../notes.md', 'nested//notes.md']) await assert.rejects(client.read({sourceId: 'work', path}));
  assert.ok(!(await client.list({sourceId: 'work', directory: '.'})).entries.some(entry => entry.name.startsWith('.') || entry.name.startsWith('linked-')));
  const before = await client.read({sourceId: 'work', path: 'notes.md'}), input = {sourceId: 'work', path: 'notes.md', requestId: 'invalid', expectedVersion: before.version};
  for (const content of ['\ud800', 'a\0b', '中'.repeat(SOURCE_TEXT_MAX_BYTES)]) await assert.rejects(client.save({...input, content}));
  const old = createSourceFilesClient({origin: f.host.address, instanceId: 'another-instance'});
  assert.equal((await old.read({sourceId: 'work', path: 'notes.md'})).state, 'unavailable');
  assert.equal((await old.save({...input, content: 'must refuse'})).state, 'refused');
  assert.equal((await old.lookupSave({sourceId: 'work', requestId: 'invalid'})).state, 'unavailable');
  assert.equal((await fetch(f.host.address + '/api/workbench/source-files/read', {method: 'POST', headers: {origin: 'https://foreign.invalid'}})).status, 403);
});

test('lost save response freezes the original request, observes its receipt once and never replays across restart', async t => {
  const f = await fixture(t), before = await f.client.read({sourceId: 'work', path: 'notes.md'});
  let writes = 0;
  const lossy = createSourceFilesClient({origin: f.host.address, instanceId: f.host.instanceId, fetch: async (request, init) => {
    const response = await fetch(request, init);
    if (request.url.endsWith('/save')) {writes++; await response.arrayBuffer(); throw new Error('Synthetic response loss after completed write');}
    return response;
  }});
  const input = {sourceId: 'work', path: 'notes.md', requestId: 'lost', expectedVersion: before.version, content: 'Committed before response loss'};
  const unknown = await lossy.save(input); assert.equal(unknown.state, 'unknown'); assert.equal(writes, 1);
  const receipt = await f.client.lookupSave({sourceId: 'work', requestId: 'lost'}); assert.equal(receipt.state, 'found'); assert.equal(receipt.result.state, 'saved'); assert.deepEqual(receipt.result.originalRequest, unknown.originalRequest);
  assert.equal(writes, 1); assert.equal(await readFile(join(f.writable, 'notes.md'), 'utf8'), input.content);
  assert.equal((await f.client.lookupSave({sourceId: 'work', requestId: 'not-issued'})).state, 'not-found');
  await f.host.close(); const next = await f.start();
  assert.equal((await next.client.lookupSave({sourceId: 'work', requestId: 'lost'})).state, 'not-found');
  assert.equal((await next.client.read({sourceId: 'work', path: 'notes.md'})).content, input.content);
  assert.notEqual(next.host.instanceId, f.host.instanceId);
});
