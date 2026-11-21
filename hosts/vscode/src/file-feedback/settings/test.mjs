/** @aiPurpose Exercise native settings actions with counted controls and the real shared ReviewSession/Node child in disposable directories. */
import assert from 'node:assert/strict';
import {mkdtemp, readFile, readdir, realpath, rm, writeFile, symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL, fileURLToPath} from 'node:url';
import test from 'node:test';
import {createReviewSettings} from '../../../dist/file-feedback/settings/index.js';
import {inspectReviewRuntime} from '../../../dist/file-feedback/settings/runtime.js';
import {ReviewSession} from '../../../dist/file-feedback/experience/review-session.js';

class EventEmitter {
  listeners = new Set();
  event = listener => {this.listeners.add(listener); return {dispose: () => this.listeners.delete(listener)};};
  fire(value) {for (const listener of this.listeners) listener(value);}
  dispose() {this.listeners.clear();}
}
const subscription = () => ({dispose() {}});
const uri = path => ({scheme: 'file', fsPath: path, toString: () => pathToFileURL(path).href});
async function fixture(run, runtime = process.execPath) {
  const root = await mkdtemp(join(tmpdir(), 'review-settings-')), file = join(root, 'report.md');
  await writeFile(file, 'A real source document.\n');
  const controls = [], choices = [], dialogs = [], updates = [], errors = [], opened = [], copied = [], commands = new Map();
  let userRuntime = runtime;
  const document = {uri: uri(file), getText: () => 'A real source document.\n', isDirty: false, version: 1};
  const api = {
    EventEmitter, CancellationTokenSource: class {token = {isCancellationRequested: false}; cancel() {this.token.isCancellationRequested = true;} dispose() {}},
    UIKind: {Desktop: 1}, ConfigurationTarget: {Global: 1}, env: {uiKind: 1, clipboard: {async writeText(value) {copied.push(value);}}},
    Uri: {file: uri, parse: value => uri(fileURLToPath(value))},
    commands: {registerCommand(name, callback) {commands.set(name, callback); return {dispose: () => commands.delete(name)};}, async executeCommand() {}},
    window: {
      activeTextEditor: {document}, onDidChangeActiveTextEditor: subscription, onDidChangeWindowState: subscription,
      async showQuickPick(items, options) {
        controls.push({items, options});
        assert.ok(choices.length, `Unexpected picker: ${options.title}`);
        const chosen = choices.shift();
        if (typeof chosen === 'function') return chosen(items);
        if (chosen === undefined) return undefined;
        const result = items.find(item => item.action === chosen);
        assert.ok(result, `Missing choice ${chosen}: ${options.title}`); return result;
      },
      async showOpenDialog() {return dialogs.shift();},
      async showErrorMessage(message) {errors.push(message);},
      async showWarningMessage(message) {errors.push(message);},
      async showInformationMessage(message) {errors.push(message);},
      async showTextDocument(value) {opened.push(value.uri.fsPath);},
    },
    workspace: {
      isTrusted: true, workspaceFolders: [{name: 'review', uri: uri(root)}], textDocuments: [document],
      getWorkspaceFolder: () => ({uri: uri(root)}),
      onDidSaveTextDocument: subscription, onDidChangeTextDocument: subscription,
      getConfiguration: () => ({inspect: () => ({globalValue: userRuntime, workspaceValue: join(root, 'untrusted-node')}), update: async (...args) => {updates.push(args); userRuntime = args[1];}}),
      openTextDocument: async value => ({uri: value, getText: () => readFile(value.fsPath, 'utf8')}),
    },
  };
  const context = {subscriptions: []};
  const session = new ReviewSession(api, context, {runtimeExecutable: () => {if (!userRuntime) throw new Error('No User runtime'); return userRuntime;}});
  const settings = createReviewSettings(api, context, session);
  try {await run({root, file, session, settings, choices, dialogs, updates, errors, opened, copied, controls, commands});}
  finally {settings.dispose(); await session.close(); await rm(root, {recursive: true, force: true});}
}

