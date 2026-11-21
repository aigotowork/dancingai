/** Exact legacy identities survive the normal focused source/version selection. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {focusedHistoryHref, focusedHistoryLocator} from './history-routes.ts';
test('old Packet and resource locators preserve their independent original fields', () => {
  const packet=focusedHistoryLocator('/projects/p%2F1/packets/fixed%2F1','?review=review%2F1&item=slot%2F2&source=original&snapshot=pinned&version=1');
  assert.equal(packet.projectId,'p/1');assert.equal(packet.id,'fixed/1');assert.equal(packet.itemId,'slot/2');assert.equal(packet.reviewId,'review/1');assert.equal(packet.snapshotId,'pinned');
  for(const value of [packet,focusedHistoryLocator('/projects/p/resources','?annotation=a&resource=r&revision=original-revision&workflow=resolved&version=2')]){const url=new URL(focusedHistoryHref(value),'http://localhost');assert.deepEqual(focusedHistoryLocator(url.pathname,url.search),value);}
});
test('source absence and exact missing versions are retained without selecting replacements', () => {
  const value=focusedHistoryLocator('/projects/p/review','?annotation=a&review=r&version=999');assert.equal(value.sourceId,undefined);assert.equal(value.version,999);assert.equal(value.id,'a');assert.equal(value.reviewId,'r');
  for(const query of ['?source=a&source=b','?kind=other','?version=1','?id=a&version=0']) assert.throws(()=>focusedHistoryLocator('/history',query));
});
