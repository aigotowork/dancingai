/** @aiPurpose Check navigation's finite actions and coverage without emitting or rebuilding the shared Editor. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from '../../node_modules/typescript/lib/typescript.js';

async function sourceUrl(path, substitutions = []) {
  let source = await readFile(new URL(path, import.meta.url), 'utf8');
  for (const [from, to] of substitutions) source = source.replace(from, to);
  const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  return `data:text/javascript;base64,${Buffer.from(output).toString('base64')}`;
}
const modelUrl = await sourceUrl('../../src/file-feedback/navigation/model.ts');
const { reviewNodes, allReadSummary } = await import(modelUrl);
const { createReviewNavigation } = await import(await sourceUrl('../../src/file-feedback/navigation/index.ts', [['./model.js', modelUrl]]));
const manifest = JSON.parse(await readFile(new URL('../../extension/package.json', import.meta.url), 'utf8'));
const response = (items = [], complete = true, truncated = false) => ({ items, coverage: { complete, truncated, nearby: false }, diagnostics: [], relations: { validity: 'valid' },
  evidence: {diagnostics:{total:0,omitted:0,shortened:0},omissions:{total:0,omitted:0,shortened:0,samples:[]},sources:{total:0,omitted:0,shortened:0,samples:[]},context:{kind:'complete',text:'{}',totalBytes:2}},
  presentation:{itemTotal:items.length,itemsOmitted:0,moreAvailable:truncated} });
const opinion = (address, status = 'open', content = '请补充样本') => ({kind: 'summary', address, schema: 'feedback-annotation', model: 'supported', status, preview: {text: content, truncated: false}, omittedFields: [], applicability: 'direct', target: {resolution: 'resolved', address:'report.md', kind:'file', label:'report.md'}});
const snapshot = (extra = {}) => ({ generation: 1, readiness: 'ready', root: '/work/research', source: { uri: 'file:///work/research/report.md', absolutePath: '/work/research/report.md', label: 'report.md' }, current: { state: 'available', result: response(), limit: 50 }, all: { state: 'idle', limit: 50 }, ...extra });

test('projection keeps summaries, unknown statuses and original identities across reads', () => {
  const items = [opinion('one.md'), opinion('two.md', '__proto__'), { ...opinion('scope.md', 'resolved'), applicability: 'scope', target: { resolution: 'resolved', address: 'chapters' } }];
  const initial = snapshot({ current: { state: 'available', result: response(items), limit: 50 } });
  const nodes = reviewNodes(initial);
  assert.equal(nodes[1].children[0].label, '待处理  请补充样本');
  assert.equal(nodes[1].children[1].label, '__proto__  请补充样本');
  assert.equal(nodes[2].children[0].description, 'chapters');
  const loading = reviewNodes({ ...initial, current: { ...initial.current, state: 'loading' } });
  assert.equal(loading[1].children[1].id, nodes[1].children[0].id);
  assert.match(loading[1].children[0].label, /正在读取/);
  assert.equal(nodes[3].description, '按需加载');
  const emptyAction = reviewNodes(snapshot())[1].children.find(row => row.command === 'icomment.files.createWhole');
  assert.match(emptyAction.label, /评论整个文件/);
});

test('all-feedback exposes loaded count, partial coverage and only truthful load-more', () => {
  const state = snapshot({ all: { state: 'partial', result: response([opinion('one.md')], false, true), limit: 1 } });
  const all = reviewNodes(state)[3];
  assert.equal(all.description, '已加载 1 条 · 刷新可更新');
  assert(all.children.some(node => node.label === '仅显示部分结果'));
  assert.equal(all.children.at(-1).command, 'icomment.files.loadMore');
  assert.deepEqual(allReadSummary(state), { loaded: 1, more: true });
  const failed = snapshot({ all: { state: 'error', result: { error: { code: 'read', message: '无法读取' } }, limit: 50 } });
  const rows = reviewNodes(failed)[3].children;
  assert(rows.some(row => row.command === 'icomment.files.showAll'));
  assert(!rows.some(row => /没有意见/.test(row.label)));
  assert(!allReadSummary(failed).more);
});

test('idle remains empty for native welcome; setup and failed reads never claim an empty successful scan', () => {
  assert.deepEqual(reviewNodes(snapshot({ readiness: 'idle', root: undefined })), []);
  const setup = reviewNodes(snapshot({ readiness: 'needsSetup', message: '请选择运行环境' }));
  assert(setup.some(row => row.command === 'icomment.files.settings'));
  const failed = reviewNodes(snapshot({ current: { state: 'error', result: { error: { code: 'bad', message: '配置有误' } }, limit: 50 } }));
  assert(failed[1].children.some(row => row.command === 'icomment.files.refresh'));
  assert(!failed[1].children.some(row => /还没有文件意见/.test(row.label)));
});

class Emitter {
  listeners = new Set();
  event = callback => { this.listeners.add(callback); return { dispose: () => this.listeners.delete(callback) }; };
  fire(value) { for (const callback of this.listeners) callback(value); }
  dispose() { this.listeners.clear(); }
}
class Uri {
  constructor(value) { this.value = value; this.scheme = value.split(':')[0]; }
  toString() { return this.value; }
  static joinPath(base, path) { return new Uri(`${base}/${path}`); }
}
function fixture(initial = snapshot()) {
  let state = initial;
  const calls = [], commands = new Map(), contextKeys = new Map(), changed = new Emitter(), visibility = new Emitter(), expansion = new Emitter();
  const view = { visible: false, reveal: async (...args) => calls.push(['reveal', ...args]), onDidChangeVisibility: visibility.event, onDidExpandElement: expansion.event, dispose() { this.disposed = true; } };
  const selection = new Emitter(), activeEditor = new Emitter();
  let provider, pick;
  const api = {
    Uri, EventEmitter: Emitter, TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } },
    ThemeIcon: class { constructor(id) { this.id = id; } }, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    commands: {
      registerCommand: (name, action) => { assert(!commands.has(name)); commands.set(name, action); return { dispose: () => commands.delete(name) }; },
      executeCommand: async (name, ...args) => { if (name === 'setContext') contextKeys.set(...args); else { calls.push([name, ...args]); return commands.get(name)?.(...args); } },
    },
    window: {
      activeTextEditor: { document: { uri: new Uri('file:///active.md') }, selection: { isEmpty: false } },
      createTreeView: (id, options) => { assert.equal(id, 'icomment.review'); provider = options.treeDataProvider; return view; },
      showQuickPick: async choices => choices.find(choice => choice.action === pick),
      showErrorMessage: async message => calls.push(['error', message]),
      onDidChangeTextEditorSelection: selection.event, onDidChangeActiveTextEditor: activeEditor.event,
    },
  };
  const session = { snapshot: () => state, onDidChange: changed.event };
  for (const name of ['begin', 'selectScope', 'refresh', 'loadAll', 'addComment', 'openDiscussion', 'openRecord', 'copyReadingRecipe', 'close']) session[name] = async (...args) => { calls.push([name, ...args]); };
  const context = { subscriptions: [], extensionUri: new Uri('file:///extension') };
  const ui = createReviewNavigation(api, context, session, { openSettings: async () => calls.push(['settings']) });
  return { calls, commands, contextKeys, view, provider, ui, visibility, expansion, selection, session,
    choose: value => { pick = value; }, update: value => { state = value; changed.fire(value); } };
}

test('native shell is quiet on idle activation and routes the clicked resource without consulting active editor', async () => {
  const f = fixture(snapshot({ readiness: 'idle' }));
  assert.deepEqual(f.calls, []);
  f.visibility.fire({ visible: true });
  assert.deepEqual(f.calls, []);
  const clicked = new Uri('file:///other/clicked.md');
  await f.commands.get('icomment.files.createWhole')(clicked);
  await f.commands.get('icomment.files.createDirectory')(new Uri('file:///other/directory'));
  assert.deepEqual(f.calls, [['addComment', 'file', clicked.toString()], ['addComment', 'directory', 'file:///other/directory']]);
  f.update(snapshot());
  const root = f.provider.getChildren()[0];
  await f.commands.get('icomment.files.createProject')(root);
  assert.deepEqual(f.calls.at(-1), ['addComment', 'project', '/work/research']);
  assert.equal(f.provider.getTreeItem(root).command.command, 'icomment.files.scopeSettings');
  f.ui.dispose(); f.ui.dispose();
  assert.equal(f.commands.size, 0);
  assert.equal(f.contextKeys.get('icomment.review.readiness'), 'closed');
  assert(!f.calls.some(call => call[0] === 'close'));
});

test('refresh keeps focus; only explicit all expansion loads all and help actions are real', async () => {
  const f = fixture();
  const all = f.provider.getChildren().find(node => node.context === 'review.all');
  f.update(snapshot());
  f.selection.fire({});
  assert(!f.calls.some(call => call[0] === 'reveal' || call[0] === 'loadAll'));
  f.expansion.fire({ element: all });
  assert(f.calls.some(call => call[0] === 'loadAll'));
  f.choose('settings'); await f.commands.get('icomment.files.help')();
  assert.deepEqual(f.calls.at(-1), ['settings']);
  f.choose('guide'); await f.commands.get('icomment.files.help')();
  assert.equal(f.calls.at(-1)[0], 'markdown.showPreview');
  assert.equal(f.calls.at(-1)[1].toString(), 'file:///extension/getting-started.md');
  f.ui.dispose();
});

test('explicit start still opens the setup repair surface after missing runtime rejects', async () => {
  const f = fixture(snapshot({ readiness: 'idle' }));
  f.session.begin = async () => { f.update(snapshot({ readiness: 'needsSetup', message: '请选择运行环境' })); throw new Error('未设置 Node'); };
  await f.commands.get('icomment.files.start')();
  assert(f.calls.some(call => call[0] === 'icomment.review.focus'));
  assert(f.provider.getChildren().some(row => row.command === 'icomment.files.settings'));
  f.ui.dispose();
});

test('actual extension contributes one native entry and real gated actions without core shortcut changes', async () => {
  const c = manifest.contributes;
  assert.equal(c.viewsContainers.activitybar.length, 1);
  assert.deepEqual(Object.keys(c.views), ['icomment']);
  assert.equal(c.views.icomment.length, 1);
  assert(c.viewsWelcome.some(welcome => welcome.contents.includes('(command:icomment.files.start)')));
  assert.equal(c.keybindings, undefined);
  // The native sidebar has no editor resource context even while a real source selection remains.
  const create = c.commands.find(item => item.command === 'icomment.files.create');
  assert(create.enablement.includes('icomment.review.hasSource && icomment.review.hasSelection'));
  assert(!/resourceScheme|editorHasSelection/.test(create.enablement));
  const editorCreate = c.menus['editor/context'].find(item => item.command === create.command);
  assert(editorCreate.when.includes('resourceScheme == file && editorHasSelection'));
  const declared = new Set(c.commands.map(item => item.command));
  assert.equal(declared.size, c.commands.length);
  const f = fixture();
  const otherOwner = new Set(['settings', 'setupRuntime', 'showLog', 'comment.save', 'comment.reply', 'comment.replyMessage', 'comment.expand', 'comment.status', 'comment.openRecord', 'comment.openMessageRecord', 'comment.copyReadingRecipe', 'draft.save', 'draft.return'].map(name => `icomment.files.${name}`));
  for (const item of c.commands.filter(item => item.command.startsWith('icomment.files.'))) assert(f.commands.has(item.command) || otherOwner.has(item.command), item.command);
  for (const entries of Object.values(c.menus)) for (const item of entries) assert(declared.has(item.command), item.command);
  for (const item of c.commands.filter(item => !item.command.startsWith('icomment.files.') && !item.command.startsWith('icomment.inline.'))) {
    assert(item.enablement.includes('icomment.history.available'));
    assert(c.menus.commandPalette.some(menu => menu.command === item.command && ['false', 'icomment.history.available'].includes(menu.when)));
  }
  assert(c.menus['explorer/context'].find(item => item.command === 'icomment.files.createDirectory').when.includes('explorerResourceIsFolder'));
  assert(c.menus['comments/commentThread/context'].some(item => item.command === 'icomment.files.comment.save' && item.when.includes('current-draft')));
  assert(c.menus['editor/title'].some(item => item.command === 'icomment.files.draft.return' && item.when === 'icomment.review.longDraft'));
  await readFile(new URL(`../../extension/${c.viewsContainers.activitybar[0].icon}`, import.meta.url));
  f.ui.dispose();
});

test('absent preview preserves a summary and uses description or address without claiming attachment-only content', () => {
  const first = opinion('one.md'), second = opinion('two.md'), invalid = opinion('invalid.yaml');
  delete first.preview; first.description = 'Declared description'; first.resourceCount = 2;
  delete second.preview; invalid.model = 'invalid'; invalid.omittedFields = ['status']; delete invalid.status;
  const rows = reviewNodes(snapshot({current: {state: 'available', result: response([first, second, invalid]), limit: 50}}))[1].children;
  assert.match(rows[0].label, /Declared description/); assert.match(rows[0].tooltip, /声明的资源引用：2/);
  assert.match(rows[1].label, /two.md/); assert.match(rows[1].tooltip, /正文未载入/);
  assert.ok(rows.every(row => !/无正文|附件意见/.test(row.label)));
  assert.equal(rows[2].icon, 'warning'); assert.match(rows[2].tooltip, /invalid/);
  assert.equal(rows[2].command, 'icomment.files.openOpinion');
});
