/** @aiPurpose Verify the new native Feedback supply at its consumer boundary, including decisive failure branches and original-request continuation. */
import assert from 'node:assert/strict';
import {feedbackServiceContract, type FeedbackSubmitInput} from '@dancingai/api/feedback';
import {readCurrentHandling} from '@dancingai/feedback/model/decisions';
import {feedbackFixtures} from '../../../prototype/src/model';
import {recoverHandling, recoverMutation, recoverSubmission} from '../recovery/results';
import {createFeedbackFixture, createFeedbackPreviewSubmission} from './feedback-fixture';
import {createFeedbackMock, FEEDBACK_MOCK_SCENARIOS} from './feedback-mock';

const passed: string[] = [];
function items<T>(value: {items: T[]} | {error: unknown}): T[] {assert('items' in value, JSON.stringify(value)); return value.items;}
const fixture = createFeedbackFixture(), {spaceId, initialFeedbackId: feedbackId, initialConversationId: conversationId} = fixture;
const sample = {name: 'literal.txt', mediaType: 'text/plain', bytes: new TextEncoder().encode('exact original bytes')};
const sampleBase64 = btoa('exact original bytes');
let ref = {resourceId: 'unavailable'};
async function upload() {
  const input = {spaceId, requestId: 'upload-original', ...sample};
  const sent = await client.uploadAttachment(input);
  const lookup = await client.lookupAttachmentUpload({spaceId, requestId: input.requestId});
  assert.equal(lookup.state, 'found');
  if (lookup.state !== 'found' || lookup.result.state !== 'saved') throw Error('Original upload did not resolve');
  if (sent.state === 'saved') assert.deepEqual(sent, lookup.result);
  ref.resourceId = lookup.result.attachment.resourceId;
  assert.equal((await client.readMaterial({spaceId, resourceId: ref.resourceId})).bytesBase64, sampleBase64);
}

const reply = {spaceId, feedbackId, requestId: 'reply-1', body: 'Ordinary original reply', attachmentRefs: [ref]};
const batch = (requestId: string): FeedbackSubmitInput => ({spaceId, requestId, conversations: [
  {clientId: 'append', conversationId, comments: [{clientId: 'one', body: 'First independent opinion', contextRefs: [{markerId: 1, reference: fixture.contexts.catalogue.items[0]}], attachmentRefs: [ref]}, {clientId: 'two', body: 'Second opinion', contextRefs: [], attachmentRefs: []}]},
  {clientId: 'new', title: 'New separate conversation', comments: [{body: 'Third opinion', contextRefs: [], attachmentRefs: []}]},
]});
const mock = createFeedbackMock(), client = mock.client;

const initial = await client.listFeedback({spaceId});
assert.equal(initial.items.length, 8); assert.equal(initial.complete, true);
for (const [index, item] of initial.items.entries()) {
  assert.equal(item.address, `comments/${feedbackFixtures[index].id}.yaml`);
  const read = await client.readFeedback({spaceId, feedbackId: item.address});
  assert.equal(read.record.state, 'valid'); if (read.record.state !== 'valid') throw new Error('Missing baseline Annotation');
  assert.equal(read.record.record.content, feedbackFixtures[index].body); assert.equal(read.record.record.metadata.status, feedbackFixtures[index].status);
  assert.deepEqual(read.record.record.metadata.feedbackService, {target: {kind: 'url', ref: fixture.contexts.catalogue.items[index].summary.page.url}, contextRefs: [{markerId: 1, reference: fixture.contexts.catalogue.items[index]}]});
}
const conversation = await client.readConversation({spaceId, conversationId}); assert(conversation.ok);
assert.deepEqual(conversation.value.review.metadata.members, feedbackFixtures.slice(0, 3).map(item => `comments/${item.id}.yaml`));
assert.deepEqual(items(conversation.value.members).map(item => item.position), [0, 1, 2]);
const originalContext = fixture.contexts.catalogue.items[0];
const context = await client.readContext({spaceId, resourceAddress: originalContext.resourceAddress, lane: 'visual'});
assert.equal(context.state, 'available'); assert.equal(context.resourceAddress, originalContext.resourceAddress);
assert.equal((await client.listContexts({spaceId})).items.length, 8);
passed.push('same eight opinions, explicit ordered Review and exact original Context resource');

