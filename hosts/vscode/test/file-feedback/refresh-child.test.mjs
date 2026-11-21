/** Actual finite Editor child, public Feedback owner and Context; only request age is controlled by a test preload. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {fork} from 'node:child_process';
import {mkdtemp, writeFile, rm, access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';

const annotation = status => `schema: feedback-annotation\nstatus: ${status}\ntarget: {kind: file, ref: source.md}\ncontent: Comment\n`;
const generation = value => value.observations.at(-1).receipt.generation;
test('Editor selects five-minute request window and auto facts while explicit and known refresh remain immediate', async () => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-refresh-child-')); let child, exited, serial = 0, stderr = '';
  const cachePath = join(root, '.xschema/state/cache.sqlite');
  const values = [], pending = new Map(), ready = Promise.withResolvers(); pending.set(0, ready);
  try {
    await writeFile(join(root, 'source.md'), '# Source\n'); await writeFile(join(root, 'comment.yaml'), annotation('open'));
    child = fork(new URL('../../dist/file-feedback/child.js', import.meta.url), [root], {execPath: process.execPath,
      execArgv: ['--import', fileURLToPath(new URL('./fixtures/refresh-clock.mjs', import.meta.url))], stdio: ['ignore', 'pipe', 'pipe', 'ipc']});
    exited = new Promise(resolve => child.once('exit', (code, signal) => resolve({code, signal})));
    child.stderr.setEncoding('utf8').on('data', value => {stderr += value;});
    child.on('message', value => {if (value.kind === 'progress') return; const target = pending.get(value.id); if (!target) return; pending.delete(value.id); value.ok ? target.resolve(value.value) : target.reject(new Error(value.error));});
    await ready.promise; await assert.rejects(access(cachePath), {code: 'ENOENT'});
    const call = async (name, operation, input, testNow) => {
      const id = ++serial, waiting = Promise.withResolvers(); pending.set(id, waiting); child.send({id, operation, input, testNow});
      const value = await waiting.promise; values.push({name, id, operation, value}); return value;
    };
    const first = await call('first', 'all', {limit: 50}, 0); assert.equal(generation(first), 1); assert.equal(first.items.length, 1);
    // Observe the documented disposable cache without creating or changing its state.
    const cache = new DatabaseSync(cachePath, {readOnly: true});
    try {const payload = JSON.parse(cache.prepare("SELECT payload FROM resources WHERE path='comment.yaml'").get().payload); assert.equal(payload.version, 1); assert.ok(payload.acquired.includes('metadata'));}
    finally {cache.close();}
    await assert.rejects(access(join(root, '.xschema-cache')), {code: 'ENOENT'});
    await writeFile(join(root, 'comment.yaml'), annotation('resolved'));
    const within = await call('within-five-minutes', 'all', {limit: 50}, 299999); assert.equal(generation(within), 1); assert.deepEqual(within, first); assert.equal(within.items[0].kind, 'summary'); assert.equal('read' in within.items[0], false);
    const direct = await call('direct-current', 'read', {address: 'comment.yaml'}, 299999);
    assert.equal(direct.record.items[0].record.metadata.status, 'resolved'); assert.equal(direct.record.observations, undefined);
    const expired = await call('at-five-minutes', 'all', {limit: 50}, 300000); assert.equal(generation(expired), 2); assert.notDeepEqual(expired.items, first.items);
    const forced = await call('explicit-refresh', 'all', {limit: 50, refresh: true}, 300001); assert.equal(generation(forced), 3);
    const after = await call('after-explicit', 'all', {limit: 50}, 300002); assert.equal(generation(after), 3);
    await writeFile(join(root, 'comment.yaml'), annotation('open'));
    await call('saved-path', 'invalidate', {paths: [join(root, 'comment.yaml')]}, 300003);
    const known = await call('known-change', 'all', {limit: 50}, 300004); assert.equal(generation(known), 4); assert.deepEqual(known.items, first.items);
    await call('close', 'close', undefined, 300005); assert.deepEqual(await exited, {code: 0, signal: null});
    const maintenance = stderr.split('\n').filter(line => line.startsWith('[iComment] query.maintenance ')).map(line => JSON.parse(line.slice('[iComment] query.maintenance '.length)));
    assert.equal(maintenance.length, 1); assert.equal(maintenance[0].receipt.generation, 3);
    const observations = stderr.split('\n').filter(line => line.startsWith('[iComment] query.observation ')).map(line => JSON.parse(line.slice('[iComment] query.observation '.length)));
    assert.deepEqual(values.filter(value => value.operation === 'read').flatMap(value => value.value.record.observations ?? []), []);
    if (process.env.FEEDBACK_CHILD_REFRESH_EVIDENCE) await writeFile(process.env.FEEDBACK_CHILD_REFRESH_EVIDENCE, JSON.stringify({values, maintenance, observations, stderr, exit: await exited}, null, 2));
  } finally {
    if (child && child.exitCode === null) {child.disconnect(); await exited;}
    await rm(root, {recursive: true, force: true}); await assert.rejects(access(root));
  }
});
