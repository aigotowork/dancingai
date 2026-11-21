/** Real provider choreography: independent members, material-only comments, stable replies and restart recovery. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createFeedback} from '../dist/node.js';
import {createRouterClient} from '@orpc/server';
import {bindFeedbackContract} from '../dist/provider.js';
import {FeedbackAnnotationState, FeedbackConversation, FeedbackSubmission} from '../dist/model/model/index.js';
import {conversationDeliverySchema, conversationReadSchema, conversationListSchema, conversationSubmitSchema} from '../dist/contract/schemas/conversations.js';
import {composeFeedbackConversations} from '../dist/services/conversations.js';
import {fingerprint} from '../dist/services/importing/model.js';
import {compactAddressKey} from '../dist/services/address-key.js';

const value = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;};
const draft = (content = 'Independent opinion.', status = 'open') => ({content, metadata: {schema: 'feedback-annotation', status, target: {kind: 'file', ref: 'target.md'}}});
const step = (receipt, kind) => receipt.steps.find(row => row.kind === kind);
for (const kind of ['files', 'sqlite']) test(`${kind}: native conversations preserve independent records, bytes, order, requests and lifetime`, async t => {
  const root = await mkdtemp(join(tmpdir(), 'unified-feedback-'));
  const input = {cwd: root, workspaceRoot: root, configFile: false, storage: kind === 'files' ? {kind} : {kind, database: join(root, 'feedback.sqlite')},
    ...(kind === 'files' ? {query: {index: 'memory', refresh: {intervalMs: 0}}} : {})};
  let owner = await createFeedback(input);
  t.after(async () => {await owner.close(); await rm(root, {recursive: true, force: true});});
  await writeFile(join(root, 'target.md'), 'Original source');
  const request = {requestId: 'submit-once', directory: '.', metadata: {originalRequest: {preserve: true}, feedbackService: {space: 'one'}}, conversations: [{id: 'idea', title: 'Topic', metadata: {feedbackService: {space: 'one'}}, annotations: [
    {id: 'text', draft: draft()},
    {id: 'material', draft: draft(''), attachments: [{name: 'evidence.txt', mediaType: 'text/plain', bytes: [65, 66]}]},
  ]}]};
  const client = createRouterClient(bindFeedbackContract({feedback: owner}), {context: {}});
  const delivery = await client.conversations.submit(request), receipt = value(delivery);
  conversationDeliverySchema.parse(delivery);
  assert.equal(receipt.state, 'complete');
  assert.equal(receipt.steps.every(row => row.effect === 'saved'), true);
  const conversation = step(receipt, 'conversation').address, members = receipt.steps.filter(row => row.kind === 'annotation');
  assert.equal(members.length, 2);
  assert.match(conversation, /conv-[A-Za-z0-9]{8}(?:\.yaml)?$/);
  assert.match(members[0].address, /anno-[A-Za-z0-9]{8}(?:\.yaml)?$/);
  assert.match(step(receipt, 'resource').address, /[A-Za-z0-9]{22}(?:\.yaml)?$/);
  assert.match(receipt.signature, /^sha256:[a-f0-9]{64}$/);
  assert.match(receipt.address, /request-[a-f0-9]{64}(?:\.yaml)?$/);
  assert.notEqual(members[0].address, members[1].address);
  const material = value(await owner.readResource(step(receipt, 'resource').address));
  assert.deepEqual(Array.from(material.bytes), [65, 66]);
  let read = await owner.conversations.read({address: conversation});
  conversationReadSchema.parse(read);
  assert.deepEqual(value(read).members.items.map(row => row.read.record.address), members.map(row => row.address));
  assert.equal(value(read).progress.open, 2);
  value(await owner.service.setStatus(members[0].address, 'resolved'));
  assert.deepEqual(value(await owner.conversations.read({address: conversation})).progress, {open: 1, addressed: 0, resolved: 1, closed: 0, unclassified: 0, unavailable: 0});
  const replyRequest = {requestId: 'reply-once', directory: '.', to: members[1].address, content: 'Agent reply.'};
  const reply = value(await owner.conversations.reply(replyRequest));
  assert.equal(reply.state, 'complete');
  const responseAddress = step(reply, 'reply').address;
  assert.match(responseAddress,/resp-[A-Za-z0-9]{8}(?:\.yaml)?$/);
  const nested = value(await owner.conversations.reply({requestId: 'nested-once', directory: '.', to: responseAddress, content: 'Human supplement.'}));
  assert.equal(nested.state, 'complete');
  const unifiedDiscussion = value(await owner.conversations.read({address: conversation})).discussion.responses;
  assert.equal(unifiedDiscussion.items.length, 2);
  assert.equal(reply.steps.find(row => row.kind === 'sequence').effect, 'saved');
  assert.equal(value(await owner.discussionRoot(step(nested, 'reply').address)), members[1].address);
  const append = value(await owner.conversations.append({requestId: 'append-once', directory: '.', address: conversation, annotations: [{id: 'next', draft: draft('Third opinion.', 'custom-status')}]}));
  assert.equal(append.state, 'complete');
  read = value(await owner.conversations.read({address: conversation}));
  assert.equal(read.members.items.length, 3); assert.equal(read.progress.unclassified, 1);
  assert.equal((await owner.conversations.list({directory: '.', recursive: true})).items.find(row => row.address === conversation).title, 'Topic');
  const longBody = '这是反馈内容🙂'.repeat(40);
  const unnamed = value(await owner.conversations.create({requestId: 'unnamed-preview', directory: '.', annotations: [{id:'first',draft:draft(longBody)},{id:'second',draft:draft('Do not prefetch this member.')}]}));
  const unnamedAddress = step(unnamed,'conversation').address, unnamedMembers = unnamed.steps.filter(row => row.kind === 'annotation');
  const reads = [];
  const summaries = await owner.conversations.list({directory:'.',recursive:true},{admit: operation => {if(operation.kind === 'read') reads.push(operation.address)}});
  conversationListSchema.parse(summaries);
  const summary = summaries.items.find(row => row.address === unnamedAddress);
  assert.equal(summary.title, undefined);
  assert.deepEqual(summary.memberPreview,{address:unnamedMembers[0].address,text:[...longBody].slice(0,160).join(''),truncated:true});
  assert.equal(reads.includes(unnamedMembers[1].address),false);
  assert.equal(reads.includes(members[0].address),false,'named conversations do not prefetch members');
  const deniedSummaries = await owner.conversations.list({directory:'.',recursive:true},{accepts: record => record.metadata.schema === 'feedback-review'});
  assert.equal(deniedSummaries.items.find(row => row.address === unnamedAddress).memberPreview,undefined,'hidden member content cannot leak through summaries');
  const hidden = value(await owner.conversations.read({address: conversation}, {accepts: record => record.metadata.schema === 'feedback-review'}));
  assert.equal(hidden.members.items.every(row => row.read.state === 'unavailable'), true);
  assert.equal(hidden.progress.unavailable, 3);
  const collidingRequest={requestId:'occupied-short-name',directory:'.',conversations:[{id:'topic',annotations:[{id:'first',draft:draft('New content must not replace existing content.')}]}]};
  const occupied=owner.paths.place({directory:'.',name:'anno-'+(await compactAddressKey([collidingRequest.requestId,JSON.stringify(['topic','first'])])).slice(-8)});
  value(await owner.service.create(occupied,draft('Existing namespace entry.')));
  const collision=value(await owner.conversations.submit(collidingRequest));
  assert.equal(collision.steps.every(row=>row.effect==='none'),true,'occupied short name is refused without overwriting or saving the other record');
  const stillOriginal=await owner.service.queries.read(occupied);
  assert.equal(stillOriginal.items[0].record.content,'Existing namespace entry.');
  const conflict = await owner.conversations.submit({...request, metadata: {different: true}});
  assert.equal(conflict.ok, false); assert.equal(conflict.error.code, 'already_exists');
  const before = value(await owner.conversations.lookup({requestId: 'submit-once', directory: '.'}));
  assert.deepEqual(before.metadata.originalRequest, {preserve: true});
  await owner.close();
  await assert.rejects(owner.conversations.lookup({requestId: 'submit-once', directory: '.'}), /closed/);
  owner = await createFeedback(input);
  assert.deepEqual(value(await owner.conversations.submit(request)), before);
  assert.equal(step(value(await owner.conversations.reply(replyRequest)), 'reply').address, responseAddress);
  assert.equal(value(await owner.conversations.read({address: conversation})).members.items.length, 3);
});

test('domain objects validate construction, guard revisions, preserve custom vocabulary and own ordered membership', () => {
  const original = {address: 'original.yaml', ...draft()};
  const annotation = new FeedbackAnnotationState(original, 4);
  original.metadata.status = 'mutated';
  assert.equal(annotation.status, 'open');
  const logical = new FeedbackAnnotationState({address: 'inspection:old:42', ...draft(), metadata: {...draft().metadata, target: {kind: 'resource', ref: 'canvas:object:3'}, resources: ['blob:legacy']}});
  assert.equal(logical.address, 'inspection:old:42');
  assert.equal(value(logical.setStatus({status: 'resolved', expectedRevision: 0})).status, 'resolved');
  assert.equal(annotation.transition({action: 'confirm', expectedRevision: 4, processingBasis: true}).ok, false);
  assert.equal(annotation.setStatus({status: 'resolved', expectedRevision: 3}).ok, false);
  const addressed = value(annotation.transition({action: 'report', expectedRevision: 4}));
  assert.equal(addressed.status, 'addressed'); assert.equal(addressed.revision, 5);
  assert.equal(addressed.transition({action: 'confirm', expectedRevision: 5}).ok, false);
  assert.equal(value(addressed.transition({action: 'confirm', expectedRevision: 5, processingBasis: true})).status, 'resolved');
  assert.equal(value(annotation.setStatus({status: 'external-custom', expectedRevision: 4})).actions.length, 0);
  const conversation = new FeedbackConversation({address: 'review.yaml', content: '', metadata: {schema: 'feedback-review', members: ['original.yaml'], custom: 'retained'}});
  assert.equal(conversation.append(['original.yaml']).ok, false);
  const appended = value(conversation.append(['second.yaml'])).snapshot();
  assert.deepEqual(appended.metadata.members, ['original.yaml', 'second.yaml']); assert.equal(appended.metadata.custom, 'retained');
});

/** Fault injection at borrowed ports records the decisive after-save/lost-response boundary. */
for (const fault of ['lost-body', 'refused-second']) test(`native request journal retains ${fault} across fresh service and never redispatches`, async () => {
  const documents = new Map(), calls = [];
  const reader = {async read(address) {return documents.has(address) ? {ok: true, value: structuredClone(documents.get(address))} : {ok: false, error: {code: 'not_found', message: 'missing', address}};}};
  let annotations = 0;
  const writer = {
    async create(document) {
      calls.push(document.address);
      if (documents.has(document.address)) return {ok: false, effect: 'none', error: {code: 'already_exists', message: 'exists', address: document.address}};
      if (document.metadata.schema === 'feedback-annotation') {
        annotations++;
        if (fault === 'refused-second' && annotations === 2) return {ok: false, effect: 'none', error: {code: 'out_of_scope', message: 'revoked', address: document.address}};
      }
      documents.set(document.address, structuredClone(document));
      if (fault === 'lost-body' && document.metadata.schema === 'feedback-annotation') throw new Error('Saved Annotation response lost.');
      return {ok: true, value: {address: document.address}};
    },
    async update(address, patch) {const old = documents.get(address); documents.set(address, {...old, metadata: {...old.metadata, ...structuredClone(patch.metadata.set)}}); return {ok: true, value: {address}};},
    async remove() {throw new Error('No delete authorized.');},
  };
  const deps = {reader, writer, bytes: {}, paths: {place: ({directory, name}) => `${name}.yaml`}, references: {reference: (_owner, ref) => ref, authored: (_owner, ref) => ref}, placement: {}, queries: {}, listDirectory() {throw new Error('No query expected.');}};
  const request = {requestId: 'uncertain', directory: '.', conversations: [{id: 'topic', annotations: [{id: 'one', draft: draft()}, {id: 'two', draft: draft()}]}]};
  const first = value(await composeFeedbackConversations(deps).submit(request));
  assert.equal(first.state, fault === 'lost-body' ? 'unknown' : 'partial');
  assert.equal(first.steps[0].effect, fault === 'lost-body' ? 'unknown' : 'saved');
  const dispatched = calls.length;
  const fresh = composeFeedbackConversations(deps);
  assert.deepEqual(value(await fresh.lookup({requestId: 'uncertain', directory: '.'})), first);
  assert.deepEqual(value(await fresh.submit(request)), first);
  assert.equal(calls.length, dispatched);
});

