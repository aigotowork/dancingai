/** @aiPurpose Verify explicit domain keys and unchanged snapshot/cursor continuation invariants. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appendCatalogue } from './catalogue.js';

test('catalogue continuation uses explicit identities and preserves snapshot/cursor validation', () => {
  const keyOf = item => item.reviewId;
  const first = { snapshotId: 'snapshot-a', expiresAt: 'expiry', items: [{ reviewId: 'one' }], nextCursor: 'opaque-1' };
  const next = { ...first, items: [{ reviewId: 'two' }], nextCursor: null };
  assert.equal(appendCatalogue(first, next, 'opaque-1', keyOf).ok, true);
  assert.equal(appendCatalogue(first, { ...next, snapshotId: 'snapshot-b' }, 'opaque-1', keyOf).ok, false);
  assert.equal(appendCatalogue(first, { ...next, expiresAt: 'different' }, 'opaque-1', keyOf).ok, false);
  assert.equal(appendCatalogue(first, next, 'wrong-cursor', keyOf).ok, false);
  assert.equal(appendCatalogue(first, { ...next, nextCursor: 'opaque-1' }, 'opaque-1', keyOf).ok, false);
  assert.equal(appendCatalogue(first, { ...first, items: [{ reviewId: 'one' }], nextCursor: null }, 'opaque-1', keyOf).ok, false);
  const packets = { ...first, items: [{ packetId: 'packet-one', reviewId: 'same-review' }] };
  assert.equal(appendCatalogue(packets, { ...packets, items: [{ packetId: 'packet-two', reviewId: 'same-review' }], nextCursor: null }, 'opaque-1', item => item.packetId).ok, true);
  assert.equal(appendCatalogue(packets, { ...packets, nextCursor: null }, 'opaque-1', item => item.packetId).ok, false);
});

test('different annotations sharing reviewId append; duplicate annotationId across or inside a page fails', () => {
  const keyOf = item => item.annotationId;
  const first = { snapshotId: 'same-snapshot', expiresAt: 'expiry', items: [{ annotationId: 'one', reviewId: 'same-review' }], nextCursor: 'opaque-1' };
  const next = { ...first, items: [{ annotationId: 'two', reviewId: 'same-review' }], nextCursor: null };
  assert.deepEqual(appendCatalogue(first, next, 'opaque-1', keyOf).value.items.map(keyOf), ['one', 'two']);
  assert.equal(appendCatalogue(first, { ...next, items: first.items }, 'opaque-1', keyOf).ok, false);
  assert.equal(appendCatalogue(first, { ...next, items: [...next.items, ...next.items] }, 'opaque-1', keyOf).ok, false);
});

