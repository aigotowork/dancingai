/** @aiPurpose Exercise removed public routes and wire contracts alongside the retained host. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createApiHost} from '../dist/host.js';
import {validateLocalFeedbackRequest, validateLocalFeedbackSession} from '../dist/local-feedback/validators.js';

test('package and protocol expose no retired Journey capability', async () => {
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url)));
  const protocol = JSON.parse(await readFile(new URL('../protocol/local-feedback.json', import.meta.url)));
  for (const name of Object.keys(manifest.exports)) assert.doesNotMatch(name, /journey|work-continuity|local-workspace|design-materials|material-feedback/);
  assert.doesNotMatch(JSON.stringify(protocol), /Journey|journey|workHistory|contextHistory|designMaterials/);
});

test('removed Journey routes return unavailable without replacing Inspection or Feedback', async t => {
  const events = [];
  const binding = (name, path) => ({routes: [{path, match: 'exact'}], async handle(request, response) {if (request.url !== path) return false; response.end(name); return true;}, stopAdmission() {}, async whenDrained() {}, async dispose() {events.push(name);}});
  const host = createApiHost({currentFeedback: binding('feedback', '/api/v1/current-feedback/alive'), inspection: {
    httpRoutes: [{path: '/inspection-alive', match: 'exact'}], websocketPaths: [], async open() {}, async close() {events.push('inspection');},
    handleRequest(request, response) {if (request.url !== '/inspection-alive') return false; response.end('inspection'); return true;},
    handleUpgrade() {return false;}, listSessions() {return [];},
  }});
  t.after(async () => {await host.close(); await host.whenClosed();});
  const origin = await host.start();
  for (const path of ['/api/v1/journey/session', '/api/v1/journeyx/session', '/api/v1/journeyx/materials/session', '/api/v1/work-continuity/session', '/api/v1/work-continuity/journeyx/session', '/api/v1/work-continuity/journeyx/handoff/session', '/api/v1/design-materials/session', '/api/v1/local-workspace/session']) {
    assert.equal((await fetch(origin + path)).status, 404, path);
    assert.equal((await fetch(origin + path, {method: 'POST', headers: {origin}})).status, 400, path);
  }
  assert.equal(await (await fetch(origin + '/inspection-alive')).text(), 'inspection');
  assert.equal(await (await fetch(origin + '/api/v1/current-feedback/alive')).text(), 'feedback');
  assert.equal((await host.close()).providersClosed, true);
  assert.deepEqual(events, ['feedback', 'inspection']);
});

test('local Feedback wire rejects retired Context methods and discovery', () => {
  const request = {protocol: 'local-feedback/v2', instanceId: 'instance', callId: 'call', bindingId: 'binding', method: 'previewContext', input: {context: {path: 'manifest.json', digest: 'a'}}};
  assert.equal(validateLocalFeedbackRequest(request), false);
  assert.equal(validateLocalFeedbackSession({protocol: 'local-feedback/v2', instanceId: 'instance', roots: [{rootId: 'root', label: 'Root', workspace: '/tmp/example', writable: false, contexts: []}]}), false);
});
