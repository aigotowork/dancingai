import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Readable} from 'node:stream';
import {runCli} from '../../src/remote/cli.mjs';

test('help and generated catalog work offline without credentials', async () => {
  let output = ''; const stdout = {write: value => {output += value;}};
  await runCli(['--help'], {env: {}, stdout}); assert.match(output, /runtime sessions/);
  output = ''; await runCli(['catalog'], {env: {}, stdout});
  const catalog = JSON.parse(output);
  assert.ok(catalog.some(item => item.command.join(' ') === 'feedback create'));
  assert.ok(catalog.some(item => item.path.join('.') === 'feedback.records.read'));
  assert.ok(catalog.every(item => item.inputSchema && item.operationId && Array.isArray(item.path)));
  const sessions = catalog.filter(item => item.command.join(' ') === 'runtime sessions');
  assert.equal(sessions.length, 1);
  assert.deepEqual(sessions[0].path, ['portable', 'runtime', 'listSessions']);
  assert.equal(sessions[0].outputSchema.type, 'array');
});

test('runtime sessions preserves array output through either connection configuration', async () => {
  const sessions = [{id: 'runtime-session', projectId: 'review', appName: 'Review runtime', connectedAt: 1}];
  for (const connection of ['local', 'remote']) {
    let output = '', calls = 0, closed = false;
    const code = await runCli(['--connection', connection, 'runtime', 'sessions'], {env: {}, stdout: {write(value) {output += value;}},
      openConnection: async values => {
        assert.equal(values.connection, connection);
        return {client: {portable: {runtime: {listSessions: async input => {
          assert.deepEqual(input, {}); calls++; return sessions;
        }}}}, close: async () => {closed = true;}};
      },
    });
    assert.equal(code, 0); assert.equal(calls, 1); assert.equal(closed, true);
    assert.deepEqual(JSON.parse(output), sessions);
  }
});

test('extra positionals and unknown commands fail before any discovery', async () => {
  for (const args of [['feedback', 'list', 'EXTRA'], ['feedback', 'read', 'ID', 'EXTRA'], ['context', 'import', 'EXTRA'], ['runtime', 'sessions', 'EXTRA'], ['discover', 'EXTRA']]) {
    await assert.rejects(runCli(args, {env: {}}), /Too many command arguments/);
  }
  await assert.rejects(runCli(['feedback', 'missing'], {env: {}}), /Unknown command/);
});

test('JSON input must be an object for inline, file and stdin modes', async t => {
  const root = await mkdtemp(join(tmpdir(), 'remote-cli-input-')); t.after(() => rm(root, {recursive: true, force: true}));
  const file = join(root, 'input.json'); await writeFile(file, '[]');
  for (const input of ['null', '@' + file, '-']) await assert.rejects(runCli(['--origin', 'http://127.0.0.1:1', '--input', input, 'feedback', 'list'], {env: {}, stdin: Readable.from(['[]'])}), /JSON input must be an object/);
});