for (const kind of ['files', 'sqlite']) test(`${kind}: per-effect admission preserves saved bytes when descriptor authority is revoked`, async t => {
  const root = await mkdtemp(join(tmpdir(), 'unified-admission-'));
  const input = {cwd: root, workspaceRoot: root, configFile: false, storage: kind === 'files' ? {kind} : {kind, database: join(root, 'feedback.sqlite')}};
  const owner = await createFeedback(input);
  t.after(async () => {await owner.close(); await rm(root, {recursive: true, force: true});});
  const seen = [];
  const request = {requestId: 'partial-resource', directory: '.', annotations: [{id: 'capture', draft: draft(''), attachments: [{name: 'context.txt', mediaType: 'text/plain', bytes: [70]}]}]};
  const denied = {admit: async operation => {
    seen.push([operation.kind, operation.address]);
    if (operation.kind === 'create' && operation.document?.metadata.name === 'context.txt') throw new Error('Resource grant revoked after bytes were saved.');
  }};
  const receipt = value(await owner.conversations.create(request, denied));
  assert.equal(receipt.state, 'partial');
  assert.equal(step(receipt, 'bytes').effect, 'saved');
  assert.equal(step(receipt, 'resource').effect, 'none');
  assert.equal(step(receipt, 'annotation').effect, 'none');
  assert.equal(step(receipt, 'conversation').effect, 'none');
  assert.equal(seen.some(([kind]) => kind === 'bytes'), true);
  assert.equal(seen.some(([kind]) => kind === 'update'), true);
  const again = value(await owner.conversations.create(request));
  assert.deepEqual(again, receipt);
});

