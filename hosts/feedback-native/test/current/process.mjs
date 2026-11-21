/** Verify real current-native filesystem effects, exact identity and no replay after a lost reply. */
import assert from 'node:assert/strict';
import {readFile, readdir, mkdir, writeFile} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {createBrowserFileHostPort} from '../../dist/browser.js';
import {fixture, configuration, unwrap} from './fixture.mjs';
const evidence = resolve(process.argv[2]); await mkdir(evidence, {recursive: true});
const f = await fixture(), report = {kind: 'real-Node24-framed-stdio', installedLookup: 'not-tested', root: f.root, node: process.version};
try {
  const port = createBrowserFileHostPort({...configuration, runtime: f.runtime()});
  assert.deepEqual(unwrap(await port.listProfiles()), [f.profile]);
  const wrong = await port.acquire({...f.profile, target: {workspaceRoot: f.workspace + '/other'}}); assert.equal(wrong.ok, false);
  const session = unwrap(await port.acquire(f.profile));
  assert.equal((await port.acquire(f.profile)).ok, false, 'concurrent root acquisition must refuse');
  const ownerProcess = f.children.at(-2);
  const original = {directory: '.', draft: {metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}}, content: '真实 Native 文件意见 😀'}};
  const saved = unwrap(unwrap(await session.call('createAnnotation', original)));
  const read = unwrap(await session.call('read', saved.address)); assert.equal(read.items[0].record.content, original.draft.content);
  const reply = unwrap(unwrap(await session.call('createReply', {to: saved.address, content: '原对象回复'})));
  assert.equal(unwrap(await session.call('read', reply.address)).items[0].record.content, '原对象回复');
  const bytes = Uint8Array.from({length: 8388608}, (_, i) => i % 251);
  const resource = unwrap(unwrap(await session.call('importResource', {directory: '.', name: 'native.bin', mediaType: 'application/octet-stream', bytes})));
  unwrap(unwrap(await session.call('attachResource', saved.address, resource.address)));
  const content = unwrap(unwrap(await session.call('readResource', resource.address, {owner: saved.address})));
  assert.deepEqual(content.bytes, bytes); assert.equal(content.verification.digest, true);
  const list = unwrap(await session.call('listDirectory', {directory: '.', limit: 50})); assert(list.items.some(item => item.address === saved.address));
  const denied = unwrap(await session.call('read', '../outside.md')); assert(!denied.items?.some(item => item.state === 'valid'));
  const physical = await readFile(join(f.workspace, saved.address.split('#')[0]), 'utf8'); assert(physical.includes('真实 Native 文件意见'));
  unwrap(await session.close()); assert.equal((await ownerProcess.exited).code, 0); assert.equal(session.invalidated.aborted, true);
  const lostPort = createBrowserFileHostPort({...configuration, runtime: f.runtime({drop: message => message.kind === 'files-result' && message.id === 2 && message.result.ok})});
  const lostSession = unwrap(await lostPort.acquire(f.profile));
  const unknown = await lostSession.call('createAnnotation', {...original, draft: {...original.draft, content: '只写一次，丢失回复'}});
  assert.equal(unknown.ok, false); assert.equal(unknown.error.effect, 'unknown'); assert.deepEqual(unknown.error.attempt.target, f.profile.target);
  await f.children.at(-1).exited;
  const recovered = unwrap(await port.acquire(f.profile));
  const after = unwrap(await recovered.call('listDirectory', {directory: '.', limit: 50}));
  const originals = await Promise.all(after.items.filter(item => item.schema === 'feedback-annotation').map(item => recovered.call('read', item.address)));
  assert.equal(originals.filter(item => item.ok && item.value.items[0].record.content === '只写一次，丢失回复').length, 1);
  unwrap(await recovered.close());
  report.result = 'passed'; report.address = saved.address; report.reply = reply.address; report.resource = resource.address; report.byteLength = bytes.length; report.digest = content.digest; report.unknown = unknown; report.files = await readdir(f.workspace, {recursive: true});
} catch (error) {report.result = 'failed'; report.error = String(error.stack ?? error); process.exitCode = 1;}
finally {try {await f.close(); report.cleanup = 'all child exits observed; owned root removed';} catch (error) {report.cleanup = String(error); process.exitCode = 1;} report.processes = f.observations; await writeFile(join(evidence, 'process.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));}
