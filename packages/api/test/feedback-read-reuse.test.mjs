/** Real temporary providers: reuse observations without weakening identity, ancestry or lifetime. No listener. */
import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {tmpdir} from 'node:os';
import {createFeedback} from '@dancingai/feedback/node';
import {openSqliteFeedbackStore} from '@dancingai/feedback/storage/sqlite';
import {createFeedbackServiceProvider} from '../src/feedback-service/provider.ts';
import {recordAdmission} from '../src/feedback-service/admission.ts';

const marker = {serverId: 'server', spaceId: 'one'};
const annotation = (extra = {}) => ({schema: 'feedback-annotation', status: 'custom-status', target: {kind: 'directory', ref: '.'}, feedbackService: marker, ...extra});
const valid = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;};
const deferred = () => {let resolve; const promise = new Promise(done => {resolve = done;}); return {promise, resolve};};

async function fixture(t, kind, extra = {}) {
  const root = await mkdtemp(join(tmpdir(), 'feedback-read-reuse-')), database = join(root, 'feedback.sqlite');
  const owner = await createFeedback({cwd: root, workspaceRoot: root, configFile: false,
    storage: kind === 'files' ? {kind} : {kind, database}, ...(kind === 'files' ? {query: {index: 'memory'}} : {})});
  const calls = {read: [], discussion: [], responses: [], resources: [], ancestry: []};
  const queries = Object.fromEntries(Object.entries(owner.service.queries).map(([name, operation]) => [name, async (...args) => {
    calls[name]?.push(args[0]); return operation(...args);
  }]));
  const feedback = {...owner, service: {...owner.service, queries}, async resources(address) {
    calls.resources.push(address); return owner.resources(address);
  }, async discussionRoot(...args) {calls.ancestry.push(args[0]); return owner.discussionRoot(...args);}};
  const space = {id: 'one', name: 'One', feedback, directory: '.', ...extra};
  const provider = createFeedbackServiceProvider({server: {id: 'server', name: 'Server'}, endpoint: 'https://test.example/', attachmentUpload: true, spaces: [space]});
  t.after(async () => {await provider.dispose(); await owner.close(); await rm(root, {recursive: true, force: true});});
  return {owner, feedback, space, provider, calls, root,
    reset() {for (const rows of Object.values(calls)) rows.length = 0;},
    call: (method, input = {}, signal) => provider.call(method, {spaceId: 'one', ...input}, async () => ({id: 'alice'}), signal),
    address: name => owner.paths.place({directory: '.', name}),
    async create(name, metadata, content = name) {const address = owner.paths.place({directory: '.', name}); valid(await owner.service.create(address, {metadata, content})); return address;},
    async raw(address, metadata, content = 'invalid private body') {
      if (kind === 'files') {await mkdir(dirname(join(root, address)), {recursive: true}); await writeFile(join(root, address), JSON.stringify({...metadata, content})); await owner.invalidate({kind: 'paths', paths: [address]});}
      else {const store = await openSqliteFeedbackStore({database}); try {valid(await store.create({address, metadata, content}));} finally {await store.close();}}
    },
  };
}

