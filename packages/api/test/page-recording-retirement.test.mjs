/** @aiPurpose Verify removed recording admission while the existing listener and Inspection still work. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createApiHost} from '../dist/host.js';
import {createLocalFeedbackApplication} from '../dist/local-feedback/node.js';

test('Page recording is absent from public exports and registration, and stale configuration fails before acquisition', async () => {
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(manifest.exports['./journey/recording'], undefined);
  let acquired = false;
  const pageRecording = () => {acquired = true; throw Error('must not acquire');};
  assert.throws(() => createApiHost({pageRecording}), /retired/);
  await assert.rejects(() => createLocalFeedbackApplication({roots: [], pageRecording}), /retired/);
  assert.equal(acquired, false);
});

test('retired endpoint grants no CORS or handler while Inspection keeps its original lifecycle', async t => {
  const events = [];
  const host = createApiHost({inspection: {
    httpRoutes: [{path: '/inspection-alive', match: 'exact'}], websocketPaths: [],
    async open() {events.push('open');}, async close() {events.push('close');},
    handleRequest(request, response) {if (request.url !== '/inspection-alive') return false; response.end('alive'); return true;},
    handleUpgrade() {return false;}, listSessions() {return [];},
  }});
  t.after(async () => {await host.close(); await host.whenClosed();});
  const origin = await host.start();
  const path = '/page-tools/v1/journey/recording';
  const absent = await fetch(origin + path, {method: 'POST', headers: {origin}});
  assert.equal(absent.status, 404);
  const preflight = await fetch(origin + path, {method: 'OPTIONS', headers: {origin: 'http://127.0.0.1:5430', 'access-control-request-method': 'POST'}});
  assert.equal(preflight.status, 403);
  assert.equal(preflight.headers.get('access-control-allow-origin'), null);
  assert.equal(await (await fetch(origin + '/inspection-alive')).text(), 'alive');
  assert.equal((await host.close()).providersClosed, true);
  assert.deepEqual(events, ['open', 'close']);
});
