import assert from 'node:assert/strict';
import test from 'node:test';
import {once} from 'node:events';
import {createServer, request} from 'node:http';
import {mkdtemp, mkdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {WebSocket} from 'ws';
import {PROTOCOL_VERSION} from '@dancingai/inspection-contracts/protocol';
import {createServerServiceFoundation, createSqliteRepositories, migrateSqliteRepositories} from '@dancingai/api/inspection/node';
import {createHostedApi} from '../../dist/hosted/host.mjs';
import {createJsonLogger, safeErrorContext, observeRequest} from '../../dist/hosted/logging/logger.mjs';

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'hosted-logging-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const workspaceRoot = join(directory, 'workspace'); await mkdir(workspaceRoot);
  const filename = join(directory, 'inspection.sqlite'); await migrateSqliteRepositories({filename});
  const secret = 'disposable-logging-operator-secret-at-least-32-characters';
  const foundation = () => ({repositories: createSqliteRepositories({filename}), operatorSecret: secret});
  const seed = createServerServiceFoundation(foundation()); await seed.open();
  const operator = seed.authenticateOperator(secret);
  const project = await seed.projects.create(operator, {name: 'Logging', mutationId: 'logging', allowedOrigins: ['http://localhost:5173']});
  const credential = await seed.auth.createCredential(await seed.forProject(operator, project.id), {principalId: 'logger', preset: 'admin', issuanceId: 'logger'});
  await seed.dispose();
  return {directory, secret, project, credential, options: {get inspection() {return {mode: 'hosted', profile: 'durable-v1', foundation: foundation()};},
    projects: [{projectId: project.id, database: join(directory, 'feedback.sqlite'), workspaceRoot}]}};
}

test('JSON diagnostics retain source frames and safe categories without error text or private roots', () => {
  const stdout = [], stderr = [];
  const log = createJsonLogger({stdout: {write: line => stdout.push(line)}, stderr: {write: line => stderr.push(line)}});
  const error = Object.assign(new Error('private diagnostic text'), {code: 'ENOENT'});
  error.stack = 'Error: private diagnostic text\n    at start (file:///private/operator/products/inspection-central/run.mjs:12:4)\n    at open (file:///private/operator/apps/api/hosted/src/host.mjs:34:5)\n    at file:///opt/inspection/run.mjs:14:6\n    at node:internal/process/task_queues:105:5';
  log({level: 'info', event: 'host.ready'});
  log({level: 'error', event: 'central.failed', ...safeErrorContext(error)});
  assert.equal(stdout.length, 1); assert.equal(stderr.length, 1);
  const diagnostic = JSON.parse(stderr[0]);
  assert.equal(diagnostic.code, 'ENOENT'); assert.equal(diagnostic.errorType, 'Error');
  assert.deepEqual(diagnostic.frames, ['products/inspection-central/run.mjs:12:4', 'apps/api/hosted/src/host.mjs:34:5', 'run.mjs:14:6', 'node:internal/process/task_queues:105:5']);
  assert.match(diagnostic.timestamp, /^\d{4}-\d\d-\d\dT/); assert.equal(diagnostic.component, 'hosted-api');
  assert(!stderr[0].includes('private')); assert.equal(diagnostic.pid, process.pid);
  assert.equal(safeErrorContext(Object.assign(new Error('private'), {code: 'private'})).code, 'internal');
  assert.doesNotThrow(() => createJsonLogger({stdout: {write() {throw Error('sink');}}})({level: 'info', event: 'host.ready'}));
});