test('activation is quiet; runtime cancellation ignores project setting and writes nothing', () => fixture(async state => {
  assert.equal(state.session.snapshot().readiness, 'idle'); assert.equal(state.controls.length, 0);
  state.choices.push('select'); state.dialogs.push(undefined);
  await state.commands.get('icomment.files.setupRuntime')();
  assert.deepEqual(state.updates, []); assert.deepEqual(state.errors, []);
  assert.deepEqual(await readdir(state.root), ['report.md']);
}, null));

test('real shared session preview/cancel has no config effects or business reads', () => fixture(async state => {
  state.choices.push('placement', 'root', 'central', 'yaml', 'copy', 'cancel', undefined);
  await state.settings.open();
  assert.deepEqual(state.errors, []); assert.deepEqual(state.updates, []);
  assert.deepEqual(await readdir(state.root), ['report.md']);
  assert.equal(state.session.snapshot().current.state, 'idle'); assert.equal(state.session.snapshot().all.state, 'idle');
  const preview = state.controls.find(control => control.options.title.startsWith('路径预览'));
  assert.equal(preview.items[0].description, 'annotation-example.yaml');
  assert.equal(preview.items[0].detail, '目标：.icomments/annotation-example.yaml');
  assert.equal(preview.options.title, '路径预览 · 原文 report.md');
  assert.match(state.copied[0], /根目录：.*\n配置：.*\.icomment\.yaml\n原文：.*report\.md\n目标：.*\.icomments\/annotation-example\.yaml/);
}));

test('explicit save affects next real comment and unknown config remains repairable through same child', () => fixture(async state => {
  state.choices.push('placement', 'root', 'hidden', 'yaml', 'save', undefined);
  await state.settings.open();
  assert.deepEqual(state.errors, []);
  const path = join(state.root, '.icomment.yaml');
  assert.match(await readFile(path, 'utf8'), /format: yaml/);
  await state.session.addComment('file');
  const draft = state.session.allDrafts()[0];
  await state.session.saveDraft(draft, 'Save through the same session.\n');
  assert.equal(draft.state, 'saved'); assert.match(draft.address, /^\.icomment-annotation-.*\.yaml$/);
  assert.match(await readFile(join(state.root, draft.address), 'utf8'), /Save through the same session/);
  const invalid = '# keep this\nschema: icomment-workspace\nunknown: preserve\n';
  await writeFile(path, invalid);
  state.choices.push('placement', 'open');
  await state.settings.open();
  assert.deepEqual(state.opened, [await realpath(path)]); assert.deepEqual(state.errors, []);
  assert.equal(await readFile(path, 'utf8'), invalid);
}));

test('runtime confirmation cancel is inert and explicit save uses User target only', () => fixture(async state => {
  state.dialogs.push([uri(process.execPath)]); state.choices.push('select', 'cancel');
  await state.commands.get('icomment.files.setupRuntime')();
  assert.deepEqual(state.updates, []);
  state.dialogs.push([uri(process.execPath)]); state.choices.push('select', 'save');
  await state.commands.get('icomment.files.setupRuntime')();
  assert.equal(state.updates.length, 1); assert.equal(state.updates[0][0], 'runtimeExecutable'); assert.equal(state.updates[0][2], 1);
  assert.equal(state.session.snapshot().readiness, 'idle'); assert.deepEqual(state.errors, []);
}, null));

test('malformed configuration at startup exposes its original repair path without business reads', () => fixture(async state => {
  const path = join(state.root, '.icomment.yaml'), original = 'schema: [broken';
  await writeFile(path, original);
  state.choices.push('placement', 'open');
  await state.settings.open();
  assert.deepEqual(state.errors, []); assert.deepEqual(state.opened, [await realpath(path)]);
  assert.equal(await readFile(path, 'utf8'), original);
  assert.equal(state.session.snapshot().current.state, 'idle');
}));

test('project executables and project aliases are rejected before execution', () => fixture(async state => {
  const program = join(state.root, 'node');
  await writeFile(program, '#!/bin/sh\nexit 99\n', {mode: 0o755});
  await assert.rejects(inspectReviewRuntime(program, [state.root]), /不能执行/);
  const linked = join(state.root, 'linked-node'); await symlink(process.execPath, linked);
  await assert.rejects(inspectReviewRuntime(linked, [state.root]), /不能执行/);
}));
