import test from 'node:test';
import assert from 'node:assert/strict';
import {Writable} from 'node:stream';
import {runCli} from '../../src/remote/cli.mjs';
import {connectionOptions} from '@dancingai/cli/connection';
import {openApiClient} from '@dancingai/api/sdk/node';
import {mkdtemp, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const deferred = () => {let resolve; const promise = new Promise(done => {resolve = done;}); return {promise, resolve};};
const coverage = {selection: {include: [], exclude: []}, complete: false, truncated: true,
  observation: 'database', formats: [], omissions: [], ignore: {policy: 'none', sources: []}, freshness: 'database-read', change_detection: 'database'};
const page = next => ({state: 'page', serverId: 'server', spaceId: 'space', items: [], continuation: next,
  roundEnd: false, scanned: 1, observedAt: new Date().toISOString(), binding: {epoch: 'epoch', scope: 'scope'}, coverage, diagnostics: []});

test('watch help is offline and inherits observation arguments', async () => {
  let output = '';
  await runCli(['feedback', 'watch', '--help'], {env: {}, stdout: {write(value) {output += value;}},
    openConnection: async () => assert.fail('Help must not acquire a Client')});
  assert.match(output, /feedback watch/); assert.match(output, /--selection/); assert.match(output, /--interval-ms/);
});

test('watch does not read its next page until stdout acknowledges the preceding write', async () => {
  const controller = new AbortController(), first = deferred(), second = deferred(), callbacks = [], lines = [];
  let reads = 0, closes = 0;
  const stdout = new Writable({highWaterMark: 1, write(bytes, _encoding, callback) {
    lines.push(JSON.parse(bytes.toString())); callbacks.push(callback);
    (lines.length === 1 ? first : second).resolve();
  }});
  const running = runCli(['feedback', 'watch', '--input', '{"spaceId":"space"}'], {
    env: {}, stdout, signal: controller.signal,
    openConnection: async () => ({client: {portable: {feedback: {observeCurrent: async (_input, options) => {
      assert.ok(options.signal instanceof AbortSignal); return page('next-' + ++reads);
    }}}}, close: async () => {closes++;}}),
  });
  await first.promise; assert.equal(reads, 1); assert.equal(closes, 0);
  callbacks[0](); await second.promise;
  assert.equal(reads, 2); assert.deepEqual(lines[0].coverage, coverage);
  assert.equal(lines[0].serverId, 'server'); assert.equal(lines[0].binding.scope, 'scope');
  controller.abort(); callbacks[1]();
  assert.equal(await running, 130); assert.equal(closes, 1);
  stdout.destroy();
});

test('closed stdout stops watch with 141 and closes its Client without another read', async () => {
  const stdout = new Writable({write(_bytes, _encoding, callback) {callback();}}); stdout.destroy();
  let reads = 0, closes = 0;
  assert.equal(await runCli(['feedback', 'watch', '--input', '{"spaceId":"space"}'], {env: {}, stdout,
    openConnection: async () => ({client: {portable: {feedback: {observeCurrent: async () => {reads++; return page('next');}}}}, close: async () => {closes++;}}),
  }), 141);
  assert.equal(reads, 1); assert.equal(closes, 1);
});

test('endpoint selection preserves the mount and follows CLI over ENV over config', async () => {
  const selected = await connectionOptions({endpoint: 'https://cli.example/team/inspect/'}, {DANCINGAI_ORIGIN: 'https://env.example'});
  assert.equal(selected.endpoint, 'https://cli.example/team/inspect/'); assert.equal(selected.origin, undefined);
  const env = await connectionOptions({}, {DANCINGAI_ENDPOINT: 'https://env.example/team/inspect/'});
  assert.equal(env.endpoint, 'https://env.example/team/inspect/');
  await assert.rejects(connectionOptions({endpoint: 'https://one.example/', origin: 'https://two.example'}, {}), /not both/);
});

test('CLI watch consumes actual portable current pages from the public local Client', async t => {
  const root = await mkdtemp(join(tmpdir(), 'cli-watch-public-'));
  const connection = await openApiClient({mode: 'in-process', feedback: {cwd: root, workspaceRoot: root, configFile: false, storage: {kind: 'files'}},
    portable: {server: {id: 'server', name: 'Server'}, space: {id: 'space', name: 'Space', directory: '.'},
      actor: {id: 'actor', observationGrants: {space: {population: 'owner', generation: 'fixture-v1'}}}}});
  t.after(async () => {await connection.close(); await rm(root, {recursive: true, force: true});});
  const expected = [];
  for (let index = 0; index < 2; index++) {
    const result = await connection.client.portable.feedback.createFeedback({spaceId: 'space', requestId: 'cli-watch-' + index,
      body: 'CLI current work ' + index, contextRefs: []});
    assert.equal(result.state, 'saved'); expected.push(result.feedbackId);
  }
  const controller = new AbortController(), pages = [];
  const code = await runCli(['feedback', 'watch', '--input', '{"spaceId":"space","limits":{"maxItems":1}}'], {env: {}, signal: controller.signal,
    openConnection: async () => connection,
    stdout: {write(value) {const current = JSON.parse(value); pages.push(current); if (current.roundEnd) controller.abort();}},
  });
  assert.equal(code, 130); assert.equal(pages.length, 2);
  assert.deepEqual(pages.flatMap(value => value.items.map(item => item.address)).sort(), expected.sort());
  assert.ok(pages.every(value => value.serverId === 'server' && value.spaceId === 'space' && value.binding.scope && typeof value.coverage.complete === 'boolean'));
});

test('receiver once processes persisted work before pulling and processes the accepted page', async () => {
  const events = [], output = [], receipt = {accepted: 1, position: 'committed'};
  const code = await runCli(['feedback', 'receive', '--receiver-config', '@unused', '--once', '--process'], {
    env: {}, stdout: {write(value) {output.push(JSON.parse(value));}},
    openConnection: async () => ({client: {}, receiverConfiguration: {}, close: async () => {events.push('client-close');}}),
    openReceiver: async () => ({processOnce: async () => {events.push('process');}, scanOnce: async () => {events.push('scan'); return receipt;},
      close: async () => {events.push('receiver-close');}}),
  });
  assert.equal(code, 0); assert.deepEqual(output, [receipt]);
  assert.deepEqual(events, ['process', 'scan', 'process', 'receiver-close', 'client-close']);
});

test('receiver capacity keeps continuous processing alive without acknowledging an uncommitted page', async () => {
  const controller = new AbortController(), events = [], diagnostics = [], output = [];
  let scans = 0;
  const receipt = {accepted: 1, position: 'committed'};
  const code = await runCli(['feedback', 'receive', '--receiver-config', '@unused', '--process', '--interval-ms', '1'], {
    env: {}, signal: controller.signal,
    stdout: {write(value) {output.push(JSON.parse(value)); controller.abort();}},
    stderr: {write(value) {diagnostics.push(JSON.parse(value));}},
    openConnection: async () => ({client: {}, receiverConfiguration: {}, close: async () => {}}),
    openReceiver: async () => ({processOnce: async () => {events.push('process');}, scanOnce: async () => {
      events.push('scan'); if (++scans === 1) throw Object.assign(new Error('Capacity reached'), {code: 'RECEIVER_FULL'}); return receipt;
    }, close: async () => {}}),
  });
  assert.equal(code, 130); assert.equal(scans, 2); assert.deepEqual(output, [receipt]);
  assert.deepEqual(events, ['process', 'scan', 'process', 'scan', 'process']);
  assert.equal(diagnostics.length, 1); assert.equal(diagnostics[0].code, 'RECEIVER_FULL');
});

test('receiver once reports capacity as failure and prints no receipt', async () => {
  const output = [], diagnostics = [];
  const code = await runCli(['feedback', 'receive', '--receiver-config', '@unused', '--once'], {
    env: {}, stdout: {write(value) {output.push(value);}}, stderr: {write(value) {diagnostics.push(JSON.parse(value));}},
    openConnection: async () => ({client: {}, receiverConfiguration: {}, close: async () => {}}),
    openReceiver: async () => ({scanOnce: async () => {throw Object.assign(new Error('Capacity reached'), {code: 'RECEIVER_FULL'});}, close: async () => {}}),
  });
  assert.equal(code, 1); assert.deepEqual(output, []); assert.equal(diagnostics[0].code, 'RECEIVER_FULL');
});
