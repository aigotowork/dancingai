import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createFeedback} from '@dancingai/feedback/node';
import {createProjectContractBinding} from '@dancingai/api/sdk/node';

const exec = promisify(execFile);
const cli = new URL('../../dist/local/cli.js', import.meta.url).pathname;

test('existing file get/reply/status use the same contract Client with local and remote selection', async t => {
  const root = await mkdtemp(join(tmpdir(), 'icomment-contract-'));
  let owner, binding, server;
  t.after(async () => {
    binding?.stopAdmission(); await binding?.whenDrained(); await binding?.dispose();
    if (server) await new Promise(resolve => server.close(resolve));
    await owner?.close(); await rm(root, {recursive: true, force: true});
  });
  await writeFile(join(root, 'report.txt'), 'review target');
  await writeFile(join(root, 'draft.json'), JSON.stringify({metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'file', ref: 'report.txt'}}, content: 'review this file'}));
  async function invoke(connection, command, extra = []) {
    const {stdout} = await exec(process.execPath, [cli, 'file', ...command, ...connection, ...extra], {
      cwd: root, env: {PATH: process.env.PATH, CLI_TEST_TOKEN: 'temporary-only', NO_COLOR: '1'},
    });
    return JSON.parse(stdout);
  }
  const local = ['--connection', 'local', '--workspace', root];
  const created = await invoke(local, ['create'], ['--input', join(root, 'draft.json'), '--path', 'note.md']);
  assert.equal(created.result.result.ok, true);
  owner = await createFeedback({cwd: root, workspaceRoot: root, configFile: false, storage: {kind: 'files'}});
  binding = createProjectContractBinding({projects: [{projectId: 'review', feedback: owner}], authorize: async request => {
    assert.equal(request.headers.authorization, 'Bearer temporary-only');
  }});
  server = createServer(async (request, response) => {
    try {if (!await binding.handle(request, response)) response.writeHead(404).end();}
    catch {if (!response.headersSent) response.writeHead(500); response.end();}
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const remote = ['--connection', 'remote', '--origin', 'http://127.0.0.1:' + server.address().port, '--project', 'review', '--token-env', 'CLI_TEST_TOKEN'];
  for (const connection of [local, remote]) {
    const read = await invoke(connection, ['get', 'note.md']);
    assert.equal(read.result.items[0].record.content.trim(), 'review this file');
    assert.equal(read.result.items[0].record.address, 'note.md');
  }
  const reply = await invoke(remote, ['reply', 'note.md'], ['--body', 'handled remotely', '--status', 'addressed']);
  assert.equal(reply.result.steps.length, 2);
  assert.ok(reply.result.steps.every(step => step.result.ok));
  const read = await invoke(local, ['get', 'note.md']);
  assert.equal(read.result.items[0].record.metadata.status, 'addressed');
  const recipe = await invoke(remote, ['handoff', 'note.md']);
  assert.ok(recipe.result.argv.includes('--connection'));
  assert.ok(recipe.result.argv.includes('--project'));
  assert.equal(recipe.result.argv.includes('--workspace'), false);
});