test('file rebind during asynchronous conversation admission revokes the old write and preserves its claim', async t => {
  const root = await mkdtemp(join(tmpdir(), 'unified-rebind-'));
  const input = {cwd: root, workspaceRoot: root, configFile: false, storage: {kind: 'files'}};
  const owner = await createFeedback(input);
  t.after(async () => {await owner.close(); await rm(root, {recursive: true, force: true});});
  let announce, release;
  const entered = new Promise(resolve => {announce = resolve;});
  const gate = new Promise(resolve => {release = resolve;});
  const request = {requestId: 'rebound', directory: '.', annotations: [{id: 'one', draft: draft()}]};
  const pending = owner.conversations.create(request, {admit: async operation => {
    if (operation.kind === 'create' && operation.document?.metadata.schema === 'feedback-annotation') {announce(); await gate;}
  }});
  await entered;
  const next = await owner.bind({...input, placement: {directory: '.changed', format: 'yaml'}});
  release();
  const receipt = value(await pending);
  assert.equal(step(receipt, 'annotation').effect, 'none');
  assert.equal(receipt.state, 'unknown'); // The revoked facade cannot rewrite its original armed journal.
  const originalRead = await next.records.read(step(receipt, 'annotation').address);
  assert.equal(originalRead.items[0].state, 'unavailable');
  await assert.rejects(owner.conversations.create({...request, requestId: 'new'}), /changed/);
});


