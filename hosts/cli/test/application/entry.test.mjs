import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('the public local implementation and application imports stay inert', async () => {
  const before = process.listenerCount('SIGINT');
  const [application, local] = await Promise.all([import('@dancingai/cli-host'), import('@dancingai/cli-host/cli')]);
  assert.equal(typeof local.main, 'function');
  assert.equal(typeof application.main, 'function'); assert.equal(process.listenerCount('SIGINT'), before);
});

test('borrowed Sources entry rejects writes and non-preview commands before inspecting a session or Client', async () => {
  const {runBoundSourceCommand} = await import('@dancingai/cli-host');
  const unavailable = new Proxy({}, {get() {throw new Error('must not inspect a session or Client');}});
  for (const argv of [['import', '--prepare'], ['import', '--apply-plan=/missing'], ['inspect', '--resume', '/missing'], ['import']]) {
    await assert.rejects(runBoundSourceCommand(argv, unavailable, unavailable, unavailable), /preview-only/);
  }
  await assert.rejects(runBoundSourceCommand(['init'], unavailable, unavailable, unavailable), /Unsupported Sources command/);
});

test('unified binary symlink offers service and local help without configuration', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dancingai-cli-bin-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const entry = fileURLToPath(new URL('../../src/cli.mjs', import.meta.url));
  const link = join(root, 'dancingai'); await symlink(entry, link);
  for (const [args, expected] of [[['--help'], /runtime sessions/], [['local','--help'], /explicit local file review/],
    [['local','--workspace','/unused','file','--help'], /Usage: dancingai file/], [['file','--help'], /Usage: dancingai file/]]) {
    const result = spawnSync(process.execPath, [link, ...args], {encoding: 'utf8', timeout: 10000});
    assert.equal(result.status, 0, result.stderr); assert.match(result.stdout, expected);
  }
});