const originalResponse = fixture.attachments[0];
assert.equal((await client.readResources({spaceId, feedbackId})).items.length, 0);
assert.equal((await client.readResources({spaceId, feedbackId: originalResponse.feedbackId})).items[0].resourceId, originalResponse.resourceId);
assert.equal((await client.readAttachment({spaceId, feedbackId: originalResponse.feedbackId, resourceId: originalResponse.resourceId})).bytesBase64, originalResponse.bytesBase64);
await assert.rejects(client.readAttachment({spaceId, feedbackId, resourceId: originalResponse.resourceId}));
passed.push('Response material ownership and exact byte continuation');

await upload();
const beforeReply = await client.observeDecision({spaceId, feedback: feedbackId}); assert(beforeReply.ok);
const savedReply = await client.reply(reply); assert.equal(savedReply.state, 'saved');
if (savedReply.state !== 'saved' || !savedReply.responseId) throw new Error('Reply was not saved');
const replyRead = await client.readFeedback({spaceId, feedbackId: savedReply.responseId}); assert.equal(replyRead.record.state, 'valid');
if (replyRead.record.state !== 'valid') throw new Error('Missing Response');
assert.equal(replyRead.record.record.content, reply.body); assert.equal(readCurrentHandling(replyRead.record.record).kind, 'ordinary');
assert.equal(replyRead.record.record.metadata.sequence, 3); assert.equal(replyRead.record.record.metadata.thread, feedbackId);
const replyComparison = await client.compareDecision({spaceId, basis: beforeReply.value}); assert(replyComparison.ok); assert.equal(replyComparison.value.unchanged, false);
const replyResource = replyRead.attachments.items[0].resourceId; assert(replyResource);
assert.equal((await client.readAttachment({spaceId, feedbackId: savedReply.responseId, resourceId: replyResource})).bytesBase64, sampleBase64);
const statusRequest = {spaceId, feedbackId, requestId: 'status-only', status: 'custom-product-status'};
assert.equal((await client.setStatus(statusRequest)).state, 'saved');
const statusRead = await client.readFeedback({spaceId, feedbackId}); assert.equal(statusRead.record.state, 'valid');
if (statusRead.record.state === 'valid') assert.equal(statusRead.record.record.metadata.status, 'custom-product-status');
assert.equal(items(statusRead.discussion.responses).length, 3);
passed.push('literal ordinary reply and independent arbitrary status; no invented handling');