test('Submission object owns ordered dispatch knowledge and cannot redispatch terminal/interrupted effects', () => {
  const submission = FeedbackSubmission.claim({requestId: 'original', address: 'request.yaml', signature: 'sha256:original',
    steps: [{kind: 'annotation', id: 'one', address: 'one.yaml', effect: 'none'}, {kind: 'conversation', id: 'topic', address: 'review.yaml', effect: 'none'}]});
  assert.throws(() => submission.arm(1), /next undispatched/);
  submission.arm(0);
  assert.equal(submission.observation().state, 'unknown');
  assert.throws(() => submission.arm(0), /next undispatched/);
  submission.record(0, {effect: 'saved'});
  assert.equal(submission.observation().state, 'partial');
  submission.arm(1);
  submission.record(1, {effect: 'none', error: {code: 'out_of_scope', message: 'membership refused'}});
  assert.equal(submission.snapshot().state, 'partial');
  assert.throws(() => submission.arm(1), /next undispatched/);
  assert.throws(() => submission.complete(), /every planned effect/);
  const copied = submission.snapshot(); copied.steps[0].effect = 'none';
  assert.equal(submission.snapshot().steps[0].effect, 'saved');
});


test('pre-compact request journals return original long addresses and never dispatch a second write', async () => {
  const input=conversationSubmitSchema.parse({requestId:'original-long-format',directory:'.',conversations:[{id:'topic',annotations:[{id:'first',draft:draft('Historical content.')}]}]});
  const place=({name})=>name+'.yaml', address=place({name:'request-'+(await fingerprint(input.requestId)).slice(7)});
  const signature=await fingerprint({mode:'submit',input});
  const original={requestId:input.requestId,address,signature,state:'complete',steps:[{kind:'annotation',id:'topic/first',address:'annotation-'+ 'a'.repeat(64)+'.yaml',effect:'saved'},{kind:'conversation',id:'topic',address:'conversation-'+ 'b'.repeat(64)+'.yaml',effect:'saved'}]};
  const document={address,content:'',metadata:{schema:'feedback-resource',location:{uri:'urn:dancingai:feedback:submission:'+signature.slice(7)},submission_format:'feedback-submission/1',submission:original}};
  let writes=0;
  const service=composeFeedbackConversations({reader:{async read(selected){assert.equal(selected,address);return {ok:true,value:structuredClone(document)}}},writer:{async create(){writes++;throw Error('must not dispatch')}},bytes:{},references:{},placement:{},paths:{place},queries:{},listDirectory(){throw Error('must not list')}});
  assert.deepEqual(value(await service.lookup(input)),original);
  assert.deepEqual(value(await service.submit(input)),original);
  assert.equal((await service.submit({...input,conversations:[{...input.conversations[0],title:'Changed immutable request'}]})).error.code,'already_exists');
  assert.equal(writes,0);
});
