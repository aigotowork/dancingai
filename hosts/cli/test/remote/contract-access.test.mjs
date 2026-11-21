import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {createFeedback} from '@dancingai/feedback/node';
import {createProjectContractBinding, openApiClient} from '@dancingai/api/sdk/node';
import {runCli} from '../../src/remote/cli.mjs';

test('runtime sessions uses the explicit provider list projection without calling a raw wire method', async t => {
  const root = await mkdtemp(join(tmpdir(), 'cli-sessions-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const sessions = [{id: 'runtime-session', projectId: 'review', appName: 'Review runtime', connectedAt: 1}];
  let output = '', calls = 0;
  const code = await runCli(['--connection', 'local', 'runtime', 'sessions'], {env: {}, stdout: {write(value) {output += value;}},
    openConnection: async () => openApiClient({mode: 'in-process',
      feedback: {cwd: root, workspaceRoot: root, configFile: false, storage: {kind: 'files'}},
      inspection: {request: async () => {throw new Error('Raw wire list must not bypass provider admission');},
        listSessions: async () => {calls++; return sessions;}},
    }),
  });
  assert.equal(code, 0); assert.equal(calls, 1);
  assert.deepEqual(JSON.parse(output), sessions);
});

test('one contract command reads the same original record through local and remote configuration', async t => {
  const root = await mkdtemp(join(tmpdir(), 'cli-contract-'));
  let feedback, binding, server;
  t.after(async () => {
    binding?.stopAdmission(); await binding?.whenDrained(); await binding?.dispose();
    if (server) await new Promise(resolve => server.close(resolve));
    await feedback?.close(); await rm(root, {recursive: true, force: true});
  });
  await writeFile(join(root, 'report.txt'), 'original target');
  const localConfig = join(root, 'connection.json');
  await writeFile(localConfig, JSON.stringify({mode: 'in-process', feedback: {cwd: root, workspaceRoot: root, configFile: false, storage: {kind: 'files'}}}));
  async function invoke(configArgs, commandArgs) {
    let output = '';
    const code = await runCli([...configArgs, ...commandArgs], {env: {CLI_TEST_TOKEN: 'disposable-token'}, stdout: {write(value) {output += value;}}});
    assert.equal(code, 0); return JSON.parse(output);
  }
  const local = ['--connection', 'local', '--connection-config', '@' + localConfig];
  const created = await invoke(local, ['feedback', 'records', 'create', '--input', JSON.stringify({address: 'note.md', draft: {
    metadata: {schema: 'feedback-annotation', target: {kind: 'file', ref: 'report.txt'}, status: 'open'}, content: 'same original content',
  }})]);
  assert.equal(created.ok, true);
  feedback = await createFeedback({cwd: root, workspaceRoot: root, configFile: false, storage: {kind: 'files'}});
  binding = createProjectContractBinding({projects: [{projectId: 'cli-test', feedback}], authorize: async (request, projectId) => {
    assert.equal(projectId, 'cli-test');
    assert.equal(request.headers.authorization, 'Bearer disposable-token');
  }});
  server = createServer(async (request, response) => {
    try {if (!await binding.handle(request, response)) response.writeHead(404).end();}
    catch {if (!response.headersSent) response.writeHead(500); response.end();}
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const remote = ['--connection', 'remote', '--origin', 'http://127.0.0.1:' + server.address().port, '--project', 'cli-test', '--token-env', 'CLI_TEST_TOKEN'];
  const command = ['feedback', 'records', 'read', '--address', 'note.md'];
  for (const config of [local, remote]) {
    const result = await invoke(config, command);
    assert.equal(result.items[0].state, 'valid');
    assert.equal(result.items[0].record.content.trim(), 'same original content');
    assert.equal(result.items[0].record.address, 'note.md');
  }
  const reply = await invoke(remote, ['feedback', 'discussion', 'reply', '--input', JSON.stringify({to: 'note.md', content: 'remote reply'})]);
  assert.equal(reply.ok, true);
  const discussion = await invoke(local, ['feedback', 'discussion', 'read', '--address', 'note.md']);
  assert.ok(discussion.responses.items.some(item => item.read.state === 'valid' && item.read.record.content.trim() === 'remote reply'));
});