mock.reset();
const observed = await client.observeDecision({spaceId, feedback: feedbackId, materials: [originalResponse.resourceId]}); assert(observed.ok, JSON.stringify(observed));
assert.equal(observed.value.materials.length, 1); assert.equal(observed.value.materials[0].content.state, 'verified');
const reportInput = {spaceId, requestId: 'report-1', basis: observed.value, author: 'Declared processor', explanation: 'Implemented the requested correction.'};
const report = await client.reportHandling(reportInput); assert.equal(report.state, 'returned');
if (report.state !== 'returned' || !report.result.ok) throw new Error('Native report rejected');
assert.deepEqual(report.result.steps.map(step => step.effect), ['saved', 'saved']);
const processing = report.result.value.record.address;
const processingRead = await client.readHandling({spaceId, address: processing}); assert(processingRead.ok); assert.equal(processingRead.value.kind, 'handling');
const humanBasis = await client.observeDecision({spaceId, feedback: feedbackId, processing}); assert(humanBasis.ok);
assert.equal(humanBasis.value.processing?.address, processing);
const decisionInput = {spaceId, requestId: 'confirm-1', basis: humanBasis.value, author: 'Independent reviewer', explanation: 'I checked the original requirement and selected material.', choice: 'confirm' as const};
const decision = await client.decideHandling(decisionInput); assert.equal(decision.state, 'returned');
if (decision.state !== 'returned' || !decision.result.ok) throw new Error('Native confirm rejected');
assert.equal(decision.result.value.record.metadata.handling.kind, 'verification');
assert.equal((await client.observeDecision({spaceId, feedback: feedbackId, processing: decision.result.value.record.address})).ok, false);
const stale = await client.reportHandling({...reportInput, requestId: 'stale-report'}); assert.equal(stale.state, 'returned');
if (stale.state === 'returned') {assert.equal(stale.result.ok, false); if (!stale.result.ok) assert.equal(stale.result.effect, 'none');}
const comparison = await client.compareDecision({spaceId, basis: humanBasis.value}); assert(comparison.ok); assert.equal(comparison.value.unchanged, false);
const reopenBasis = await client.observeDecision({spaceId, feedback: feedbackId, processing}); assert(reopenBasis.ok);
const reopen = await client.decideHandling({...decisionInput, requestId: 'reopen-1', basis: reopenBasis.value, choice: 'reopen'});
assert.equal(reopen.state, 'returned'); if (reopen.state !== 'returned' || !reopen.result.ok) throw new Error('Native reopen rejected');
passed.push('canonical native report, independent confirm/reopen, original processing guard and stale-basis refusal');

mock.reset();
await upload();
const submitted = await client.submitFeedback(batch('batch-1')); assert.equal(submitted.state, 'returned');
if (submitted.state !== 'returned' || !submitted.result.ok) throw new Error('Batch did not return');
assert.equal(submitted.result.value.state, 'complete');
assert.deepEqual(submitted.result.value.steps.map(step => step.kind), ['annotation', 'annotation', 'conversation', 'annotation', 'conversation']);
const appended = await client.readConversation({spaceId, conversationId}); assert(appended.ok); assert.equal(items(appended.value.members).length, 5);
assert.equal((await client.listFeedback({spaceId})).items.length, 11);
const firstNew = submitted.result.value.steps.find(step => step.kind === 'annotation'); assert(firstNew);
const materialRead = await client.readFeedback({spaceId, feedbackId: firstNew.address}); assert(materialRead.attachments.items[0].resourceId);
assert.equal((await client.readAttachment({spaceId, feedbackId: firstNew.address, resourceId: materialRead.attachments.items[0].resourceId})).bytesBase64, sampleBase64);
assert.deepEqual(await client.submitFeedback(batch('batch-1')), submitted);
assert.equal((await client.listFeedback({spaceId})).items.length, 11);
assert.equal((await client.submitFeedback({...batch('batch-1'), conversations: [{comments: [{body: 'Changed original intent', contextRefs: [], attachmentRefs: []}]}]})).state, 'refused');
assert.equal((await client.reply({...reply, requestId: 'batch-1'})).state, 'refused');
const duplicate = batch('duplicate-destination'); duplicate.conversations[1].conversationId = conversationId;
assert.equal((await client.submitFeedback(duplicate)).state, 'refused');
const changedContext = structuredClone(batch('changed-context')); changedContext.conversations[0].comments[0].contextRefs[0].reference.summary.label = 'Changed original summary';
assert.equal((await client.submitFeedback(changedContext)).state, 'refused');
assert.equal((await client.reply({...reply, requestId: 'context-refused', contextRefs: changedContext.conversations[0].comments[0].contextRefs})).state, 'refused');
assert.equal((await client.listFeedback({spaceId})).items.length, 11);
const limit = await client.listFeedback({spaceId, filter: {status: 'open', limit: 1}}); assert.equal(limit.items.length, 1); assert.equal(limit.complete, false);
passed.push('multi-comment create/append, uploaded references, original ID dedupe/conflict and native duplicate-target refusal');

