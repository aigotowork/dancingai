/** Actual mounted HTTP and local providers exercise the same review consumer. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp, mkdir, writeFile, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createFeedback} from '@dancingai/feedback/node';
import {createProjectContractBinding} from '@dancingai/api/sdk/node';
import {HttpReviewProvider} from '../../dist/file-feedback/http-provider.js';
import {LocalReviewProvider} from '../../dist/file-feedback/local-provider.js';
import {ReviewSession} from '../../dist/file-feedback/experience/review-session.js';

async function fixture(t, storage = 'files') {
  const temp = await mkdtemp(join(tmpdir(), 'review-http-')), root = join(temp, 'server'), local = join(temp, 'local');
  await mkdir(root); await mkdir(local);
  for (const folder of [root, local]) await writeFile(join(folder, 'source.txt'), 'Original on disk.');
  const owner = await createFeedback({cwd: root, workspaceRoot: root, configFile: false, storage: storage === 'files' ? {kind: storage} : {kind: storage, database: join(temp, 'feedback.sqlite')}});
  const paths = []; let writes = 0, writable = true, readGate;
  const binding = createProjectContractBinding({basePath: '/mounted', projects: [{projectId: 'project', feedback: owner}], async authorize(request, project, effect, operation) {
    assert.equal(project, 'project');
    if (request.headers.authorization !== 'Bearer test-credential' || effect === 'write' && !writable) throw Object.assign(new Error('refused'), {status: 403});
    if (effect === 'write') writes++;
    if (operation === 'records.summaries' && readGate) {const gate = readGate; readGate = undefined; gate.entered.resolve(); await gate.release.promise;}
  }});
  const server = createServer((req, res) => {paths.push(req.url); void binding.handle(req, res).then(matched => {if (!matched) res.writeHead(404).end();}, () => res.destroy());});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const endpoint = `http://127.0.0.1:${server.address().port}/mounted`;
  t.after(async () => {binding.stopAdmission(); await binding.dispose(); await new Promise(resolve => server.close(resolve)); await owner.close(); await rm(temp, {recursive: true, force: true});});
  return {root, local, owner, endpoint, paths, writes: () => writes, deny: () => {writable = false;}, holdSummaries() {return readGate = {entered: Promise.withResolvers(), release: Promise.withResolvers()};}};
}
const material = text => ({name: 'editor-buffer.txt', text, source: {schema: 'harness.editor-buffer/1', dirty: true}});
const annotation = body => ({metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'file', ref: 'source.txt', selectors: [{type: 'text-quote', exact: 'Dirty selected text.'}]}}, content: body});

async function conformance(provider, file, consumeRecipe) {
  assert.equal(await provider.call('relative', {path: file}), 'source.txt');
  const imported = await provider.call('importMaterial', {directory: '.', material: material('Dirty selected text.')}); assert.equal(imported.ok, true);
  const draft = annotation('Review this selection.'); draft.metadata.resources = [imported.value.address];
  const created = await provider.call('create', {directory: '.', draft}); assert.equal(created.ok, true);
  const address = created.value.address;
  const context = await provider.call('context', {file, refresh: true}); assert.ok(!('error' in context.result));
  assert.equal(context.result.items.find(item => item.address === address).target.address, 'source.txt');
  const read = await provider.call('read', {address}); assert.equal(read.record.items[0].record.body.text, draft.content);
  assert.equal(read.record.items[0].record.metadata.target.selectors[0].exact, 'Dirty selected text.');
  const resources = await provider.call('resources', {owner: address}); assert.equal(resources.value.items[0].address, imported.value.address);
  assert.equal((await provider.call('readMaterial', {owner: address, address: imported.value.address})).text, 'Dirty selected text.');
  const output = await provider.call('importMaterial', {directory: '.', material: material('Agent result')});
  const reply = await provider.call('create', {directory: '.', draft: {metadata: {schema: 'feedback-response', reply_to: address, outputs: [output.value.address]}, content: 'Processed.'}}); assert.equal(reply.ok, true);
  const replies = await provider.call('responses', {address}); assert.equal(replies.items[0].address, reply.value.address);
  assert.equal((await provider.call('resources', {owner: reply.value.address})).value.items[0].address, output.value.address);
  assert.equal((await provider.call('status', {address, status: 'addressed'})).ok, true);
  assert.equal((await provider.call('read', {address})).record.items[0].record.metadata.status, 'addressed');
  const recipe = await provider.readingRecipe(address); assert.ok(recipe.includes(address));
  if (consumeRecipe) await consumeRecipe(recipe);
  await provider.close(); assert.equal(provider.hasExited, true);
  await assert.rejects(provider.call('read', {address}), /closed|关闭/);
}

for (const storage of ['files', 'sqlite']) test(`HTTP ${storage} serves the complete native review workflow at a mount with a separate local source root`, async t => {
  const f = await fixture(t, storage), provider = await HttpReviewProvider.open({endpoint: f.endpoint, projectId: 'project', root: f.local, token: 'test-credential'});
  t.after(() => provider.close());
  assert.equal(provider.files, undefined);
  await assert.rejects(provider.call('relative', {path: join(f.local, '..', 'outside.txt')}), /不在/);
  await conformance(provider, join(f.local, 'source.txt'), async command => {
    // Execute the copied shell command through the actual unified CLI host.
    const cli = fileURLToPath(new URL('../../../cli/src/cli.mjs', import.meta.url));
    const {stdout} = await promisify(execFile)('/bin/sh', ['-c', 'dancingai() { "$RECIPE_NODE" "$RECIPE_CLI" "$@"; }; ' + command], {
      env: {...process.env, RECIPE_NODE: process.execPath, RECIPE_CLI: cli, DANCINGAI_TOKEN: 'test-credential'},
    });
    assert.equal(JSON.parse(stdout).items[0].record.content, 'Review this selection.');
  });
  assert.ok(f.paths.every(path => path.startsWith('/mounted/api/contracts/projects/project/')));
  assert.equal(await readFile(join(f.local, 'source.txt'), 'utf8'), 'Original on disk.');
});

test('the local IPC provider consumes the same review projection, including Response output resources', async t => {
  const root = await mkdtemp(join(tmpdir(), 'review-local-contract-')); t.after(() => rm(root, {recursive: true, force: true}));
  await writeFile(join(root, 'source.txt'), 'Original on disk.');
  const provider = await LocalReviewProvider.open(process.execPath, root, () => ({})); t.after(() => provider.close());
  await conformance(provider, join(root, 'source.txt'));
});

test('HTTP refuses before effect and preserves a lost write result without replay; close drains the composite operation', async t => {
  const f = await fixture(t);
  await assert.rejects(HttpReviewProvider.open({endpoint: f.endpoint, projectId: 'project', root: f.local, token: 'wrong'}));
  const reached = Promise.withResolvers(), release = Promise.withResolvers(); let drop = true, dispatched = 0;
  const provider = await HttpReviewProvider.open({endpoint: f.endpoint, projectId: 'project', root: f.local, token: 'test-credential', fetch: async (request, init) => {
    const response = await fetch(request, init);
    if (request.url.endsWith('/annotations/create') && drop) {
      dispatched++; drop = false; await response.arrayBuffer(); reached.resolve(); await release.promise; throw new Error('Reply lost after server saved');
    }
    return response;
  }}); t.after(() => provider.close());
  const saving = provider.call('create', {directory: '.', draft: annotation('Lost reply')});
  await reached.promise;
  const closing = provider.close(); let closed = false; void closing.then(() => {closed = true;});
  await new Promise(resolve => setImmediate(resolve)); assert.equal(closed, false);
  release.resolve(); await assert.rejects(saving, error => error.code === 'OUTCOME_UNKNOWN'); await closing;
  assert.equal(dispatched, 1);
  const saved = await f.owner.listDirectory({directory: '.', schema: 'feedback-annotation'}); assert.equal(saved.items.length, 1);
  f.deny();
  const denied = await HttpReviewProvider.open({endpoint: f.endpoint, projectId: 'project', root: f.local, token: 'test-credential'}); t.after(() => denied.close());
  const before = f.writes(), result = await denied.call('create', {directory: '.', draft: annotation('Refused')});
  assert.equal(result.ok, false); assert.equal(result.effect, 'none'); assert.equal(f.writes(), before);
});

const disposable = () => ({dispose() {}});
class EventEmitter {listeners = new Set(); event = fn => {this.listeners.add(fn); return {dispose: () => this.listeners.delete(fn)};}; fire(value) {for (const fn of this.listeners) fn(value);} dispose() {this.listeners.clear();}}
const uri = path => ({scheme: 'file', fsPath: path, toString: () => pathToFileURL(path).href});
test('ReviewSession switches provider and credential generations, keeps original bytes and never acquires Node for HTTP', async t => {
  const f = await fixture(t), changed = new EventEmitter(), secretChanged = new EventEmitter(); let kind = 'http', runtimes = 0;
  const document = {uri: uri(join(f.local, 'source.txt')), getText: () => 'Dirty selected text.', isDirty: true, isUntitled: false, languageId: 'plaintext', version: 1};
  const copied = [], opened = [];
  const api = {EventEmitter, CancellationTokenSource: class {token = {}; cancel() {} dispose() {}}, env: {uiKind: 1, clipboard: {writeText: async text => copied.push(text)}}, UIKind: {Desktop: 1}, Uri: {file: uri, parse: value => uri(fileURLToPath(value))},
    window: {activeTextEditor: {document}, onDidChangeActiveTextEditor: disposable, onDidChangeWindowState: disposable, showTextDocument: async doc => opened.push(doc)},
    workspace: {isTrusted: true, workspaceFolders: [{name: 'local', uri: uri(f.local)}], getWorkspaceFolder: () => ({uri: uri(f.local)}), textDocuments: [document],
      getConfiguration: namespace => ({get: (key, fallback) => namespace === 'icomment.feedback' ? ({provider: kind, endpoint: f.endpoint, projectId: 'project'})[key] ?? fallback : fallback, inspect: () => undefined}),
      onDidChangeConfiguration: changed.event, onDidSaveTextDocument: disposable, onDidChangeTextDocument: disposable, openTextDocument: async options => {assert.equal(typeof options, 'object'); return options;}}};
  const context = {subscriptions: [], secrets: {get: async () => 'test-credential', onDidChange: secretChanged.event}};
  const session = new ReviewSession(api, context, {runtimeExecutable: () => {runtimes++; return process.execPath;}}); t.after(() => session.close());
  await session.begin(); assert.equal(runtimes, 0); assert.equal(session.snapshot().provider.kind, 'http');
  const draft = await session.prepareFileDraft(document, 'Remote review.'); await session.saveDraft(draft, draft.body); assert.equal(draft.state, 'saved');
  assert.equal(session.sourceFor(draft.address), document.uri.fsPath); assert.equal(session.recordCarrier(draft.address), undefined);
  const resources = await session.originalResources(draft.address); assert.equal((await session.readOriginal(draft.address, resources.items[0].address)).text, document.getText());
  await session.openRecord(draft.address); assert.ok(opened[0].content.includes('Remote review.'));
  await session.copyReadingRecipe(draft.address); assert.ok(copied[0].includes('--endpoint')); assert.ok(!copied[0].includes('test-credential'));
  const reply = await session.replyDraft(draft.address, 'Handled'); reply.materials = [material('Output')]; await session.saveDraft(reply, reply.body);
  assert.equal((await session.originalResources(reply.address)).field, 'outputs');
  const old = await session.prepareFileDraft(document, 'Do not redirect');
  secretChanged.fire({key: 'icomment.feedback.http:changed'});
  await assert.rejects(session.saveDraft(old, old.body), /先前评审范围/);
  await session.begin(); assert.equal(runtimes, 0);
  const gate = f.holdSummaries(), oldRead = session.refresh(); await gate.entered.promise;
  kind = 'files'; changed.fire({affectsConfiguration: key => key === 'icomment.feedback'});
  const switching = session.begin(); gate.release.resolve(); await Promise.all([oldRead, switching]);
  assert.equal(runtimes, 1); assert.equal(session.snapshot().provider.kind, 'files');
  assert.equal(session.snapshot().current.result.items.length, 0, 'late remote observations cannot populate the new local scope');
  assert.equal((await session.prepareFileDraft(document, 'Local now')).generation, session.snapshot().generation);
});
