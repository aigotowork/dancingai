import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, mkdir, copyFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, basename, resolve, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {createFeedback} from '@dancingai/feedback/node';
import {createAuthenticatedFeedbackBindings} from '@dancingai/api/feedback/node';

test('public portable build manifest supplies the complete independent runtime source closure', async t => {
  const entry = fileURLToPath(import.meta.resolve('@dancingai/api/feedback/bindings-build-source'));
  const manifest = JSON.parse(await readFile(new URL(import.meta.resolve('@dancingai/api/feedback/bindings-build-inputs')), 'utf8'));
  const root = await mkdtemp(join(tmpdir(), 'portable-build-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const target = join(root, basename(dirname(entry)));
  const selectedSources = new Set(manifest.files.map(file => resolve(target, file)));
  assert.equal(selectedSources.size, manifest.files.length, 'Copied source paths are unique');
  for (const file of manifest.files) {
    const destination = resolve(target, file);
    assert.ok(destination.startsWith(root + '/'));
    await mkdir(dirname(destination), {recursive: true});
    await copyFile(resolve(dirname(entry), file), destination);
  }
  const result = await build({absWorkingDir: root, entryPoints: [resolve(target, manifest.entry)], bundle: true, packages: 'external', platform: manifest.platform, format: manifest.format, target: manifest.target, write: false, metafile: true});
  const output = Object.values(result.metafile.outputs)[0];
  assert.deepEqual([...new Set(output.imports.map(item => item.path).filter(path => !path.startsWith('node:')))].sort(), manifest.externalPackages.toSorted());
  // These are the concrete runtime imports of the hosted composition. An independently
  // copied public build must provide them, not rely on the API checkout at runtime.
  for (const name of ['createAuthenticatedFeedbackBindings', 'createProjectContractBinding', 'createFeedbackServiceBinding', 'createContextBinding', 'readWorkbenchAssets', 'isServiceOrigin', 'parseServiceEndpoint', 'normalizeServiceBasePath', 'createServiceLayout', 'SERVICE_PROTOCOL', 'renderWorkbenchBootstrap', 'createServiceLocator']) {
    assert.ok(output.exports.includes(name), 'Missing public hosted runtime input: ' + name);
  }
  const runtimeSources = new Set(Object.keys(result.metafile.inputs).map(file => resolve(root, file)));
  assert.ok(runtimeSources.has(resolve(target, manifest.entry)), 'The selected entry is a runtime bundle input');
  for (const file of runtimeSources) assert.ok(selectedSources.has(file), 'Unselected runtime source: ' + file);
});

for (const operation of ['handle', 'authorize']) test(`portable Context ${operation} drains admitted credential verification before providers close`, async t => {
  const root = await mkdtemp(join(tmpdir(), 'portable-drain-'));
  const owner = await createFeedback({storage: {kind: 'files'}, cwd: root, workspaceRoot: root, configFile: false});
  t.after(async () => {await owner.close(); await rm(root, {recursive: true, force: true});});
  let entered, release;
  const waiting = new Promise(resolve => {entered = resolve;});
  const gate = new Promise(resolve => {release = resolve;});
  const service = {async authenticate() {entered(); await gate; return {principalId: 'reader', projectId: 'project'};}, auth: {async check() {}}, projects: {async get() {return {allowedOrigins: ['https://subject.example']};}}};
  const {context, feedbackService} = createAuthenticatedFeedbackBindings({inspection: {service}, server: {id: 'server', name: 'Server'}, publicOrigin: 'https://central.example', projectId: 'project', space: {id: 'one', name: 'One', feedback: owner, directory: '.'}, allowedOrigins: ['https://subject.example']});
  const request = {url: '/api/v1/context/read?resourceAddress=contexts/missing', method: 'GET', headers: {origin: 'https://subject.example', authorization: 'Bearer credential'}, rawHeaders: ['Authorization', 'Bearer credential'], resume() {}};
  const response = {setHeader() {}, end() {}, statusCode: 0};
  const work = operation === 'handle' ? context.handle(request, response) : context.authorize(request);
  await waiting;
  context.stopAdmission(); let drained = false;
  const closing = context.whenDrained().then(() => {drained = true;});
  await new Promise(resolve => setImmediate(resolve)); assert.equal(drained, false);
  release(); await work; await closing; if (operation === 'handle') assert.equal(response.statusCode, 503);
  await context.dispose(); feedbackService.stopAdmission(); await feedbackService.dispose();
});