mock.reset('readonly');
assert.equal(client.discovery.spaces[0].capabilities.handling, false);
assert.equal((await client.reply(reply)).state, 'refused'); assert.equal((await client.setStatus(statusRequest)).state, 'refused'); assert.equal((await client.submitFeedback(batch('readonly'))).state, 'refused');
const readOnlyBasis = await client.observeDecision({spaceId, feedback: feedbackId}); assert(readOnlyBasis.ok);
assert.equal((await client.compareDecision({spaceId, basis: readOnlyBasis.value})).ok, true);
assert.equal((await client.reportHandling({...reportInput, basis: readOnlyBasis.value})).state, 'refused');
assert.equal((await client.decideHandling({...decisionInput, basis: readOnlyBasis.value})).state, 'refused');
mock.reset('refused'); assert.equal((await client.reply(reply)).state, 'refused');
passed.push('readonly refuses writes while basis reads remain available; explicit refusal scenario');

mock.reset('unknown');
await upload();
const unknownReply = await client.reply(reply); assert.equal(unknownReply.state, 'unknown');
const receipt = await client.lookupRequest({spaceId, requestId: reply.requestId}); assert.equal(receipt.state, 'found');
if (receipt.state !== 'found') throw new Error('Unknown original receipt missing');
assert.equal(recoverMutation({kind: 'reply', request: reply}, receipt.result, fixture.serverId)?.state, 'saved');
assert.equal(items((await client.readFeedback({spaceId, feedbackId})).discussion.responses).length, 3);
const unknownBatch = await client.submitFeedback(batch('unknown-batch')); assert.equal(unknownBatch.state, 'unknown');
const batchReceipt = await client.lookupRequest({spaceId, requestId: 'unknown-batch'}); assert.equal(batchReceipt.state, 'found');
if (batchReceipt.state === 'found') assert.equal(recoverSubmission(batch('unknown-batch'), batchReceipt.result, fixture.serverId)?.state, 'returned');
const unknownBasis = await client.observeDecision({spaceId, feedback: feedbackId}); assert(unknownBasis.ok);
const unknownReportInput = {...reportInput, requestId: 'unknown-report', basis: unknownBasis.value};
assert.equal((await client.reportHandling(unknownReportInput)).state, 'unknown');
const handlingReceipt = await client.lookupRequest({spaceId, requestId: 'unknown-report'}); assert.equal(handlingReceipt.state, 'found');
if (handlingReceipt.state === 'found') assert.equal(recoverHandling(unknownReportInput, handlingReceipt.result, fixture.serverId)?.state, 'returned');
assert.deepEqual(await client.lookupRequest({spaceId, requestId: 'not-observed'}), {state: 'not-found'});
passed.push('unknown reply/batch/handling reconcile by original lookup through actual recovery helpers');

mock.reset('partial');
await upload();
const partialBatch = await client.submitFeedback(batch('partial-batch')); assert.equal(partialBatch.state, 'returned');
if (partialBatch.state !== 'returned' || !partialBatch.result.ok) throw new Error('Missing partial receipt');
assert.equal(partialBatch.result.value.state, 'partial'); assert.equal(partialBatch.result.value.steps[0].kind, 'annotation');
assert.deepEqual(partialBatch.result.value.steps.map(step => step.effect), ['saved', 'none', 'none', 'none', 'none']);
assert.equal((await client.listFeedback({spaceId})).items.length, 9);
assert.equal((await client.readResources({spaceId, feedbackId})).items.length, 0);
assert.deepEqual(await client.submitFeedback(batch('partial-batch')), partialBatch);
const partialBasis = await client.observeDecision({spaceId, feedback: feedbackId}); assert(partialBasis.ok);
const partialInput = {...reportInput, requestId: 'partial-report', basis: partialBasis.value};
const partialReport = await client.reportHandling(partialInput); assert.equal(partialReport.state, 'returned');
if (partialReport.state !== 'returned' || partialReport.result.ok) throw new Error('Expected native partial report');
assert.equal(partialReport.result.effect, 'partial'); assert.deepEqual(partialReport.result.steps.map(step => step.effect), ['saved', 'none']);
const partialRead = await client.readFeedback({spaceId, feedbackId}); assert.equal(partialRead.record.state, 'valid');
if (partialRead.record.state === 'valid') assert.equal(partialRead.record.record.metadata.status, 'open');
assert.equal(items(partialRead.discussion.responses).length, 3);
assert.deepEqual(await client.reportHandling(partialInput), partialReport);
assert.equal(items((await client.readFeedback({spaceId, feedbackId})).discussion.responses).length, 3);
passed.push('partial preserves saved comment/statement, unchanged status and all undispatched steps without replay');

