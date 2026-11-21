import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '@dancingai/feedback/history-model';
import { parseReviewQueryPage, parsePacketQueryPage } from '@dancingai/feedback/clients';

const projectId = C.asProjectId('discovery-boundary');
const createdAt = '2026-09-25T00:00:00.000Z', expiresAt = '2026-09-25T01:00:00.000Z';
const review = { reviewId: 'review-a', projectId, title: 'Review', status: 'draft', annotationIds: [], createdBy: { actorId: 'reader', kind: 'user' }, createdAt, version: 1 };
const packet = { packetId: 'packet-a', projectId, reviewId: review.reviewId, itemIds: [], sourceSnapshot: [], createdAt, expiresAt, schemaVersion: 'discovery-test/1', readPolicy: 'hybrid' };
const page = items => ({ snapshotId: 'snapshot', expiresAt, items, nextCursor: null });
test('discovery parsers reject malformed, mis-scoped, unordered, filtered and nonadvancing responses', () => {
  for (const kind of ['listReviewsQuery', 'listPacketsQuery']) {
    for (const query of [{ pageSize: 0 }, { pageSize: 1001 }, { pageSize: 1, page: null }, { pageSize: 1, extra: true }]) assert.equal(C.parseContract(kind, query).ok, false);
  }
  assert.equal(parseReviewQueryPage(page([review]), { pageSize: 1 }, projectId).ok, true);
  assert.equal(parsePacketQueryPage(page([packet]), { pageSize: 1, reviewId: review.reviewId }, projectId).ok, true);
  assert.equal(parsePacketQueryPage(page([packet]), { pageSize: 1, reviewId: 'other-review' }, projectId).ok, false);
  for (const [parse, item, field] of [[parseReviewQueryPage, review, 'reviewId'], [parsePacketQueryPage, packet, 'packetId']]) {
    for (const bad of [page([{ ...item, projectId: 'other-project' }]), page([item, item]), page([{ ...item, [field]: 'z' }, item]), { ...page([]), nextCursor: 'next' }, page([{ ...item, unknown: true }])]) assert.equal(parse(bad, { pageSize: 2 }, projectId).ok, false);
    assert.equal(parse(page([item, { ...item, [field]: 'z' }]), { pageSize: 1 }, projectId).ok, false);
    assert.equal(parse(page([item]), { pageSize: 1, page: { snapshotId: 'different', cursor: 'cursor' } }, projectId).ok, false);
    assert.equal(parse({ ...page([item]), nextCursor: 'same' }, { pageSize: 1, page: { snapshotId: 'snapshot', cursor: 'same' } }, projectId).ok, false);
  }
});
