import test from 'node:test';
import assert from 'node:assert/strict';
import expected from '../../../feedback/test/history-reading/fixtures/sqlite/expected.json' with {type: 'json'};
import {openFeedbackHistoryClient} from '../../dist/feedback-history/client.js';
const {project, review} = expected.f;
const source = {sourceId: 'copy', backend: 'sqlite', snapshotId: 'fixed', project};
const session = {protocol: 'feedback-history/1', instanceId: 'host', sources: [source]};
const respond = value => new Response(JSON.stringify(value), {headers: {'content-type': 'application/json'}});

test('typed historical client refuses a returned foreign record version and unoffered source before reads', async () => {
  let calls = 0;
  const client = await openFeedbackHistoryClient({origin: 'http://127.0.0.1:12345', fetch: async url => {calls++; return respond(String(url).includes('/sources?') ? session : {status: 'available', value: {address: {kind: 'review', id: 'foreign', version: 9}, value: review}});}});
  await assert.rejects(client.read(source, {kind: 'review', id: review.reviewId, version: review.version}), /another original record/);
  const before = calls; await assert.rejects(client.list({...source, snapshotId: 'later'}, {}), /not offered/); assert.equal(calls, before);
});

test('typed historical client distinguishes explicit gaps from invalid result payloads', async () => {
  let invalid = false;
  const client = await openFeedbackHistoryClient({origin: 'http://127.0.0.1:12345', fetch: async url => respond(String(url).includes('/sources?') ? session : invalid ? {status: 'available', value: {records: [{address: {}, value: {}}], total: 1, nextOffset: null}} : {status: 'unavailable', reason: 'missing', description: 'Original missing version'})});
  assert.equal((await client.read(source, {kind: 'annotation', id: 'missing', version: 1})).reason, 'missing');
  invalid = true; await assert.rejects(client.list(source, {}), /invalid/);
});
