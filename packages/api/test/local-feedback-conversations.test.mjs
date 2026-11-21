/** Native directory submission through the real finite HTTP grant binding. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';
import {openLocalFeedbackClient} from '@dancingai/api/local-feedback';

async function fixture(t, configure = () => ({})) {
  const root = await mkdtemp(join(tmpdir(), 'local-conversations-'));
  await mkdir(join(root, 'work')); await mkdir(join(root, 'other'));
  const host = await createLocalFeedbackApplication({roots: [{directory: root, feedback: {configFile: false}, ...configure(root)}]});
  const origin = await host.start();
  const connect = async fetcher => {
    const connection = await openLocalFeedbackClient({origin, clientOrigin: origin, ...(fetcher ? {fetch: fetcher} : {})});
    return {connection, bind: (directory = 'work', document) => connection.bind({rootId: connection.session.roots[0].rootId, directory, ...(document ? {document} : {})})};
  };
  t.after(async () => {await host.close(); await rm(root, {recursive: true, force: true});});
  return {root, origin, connect, ...await connect()};
}
const comment = (id, content, attachments) => ({id, draft: {content, metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: 'work'}}}, ...(attachments ? {attachments} : {})});
const original = requestId => ({requestId, conversations: [{id: 'one', title: 'Layout', annotations: [comment('a', 'First'), comment('b', '', [{name: 'actual.txt', mediaType: 'text/plain', base64: 'YQ=='}])]}, {id: 'two', annotations: [comment('a', 'Separate')]}]});
const value = receipt => {assert.equal(receipt.state, 'returned', JSON.stringify(receipt)); assert.equal(receipt.result.ok, true, JSON.stringify(receipt)); return receipt.result.value;};

test('multi-conversation/multi-comment HTTP submission keeps independent status/resources and native identities', async t => {
  const f = await fixture(t), client = await f.bind(), input = original('many'), receipt = await client.submitConversations(input), native = value(receipt);
  assert.equal(native.state, 'complete'); assert.equal(native.steps.filter(step => step.kind === 'annotation').length, 3);
  assert.equal(JSON.stringify(receipt).includes('base64'), false);
  assert.match(receipt.originalRequest.conversations[0].annotations[1].attachments[0].digest, /^sha256:/);
  const reviews = native.steps.filter(step => step.kind === 'conversation');
  assert.equal(reviews.length, 2);
  const read = await client.readConversation({address: reviews[0].address}); assert.equal(read.ok, true);
  assert.deepEqual(read.value.progress, {open: 2, addressed: 0, resolved: 0, closed: 0, unclassified: 0, unavailable: 0});
  const annotation = native.steps.find(step => step.id === 'one/b' && step.kind === 'annotation');
  const resources = await client.resources({address: annotation.address}); assert.equal(resources.ok, true); assert.equal(resources.value.items.length, 1);
  const bytes = await client.readResource({address: annotation.address, resource: resources.value.items[0].address}); assert.equal(bytes.ok, true); assert.equal(bytes.value.base64, 'YQ==');
  await client.setStatus({requestId: 'independent-status', address: annotation.address, status: 'addressed'});
  const changed = await client.readConversation({address: reviews[0].address}); assert.equal(changed.value.progress.open, 1); assert.equal(changed.value.progress.addressed, 1);
  assert.equal((await client.listConversations({})).items.length, 2);
  assert.equal((await client.list({scope: 'directory'})).items.length, 3); // Existing annotation history is still readable.
});

test('same immutable request observes original native receipt after a new grant; changed content cannot dispatch', async t => {
  const f = await fixture(t), client = await f.bind(), input = original('same');
  const first = value(await client.submitConversations(input));
  assert.deepEqual(value(await client.submitConversations(input)), first);
  const rebound = await f.bind(); assert.deepEqual(value(await rebound.submitConversations(input)), first);
  const changed = original('same'); changed.conversations[0].annotations[0].draft.content = 'Changed';
  const refused = await rebound.submitConversations(changed); assert.equal(refused.state, 'refused');
  assert.deepEqual(value(await rebound.lookupSubmission({requestId: 'same'})), first);
});

test('lost HTTP reply stays unknown and exact lookup observes it without replaying or retaining bytes', async t => {
  const f = await fixture(t); let lost = false;
  const connection = await f.connect(async (url, options) => {
    const response = await fetch(url, options), body = options?.body ? JSON.parse(options.body) : {};
    if (body.method === 'submitConversations') {lost = true; await response.arrayBuffer(); throw new Error('lost original reply');}
    return response;
  });
  const client = await connection.bind(), result = await client.submitConversations(original('lost'));
  assert.equal(lost, true); assert.equal(result.state, 'unknown'); assert.equal(JSON.stringify(result).includes('base64'), false);
  const before = await readdir(join(f.root, 'work/.icomments'), {recursive: true});
  const rebound = await f.bind(), recovered = value(await rebound.lookupSubmission({requestId: 'lost'})); assert.equal(recovered.state, 'complete');
  assert.deepEqual(await readdir(join(f.root, 'work/.icomments'), {recursive: true}), before);
  assert.equal(await rebound.lookupSubmission({requestId: 'missing'}), null);
});

test('native append/read and lookup preserve original selected directory and Document admission', async t => {
  const f = await fixture(t), client = await f.bind('work', {documentId: 'one', url: f.origin + '/one'});
  const first = value(await client.submitConversations(original('scoped'))), address = first.steps.find(step => step.kind === 'conversation').address;
  const other = await f.bind('other');
  const append = {requestId: 'foreign', conversations: [{id: 'foreign', address, annotations: [comment('x', 'Must not append')]}]};
  assert.equal((await other.submitConversations(append)).state, 'refused');
  await assert.rejects(() => other.readConversation({address}));
  const wrongDocument = await f.bind('work', {documentId: 'two', url: f.origin + '/two'});
  await assert.rejects(() => wrongDocument.lookupSubmission({requestId: 'scoped'}));
  await client.revoke({}); assert.equal((await client.submitConversations(original('revoked'))).state, 'refused');
});

test('Document withdrawal after one native comment keeps saved/unknown steps and never replays the original', async t => {
  let enforce = false, allow = true;
  const f = await fixture(t, root => ({admitDocument: async () => {
    if (!allow) return false;
    if (!enforce) return true;
    const files = await readdir(join(root, 'work'), {recursive: true});
    if (files.some(file => /(?:^|\/)annotation-[^/]+\.ya?ml$/.test(file))) {allow = false; return false;}
    return true;
  }}));
  const document = {documentId: 'withdraw-between-effects', url: f.origin + '/scene'};
  const client = await f.bind('work', document); enforce = true;
  const result = value(await client.submitConversations(original('partial-native')));
  assert.ok(['partial', 'unknown'].includes(result.state), JSON.stringify(result));
  assert.ok(result.steps.some(step => step.kind === 'annotation' && step.effect === 'saved'));
  assert.ok(result.steps.some(step => step.kind === 'conversation' && step.effect !== 'saved'));
  enforce = false; allow = true;
  const rebound = await f.bind('work', document), lookup = value(await rebound.lookupSubmission({requestId: 'partial-native'}));
  const files = await readdir(join(f.root, 'work'), {recursive: true});
  const observed = value(await rebound.submitConversations(original('partial-native')));
  assert.deepEqual(observed, lookup);
  assert.deepEqual(await readdir(join(f.root, 'work'), {recursive: true}), files);
});
