import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';
import {createFeedbackServiceBinding} from '@dancingai/api/feedback/node';
import {openFeedbackClient} from '@dancingai/api/feedback';

for (const kind of ['files', 'sqlite']) test(`${kind}: new explicit page anchors survive submission/restart and keep exact page, space and status`, async t => {
  const root = await mkdtemp(join(tmpdir(), 'dancingai-page-anchors-'));
  let owner, host;
  t.after(async () => {await host?.close(); await owner?.close(); await rm(root, {recursive: true, force: true});});
  async function start() {
    owner = await createFeedback({storage: kind === 'files' ? {kind} : {kind, database: join(root, 'feedback.db')}, cwd: root, workspaceRoot: root, configFile: false});
    const feedbackService = createFeedbackServiceBinding({server: {id: 'page-server', name: 'Page'},
      actor: async request => request.headers.authorization === 'Bearer test' ? {id: 'reader', spaceIds: ['one']} : undefined,
      spaces: [{id: 'one', name: 'One', feedback: owner, directory: '.'}, {id: 'two', name: 'Two', feedback: owner, directory: '.'}]});
    host = await createLocalFeedbackApplication({roots: [], feedbackService});
    const origin = await host.start();
    return await openFeedbackClient({origin, headers: {authorization: 'Bearer test'}});
  }
  let client = await start();
  const pageUrl = 'https://shop.example/orders?id=42#details', anchor = {pageUrl, domId: 'refund:42'};
  const comments = [
    {body: 'Original without anchor', contextRefs: []},
    {body: 'Other page', contextRefs: [], pageAnchors: [{...anchor, pageUrl: pageUrl.replace('42', '43')}]},
    {body: 'Please fix refund', title: 'Refund control', contextRefs: [], pageAnchors: [anchor, {...anchor, domId: 'refund-help'}]},
    {body: 'Second opinion', contextRefs: [], pageAnchors: [anchor]},
  ];
  const input = {spaceId: 'one', requestId: 'page-original', conversations: [{comments}]};
  const saved = await client.submitFeedback(input);
  assert.equal(saved.state, 'returned', JSON.stringify(saved));
  assert.equal(saved.result.value.state, 'complete', JSON.stringify(saved));
  const queried = await owner.listDirectory({directory: '.', schema: 'feedback-annotation', limit: 200, pageAnchor: {pageUrl, serverId: 'page-server', spaceId: 'one'}});
  assert.ok('items' in queried, JSON.stringify(queried));
  let page = await client.listPageFeedback({spaceId: 'one', pageUrl});
  assert.equal(page.complete, true, JSON.stringify(page));
  assert.equal(page.items.length, 2, JSON.stringify(page));
  assert.equal(new Set(page.items.map(item => item.feedbackId)).size, 2);
  assert.ok(page.items.some(item => item.domIds.length === 2));
  const id = page.items.find(item => item.title === 'Refund control').feedbackId;
  assert.equal((await client.readFeedback({spaceId: 'one', feedbackId: id})).record.record.content, comments[2].body);
  assert.equal((await client.setStatus({spaceId: 'one', feedbackId: id, requestId: 'handled', status: 'addressed'})).state, 'saved');
  page = await client.listPageFeedback({spaceId: 'one', pageUrl});
  assert.equal(page.items.find(item => item.feedbackId === id).status, 'addressed');
  // Native selection must precede its independent return limit.
  const bounded = await owner.listDirectory({directory: '.', schema: 'feedback-annotation', limit: 1, pageAnchor: {pageUrl, serverId: 'page-server', spaceId: 'one'}});
  assert.equal(bounded.items.length, 1); assert.equal(bounded.coverage.complete, false);
  assert.ok(page.items.some(item => item.feedbackId === bounded.items[0].address));
  for (const other of [pageUrl.replace('/orders', '/other'), pageUrl.replace('42', '43') + '-missing', pageUrl.replace('#details', '#other'), pageUrl.replace('?id=42', ''), pageUrl.replace('https:', 'http:')]) {
    assert.deepEqual((await client.listPageFeedback({spaceId: 'one', pageUrl: other})).items, [], other);
  }
  await assert.rejects(client.listPageFeedback({spaceId: 'two', pageUrl}));
  await assert.rejects(client.listPageFeedback({spaceId: 'one', pageUrl: 'https://user:secret@shop.example/'}));
  await assert.rejects(client.submitFeedback({...input, requestId: 'duplicate', conversations: [{comments: [{...comments[2], pageAnchors: [anchor, anchor]}]}]}));
  // A legitimate native record from a different service must never be included.
  const source = (await client.readFeedback({spaceId: 'one', feedbackId: id})).record.record;
  const foreign = structuredClone(source);
  foreign.address = kind === 'files' ? 'foreign.yaml' : 'foreign';
  foreign.metadata.feedbackService.serverId = 'foreign-server';
  assert.equal((await owner.service.create(foreign.address, {metadata: foreign.metadata, content: foreign.content})).ok, true);
  assert.equal((await client.listPageFeedback({spaceId: 'one', pageUrl})).items.length, 2);
  await host.close(); await owner.close(); client = await start();
  const restored = await client.listPageFeedback({spaceId: 'one', pageUrl});
  assert.equal(restored.items.length, 2);
  assert.equal(restored.items.find(item => item.feedbackId === id).status, 'addressed');
  assert.equal((await client.lookupRequest({spaceId: 'one', requestId: 'page-original'})).state, 'found');
});
