import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {PassThrough} from 'node:stream';
import {openApiClient} from '@dancingai/api/sdk/node';
import {createFeedback} from '@dancingai/feedback/node';
import {createFeedbackServiceBinding} from '@dancingai/api/feedback/node';
import {runBot} from '../bot.mjs';

test('external SDK and public CLI watch route the same real source to a caller HTTP dispatcher', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-external-bot-'));
  const feedback = {cwd: root, workspaceRoot: root, configFile: false, storage: {kind: 'files'}};
  const actor = {id: 'bot', observationGrants: {space: {population: 'owner', generation: 'temporary-owner-v1'}}};
  const deliveries = [], expected = [];
  let local, owner, binding, server, cli;
  const previousDispatch = process.env.FEEDBACK_BOT_DISPATCH_ENDPOINT;
  t.after(async () => {
    if (cli && cli.exitCode === null && cli.signalCode === null) {cli.kill('SIGTERM'); await once(cli, 'exit');}
    if (previousDispatch === undefined) delete process.env.FEEDBACK_BOT_DISPATCH_ENDPOINT; else process.env.FEEDBACK_BOT_DISPATCH_ENDPOINT = previousDispatch;
    binding?.stopAdmission(); await binding?.whenDrained(); await binding?.dispose();
    if (server) await new Promise(resolve => server.close(resolve));
    await owner?.close(); await local?.close(); await rm(root, {recursive: true, force: true});
  });
  local = await openApiClient({mode: 'in-process', feedback, portable: {server: {id: 'bot-source', name: 'Temporary source'},
    space: {id: 'space', name: 'Temporary space', directory: '.'}, actor}});
  for (const [index, body] of ['[backend] Check API input', 'Check layout'].entries()) {
    const saved = await local.client.portable.feedback.createFeedback({spaceId: 'space', requestId: 'external-bot-' + index, body, contextRefs: []});
    assert.equal(saved.state, 'saved'); expected.push(saved.feedbackId);
  }
  await local.close(); local = undefined; owner = await createFeedback(feedback);
  server = createServer((request, response) => {
    if (request.url === '/dispatch' && request.method === 'POST') {
      void (async () => {const chunks = []; for await (const chunk of request) chunks.push(chunk);
        const delivery = JSON.parse(Buffer.concat(chunks).toString()); deliveries.push(delivery);
        response.writeHead(200, {'content-type': 'application/json'}); response.end(JSON.stringify({state: 'accepted', receiptId: 'own-' + deliveries.length}));
      })().catch(error => {response.writeHead(500); response.end(String(error));});
      return;
    }
    void binding.handle(request, response).then(handled => {if (!handled) {response.writeHead(404); response.end();}});
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`, endpoint = origin + '/team/inspect/';
  binding = createFeedbackServiceBinding({endpoint, server: {id: 'bot-source', name: 'Temporary source'}, actor: async () => actor,
    spaces: [{id: 'space', name: 'Temporary space', directory: '.', feedback: owner}]});
  process.env.FEEDBACK_BOT_DISPATCH_ENDPOINT = origin + '/dispatch';
  const args = ['--endpoint', endpoint, '--space', 'space', '--adapter', fileURLToPath(new URL('../http-adapter.mjs', import.meta.url)), '--once'];
  const capture = () => {let text = ''; const stream = new PassThrough(); stream.on('data', chunk => {text += chunk.toString();}); return {stream, events: () => text.trim().split('\n').filter(Boolean).map(line => JSON.parse(line))};};
  const sdk = capture();
  assert.equal(await runBot(args, {env: {}, stdout: sdk.stream}), 0);
  assert.equal(deliveries.length, 2);
  const first = structuredClone(deliveries);
  assert.deepEqual(first.map(value => value.task.source.address).sort(), expected.sort());
  assert.deepEqual(first.map(value => value.target).sort(), ['my-backend-agent', 'my-triage-agent']);
  assert.ok(sdk.events().some(value => value.kind === 'observation' && value.observation.coverage));
  assert.ok(first.every(value => value.task.source.endpoint === endpoint && value.task.detail.record.state === 'valid'));

  // Fila supplies the prepared public dancingai bin from its external archive.
  assert.ok(process.env.FEEDBACK_BOT_CLI, 'FEEDBACK_BOT_CLI must name the installed public dancingai Node entry');
  cli = spawn(process.execPath, [process.env.FEEDBACK_BOT_CLI, '--endpoint', endpoint, '--space', 'space', 'feedback', 'watch'],
    {env: {...process.env, DANCINGAI_TOKEN: ''}, stdio: ['ignore', 'pipe', 'pipe']});
  let cliErrors = ''; cli.stderr.on('data', chunk => {cliErrors += chunk.toString();});
  const piped = capture();
  assert.equal(await runBot([...args, '--stdin'], {env: {}, stdin: cli.stdout, stdout: piped.stream}), 0, cliErrors);
  assert.equal(deliveries.length, 4);
  assert.deepEqual(deliveries.slice(2).map(value => value.key).sort(), first.map(value => value.key).sort(), 'restart identity is stable for the caller dispatcher to deduplicate durably');
  assert.ok(piped.events().some(value => value.kind === 'dispatch' && value.receipt.state === 'accepted'));
});