mock.reset('missing');
const gap = await client.readConversation({spaceId, conversationId}); assert(gap.ok); assert.equal(items(gap.value.members)[1].read.state, 'unavailable'); assert.equal(gap.value.progress.unavailable, 1);
assert.equal((await client.readResources({spaceId, feedbackId: originalResponse.feedbackId})).complete, false);
await assert.rejects(client.readAttachment({spaceId, feedbackId: originalResponse.feedbackId, resourceId: originalResponse.resourceId}));
const unavailable = await client.observeDecision({spaceId, feedback: feedbackId, materials: [originalResponse.resourceId]}); assert(unavailable.ok); assert.equal(unavailable.value.materials[0].content.state, 'unavailable');
await assert.rejects(client.listFeedback({spaceId: 'another-space'}));
await assert.rejects(client.createFeedback({spaceId, requestId: 'unsupported', body: 'Legacy method', contextRefs: [], attachmentRefs: []}), /not supplied/);
await assert.rejects(client.observeCurrent({spaceId}), /observation grant/);
passed.push('missing member slot and unavailable exact material remain explicit; unsupported/scope refused');

const second = createFeedbackMock(); assert.notEqual(second.namespace, mock.namespace);
const oldSignal = mock.signal, oldGeneration = mock.generation;
const pending = client.reply({...reply, requestId: 'stale-reset'}); mock.reset();
await assert.rejects(pending); assert.equal(oldSignal.aborted, true); assert.equal(mock.generation, oldGeneration + 1); assert.equal(mock.calls.length, 0);
assert.equal(items((await client.readFeedback({spaceId, feedbackId})).discussion.responses).length, 2);
const seedCopy = mock.fixture; seedCopy.records.length = 0; assert(mock.fixture.records.length > 0);
const callCopy = mock.calls; (callCopy[0].input as {feedbackId: string}).feedbackId = 'changed'; assert.notDeepEqual(mock.calls, callCopy);
const abort = new AbortController(); abort.abort(); await assert.rejects(client.listFeedback({spaceId}, {signal: abort.signal}));
mock.dispose(); await assert.rejects(client.listFeedback({spaceId}));
assert.throws(() => mock.reset(), /cannot reset/);
assert.equal((await second.client.listFeedback({spaceId})).items.length, 8); second.dispose();
passed.push('factory/lifetime isolation, reset cancels queued writes and defensive observation copies');

const projected = createFeedbackPreviewSubmission({spaceId: 'isolated-real-space', requestId: 'real-seed', contextRefs: [], attachmentRefs: [ref]});
assert.equal(projected.conversations.length, 6); assert.deepEqual(projected.conversations.map(item => item.comments.length), [3, 1, 1, 1, 1, 1]);
assert.deepEqual(projected.conversations.flatMap(item => item.comments.map(comment => comment.body)), feedbackFixtures.map(item => item.body));
assert(projected.conversations.every(item => item.comments.every(comment => comment.contextRefs.length === 0)));
assert.equal(feedbackServiceContract.submitFeedback['~orpc'].inputSchema!.safeParse(projected).success, true);
assert.deepEqual(FEEDBACK_MOCK_SCENARIOS, ['default', 'readonly', 'missing', 'unknown', 'partial', 'refused']);
passed.push('real-provider seed projects eight original opinions and only caller-supplied native materials');
console.log(JSON.stringify({baselineId: fixture.baselineId, checks: passed.length, passed}, null, 2));
