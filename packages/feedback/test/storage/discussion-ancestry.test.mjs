import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, mkdtemp, rename, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {createFeedback} from '@dancingai/feedback/node';

const fingerprint = source => 'sha256:' + createHash('sha256').update(source).digest('hex');
const rootBody = 'schema: feedback-annotation\nstatus: open\ntarget: {kind: directory, ref: .}\ncontent: Exact subject\n';
const reply = (parent, thread = 'root.yaml') =>
  `schema: feedback-response\nreply_to: "${parent}"\nthread: "${thread}"\ncontent: Exact reply\n`;

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'feedback-discussion-'));
  let owner;
  t.after(async () => {await owner?.close(); await rm(root, {recursive: true, force: true});});
  await mkdir(join(root, 'branches'));
  const write = (address, source) => writeFile(join(root, address), source);
  const sources = {'root.yaml': rootBody, 'parent.yaml': reply('root.yaml'),
    'branches/first.yaml': reply('../parent.yaml'), 'branches/second.yaml': reply('../parent.yaml'),
    'branches/cycle.yaml': reply('./cycle.yaml'), 'branches/wrong.yaml': reply('../parent.yaml', 'wrong-root.yaml'),
    'branches/missing.yaml': reply('../missing.yaml'), 'branches/link-reply.yaml': reply('../link.yaml')};
  await Promise.all(Object.entries(sources).map(([name, text]) => write(name, text)));
  await symlink(join(root, 'parent.yaml'), join(root, 'link.yaml'));
  owner = await createFeedback({cwd:root, workspaceRoot:root, configFile:false, storage:{kind:'files'},
    query:{index:'memory', sourceCache:'off', refresh:{intervalMs:0}}});
  const basis = address => ({address, fingerprint:fingerprint(sources[address])});
  const subject = basis('root.yaml'), first = 'branches/first.yaml', second = 'branches/second.yaml';
  return {owner, root, sources, write, subject, first, second, selection: (...addresses) => ({subject, responses:addresses.map(basis)})};
}

test('discussion observation admits each logical visit and rejects a broken, foreign or symlink ancestor', async t => {
  const {owner, selection, first, second} = await fixture(t);
  let visits = [];
  const candidates = selection(second, first, 'branches/cycle.yaml', 'branches/wrong.yaml', 'branches/missing.yaml', 'branches/link-reply.yaml');
  assert.deepEqual(await owner.observeDiscussionAncestors(candidates, {admits(record) {
    visits.push(record.address);
    return true;
  }}), {state:'observed', accepted:[second, first]});
  assert.equal(visits.filter(address => address === 'parent.yaml').length, 3, 'shared and inconsistent chains each check current authority');
  assert.equal(visits.includes('link.yaml'), false);

  visits = [];
  assert.deepEqual(await owner.observeDiscussionAncestors(selection(first, second), {admits(record) {
    visits.push(record.address);
    return record.address !== 'parent.yaml' || visits.filter(address => address === 'parent.yaml').length === 1;
  }}), {state:'observed', accepted:[first]}, 'later denial cannot inherit the first walk allow decision');
});

test('discussion observation withholds its complete result if a hydrated or observed carrier changes', async t => {
  const {owner, root, selection, first, second, write} = await fixture(t);
  const candidates = selection(first, second);
  assert.deepEqual(await owner.observeDiscussionAncestors(candidates, {async admits({address}) {
    if (address === 'parent.yaml') await write(address, reply('wrong-root.yaml'));
    return true;
  }}), {state:'changed'});
  assert.deepEqual(await owner.observeDiscussionAncestors({...candidates, responses:[{address:first, fingerprint:fingerprint('stale')}]},
    {admits:() => assert.fail('mismatched hydrated body cannot enter the admission callback')}), {state:'changed'});
  assert.deepEqual(await owner.observeDiscussionAncestors(candidates, {async admits({address}) {
    if (address === first) {
      await rename(join(root, 'root.yaml'), join(root, 'old-root.yaml'));
      await symlink(join(root, 'old-root.yaml'), join(root, 'root.yaml'));
    }
    return true;
  }}), {state:'changed'}, 'path admission is rechecked after consuming a cached observation');
});

test('a new discussion observation recognizes a parent that was previously missing', async t => {
  const {owner, selection, write} = await fixture(t);
  const address = 'branches/missing.yaml', candidates = selection(address);
  assert.deepEqual(await owner.observeDiscussionAncestors(candidates, {admits: () => true}), {state:'observed', accepted:[]});
  await write('missing.yaml', reply('root.yaml'));
  assert.deepEqual(await owner.observeDiscussionAncestors(candidates, {admits: () => true}), {state:'observed', accepted:[address]});
});

test('discussion observation keeps stricter authority and abort failures distinct from unsupported input', async t => {
  const {owner, selection, first} = await fixture(t), candidates = selection(first);
  const reason = new Error('Original authority withdrawn'), control = new AbortController();
  await assert.rejects(() => owner.observeDiscussionAncestors(candidates, {admits() {throw reason;}}), error => error === reason);
  await assert.rejects(() => owner.observeDiscussionAncestors(candidates, {signal:control.signal, admits() {
    control.abort(reason); return true;
  }}), error => error === reason);
  assert.deepEqual(await owner.observeDiscussionAncestors({...candidates, subject:{...candidates.subject, fingerprint:'unsupported'}},
    {admits:() => assert.fail('incompatible basis must not be observed')}), {state:'strict'});
});
