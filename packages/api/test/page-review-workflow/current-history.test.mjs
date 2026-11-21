import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openFeedbackHistory} from '@dancingai/feedback/history-reading/node';
import {openPageReviewHistory} from '../../dist/page-review-workflow/current/prepare.js';
import {copyPageReviewFixture} from './closed-history-fixture.mjs';
import {fixtureInventory} from '../../../feedback/test/history-reading/closed-fixture.mjs';

test('frozen original page-review journal and provider copies permit bounded receipt reading without old workflow', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'page-review-history-copy-')); let history, reader;
  t.after(async () => {await reader?.close(); await history?.close(); await rm(directory, {recursive: true, force: true});});
  const expected = await copyPageReviewFixture(directory, 'unknown'), target = expected.target, journal = join(directory, 'journal'), store = join(directory, 'store');
  const before = await fixtureInventory(directory);
  const opened = await openFeedbackHistory({sourceId: 'original-provider', backend: target.backend, dataDirectory: store, projectId: target.projectId}); assert.equal(opened.status, 'available'); history = opened.value;
  const original = await openPageReviewHistory({directory: journal, target, limits: {maxEntries: 1024, maxBytes: 67108864, maxDatabaseBytes: 134217728}, receipts: history});
  assert.equal(original.status, 'available', JSON.stringify(original)); reader = original.value;
  assert.deepEqual(reader.list().value, [expected.reference]);
  const observed = await reader.observe(expected.reference); assert.equal(observed.status, 'available', JSON.stringify(observed));
  assert.equal(observed.value.record.delivery.status, 'unknown'); assert.equal(observed.value.provider.state, 'recorded');
  assert.equal(observed.value.record.digest, expected.digest); assert.deepEqual(observed.value.record.intent.target, target);
  assert.equal(observed.value.record.intent.request.graph.evidence[0].content.text, expected.archive.content);
  assert.equal(reader.inspect('missing-original').status, 'unavailable');
  const other = await openPageReviewHistory({directory: journal, target: {...target, dataDir: store}, limits: {maxEntries: 1024, maxBytes: 67108864, maxDatabaseBytes: 134217728}, receipts: history});
  assert.equal(other.status, 'unavailable');
  assert.deepEqual(await fixtureInventory(directory), before);
});
