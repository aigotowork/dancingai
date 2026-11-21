/** Transport-only tests; fake clocks and receivers do not establish real Context progress. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {FileProgressSender, validProgress} from '../../dist/file-feedback/progress.js';

const progress = (sequence = 1) => ({phase: 'view', view: 'current-annotations', progress: {contextId: 'context', epoch: 'epoch', attempt: 1, sequence,
  kind: 'maintenance', stage: 'acquisition', position: 'checkpoint', elapsedMs: sequence, counters: {reads: sequence}, omittedCounters: 0, suppressed: 0}});
const envelope = value => ({kind: 'progress', id: 1, seq: 1, progress: value, suppressed: 0, dropped: 0});

test('progress uses bounded canonical diagnostics and cannot carry receipt/body payloads', () => {
  assert.equal(validProgress(envelope(progress())), true);
  for (const patch of [{generation: 2}, {receipt: {}}, {counters: {reads: NaN}}, {counters: {bad: -1}}, {sequence: 0}, {contextId: 'x'.repeat(129)}, {kind: 'query'}]) {
    const value = progress(); Object.assign(value.progress, patch); assert.equal(validProgress(envelope(value)), false);
  }
  const value = progress(); value.progress.counters = Object.fromEntries(Array.from({length: 32}, (_,i) => ['x'.repeat(62)+String(i).padStart(2,'0'),Number.MAX_SAFE_INTEGER]));
  value.progress.contextId = 'c'.repeat(128); value.progress.epoch = 'e'.repeat(128);
  assert.equal(validProgress(envelope(value)), false, '3072 core bytes remain independent of the counter count');
});

test('one in-flight frame coalesces latest work, reports suppression, and stops on settlement', t => {
  const frames = [], done = [], sender = new FileProgressSender(1, (frame, finish) => {frames.push(frame); done.push(finish);});
  t.after(() => sender.stop());
  sender.update(progress(1)); sender.update(progress(2)); sender.update(progress(3));
  assert.equal(frames.length, 1); done[0]();
  assert.equal(frames.length, 2); assert.equal(frames[1].progress.progress.sequence, 3); assert.equal(frames[1].suppressed, 1);
  sender.update(progress(4)); assert.deepEqual(sender.stop(), {sent: 2, suppressed: 1, dropped: 1}); done[1](); sender.update(progress(5)); assert.equal(frames.length, 2);
});

test('rolling-window and total limits remain fixed while excess updates retain only latest', t => {
  let now = 0; t.mock.method(performance, 'now', () => now); t.mock.timers.enable({apis: ['setTimeout']});
  const frames = [], sender = new FileProgressSender(1, (frame, done) => {frames.push(frame); done();}); t.after(() => sender.stop());
  for (let i = 1; i <= 8; i++) sender.update(progress(i));
  assert.equal(frames.length, 4); now = 999; t.mock.timers.tick(999); assert.equal(frames.length, 4);
  now = 1000; t.mock.timers.tick(1); assert.equal(frames.length, 5); assert.equal(frames.at(-1).progress.progress.sequence, 8);
  assert.equal(frames.at(-1).suppressed, 3);
  for (let i = 9; i < 1000; i++) {now += 1001; t.mock.timers.tick(1001); sender.update(progress(i));}
  assert.equal(frames.length, 512); assert.equal(frames.at(-1).seq, 512);
  sender.stop(); now += 1001; t.mock.timers.tick(1001); assert.equal(frames.length, 512);
});

test('transport failure and invalid diagnostics do not throw or accumulate a send queue', t => {
  const frames = [], sender = new FileProgressSender(1, (frame, done) => {frames.push(frame); done(new Error('closed pipe'));}); t.after(() => sender.stop());
  sender.update(progress()); sender.update(progress(2)); assert.equal(frames[1].dropped, 1);
  sender.update({...progress(3), view: 'x'.repeat(200)}); sender.update(progress(4)); assert.equal(frames.at(-1).dropped, 3);
  const failing = new FileProgressSender(2, () => {throw new Error('send failed');});
  assert.doesNotThrow(() => failing.update(progress())); failing.stop();
});

test('suppressed frames do not traverse or serialize their counters', () => {
  let done, visits = 0;
  const sender = new FileProgressSender(1, (_frame, finish) => {done = finish;});
  sender.update(progress());
  const excess = progress(2); excess.progress.counters = new Proxy({}, {ownKeys() {visits++; throw new Error('Unnecessary traversal');}});
  sender.update(excess); sender.update(progress(3)); assert.equal(visits, 0);
  done(); assert.equal(visits, 0); sender.stop();
});
