import assert from 'node:assert/strict';
import test from 'node:test';
import {createFeedbackWriteLane} from '../dist/services/write-lane.js';

test('whole asynchronous use cases remain ordered, failed attempts are not replayed, and close drains admission', async () => {
  const lane = createFeedbackWriteLane(), observed = [];
  let release;
  const blocked = new Promise(resolve => {release = resolve;});
  const first = lane.write(async () => {
    observed.push('reserve');
    await blocked;
    observed.push('body-unknown');
    throw new Error('Body result was lost.');
  });
  const failed = assert.rejects(first, /Body result was lost/);
  const second = lane.write(async () => {observed.push('next-intent'); return 'saved';});
  let closed = false;
  const closing = lane.close().then(() => {closed = true;});
  await assert.rejects(lane.write(async () => observed.push('late-intent')), /closed/);
  assert.deepEqual(observed, ['reserve']);
  assert.equal(closed, false);
  release();
  await failed;
  assert.equal(await second, 'saved');
  await closing;
  assert.deepEqual(observed, ['reserve', 'body-unknown', 'next-intent']);
  await lane.close();
});
