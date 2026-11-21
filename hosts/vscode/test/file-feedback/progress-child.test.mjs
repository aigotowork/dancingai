/** Execute the actual child entry with fake public providers and controlled process events, without a child process or filesystem scan. */
import assert from 'node:assert/strict';
import test, {mock} from 'node:test';
import {setImmediate as turn} from 'node:timers/promises';
let scene, serial = 0;
const refusal = {error: {code: 'controlled', message: 'Finite read'}};
mock.module('@dancingai/feedback/node', {namedExports: {createFeedback: async () => {
  scene.opened++;
  const owner = {readingScope: {include: ['.']}, paths: {relative: path => path.replace('/fixture/', '')},
    records: {read: async () => {scene.direct++; return refusal;}}, discussionRoot: async address => ({ok: true, value: address}),
    service: {queries: {summaries: async (selection) => {assert.equal(selection.kind, 'annotations'); scene.selections.push(selection); scene.reads++; scene.started.resolve(); await scene.gate.promise; return refusal;}}},
    createAnnotation: async () => {scene.writes++; scene.started.resolve(); await scene.gate.promise; return {ok: true, value: {address: 'comment.yaml'}};},
    bind: async () => {scene.binds++; return owner;}, invalidate: async () => {},
    terminateReads: () => {scene.terminated++; scene.gate.resolve(); return Promise.resolve();},
    close: () => {scene.closed++; return Promise.resolve();},
  };
  return owner;
}}});
mock.module('@dancingai/feedback/storage/files', {namedExports: {
  readFileFeedbackConfiguration: async () => ({root: '/fixture', state: 'valid'}),
  previewFileFeedbackConfiguration: async () => ({}), updateFileFeedbackConfiguration: async () => {throw new Error('not used');},
}});
async function load(t) {
  const old = {send: process.send, connected: process.connected, selection: process.argv[2], exitCode: process.exitCode};
  const listeners = new Map(['message', 'disconnect'].map(event => [event, process.listeners(event)]));
  scene = {started: Promise.withResolvers(), gate: Promise.withResolvers(), reads: 0, selections: [], direct: 0, opened: 0, binds: 0, writes: 0, terminated: 0, closed: 0, sent: []};
  process.connected = true; process.argv[2] = process.cwd();
  process.send = (value, done) => {scene.sent.push(value); done?.(); return true;};
  t.after(async () => {
    scene.gate.resolve(); await turn(); await turn();
    for (const [event, previous] of listeners) for (const listener of process.listeners(event)) if (!previous.includes(listener)) process.removeListener(event, listener);
    process.send = old.send; process.connected = old.connected; process.argv[2] = old.selection; process.exitCode = old.exitCode;
  });
  await import('../../dist/file-feedback/child.js?case=' + ++serial);
  return scene;
}
function disconnect() {process.connected = false; process.emit('disconnect');}

test('disconnect terminates all admitted parallel reads', async t => {
  const s = await load(t);
  process.emit('message', {id: 1, operation: 'all', input: {limit: 50}}); await s.started.promise;
  process.emit('message', {id: 2, operation: 'all', input: {limit: 50}});
  await turn(); disconnect(); await turn(); await turn(); assert.equal(s.terminated, 1);
  assert.equal(s.reads, 2); assert.equal(s.writes, 0); assert.equal(s.sent.filter(value => value.id > 0).length, 0);
});

test('disconnect during an active mutation preserves drain and performs no replay', async t => {
  const s = await load(t);
  process.emit('message', {id: 1, operation: 'create', input: {directory: '.', draft: {metadata:{schema:'feedback-annotation'},content:'body'}}}); await s.started.promise;
  disconnect(); assert.equal(s.terminated, 0); assert.equal(s.closed, 0);
  s.gate.resolve(); await turn(); await turn(); assert.equal(s.closed, 1); assert.equal(s.writes, 1);
  assert.equal(s.sent.filter(value => value.id > 0).length, 0);
});

test('actual child dispatches direct reads while an index call is waiting and rebinds only changed configuration', async t => {
  const s = await load(t);
  process.emit('message', {id: 1, operation: 'all', input: {limit: 50}}); await s.started.promise;
  process.emit('message', {id: 2, operation: 'read', input: {address: 'comment.yaml'}});
  await turn(); await turn();
  assert.equal(s.direct, 1); assert.equal(s.opened, 1); assert.equal(s.binds, 0);
  assert.ok(s.sent.some(value => value.id === 2 && value.ok));
  assert.ok(!s.sent.some(value => value.id === 1));
  process.emit('message', {id: 3, operation: 'read', input: {address: 'comment.yaml'}, preferences: {scan: {include: ['comment.yaml']}}});
  await turn(); assert.equal(s.binds, 1); assert.equal(s.direct, 2);
  disconnect(); await turn(); await turn(); assert.equal(s.closed, 1);
});

test('Editor all/project/context are summary requests while selection uses the direct detail route', async t => {
  const s = await load(t); s.gate.resolve();
  for (const [id,operation,input] of [[1,'all',{limit:50}],[2,'project'],[3,'context',{file:'/fixture/source.md'}],[4,'read',{address:'comment.yaml'}]]) {
    process.emit('message',{id,operation,input}); await turn();
  }
  assert.deepEqual(s.selections,[{kind:'annotations',match:'all'},{kind:'annotations',match:'project'},{kind:'annotations',match:'context',file:'source.md'}]);
  assert.equal(s.direct,1); assert.equal(s.reads,3); assert.equal(s.binds,0);
  disconnect(); await turn(); await turn();
});
