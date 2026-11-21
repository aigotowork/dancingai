import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp, rm, readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import WebSocket from 'ws';
import {installDebugTools} from '@dancingai/inspection/client';
import {RPC_METHODS, isGetIssuesResult, isGetIssueTraceResult} from '@dancingai/inspection-contracts/protocol';
import {createIssueApiHost} from '../../browser/test/issue-composition/api-host.mjs';

test('saved-Issue API mode creates and reads actual independent Inspection with no old Feedback fixture', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'browser-issue-api-'));
  let host, runtime, client;
  t.after(async () => {client?.terminate(); runtime?.dispose(); await host?.stop(); await rm(directory, {recursive: true, force: true});});
  host = await createIssueApiHost({directory, extensionOrigin: 'chrome-extension://' + 'a'.repeat(32), runtimeOrigin: 'http://127.0.0.1:6294'});
  // No Project discovery or directory grants are composed into this Inspection-only host.
  for (const path of ['/api/v1/session', '/api/v1/local-feedback/session', '/workbench/session']) {
    assert.equal((await fetch(host.origin + path)).status, 404, path);
  }
  const extensionOrigin = 'chrome-extension://' + 'a'.repeat(32);
  assert.equal((await fetch(host.origin + '/api/v1/session', {headers: {origin: extensionOrigin}})).status, 403);
  assert.equal((await fetch(host.origin + '/browser/v1/session', {headers: {origin: extensionOrigin}})).status, 403);
  const refused = async (url, origin) => {
    const socket = new WebSocket(url, {origin});
    await new Promise((resolve, reject) => {
      socket.once('unexpected-response', (_request, response) => {try {assert.equal(response.statusCode, 403); response.resume(); socket.terminate(); resolve();} catch (error) {reject(error);}});
      socket.once('open', () => {socket.terminate(); reject(Error('Unadmitted websocket opened'));});
      socket.on('error', () => {});
    });
  };
  await refused(host.clientWsUrl, 'chrome-extension://' + 'b'.repeat(32));
  await refused(host.runtimeWsUrl, extensionOrigin);
  runtime = installDebugTools({serverUrl: host.runtimeWsUrl, projectId: host.projectId, appName: 'Independent original Issue', route: '/original', url: 'http://127.0.0.1:6294/original'});
  const ready = await runtime.ready;
  assert.equal(ready.projectId, host.projectId);
  client = new WebSocket(host.clientWsUrl, {origin: 'chrome-extension://' + 'a'.repeat(32)}); await once(client, 'open');
  async function rpc(method, params) {
    const response = once(client, 'message');
    client.send(JSON.stringify({id: randomUUID(), type: 'request', sessionId: ready.id, method, params}));
    const value = JSON.parse((await response)[0].toString()); assert.equal(value.ok, true, JSON.stringify(value)); return value.result;
  }
  const created = await rpc(RPC_METHODS.createReviewIssue, {clientMutationId: randomUUID(), selection: {selectionId: randomUUID(), selectedAt: Date.now(), target: {type: 'region', rect: {x: 1, y: 2, width: 80, height: 90}}}, annotation: {content: 'Independent Inspection remains available', severity: 'bug'}, includeScreenshot: false});
  assert.equal(created.status, 'created'); assert.equal(created.issue.scope.projectId, host.projectId);
  const page = await rpc(RPC_METHODS.getIssues, {limit: 20}); assert(isGetIssuesResult(page, {limit: 20}, ready.id)); assert.equal(page.issues[0].id, created.issue.id);
  const params = {issueId: created.issue.id, limit: 20}, trace = await rpc(RPC_METHODS.getIssueTrace, params);
  assert(isGetIssueTraceResult(trace, params, ready.id)); assert.equal(trace.trace.issue.annotation.content, created.issue.annotation.content);
  assert.deepEqual(await readdir(directory), ['inspection']); assert((await readdir(join(directory, 'inspection'))).length > 0);
  client.terminate(); runtime.dispose();
  const stopped = await host.stop(); assert.equal(stopped.providersClosed, true); assert.equal(stopped.drained, true);
});
