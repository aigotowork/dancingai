/** Exercise the production host's bounded stderr forwarding with controlled native stream chunks. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {FileFeedbackSession} from '../../dist/file-feedback/session.js';

class Child extends EventEmitter {
  connected = true; pid = 123; stderr = new PassThrough();
  send(value, done) {done?.(); if (value.operation === 'close') queueMicrotask(() => this.emit('message', {id: value.id, ok: true, value: null}));}
  disconnect() {this.connected = false; this.emit('disconnect');}
}
async function setup(t, logger) {
  const child = new Child(), events = [];
  const session = new FileFeedbackSession(child, () => ({}), (event, detail) => {events.push({event, ...detail}); return logger?.(event, detail);});
  child.emit('message', {id: 0, ok: true, value: {root: '/fixture', configuration: {state: 'valid', workspace: {}}}});
  await session.connection;
  t.after(async () => {child.stderr.end(); child.emit('exit', 0, null); await session.close();});
  return {child, events, session};
}
const forwarded = events => events.filter(event => event.event === 'child.stderr').map(event => event.text);

test('one coalesced native chunk forwards every finite frame and retains only a bounded error tail', async t => {
  const {child, events, session} = await setup(t);
  const frames = Array.from({length: 20}, (_, sequence) => `[iComment] query.work.profile ${JSON.stringify({sequence, data: 'x'.repeat(3072)})}\n`);
  const text = frames.join(''); assert.ok(Buffer.byteLength(text) > 60 * 1024);
  child.stderr.write(Buffer.from(text));
  const parts = forwarded(events);
  assert.equal(parts.join(''), text, 'forwarded stream must not inherit retained-tail clipping');
  assert.ok(parts.every(part => part.length <= 16_384));
  assert.deepEqual(parts.join('').trimEnd().split('\n'), frames.map(frame => frame.trimEnd()));
  assert.equal(session.stderr, text.slice(-16_384));
});

test('split UTF-8 input and host chunk edges preserve complete code points', async t => {
  const {child, events, session} = await setup(t);
  const text = 'a'.repeat(16_383) + '😀来源' + 'b'.repeat(16_383) + '🚀结束\n', data = Buffer.from(text);
  for (let offset = 0; offset < data.length; offset += 7) child.stderr.write(data.subarray(offset, offset + 7));
  child.stderr.end();
  assert.equal(forwarded(events).join(''), text);
  assert.ok(forwarded(events).every(part => part.length <= 16_384 && part.isWellFormed()));
  assert.ok(session.stderr.length <= 16_384 && session.stderr.isWellFormed());
  assert.ok(text.endsWith(session.stderr));
});

test('a surrogate pair at a coalesced forwarding or retained-tail edge is not split', async t => {
  const {child, events, session} = await setup(t);
  const text = 'a'.repeat(16_383) + '😀' + 'b'.repeat(16_383);
  child.stderr.write(Buffer.from(text));
  assert.equal(forwarded(events).join(''), text);
  assert.ok(forwarded(events).every(part => part.length <= 16_384 && part.isWellFormed()));
  assert.ok(session.stderr.length <= 16_384 && session.stderr.isWellFormed());
  assert.ok(text.endsWith(session.stderr));
});

test('ordinary stderr stays diagnostic-only when logging throws or rejects', async t => {
  const {child, events, session} = await setup(t, (event, detail) => {
    if (event !== 'child.stderr') return;
    if (detail.text.includes('throw')) throw new Error('observer failed');
    return Promise.reject(new Error('observer rejected'));
  });
  const response = session.call('relative', {path: '/fixture/file.md'});
  child.stderr.write(Buffer.from('ordinary throw\nordinary reject\n'));
  child.emit('message', {id: 1, ok: true, value: 'file.md'});
  assert.equal(await response, 'file.md'); assert.equal(session.available, true);
  assert.equal(forwarded(events).join(''), 'ordinary throw\nordinary reject\n');
  child.stderr.write(Buffer.from('ordinary reject\n'));
});
