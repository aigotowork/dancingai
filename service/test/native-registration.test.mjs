import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {createHostedApi, inspectHostedAccountMigration} from '@dancingai/api/hosted';

const run = promisify(execFile);
const entry = fileURLToPath(new URL('../run.mjs', import.meta.url));

test('a stopped account host can admit a new Native project without replacing existing projects', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dancingai-native-registration-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const data = join(root, 'data'), configurationDirectory = join(root, 'private');
  const ui = join(root, 'ui');
  await mkdir(configurationDirectory);
  await mkdir(ui);
  await writeFile(join(ui, 'index.html'), '<html><body>Fixture</body></html>');

  const origin = 'https://native.example.test';
  const configuration = {server: {id: 'fixture', name: 'Fixture'}, projects: []};
  const env = {...process.env, INSPECTION_CENTRAL_DATA: data, INSPECTION_CENTRAL_PRIVATE: configurationDirectory};
  const admin = (...args) => run(process.execPath, [entry, ...args], {env, timeout: 15_000});
  const writePrivate = async (name, value) => {
    const path = join(configurationDirectory, name);
    await writeFile(path, JSON.stringify(value));
    return path;
  };

  await writePrivate('projects.json', {publicOrigin: origin, ...configuration});
  const secrets = {FIXTURE_SUBMIT: 's'.repeat(64), FIXTURE_MANAGE: 'm'.repeat(64)};
  await writePrivate('project-secrets.json', secrets);
  await admin('init');
  await admin('migrate');
  await admin('bootstrap', await writePrivate('bootstrap.json', {
    id: 'fixture', name: 'Native fixture', serverOrigin: origin, reviewLabel: 'Review',
    developers: [{id: 'developer', principalId: 'developer', origin}],
  }));
  const {projectId} = JSON.parse(await readFile(join(configurationDirectory, 'fixture.bootstrap.json'), 'utf8'));
  const host = await createHostedApi({workbench: {directory: ui}, logger() {},
    managed: {configuration, dataDirectory: data, adminPassword: 'disposable-native-registration-password', resolveSecret: ref => secrets[ref]}});
  await host.close();

  const project = {id: projectId, name: 'Native fixture', inspection: true, allowedOrigins: [origin],
    credentials: {submit: 'FIXTURE_SUBMIT', manage: 'FIXTURE_MANAGE'}};
  const inspect = () => inspectHostedAccountMigration({dataDirectory: data, configuration, resolveSecret: ref => secrets[ref]});
  const unknown = await writePrivate('unknown.json', {...project, id: 'unknown'});
  await assert.rejects(admin('register-native-project', unknown), {code: 1});
  assert.deepEqual((await inspect()).projects, []);

  const input = await writePrivate('project.input.json', project);
  assert.match((await admin('register-native-project', input)).stdout, /Native project registered/);
  const report = await inspect();
  assert.deepEqual(report.projects.map(({id, inspection}) => ({id, inspection})), [{id: projectId, inspection: true}]);
  await assert.rejects(admin('register-native-project', input), {code: 1});
  assert.deepEqual(await inspect(), report);
});
