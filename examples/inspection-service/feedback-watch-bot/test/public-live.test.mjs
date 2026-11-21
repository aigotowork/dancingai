import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:http';
import {PassThrough} from 'node:stream';
import {openRemoteApiClient} from '@dancingai/api/sdk';
import {createFeedback} from '@dancingai/feedback/node';
import {createFeedbackServiceBinding} from '@dancingai/api/feedback/node';
import {runBot} from '../bot.mjs';

const deferred = () => {let resolve; const promise = new Promise(yes => {resolve = yes;}); return {promise, resolve};};

test('a running external bot receives Feedback created through the public service after its initial empty round', {timeout: 45000}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-external-bot-live-'));
  const actor = {id: 'live-bot', observationGrants: {space: {population: 'owner', generation: 'temporary-live-owner-v1'}}};
  const stop = new AbortController();
  // The guard bounds this scenario, not product requests. Watch keeps its real
  // default idle/read budgets; completion is driven by events, never a sleep.
  const signal = AbortSignal.any([stop.signal, t.signal]);
  const empty = deferred(), accepted = deferred(), events = [], deliveries = [], phases = [];
  let owner, binding, server, writer, running;
  const previousDispatch = process.env.FEEDBACK_BOT_DISPATCH_ENDPOINT;
  t.after(async () => {
    stop.abort(); await running?.catch(() => {}); await writer?.close();
    if (previousDispatch === undefined) delete process.env.FEEDBACK_BOT_DISPATCH_ENDPOINT; else process.env.FEEDBACK_BOT_DISPATCH_ENDPOINT = previousDispatch;
    binding?.stopAdmission(); await binding?.whenDrained(); await binding?.dispose();
    if (server) await new Promise(resolve => server.close(resolve));
    await owner?.close(); await rm(root, {recursive: true, force: true});
  });

  // This is the same public files/deep-binding fixture as public.test.mjs,
  // with zero preseeded Annotations. No local writer seeds the watch input.
  owner = await createFeedback({cwd: root, workspaceRoot: root, configFile: false, storage: {kind: 'files'}});
  server = createServer((request, response) => {
    if (request.url === '/dispatch' && request.method === 'POST') {
      void (async () => {
        const chunks = []; for await (const chunk of request) chunks.push(chunk);
        deliveries.push(JSON.parse(Buffer.concat(chunks).toString('utf8'))); phases.push('dispatch-http');
        response.writeHead(200, {'content-type': 'application/json'});
        response.end(JSON.stringify({state: 'accepted', receiptId: 'caller-live-1'}));
      })().catch(error => {response.writeHead(500); response.end(String(error));});
      return;
    }
    void binding.handle(request, response).then(handled => {if (!handled) {response.writeHead(404); response.end();}});
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`, endpoint = origin + '/team/inspect/';
  binding = createFeedbackServiceBinding({endpoint, server: {id: 'live-source', name: 'Live temporary source'}, actor: async () => actor,
    spaces: [{id: 'space', name: 'Temporary space', directory: '.', feedback: owner}]});
  process.env.FEEDBACK_BOT_DISPATCH_ENDPOINT = origin + '/dispatch';

  const stdout = new PassThrough(); let pending = '';
  stdout.setEncoding('utf8');
  stdout.on('data', chunk => {
    pending += chunk;
    let newline;
    while ((newline = pending.indexOf('\n')) >= 0) {
      const event = JSON.parse(pending.slice(0, newline)); pending = pending.slice(newline + 1); events.push(event);
      if (event.kind === 'observation' && event.observation.roundEnd && event.observation.scanned === 0 && phases.length === 0) {
        phases.push('initial-empty-round'); empty.resolve(event);
      }
      // Abort only after the original adapter receives the HTTP acceptance and
      // the common consumer emits it, not when the mock merely sees a request.
      if (event.kind === 'dispatch' && event.receipt.state === 'accepted') {phases.push('accepted-output'); accepted.resolve(event); stop.abort();}
    }
  });
  running = runBot(['--endpoint', endpoint, '--space', 'space', '--adapter', fileURLToPath(new URL('../http-adapter.mjs', import.meta.url))],
    {env: {}, stdout, signal}); // No --once: this same watch remains active.
  void running.catch(() => {});
  const whileRunning = promise => Promise.race([promise, running.then(code => {throw new Error('Watch ended before expected event; code ' + code);})]);
  const initial = await whileRunning(empty.promise);
  assert.equal(initial.observation.coverage.complete, true); assert.equal(deliveries.length, 0);

  // Only now create the new Annotation, through the actual remote HTTP service.
  // Neither a synthetic page nor a new watch/owner can satisfy this sequence.
  writer = await openRemoteApiClient({endpoint, spaceId: 'space'});
  phases.push('create-request');
  const saved = await writer.client.portable.feedback.createFeedback({spaceId: 'space', requestId: 'created-during-watch',
    body: '[backend] Created after watch startup', contextRefs: []}, {signal: t.signal});
  assert.equal(saved.state, 'saved'); phases.push('create-saved');
  const outcome = await whileRunning(accepted.promise);
  assert.equal(await running, 130, 'explicitly stop and drain the continuous watch after acceptance');
  assert.equal(deliveries.length, 1); assert.equal(outcome.receipt.receiptId, 'caller-live-1');
  const delivery = deliveries[0];
  assert.equal(delivery.target, 'my-backend-agent'); assert.equal(delivery.task.source.address, saved.feedbackId);
  assert.deepEqual(delivery.task.source, {endpoint, serverId: 'live-source', actorId: 'live-bot', spaceId: 'space', address: saved.feedbackId});
  assert.equal(delivery.task.detail.record.state, 'valid');
  assert.equal(delivery.task.detail.record.record.content, '[backend] Created after watch startup');
  assert.equal(outcome.key, delivery.key);
  assert.equal(JSON.parse(delivery.key).at(-1), delivery.task.detail.record.fingerprint);
  assert.ok(phases.indexOf('initial-empty-round') < phases.indexOf('create-request'));
  assert.ok(phases.indexOf('create-request') < phases.indexOf('dispatch-http'));
  assert.ok(phases.indexOf('dispatch-http') < phases.indexOf('accepted-output'));
  assert.ok(events.filter(event => event.kind === 'observation').length >= 2, 'the same watch observes its empty round and a later current page');
});
