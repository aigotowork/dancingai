import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, mkdir, writeFile, symlink, rm, readFile, access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as api from '@dancingai/api';

test('common asset acquisition retains exact build bytes and rejects symlinks', async t => {
  const root = await mkdtemp(join(tmpdir(), 'common-assets-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const build = join(root, 'build'); await mkdir(build);
  await writeFile(join(build, 'index.html'), '<main>Built fixture</main>');
  const assets = await api.readWorkbenchAssets(build);
  await writeFile(join(build, 'index.html'), 'changed after acquisition');
  assert.equal(Buffer.from(assets.get('/index.html').body).toString(), '<main>Built fixture</main>');
  await symlink(root, join(build, 'outside'));
  await assert.rejects(api.readWorkbenchAssets(build), /regular files/);
});

test('root package delegates executable startup to the common product', async () => {
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(Object.hasOwn(manifest, 'bin'), false);
  assert.equal(Object.hasOwn(manifest.scripts, 'start'), false);
  assert.equal(Object.hasOwn(api, 'createLocalApplication'), false);
  assert.equal(Object.hasOwn(api, 'createMultiProjectApplication'), false);
  assert.equal(Object.hasOwn(api, 'createAuthenticatedFeedbackApplication'), false);
  for (const path of ['projects', 'projects/node', 'projects/current', 'client', 'browser', 'remote']) {
    await assert.rejects(import('@dancingai/api/' + path), {code: 'ERR_PACKAGE_PATH_NOT_EXPORTED'});
  }
  for (const path of ['cli.js', 'projects', 'application.js', 'application-core.js', 'application-resources.js', 'configuration.js', 'feedback-service/authenticated.js', 'client.js', 'browser', 'remote/index.js', 'generated']) {
    await assert.rejects(access(new URL('../dist/' + path, import.meta.url)), {code: 'ENOENT'});
  }
});
