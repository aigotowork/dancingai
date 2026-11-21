import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, mkdir, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';
import {FileFeedbackSession} from '../../dist/file-feedback/session.js';
const good = result => {assert.ok(!result.error, JSON.stringify(result)); return result;};
const generation = result => good(result).observations.at(-1).receipt.generation;
const annotation = text => `schema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: source.md}\ncontent: ${text}\n`;

test('child retains query generations while direct bodies always observe current files and writes invalidate the original index', async () => {
  const root = await mkdtemp(join(tmpdir(), 'icomment-maintained-')); let session;
  try {
    await mkdir(join(root, 'remote')); await writeFile(join(root, 'source.md'), '# Source');
    await writeFile(join(root, 'comment.yaml'), annotation('Original.'));
    session = await FileFeedbackSession.open(process.execPath, root);
    const first = good(await session.call('all', {limit: 50})), again = good(await session.call('all', {limit: 50}));
    assert.equal(generation(again), generation(first));
    await writeFile(join(root, 'comment.yaml'), annotation('External.'));
    const body = await session.call('read', {address: 'comment.yaml'});
    assert.equal(body.record.items[0].record.body.text, 'External.'); assert.equal(body.record.observations, undefined);
    await session.call('invalidate', {paths: [join(root, 'comment.yaml')]});
    const changed = good(await session.call('all', {limit: 50}));
    assert.equal(changed.items[0].preview.text, 'External.'); assert.ok(generation(changed) > generation(first));
    const created = await session.call('create', {directory: '.', draft: {metadata: {schema: 'feedback-response', reply_to: 'comment.yaml'}, content: 'Original reply.'}});
    assert.equal(created.ok, true);
    assert.equal(good(await session.call('responses', {address: 'comment.yaml'})).items.length, 1);
    await writeFile(join(root, 'remote/reply.yaml'), 'schema: feedback-response\nreply_to: comment.yaml\ncontent: Remote reply.\n');
    await session.call('invalidate', {paths: [join(root, 'remote/reply.yaml')]});
    assert.equal(good(await session.call('responses', {address: 'comment.yaml'})).items.length, 2);
    await writeFile(join(root, 'remote/added.yaml'), annotation('Added.'));
    assert.equal(good(await session.call('all', {limit: 50, refresh: true})).items.length, 2);
    await rename(join(root, 'remote/added.yaml'), join(root, 'remote/moved.yaml'));
    assert.ok(good(await session.call('all', {limit: 50, refresh: true})).items.some(item => item.address === 'remote/moved.yaml'));
    await rm(join(root, 'remote/moved.yaml'));
    assert.equal(good(await session.call('all', {limit: 50, refresh: true})).items.length, 1);
    assert.match(await readFile(join(root, 'comment.yaml'), 'utf8'), /External/);
  } finally {await session?.close(); await rm(root, {recursive: true, force: true});}
});

test('direct relation closure detects cycles without a reverse index', async () => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-cycle-')); let owner;
  try {
    await writeFile(join(root, 'source.md'), 'Source.'); await writeFile(join(root, 'owner.yaml'), annotation('Owner.'));
    await writeFile(join(root, 'r1.yaml'), 'schema: feedback-response\nreply_to: r2.yaml\ncontent: First.');
    await writeFile(join(root, 'r2.yaml'), 'schema: feedback-response\nreply_to: r1.yaml\ncontent: Second.');
    owner = await createFeedback({storage: {kind: 'files'}, cwd: root, workspaceRoot: root, configFile: false});
    assert.ok(good(await owner.records.read('r1.yaml')).diagnostics.some(item => item.code === 'reply_cycle'));
    await writeFile(join(root, 'r2.yaml'), 'schema: feedback-response\nreply_to: owner.yaml\ncontent: Second.');
    assert.equal(good(await owner.records.read('r1.yaml')).relations.validity, 'valid');
  } finally {await owner?.close(); await rm(root, {recursive: true, force: true});}
});

test('configuration rebind fences retired facades while exact reads do not wait for reconciliation', async () => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-rebind-')); let owner;
  try {
    await writeFile(join(root, 'source.md'), 'Source.'); await writeFile(join(root, 'comment.yaml'), annotation('Original.'));
    const input = {storage: {kind: 'files'}, cwd: root, workspaceRoot: root, configFile: false}; owner = await createFeedback({...input, storage: {kind: 'files'}});
    const first = good(await owner.records.read('comment.yaml'));
    await writeFile(join(root, 'comment.yaml'), annotation('Changed.'));
    assert.notEqual(good(await owner.records.read('comment.yaml')).items[0].fingerprint, first.items[0].fingerprint);
    const next = await owner.bind({...input, scan: {include: ['source.md'], exclude: [], ignore: 'none'}});
    await assert.rejects(owner.records.read('comment.yaml'), /configuration.*changed/);
    const denied = await next.records.read('comment.yaml'); assert.ok(denied.error || denied.items[0].state === 'unavailable');
    await owner.close(); await assert.rejects(next.records.read('source.md'), /closed/);
  } finally {await owner?.close(); await rm(root, {recursive: true, force: true});}
});