for (const kind of ['files', 'sqlite']) {
  test(`${kind}: default list, conversations and detail avoid duplicate API record reads`, async t => {
    const f = await fixture(t, kind);
    const root = await f.create('first', annotation(), 'Original body');
    const second = await f.create('second', annotation(), 'Member preview');
    const review = await f.create('named', {schema: 'feedback-review', members: [f.owner.paths.reference(f.address('named'), root)], title: 'Named', feedbackService: marker}, '');
    const unnamed = await f.create('unnamed', {schema: 'feedback-review', members: [f.owner.paths.reference(f.address('unnamed'), second)], feedbackService: marker}, '');
    f.reset();
    const listed = await f.call('list');
    assert.deepEqual(new Set(listed.items.map(row => row.address)), new Set([root, second]));
    assert.equal(listed.complete, true); assert.equal(f.calls.read.length, 0);
    const counts = {list: f.calls.read.length};
    f.reset();
    const conversations = await f.call('conversations');
    assert.equal(conversations.items.find(row => row.address === review).title, 'Named');
    assert.equal(conversations.items.find(row => row.address === unnamed).memberPreview.text, 'Member preview');
    assert.equal(conversations.coverage.complete, true); assert.equal(f.calls.read.length, 0);
    counts.conversations = f.calls.read.length;
    f.reset();
    const detail = await f.call('feedback', {feedbackId: root});
    assert.equal(detail.record.record.content, 'Original body'); assert.equal(detail.record.record.metadata.status, 'custom-status');
    assert.equal(detail.discussion.responses.items.length, 0);
    assert.deepEqual(f.calls.read, [root]); assert.equal(f.calls.discussion.length, 0); assert.deepEqual(f.calls.responses, [root]);
    counts.detail = f.calls.read.length;
    f.reset();
    assert.equal((await f.call('resources', {feedbackId: root})).complete, true);
    assert.deepEqual(f.calls.read, [root]); assert.equal(f.calls.discussion.length, 0); assert.equal(f.calls.responses.length, 0);
    counts.resources = f.calls.read.length;
    t.diagnostic(JSON.stringify({kind, apiQueryReads: counts}));
  });

  test(`${kind}: subject and ordered members do not wait for replies; separate discussion retains admission`, async t => {
    const f = await fixture(t, kind);
    const root = await f.create('root', annotation(), 'Selected body');
    const foreign = await f.create('foreign-root', annotation({feedbackService: {...marker, spaceId: 'other'}}));
    const review = await f.create('review', {schema: 'feedback-review', members: [f.owner.paths.reference(f.address('review'), root)], feedbackService: marker}, '');
    const entered = deferred(), release = deferred(), responses = f.feedback.service.queries.responses;
    f.feedback.service.queries.responses = async (...args) => {entered.resolve(); await release.promise; return responses(...args);};
    const pending = f.call('feedback-discussion', {feedbackId: root});
    try {
      await entered.promise;
      const subject = await f.call('feedback-subject', {feedbackId: root});
      assert.equal(subject.record.record.content, 'Selected body');
      assert.equal('discussion' in subject, false);
      assert.deepEqual(f.calls.resources, [root]);
      const members = valid(await f.call('conversation-members', {conversationId: review}));
      assert.equal(members.members.items[0].read.record.address, root);
      assert.equal('discussion' in members, false);
      for (const method of ['feedback-subject','feedback-discussion']) {
        await assert.rejects(f.call(method, {feedbackId: foreign}), {status: 404});
      }
      assert.deepEqual(f.calls.responses, []);
    } finally {release.resolve();}
    const discussion = await pending;
    assert.equal(discussion.feedbackId, root);
    assert.equal(discussion.responses.items.length, 0);
    assert.deepEqual(f.calls.responses, [root]);
    assert.deepEqual(f.calls.resources, [root]);
  });

  test(`${kind}: observed admission preserves invalid, foreign, legacy and exact-address boundaries`, async t => {
    const f = await fixture(t, kind), admit = recordAdmission(f.space, 'server');
    const root = await f.create('a', annotation());
    const foreign = await f.create('foreign', annotation({feedbackService: {...marker, spaceId: 'other'}}));
    const wrongServer = await f.create('foreign-server', annotation({feedbackService: {...marker, serverId: 'other'}}));
    const {feedbackService: _marker, ...unmarked} = annotation();
    const legacy = await f.create('legacy', unmarked);
    const invalid = f.address('invalid');
    await f.raw(invalid, annotation({status: 42}));
    const observed = (await f.owner.service.queries.read(root)).items[0].record;
    f.reset();
    assert.equal(await admit(root, observed), true); assert.equal(f.calls.read.length, 0);
    assert.equal(await admit(`${root}#annotations/other`, observed), false);
    assert.equal(await admit(root, {...observed, metadata: {...observed.metadata, status: 42}}), false);
    assert.equal(f.calls.read.length, 0, 'Mismatched or invalid observations do not fall back to another body');
    assert.equal(await admit(foreign), false); assert.equal(await admit(wrongServer), false); assert.equal(await admit(legacy), false); assert.equal(await admit(invalid), false);
    const list = await f.call('list'); assert.deepEqual(list.items.map(row => row.address), [root]);
    for (const feedbackId of [foreign, wrongServer, legacy, invalid]) await assert.rejects(f.call('feedback', {feedbackId}), error => error.status === 404);
    const existing = recordAdmission({...f.space, existingRecords: {access: 'read-write'}}, 'server');
    assert.equal(await existing(legacy), true); assert.equal(await existing(foreign), false); assert.equal(await existing(invalid), false);
    const limited = await f.call('list', {filter: {limit: 1}}); assert.equal(limited.complete, false, 'Filtering never upgrades limited source coverage');
    const conversation = await f.create('foreign-review', {schema: 'feedback-review', members: [], feedbackService: {...marker, spaceId: 'other'}}, 'private review');
    assert.equal((await f.call('conversations')).items.some(row => row.address === conversation), false);
  });

  test(`${kind}: Response observation retains real parent ancestry and coverage`, async t => {
    const f = await fixture(t, kind);
    const root = await f.create('root', annotation());
    const foreign = await f.create('foreign', annotation({feedbackService: {...marker, spaceId: 'other'}}));
    const reply = valid(await f.owner.createReply({to: root, content: 'First reply', feedbackService: marker})).address;
    const nested = valid(await f.owner.createReply({to: reply, content: 'Nested reply', feedbackService: marker})).address;
    f.reset();
    const detail = await f.call('feedback', {feedbackId: root});
    assert.deepEqual(new Set(detail.discussion.responses.items.map(row => row.address)), new Set([reply, nested]));
    assert.equal(detail.discussion.responses.coverage.complete, true);
    assert.deepEqual(f.calls.ancestry, [reply, nested]);
    // Initial response observations no longer trigger a read; ancestry still independently reads them.
    assert.equal(f.calls.read.filter(address => address === nested).length, 1);
    const replyDetail = await f.call('feedback', {feedbackId: nested}); assert.equal(replyDetail.record.record.content, 'Nested reply');
    const bad = f.address('bad-thread');
    await f.raw(bad, {schema: 'feedback-response', reply_to: f.owner.paths.reference(bad, root), thread: f.owner.paths.reference(bad, foreign), feedbackService: marker}, 'inconsistent thread');
    assert.equal(await recordAdmission(f.space, 'server')(bad), false);
    const bridge = f.address('foreign-bridge');
    await f.raw(bridge, {schema: 'feedback-response', reply_to: f.owner.paths.reference(bridge, root), thread: f.owner.paths.reference(bridge, root), feedbackService: {...marker, spaceId: 'other'}}, 'foreign bridge');
    const child = f.address('bridge-child');
    await f.raw(child, {schema: 'feedback-response', reply_to: f.owner.paths.reference(child, bridge), thread: f.owner.paths.reference(child, root), feedbackService: marker}, 'matching child of foreign parent');
    for (const feedbackId of [bad, bridge, child]) await assert.rejects(f.call('feedback', {feedbackId}), error => error.status === 404);
    const filtered = await f.call('feedback', {feedbackId: root});
    assert.equal(filtered.discussion.responses.items.some(row => [bridge, child, bad].includes(row.address)), false);
    assert.equal(filtered.discussion.responses.coverage.complete, false);
  });

  test(`${kind}: portable submit, append, reply and original attachment ownership still use native admission`, async t => {
    const f = await fixture(t, kind);
    const pageAnchors = [{pageUrl: 'https://example.test/exact?mode=one#part', domId: 'save'}];
    const input = {requestId: 'portable-submit', conversations: [{comments: [{body: 'Portable comment', contextRefs: [], pageAnchors}]}]};
    const submitted = await f.call('submit', input);
    assert.equal(submitted.state, 'returned'); const receipt = valid(submitted.result);
    assert.equal(receipt.state, 'complete');
    const conversationId = receipt.steps.find(row => row.kind === 'conversation').address;
    const feedbackId = receipt.steps.find(row => row.kind === 'annotation').address;
    const detail = await f.call('feedback', {feedbackId}); assert.deepEqual(detail.record.record.metadata.feedbackService.pageAnchors, pageAnchors);
    const append = await f.call('submit', {requestId: 'portable-append', conversations: [{conversationId, comments: [{body: 'Appended', contextRefs: []}]}]});
    assert.equal(valid(append.result).state, 'complete');
    const bytes = new TextEncoder().encode('original bytes');
    const identity = {spaceId: 'one', requestId: 'portable-upload'};
    const uploaded = await f.provider.attachment(identity, {bytes, intent: {...identity, purpose: 'attachment', name: 'proof.txt',
      mediaType: 'text/plain', byteLength: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex')}}, async () => ({id: 'alice'}));
    assert.equal(uploaded.state, 'saved');
    const reply = await f.call('reply', {requestId: 'portable-reply', feedbackId, body: 'Reply', contextRefs: [], attachmentRefs: [{resourceId: uploaded.attachment.resourceId}]});
    assert.equal(reply.state, 'saved');
    const response = await f.call('feedback', {feedbackId: reply.responseId});
    const resourceId = response.attachments.items[0].resourceId;
    const attachment = await f.call('attachments', {feedbackId: reply.responseId, resourceId});
    assert.equal(Buffer.from(attachment.bytesBase64, 'base64').toString(), 'original bytes');
    await assert.rejects(f.call('attachments', {feedbackId, resourceId}));
    assert.deepEqual((await f.call('request', {requestId: input.requestId})).result, submitted);
    assert.deepEqual((await f.call('request', {requestId: 'portable-reply'})).result, reply);
    const foreign = await f.create('foreign-append', {schema: 'feedback-review', members: [], feedbackService: {...marker, spaceId: 'other'}}, '');
    assert.equal((await f.call('submit', {requestId: 'foreign-append', conversations: [{conversationId: foreign, comments: [{body: 'Must refuse', contextRefs: []}]}]})).state, 'refused');
  });

  for (const close of [false, true]) test(`${kind}: ${close ? 'stopAdmission' : 'cancel'} drains an in-flight read and schedules no discussion/resources`, async t => {
    const f = await fixture(t, kind), root = await f.create('root', annotation());
    const entered = deferred(), release = deferred(), original = f.feedback.service.queries.read;
    f.feedback.service.queries.read = async (...args) => {const result = await original(...args); entered.resolve(); await release.promise; return result;};
    const abort = new AbortController();
    const task = f.call('feedback', {feedbackId: root}, abort.signal);
    const rejected = assert.rejects(task);
    await entered.promise;
    if (close) f.provider.stopAdmission(); else abort.abort(new Error('caller cancelled'));
    let drained = false; const draining = f.provider.whenDrained().then(() => {drained = true;});
    await Promise.resolve(); assert.equal(drained, false);
    release.resolve(); await rejected; await draining;
    assert.equal(drained, true); assert.equal(f.calls.discussion.length, 0); assert.equal(f.calls.responses.length, 0); assert.equal(f.calls.resources.length, 0);
  });

  test(`${kind}: cancellation during directory admission stops later candidates`, async t => {
    const f = await fixture(t, kind);
    await f.create('a', annotation()); await f.create('b', annotation());
    const original = f.feedback.listDirectory, abort = new AbortController(); let observed = 0;
    f.feedback.listDirectory = input => original({...input, admit: async document => {if (++observed === 1) abort.abort(new Error('cancel at first candidate')); return input.admit(document);}});
    await assert.rejects(f.call('list', {}, abort.signal));
    assert.equal(observed, 1); assert.equal(f.calls.read.length, 0);
  });
}

test('nested file addresses remain exact when a carrier contains several annotations', async t => {
  const f = await fixture(t, 'files', {existingRecords: {access: 'read-write'}});
  const carrier = f.address('collection');
  await mkdir(dirname(join(f.root, carrier)), {recursive: true});
  await writeFile(join(f.root, carrier), JSON.stringify({schema: 'feedback-collection', comments: {
    local: {...annotation(), content: 'local slot'}, foreign: {...annotation({feedbackService: {...marker, spaceId: 'other'}}), content: 'foreign slot'},
  }}));
  const local = `${carrier}#comments/local`, foreign = `${carrier}#comments/foreign`;
  const observed = (await f.owner.service.queries.read(local)).items[0].record;
  assert.equal(await recordAdmission(f.space, 'server')(foreign, observed), false);
  assert.equal((await f.call('feedback', {feedbackId: local})).record.record.content, 'local slot');
  await assert.rejects(f.call('feedback', {feedbackId: foreign}), error => error.status === 404);
});

test('files: staged discussion uses exact ancestry and preserves the full reader result', async t => {
  const f = await fixture(t, 'files');
  const root = await f.create('profile-root', annotation());
  const reply = valid(await f.owner.createReply({to: root, content: 'First reply', feedbackService: marker})).address;
  const nested = valid(await f.owner.createReply({to: reply, content: 'Nested reply', feedbackService: marker})).address;
  valid(await f.owner.createReply({to: reply, content: 'Foreign author scope', feedbackService: {...marker, spaceId:'other'}}));
  const strict = (await f.call('feedback',{feedbackId:root})).discussion.responses;
  const trace = [];
  const native = f.feedback.observeDiscussionAncestors;
  f.feedback.observeDiscussionAncestors = async (...args) => {trace.push(args[0]); return native(...args);};
  f.reset();
  const actual = (await f.call('feedback-discussion',{feedbackId:root})).responses;
  assert.deepEqual(actual.items, strict.items);
  assert.deepEqual(actual.items.map(item=>item.address),[reply,nested]);
  assert.deepEqual(actual.diagnostics,strict.diagnostics);
  assert.deepEqual(actual.coverage,strict.coverage);
  assert.equal(actual.coverage.complete,false);
  assert.equal(trace.length,1);
  assert.equal(trace[0].subject.address,root);
  assert.match(trace[0].subject.fingerprint,/^sha256:/);
  assert.deepEqual(f.calls.ancestry,[]);
  assert.deepEqual(f.calls.read,[root]);
});

test('files: changed fast ancestry never returns hydrated replies or retries the old read', async t => {
  const f = await fixture(t,'files');
  const root = await f.create('changing-root',annotation());
  const reply = 'changing-response.yaml';
  const metadata = {schema:'feedback-response',reply_to:root,thread:root,feedbackService:marker};
  await f.raw(reply,metadata,'Original reply');
  const native = f.feedback.observeDiscussionAncestors;
  f.feedback.observeDiscussionAncestors = async (input,options) => {
    assert.equal(input.responses[0].address,reply);
    await writeFile(join(f.root,reply),JSON.stringify({...metadata,feedbackService:{...marker,spaceId:'other'},content:'Changed reply'}));
    return native(input,options);
  };
  f.reset();
  const result = await f.call('feedback-discussion',{feedbackId:root});
  assert.deepEqual(result.responses.items,[]);
  assert.equal(result.responses.coverage.complete,false);
  assert.deepEqual(f.calls.ancestry,[]);
  assert.deepEqual(f.calls.responses,[root]);
});

test('files: an admitted discussion cannot return after authority is withdrawn during observation', async t => {
  const f = await fixture(t,'files');
  const root = await f.create('withdrawn-root',annotation());
  valid(await f.owner.createReply({to:root,content:'A reply',feedbackService:marker}));
  let available = true;
  const native = f.feedback.observeDiscussionAncestors;
  f.feedback.observeDiscussionAncestors = async (...args) => {
    const observed = await native(...args);
    available = false;
    return observed;
  };
  await assert.rejects(f.provider.call('feedback-discussion',{spaceId:'one',feedbackId:root},
    async()=>available?{id:'alice'}:undefined), {status:401,message:'original-authority-withdrawn'});
});
