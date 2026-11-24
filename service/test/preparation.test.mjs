/** Verify staging and portable lock semantics; installed native smoke belongs to check-package.mjs. */
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {access, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';

const product = fileURLToPath(new URL('../', import.meta.url));
const json = async path => JSON.parse(await readFile(path, 'utf8'));

test('preparation stages exactly the portable API closure, version-matched assets and independent native profile', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'central-preparation-'));
  try {
    const bundle = join(temporary, 'candidate');
    execFileSync(process.execPath, [join(product, 'prepare.mjs'), bundle], {encoding: 'utf8'});
    const manifest = await json(join(bundle, 'package.json'));
    const lock = await json(join(bundle, 'package-lock.json'));
    const expected = ['@dancingai/api', '@dancingai/feedback', '@dancingai/cli', '@dancingai/service-contract', '@dancingai/inspection-contracts', '@icomment/sources', '@icomment/xschema'].sort();
    assert.deepEqual(Object.keys(manifest.dependencies).sort(), expected);
    assert.deepEqual(lock.packages[''].dependencies, manifest.dependencies);
    assert.equal(manifest.overrides['better-sqlite3'], '13.0.3');
    assert.equal(lock.packages['node_modules/better-sqlite3'].version, '13.0.3');
    const packed = await readdir(join(bundle, 'packages'));
    assert.equal(packed.length, expected.length);
    for (const [name, dependency] of Object.entries(manifest.dependencies)) {
      assert.match(dependency, /^file:packages\/[^/]+\.tgz$/);
      const archive = join(bundle, dependency.slice(5));
      await access(archive);
      const entry = lock.packages['node_modules/' + name];
      assert.equal(entry.resolved, dependency);
      assert.match(entry.integrity, /^sha512-/);
      const contents = execFileSync('tar', ['-tzf', archive], {encoding: 'utf8'}).trim().split('\n');
      assert.ok(contents.every(path => !/(?:^|\/)(?:\.local|\.env|\.git)(?:\/|$)/.test(path)), `${name} must exclude private runtime data`);
      // The pinned xschema artifact intentionally bundles its licensed runtime dependencies.
      if (name !== '@icomment/xschema') assert.ok(contents.every(path => !path.includes('/node_modules/')), `${name} must not copy a source installation`);
      if (name === '@dancingai/api') {
        assert.ok(contents.includes('package/assets/workbench/bundled/index.html'));
        assert.ok(contents.includes('package/dist/hosted/host.mjs'));
      }
    }
    for (const [path, entry] of Object.entries(lock.packages)) {
      assert.equal(entry.link, undefined, `${path} must not link a source workspace`);
      if (entry.resolved?.startsWith('file:')) assert.match(entry.resolved, /^file:packages\/[^/]+\.tgz$/);
    }
    for (const path of ['run.mjs', 'admin.mjs', 'inspection-storage.mjs', 'projects.example.json', 'docs/projects.md', 'docs/local.md', 'scripts/check-package.mjs', 'scripts/health.mjs', 'scripts/feedback-bytes.mjs', 'scripts/project-secrets.mjs']) await access(join(bundle, path));
    assert.deepEqual(await readFile(join(bundle, 'projects.example.json')), await readFile(join(product, 'projects.example.json')));
    assert.deepEqual(await readFile(join(bundle, 'docs/projects.md')), await readFile(join(product, 'docs/projects.md')));
    for (const path of ['Dockerfile', '.dockerignore', 'compose.yaml']) {
      assert.deepEqual(await readFile(join(bundle, path)), await readFile(join(product, '..', 'deploy/docker', path)));
    }
    assert.equal((await json(join(bundle, 'production-lock-provenance.json'))).profile, 'sqlite13-production');
    for (const path of ['node_modules', 'private', 'packages/host', 'compose.tls.yaml', 'nginx.conf']) await assert.rejects(access(join(bundle, path)), {code: 'ENOENT'});
    await writeFile(join(bundle, 'preserve-user-data'), 'untouched');
    const before = await readFile(join(bundle, 'package-lock.json'));
    const repeat = spawnSync(process.execPath, [join(product, 'prepare.mjs'), bundle], {encoding: 'utf8'});
    assert.notEqual(repeat.status, 0);
    assert.match(repeat.stderr, /EEXIST/);
    assert.deepEqual(await readFile(join(bundle, 'package-lock.json')), before);
    assert.equal(await readFile(join(bundle, 'preserve-user-data'), 'utf8'), 'untouched');
  } finally {await rm(temporary, {recursive: true, force: true});}
});
