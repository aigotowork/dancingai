import assert from 'node:assert/strict';
import test from 'node:test';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {createServer, request} from 'node:http';
import {mkdtemp, mkdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServerServiceFoundation, createSqliteRepositories, migrateSqliteRepositories} from '@dancingai/api/inspection/node';
import {createHostedApi} from '@dancingai/api/hosted';

async function directories(t) {
  const root = await mkdtemp(join(tmpdir(), 'central-logging-'));
  const data = join(root, 'data'), privateDirectory = join(root, 'private');
  await mkdir(data); await mkdir(privateDirectory);
  t.after(() => rm(root, {recursive: true, force: true}));
  return {root, data, privateDirectory};
}
function start(t, paths, command = 'serve') {
  const child = spawn(process.execPath, [...process.execArgv.filter(arg => !arg.startsWith('--test')),
    fileURLToPath(new URL('../run.mjs', import.meta.url)), command], {
    env: {...process.env, NODE_NO_WARNINGS: '1', INSPECTION_CENTRAL_DATA: paths.data, INSPECTION_CENTRAL_PRIVATE: paths.privateDirectory},
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '', stderr = '';
  child.stdout.on('data', chunk => {stdout += chunk;}); child.stderr.on('data', chunk => {stderr += chunk;});
  t.after(async () => {if (child.exitCode === null && child.signalCode === null) {child.kill('SIGKILL'); await once(child, 'close');}});
  return {child, events: () => [...stdout.split('\n').slice(0, -1), ...stderr.split('\n').slice(0, -1)].filter(Boolean).map(line => JSON.parse(line)), output: () => stdout + stderr};
}

test('product startup failure reports the actual private-configuration stage and safe source context', async t => {
  const paths = await directories(t);
  const process = start(t, paths);
  const [code] = await once(process.child, 'close', {signal: AbortSignal.timeout(10000)});
  assert.equal(code, 1);
  const failure = process.events().find(event => event.event === 'central.failed');
  assert.equal(failure.component, 'inspection-central'); assert.equal(failure.stage, 'private-configuration');
  assert.equal(failure.code, 'ENOENT');
  assert(failure.frames.length > 0); // Relocated candidates retain known Node frames; unknown absolute roots stay redacted.
  assert(!process.output().includes(paths.root)); assert(!process.output().includes('operator.secret'));
});

test('product announces readiness, stays quiet on health, and closes once on SIGTERM', async t => {
  const reserve = createServer();
  try {reserve.listen(8822, '0.0.0.0'); await once(reserve, 'listening');}
  catch (error) {if (error.code === 'EADDRINUSE') {t.skip('product port 8822 is already owned'); return;} throw error;}
  await new Promise(resolve => reserve.close(resolve));
  const paths = await directories(t);
  const filename = join(paths.data, 'service.sqlite'); await migrateSqliteRepositories({filename});
  const operatorSecret = 'disposable-product-logging-operator-secret-32-characters';
  const foundation = () => ({repositories: createSqliteRepositories({filename}), operatorSecret});
  const seed = createServerServiceFoundation(foundation()); await seed.open();
  const project = await seed.projects.create(seed.authenticateOperator(operatorSecret), {name: 'Logging', mutationId: 'logging', allowedOrigins: ['http://localhost:5173']});
  await seed.dispose();
  const workspaceRoot = join(paths.data, 'workspace'); await mkdir(workspaceRoot);
  const projects = [{projectId: project.id, database: join(paths.data, 'feedback.sqlite'), workspaceRoot}];
  const initial = await createHostedApi({inspection: {mode: 'hosted', profile: 'durable-v1', foundation: foundation()}, projects, logger() {}});
  await initial.close();
  await writeFile(join(paths.privateDirectory, 'operator.secret'), operatorSecret);
  await writeFile(join(paths.privateDirectory, 'hosted.json'), JSON.stringify({publicOrigin: 'https://logging.example.test', projects}));
  await writeFile(join(paths.privateDirectory, 'operations.json'), JSON.stringify({blob: {kind: 'filesystem', directory: join(paths.data, 'private-assets')}, worker: false}));
  const process = start(t, paths);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('product readiness deadline')), 10000);
    const inspect = () => {if (process.events().some(event => event.event === 'central.ready')) {clearTimeout(timer); resolve();}};
    process.child.stdout.on('data', inspect);
    process.child.once('close', () => {clearTimeout(timer); reject(Error('product exited before readiness'));});
  });
  const status = await new Promise((resolve, reject) => {
    const call = request({host: '127.0.0.1', port: 8822, path: '/health', headers: {host: 'logging.example.test'}}, response => {
      response.resume(); response.once('end', () => resolve(response.statusCode));
    }); call.once('error', reject); call.end();
  });
  assert.equal(status, 200);
  const probe = start(t, paths, 'health');
  assert.equal((await once(probe.child, 'close', {signal: AbortSignal.timeout(10000)}))[0], 0);
  assert.equal(probe.output(), '');
  const closed = once(process.child, 'close', {signal: AbortSignal.timeout(10000)}); process.child.kill('SIGTERM');
  const [code, signal] = await closed; assert.equal(code, 0); assert.equal(signal, null);
  const events = process.events();
  assert.equal(events.filter(event => event.event === 'central.ready').length, 1);
  assert(events.some(event => event.event === 'host.ready' && event.port === 8822));
  assert.equal(events.find(event => event.event === 'central.signal').reason, 'SIGTERM');
  assert.equal(events.filter(event => event.event === 'host.closed').length, 1);
  assert(!events.some(event => event.route === 'health' || event.level === 'error'));
  assert(!process.output().includes(operatorSecret)); assert(!process.output().includes(paths.root));
});
