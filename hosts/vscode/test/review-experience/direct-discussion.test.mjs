import assert from 'node:assert/strict';
import test from 'node:test';
import {setImmediate as turn} from 'node:timers/promises';
import {ReviewSession} from '../../dist/file-feedback/experience/review-session.js';
import {mergeResponses} from '../../dist/file-feedback/reading-presentation.js';
const disposable = () => ({dispose() {}});
class EventEmitter {event = disposable; fire() {} dispose() {}}
const result = items => ({items, coverage: {complete: true, truncated: false}, presentation: {itemsOmitted: 0}, observations: []});
const reply = (address, sequence) => ({address, read: {state: 'valid', record: {address, metadata: {sequence}, body: {text: address}}}});

test('body and embedded replies render while the UI index call is pending, with independent failure and selection fences', async () => {
  const api = {EventEmitter, CancellationTokenSource: class {token = {}; cancel() {} dispose() {}},
    window: {onDidChangeActiveTextEditor: disposable, onDidChangeWindowState: disposable},
    workspace: {onDidSaveTextDocument: disposable, onDidChangeTextDocument: disposable, onDidChangeConfiguration: disposable, textDocuments: []}};
  const session = new ReviewSession(api, {subscriptions: []}, {}), all = Promise.withResolvers(), responses = Promise.withResolvers(), renders = [], calls = [];
  session.state = {generation: 1, readiness: 'ready', root: '/fixture', current: {state: 'idle', limit: 50}, all: {state: 'idle', limit: 50}};
  session.child = {available: true, close: async () => {}, call: async (operation, input) => {
    calls.push(operation);
    if (operation === 'all') return all.promise;
    if (operation === 'responses') return responses.promise;
    assert.equal(operation, 'read');
    return {address: input.address, record: result([{state: 'valid', record: {address: input.address, body: {text: 'Direct body'}}}]), embeddedResponses: result([reply('same.yaml#comments/a/replies/r1', 1)])};
  }};
  session.attach({discussion: async snapshot => renders.push(snapshot.discussion), changed() {}, draft: async () => {}});
  try {
    const loading = session.loadAll(); await turn();
    await session.openDiscussion('same.yaml#comments/a');
    assert.deepEqual(calls, ['all', 'read', 'responses']);
    assert.equal(renders[0].record.items[0].record.body.text, 'Direct body');
    assert.equal(renders[0].responses, undefined);
    responses.reject(new Error('Reverse query failed')); await turn();
    assert.equal(session.snapshot().discussion.responses.error.message, 'Reverse query failed');
    assert.equal(session.snapshot().discussion.embeddedResponses.items.length, 1);
    all.resolve(result([])); await loading;
  } finally {all.resolve(result([])); responses.resolve(result([])); await session.close();}
});

test('reply merging uses full addresses, sequence order and retains embedded replies when reverse reads fail', () => {
  const embedded = result([reply('one.yaml#comments/a/replies/r1', 1)]);
  const external = result([reply('two.yaml#comments/a/replies/r1', 2), reply('one.yaml#comments/a/replies/r1', 1)]);
  assert.deepEqual(mergeResponses(embedded, external).map(item => item.address), ['one.yaml#comments/a/replies/r1', 'two.yaml#comments/a/replies/r1']);
  assert.equal(mergeResponses(embedded, {error: {message: 'failure'}}).length, 1);
});

test('fresh carrier reply wins over the same address withheld by an older index without rewriting query coverage', () => {
  const address = 'one.yaml#comments/a/replies/r1';
  const embedded = result([reply(address, 1)]);
  embedded.items[0].read.record.body.text = 'Edited current reply';
  const external = {...result([{address, read: {state: 'unavailable', address, reason: 'stale_observation'}}]), coverage: {complete: false, truncated: false}};
  const before = structuredClone(external), merged = mergeResponses(embedded, external);
  assert.equal(merged[0].read.record.body.text, 'Edited current reply');
  assert.deepEqual(external, before); assert.equal(external.coverage.complete, false);
});

for (const pendingPhase of ['body', 'responses']) test(`manual refresh reads edited content while older background ${pendingPhase} remain pending`, async () => {
  const api = {EventEmitter, CancellationTokenSource: class {token = {}; cancel() {} dispose() {}},
    window: {onDidChangeActiveTextEditor: disposable, onDidChangeWindowState: disposable},
    workspace: {onDidSaveTextDocument: disposable, onDidChangeTextDocument: disposable, onDidChangeConfiguration: disposable, textDocuments: []}};
  const session = new ReviewSession(api, {subscriptions: []}, {}), address = 'comments.yaml#comments/a';
  const oldBody = Promise.withResolvers(), oldReplies = Promise.withResolvers();
  const body = text => ({address, record: result([{state: 'valid', record: {address, body: {text}}}]), embeddedResponses: result([])});
  let bodyCalls = 0, replyCalls = 0;
  session.active = true;
  session.state = {generation: 1, readiness: 'ready', root: '/fixture', selectedAddress: address,
    source: {uri: 'file:///fixture/source.md', absolutePath: '/fixture/source.md'},
    current: {state: 'idle', limit: 50}, all: {state: 'idle', limit: 50}};
  session.child = {available: true, close: async () => {}, call: async operation => {
    if (operation === 'context') return {result: result([])};
    if (operation === 'read') return ++bodyCalls === 1
      ? pendingPhase === 'body' ? oldBody.promise : body('Older body') : body('Edited after background dispatch');
    assert.equal(operation, 'responses');
    return ++replyCalls === 1 && pendingPhase === 'responses' ? oldReplies.promise : result([reply('reply-new', 2)]);
  }};
  session.attach({discussion: async () => {}, changed() {}, draft: async () => {}});
  try {
    await session.refresh(false); await turn();
    assert.equal(bodyCalls, 1);
    await session.refresh(); await turn();
    assert.equal(bodyCalls, 2);
    assert.equal(replyCalls, pendingPhase === 'body' ? 1 : 2);
    assert.equal(session.snapshot().discussion.record.items[0].record.body.text, 'Edited after background dispatch');
    assert.equal(session.snapshot().discussion.responses.items[0].address, 'reply-new');
    oldBody.resolve(body('Older body')); oldReplies.resolve(result([reply('reply-old', 1)]));
    await turn();
    assert.equal(session.snapshot().discussion.record.items[0].record.body.text, 'Edited after background dispatch');
    assert.equal(session.snapshot().discussion.responses.items[0].address, 'reply-new');
  } finally {
    oldBody.resolve(body('Older body')); oldReplies.resolve(result([])); await session.close();
  }
});