test('ordinary HTTP, WS and shutdown produce correlated JSON; health and private request material stay quiet', async t => {
  const {directory, secret, project, credential, options} = await fixture(t);
  const lines = [], events = [];
  const write = line => {lines.push(line); events.push(JSON.parse(line));};
  const host = await createHostedApi({...options, logger: createJsonLogger({stdout: {write}, stderr: {write}})});
  t.after(() => host.close());
  assert.equal(events.at(-1).event, 'host.ready');
  assert(events.some(event => event.event === 'host.startup' && event.stage === 'feedback-open'));
  assert.equal(events.at(-1).projectCount, 1);
  for (let index = 0; index < 4; index++) assert.equal((await fetch(host.url + '/health')).status, 200);
  assert.equal(events.filter(event => event.route === 'health').length, 0);
  assert.equal((await fetch(host.url + '/health', {method: 'HEAD'})).status, 404);
  assert(events.some(event => event.route === 'health' && event.status === 404));
  const path = `/api/feedback/v1/projects/${project.id}/rpc`;
  const send = () => fetch(host.url + path + '?diagnostic=private-query-marker', {method: 'POST',
    headers: {authorization: 'Bearer ' + credential.token, cookie: 'private-cookie-marker', 'x-request-id': 'private-caller-id', 'content-type': 'application/json'},
    body: JSON.stringify({operation: 'read', requestId: 'private-body-id', input: {address: 'annotations/private-body-marker'}})});
  const answer = await send(); assert.equal(answer.status, 200); await answer.text();
  const id = answer.headers.get('x-request-id');
  assert.match(id, /^[a-f0-9-]{36}$/);
  const completed = events.find(event => event.event === 'http.request' && event.requestId === id);
  assert.equal(completed.route, 'feedback'); assert.equal(completed.method, 'POST');
  assert.equal(completed.status, 200); assert(completed.durationMs >= 0);
  assert.equal((await fetch(host.url + '/ordinary-missing')).status, 404);
  assert(events.some(event => event.event === 'http.request' && event.status === 404 && event.level === 'warn'));
  const check = host.service.auth.check;
  host.service.auth.check = async () => {throw Error('private-internal-error-marker');};
  const failed = await send(); assert.equal(failed.status, 503); await failed.text();
  host.service.auth.check = check;
  const failedId = failed.headers.get('x-request-id'); assert.notEqual(failedId, id);
  const failure = events.find(event => event.event === 'http.error' && event.requestId === failedId);
  assert.ok(failure, 'the dispatch error shares the response and HTTP completion requestId');
  assert.equal(events.find(event => event.event === 'http.request' && event.requestId === failedId).status, 503);
  assert.equal(failure.stage, 'dispatch'); assert.equal(failure.code, 'internal'); assert(failure.frames.length > 0);
  assert.equal(failure.status, 503); assert(failure.durationMs >= 0);
  const ticketResponse = await fetch(host.url + '/api/v1/connection-tickets', {method: 'POST',
    headers: {authorization: 'Bearer ' + credential.token, 'content-type': 'application/json'},
    body: JSON.stringify({id: 'ticket', type: 'request', method: 'server.issue_connection_ticket',
      params: {projectId: project.id, profile: 'durable-v1', role: 'client', origin: 'http://localhost:5173'}})});
  const ticket = await ticketResponse.json(); assert.equal(ticket.ok, true);
  const socket = new WebSocket(host.url.replace('http:', 'ws:') + '/client', {origin: 'http://localhost:5173'});
  t.after(() => socket.terminate());
  await once(socket, 'open', {signal: AbortSignal.timeout(5000)});
  const authenticated = once(socket, 'message', {signal: AbortSignal.timeout(5000)});
  socket.send(JSON.stringify({id: 'auth', type: 'request', method: 'server.authenticate',
    params: {protocolVersion: PROTOCOL_VERSION, profile: 'durable-v1', role: 'client', ticket: ticket.result.ticket}}));
  assert.equal(JSON.parse((await authenticated)[0]).ok, true);
  const closed = once(socket, 'close', {signal: AbortSignal.timeout(5000)}); socket.close(); await closed;
  await new Promise(resolve => setImmediate(resolve));
  const upgrade = events.find(event => event.event === 'ws.upgrade');
  assert.equal(upgrade.route, 'ws.client'); assert.equal(upgrade.outcome, 'delegated');
  assert(events.some(event => event.event === 'ws.closed' && event.requestId === upgrade.requestId && event.durationMs >= 0));
  await Promise.all([host.close(), host.close()]);
  assert.equal(events.filter(event => event.event === 'host.stopping').length, 1);
  assert.equal(events.filter(event => event.event === 'host.closed').length, 1);
  assert.equal(events.at(-1).pendingRequests, 0);
  const output = lines.join('');
  for (const value of [directory, secret, credential.token, ticket.result.ticket, project.id,
    'private-query-marker', 'private-cookie-marker', 'private-caller-id', 'private-body-id', 'private-body-marker', 'private-internal-error-marker']) assert(!output.includes(value), value);
});

test('abandoned HTTP response records one correlated transport abort', async t => {
  const logged = Promise.withResolvers();
  let count = 0;
  const server = createServer((request, response) => {
    observeRequest(request, response, event => {count++; logged.resolve(event);});
    response.writeHead(200); response.write('ordinary partial response');
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const call = request(`http://127.0.0.1:${server.address().port}/ordinary-stream`);
  const received = once(call, 'response', {signal: AbortSignal.timeout(5000)}); call.end();
  const [response] = await received;
  const id = response.headers['x-request-id']; response.destroy();
  const event = await logged.promise;
  assert.equal(event.requestId, id); assert.equal(event.status, 499); assert.equal(event.outcome, 'aborted');
  assert.equal(count, 1); assert(event.durationMs >= 0);
});

test('listener startup failure retains its stage/code and rolls back disposable providers', async t => {
  const {options} = await fixture(t);
  const reserve = createServer(); reserve.listen(0, '127.0.0.1'); await once(reserve, 'listening');
  t.after(() => new Promise(resolve => reserve.close(resolve)));
  const events = [];
  await assert.rejects(createHostedApi({...options, port: reserve.address().port, logger: event => events.push(event)}), {code: 'EADDRINUSE'});
  const failure = events.find(event => event.event === 'host.startup_failed');
  assert.equal(failure.stage, 'listen'); assert.equal(failure.code, 'EADDRINUSE'); assert(failure.frames.length > 0);
  assert(events.some(event => event.event === 'host.closed'));
  // Reopen the same disposable stores: the unsuccessful start released its sole providers.
  const host = await createHostedApi({...options, logger() {throw Error('unavailable-log-sink');}});
  assert.equal((await fetch(host.url + '/health')).status, 200); await host.close();
});
