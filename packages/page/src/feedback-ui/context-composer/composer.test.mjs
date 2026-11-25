import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
// React detects DOM event support at import time and may schedule work after unmount.
const bootstrap = new JSDOM('<!doctype html>', {url: 'https://example.test/'});
const initialWindow = globalThis.window, initialDocument = globalThis.document;
globalThis.window = bootstrap.window; globalThis.document = bootstrap.window.document;
const {mountContextComposer, validatePromptContent, validatePromptDraft, serializeContextBundle, getPromptAttachments, getPromptImageAttachments} = await import('../../../dist/feedback-ui/context-composer/index.js');
after(async () => {
  await new Promise(resolve => setImmediate(resolve)); bootstrap.window.close();
  if (initialWindow === undefined) delete globalThis.window; else globalThis.window = initialWindow;
  if (initialDocument === undefined) delete globalThis.document; else globalThis.document = initialDocument;
});

const component = () => ({kind: 'component', basis: 'runtime', page: {url: 'https://example.test/account', title: 'Account'}, capturedAt: '2026-10-30T12:00:00Z', component: {id: 'a', displayName: 'Account', source: {file: 'Account.tsx', line: 12}}, scope: {sessionId: 'session'}, state: {expanded: false}, gaps: []});
const domContext = {kind: 'element', basis: 'dom-derived', page: {url: 'https://example.test/old', title: 'Old'}, element: {tag: 'button', text: 'Save'}, locators: []};
const settle = async () => {for (let i = 0; i < 12; i++) await Promise.resolve();};
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+tmxkAAAAASUVORK5CYII=';
const pastedImage = () => ({source: 'clipboard', name: 'same.png', mediaType: 'image/png', base64: png});
function pasteFiles(ui, files, text = '') {
  const event = new ui.dom.window.Event('paste', {bubbles: true, cancelable: true});
  Object.defineProperty(event, 'clipboardData', {value: {items: files.map(file => ({kind: 'file', type: file.type, getAsFile: () => file})), getData: () => text}});
  ui.body.dispatchEvent(event); return event;
}
async function setup(t, options = {}) {
  t.mock.timers.enable({apis: ['setInterval', 'setTimeout']});
  const dom = new JSDOM('<p>Page</p>', {url: 'https://example.test/'});
  const previousDocument = globalThis.document, previousWindow = globalThis.window;
  globalThis.document = dom.window.document; globalThis.window = dom.window;
  dom.window.HTMLDialogElement.prototype.showModal = function () {this.open = true;};
  dom.window.HTMLDialogElement.prototype.close = function () {this.open = false;};
  let composer;
  t.after(async () => {
    composer?.dispose(); await new Promise(resolve => setImmediate(resolve)); dom.window.close();
    if (previousDocument === undefined) delete globalThis.document; else globalThis.document = previousDocument;
    if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;
  });
  let state = structuredClone(options.draft ?? {revision: 0, body: '', references: [], nextId: 1});
  const requests = [];
  const persistence = {request: async request => {
    requests.push(request);
    if (options.request) return options.request(request);
    if (request.operation === 'read-draft') return {ok: true, draft: structuredClone(state)};
    if (request.expectedRevision !== state.revision) return {ok: false, conflict: true, error: 'conflict'};
    state = {...(request.operation === 'new-draft' ? {body: '', references: [], nextId: 1} : structuredClone(request.content)), revision: state.revision + 1};
    return {ok: true, draft: structuredClone(state)};
  }};
  composer = mountContextComposer({document: dom.window.document, persistence, ...options.callbacks});
  await settle();
  const root = dom.window.document.querySelector('[data-harness-page-context]').shadowRoot;
  const body = root.querySelector('[aria-label="反馈正文"]');
  const button = label => [...root.querySelectorAll('button')].find(node => node.textContent === label || node.getAttribute('aria-label') === label);
  const edit = value => {body.value = value; body.dispatchEvent(new dom.window.Event('input'));};
  return {composer, root, body, button, edit, requests, dom, saved: () => state};
}

test('original DOM drafts restore; explicit references clone Runtime state and insert stable IDs at remembered caret', async t => {
  const draft = {revision: 8, body: 'Adjust here please', references: [{id: 3, context: domContext}], nextId: 4};
  const ui = await setup(t, {draft});
  assert.equal(ui.body.value, draft.body);
  ui.body.setSelectionRange(11, 11); ui.body.dispatchEvent(new ui.dom.window.Event('blur'));
  const snapshot = component();
  assert.equal(ui.composer.addReference(snapshot), true);
  snapshot.state.expanded = true;
  assert.equal(ui.body.value, 'Adjust here[#4] please');
  t.mock.timers.tick(4999); await settle(); assert.equal(ui.requests.length, 1);
  t.mock.timers.tick(1); await settle();
  assert.equal(ui.saved().references[1].context.state.expanded, false);
  assert.equal(ui.saved().references[0].id, 3);
  const bundle = JSON.parse(serializeContextBundle(ui.saved()));
  assert.equal(bundle.references[1].context.capturedAt, snapshot.capturedAt);
  ui.button('移除 #3').click(); ui.composer.addReference(component());
  assert.match(ui.body.value, /\[#5\]/);
  assert.equal(ui.composer.show(), true); assert.match(ui.body.value, /\[#4\]/);
});

test('five-second saves coalesce keystrokes; pagehide flushes dirty text and dispose flushes only once', async t => {
  const ui = await setup(t);
  ui.edit('a'); ui.edit('ab'); ui.edit('abc');
  assert.equal(ui.requests.length, 1);
  t.mock.timers.tick(5000); await settle(); assert.equal(ui.requests.length, 2);
  assert.equal(ui.saved().body, 'abc');
  ui.edit('pagehide'); ui.dom.window.dispatchEvent(new ui.dom.window.Event('pagehide')); await settle();
  assert.equal(ui.saved().body, 'pagehide');
  ui.edit('close'); ui.composer.dispose(); ui.composer.dispose(); await settle();
  assert.equal(ui.saved().body, 'close'); assert.equal(ui.requests.length, 4);
});

for (const unknown of [false, true]) test(`${unknown ? 'unknown save' : 'CAS conflict'} retains editable local text without automatic retry or show reload`, async t => {
  const ui = await setup(t, {request: async request => {
    if (request.operation === 'read-draft') return {ok: true, draft: {revision: 0, body: '', references: [], nextId: 1}};
    if (unknown) throw Error('lost reply');
    return {ok: false, conflict: true, error: 'conflict'};
  }});
  ui.edit('Keep my words'); t.mock.timers.tick(5000); await settle();
  assert.equal(ui.body.disabled, false);
  ui.edit('Keep my newer words'); ui.composer.show();
  t.mock.timers.tick(15000); await settle();
  assert.equal(ui.requests.length, 2); assert.equal(ui.body.value, 'Keep my newer words');
  assert.equal(ui.button('加载最新草稿').hidden, false);
  assert.equal(ui.button('复制给 AI').disabled, false);
  assert.equal(ui.composer.addReference(component()), false);
});

test('browse is independent; pending capture is aborted and cannot append after disposal', async t => {
  let resolveCapture, signal, browsed = 0;
  const ui = await setup(t, {callbacks: {onBrowse: () => {browsed++;}, capture: value => {signal = value; return new Promise(resolve => {resolveCapture = resolve;});}}});
  ui.button('添加上下文').click(); await settle(); assert.equal(browsed, 1); assert.equal(ui.requests.length, 1);
  ui.button('选择页面位置').click(); ui.composer.dispose(); assert.equal(signal.aborted, true);
  resolveCapture(component()); await settle(); assert.equal(ui.requests.length, 1);
});

test('malformed references and versions fail without normalizing the original stored value', () => {
  const draft = {revision: 0, body: 'keep', references: [{id: 1, context: component()}], nextId: 2};
  validatePromptDraft(draft);
  const invalid = structuredClone(draft); invalid.references[0].context.scope.sessionId = '';
  assert.throws(() => validatePromptContent(invalid));
  assert.throws(() => validatePromptDraft({...draft, revision: -1}));
  assert.throws(() => validatePromptContent({...draft, references: [draft.references[0], draft.references[0]]}));
});

test('download carries both original snapshots; failed clipboard exposes selected plain text', async t => {
  const ui = await setup(t,{callbacks:{publishMaterials:async materials=>materials.map((item,index)=>({...item,readUrl:`https://service.test/material/${index}`}))}});
  ui.composer.addReference(domContext); ui.composer.addReference(component());
  let downloaded;
  t.mock.method(URL, 'createObjectURL', blob => {downloaded = blob; return 'blob:test';});
  t.mock.method(URL, 'revokeObjectURL', () => {});
  t.mock.method(ui.dom.window.HTMLAnchorElement.prototype, 'click', () => {});
  ui.button('下载上下文 JSON').click();
  const bundle = JSON.parse(await downloaded.text());
  assert.deepEqual(bundle.references.map(item => item.id), [1, 2]);
  assert.equal(bundle.references[0].context.element.text, 'Save');
  assert.equal(bundle.references[1].context.component.source.file, 'Account.tsx');
  Object.defineProperty(ui.dom.window.navigator, 'clipboard', {value: {writeText: async () => {throw Error('denied');}}});
  ui.button('复制给 AI').click(); await settle();
  const text = ui.root.querySelector('[aria-label="可复制的页面上下文"]');
  const preview = ui.root.querySelector('[aria-label="完整复制内容"]');
  assert.equal(text.selectionEnd, text.value.length); assert.equal(preview.hidden, false); assert.equal(text.closest('details'), null);
  const original = ui.composer.getContent(); ui.button('关闭复制预览').click();
  assert.equal(preview.hidden, true); assert.equal(ui.root.activeElement, ui.button('预览复制内容'));
  ui.button('预览复制内容').click(); assert.equal(ui.root.querySelector('[aria-label="可复制的页面上下文"]'), text);
  text.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
  assert.equal(preview.hidden, true); assert.equal(ui.root.activeElement, ui.button('预览复制内容')); assert.deepEqual(ui.composer.getContent(), original);
});

test('single in-flight CAS save retains newer edits and flushes them after close acknowledgement', async t => {
  let finish;
  const ui = await setup(t, {request: request => {
    if (request.operation === 'read-draft') return Promise.resolve({ok: true, draft: {revision: 0, body: '', references: [], nextId: 1}});
    if (request.expectedRevision === 0) return new Promise(resolve => {finish = () => resolve({ok: true, draft: {...request.content, revision: 1}});});
    return Promise.resolve({ok: true, draft: {...request.content, revision: 2}});
  }});
  ui.edit('first'); t.mock.timers.tick(5000); await settle();
  ui.edit('newer'); t.mock.timers.tick(5000); await settle(); assert.equal(ui.requests.length, 2);
  ui.composer.dispose(); finish(); await settle();
  assert.equal(ui.requests.length, 3); assert.equal(ui.requests[2].content.body, 'newer'); assert.equal(ui.requests[2].expectedRevision, 1);
});

test('close hides without discarding conflicted local text; embedded mount does not steal focus', async t => {
  let closed = 0;
  const ui = await setup(t, {callbacks: {onClose: () => {closed++;}}, request: async request => request.operation === 'read-draft' ? {ok: true, draft: {revision: 0, body: '', references: [], nextId: 1}} : {ok: false, error: 'conflict'}});
  ui.edit('Local conflict'); t.mock.timers.tick(5000); await settle();
  ui.button('关闭').click(); assert.equal(closed, 1); assert.equal(ui.root.host.style.display, 'none');
  ui.composer.show(); assert.equal(ui.body.value, 'Local conflict'); assert.equal(ui.requests.length, 2);
  const parent = ui.dom.window.document.createElement('div'); ui.dom.window.document.body.append(parent);
  const input = ui.dom.window.document.createElement('input'); ui.dom.window.document.body.append(input); input.focus();
  const embedded = mountContextComposer({document: ui.dom.window.document, container: parent, persistence: {request: async () => ({ok: true, draft: {revision: 0, body: '', references: [], nextId: 1}})}});
  await settle(); assert.equal(ui.dom.window.document.activeElement, input);
  assert.ok(parent.firstElementChild.hasAttribute('data-embedded'));
  assert.equal(parent.firstElementChild.shadowRoot.querySelector('header').hidden, true);
  const embeddedRoot = parent.firstElementChild.shadowRoot;
  const titleButton = embeddedRoot.querySelector('[aria-label="编辑反馈标题"]');
  assert.equal(titleButton.closest('[hidden]').className, 'composer-settings');
  embeddedRoot.querySelector('[aria-label="编辑标题与标签"]').click();
  assert.equal(titleButton.closest('[hidden]'), null);
  titleButton.click();
  const titleInput = embeddedRoot.querySelector('[aria-label="反馈标题"]');
  assert.equal(titleInput.closest('[hidden]'), null);
  titleInput.value = 'Embedded title'; titleInput.dispatchEvent(new ui.dom.window.Event('input'));
  assert.equal(embedded.getContent().title, 'Embedded title');
  assert.equal(embeddedRoot.querySelector('[aria-label="关闭"]').closest('header').hidden, true);
  assert.equal(ui.root.querySelector('header').hidden, false); embedded.dispose();
});

const fullCapture = () => ({snapshot: component(), structure: {basis: 'runtime', capturedAt: '2026-10-30T12:00:01Z', nodes: [{id: 'a', label: 'Account'}], gaps: ['sequential']}});
const retained = capture => ({state: 'saved', reference: {resourceAddress: 'contexts/capture.json', readUrl: 'http://127.0.0.1:5440/api/context/read?ref=contexts%2Fcapture.json', summary: {kind: capture.snapshot.kind, basis: capture.snapshot.basis, page: capture.snapshot.page, capturedAt: capture.snapshot.capturedAt, label: 'Retained account', lanes: ['summary', 'snapshot', 'structure']}}, steps: [{kind: 'resource', address: 'contexts/capture.json', effect: 'saved'}]});

for (const kind of ['snapshot', 'capture']) test(`explicit selection preserves the original ${kind} and its supplied lanes`, async t => {
  const capture = {...fullCapture(), visual: [{role: 'selected', basis: 'runtime', capturedAt: '2026-10-30T12:00:00Z', mediaType: 'image/png', base64: png}]};
  capture.snapshot.snapshot = {source: 'host-extension', enabled: false};
  const selected = kind === 'capture' ? capture : capture.snapshot, original = structuredClone(selected);
  const ui = await setup(t, {callbacks: {capture: async () => selected}});
  ui.button('选择页面位置').click(); await settle();
  assert.equal(ui.body.value, '[#1]');
  assert.equal(await ui.composer.flush(), true);
  const reference = ui.saved().references[0];
  assert.deepEqual(reference.context, kind === 'capture' ? original.snapshot : original);
  assert.deepEqual(reference.structure, kind === 'capture' ? original.structure : undefined);
  assert.deepEqual(reference.visual, kind === 'capture' ? original.visual : undefined);
  assert.deepEqual(selected, original);
});

test('retention saves one frozen full capture; copy uses reader summary and bundle retains lanes/steps', async t => {
  let finish, calls = 0, retainedInput;
  const ui = await setup(t, {callbacks: {retain: capture => {calls++; retainedInput = capture; return new Promise(resolve => {finish = () => resolve(retained(capture));});}}});
  const capture = fullCapture();
  const accepted = ui.composer.addCapture(capture);
  capture.structure.nodes[0].label = 'changed live';
  assert.equal(ui.body.value, '[#1]'); assert.equal(retainedInput.structure.nodes[0].label, 'Account');
  t.mock.timers.tick(5000); await settle();
  assert.equal(ui.saved().references[0].retention.effect, 'unknown');
  finish(); assert.equal(await accepted, true);
  t.mock.timers.tick(5000); await settle();
  const ref = ui.saved().references[0];
  assert.equal(ref.retention.state, 'saved'); assert.equal(ref.structure.nodes[0].label, 'Account');
  const copy = ui.root.querySelector('[aria-label="可复制的页面上下文"]').value;
  assert.match(copy, /http:\/\/127.0.0.1/); assert.match(copy, /expanded|Account.tsx/); assert.match(copy, /<Account \/>/); assert.doesNotMatch(copy, / id=/);
  assert.equal(JSON.parse(serializeContextBundle(ui.saved())).references[0].retention.steps[0].effect, 'saved');
  ui.composer.show(); t.mock.timers.tick(10000); await settle(); assert.equal(calls, 1);
});

for (const effect of ['partial', 'unknown']) test(`retention ${effect} keeps exact steps and full local capture without replay`, async t => {
  let calls = 0;
  const result = {state: 'failed', effect, message: 'Keep original receipt', steps: [{kind: 'bytes', address: 'original/image.png', effect: 'saved'}, {kind: 'resource', address: 'original/context.json', effect: 'unknown'}]};
  const ui = await setup(t, {callbacks: {retain: async () => {calls++; return result;}}});
  assert.equal(await ui.composer.addCapture(fullCapture()), true);
  t.mock.timers.tick(5000); await settle();
  assert.deepEqual(ui.saved().references[0].retention, result);
  assert.match(ui.root.textContent, /未确认持久保存/);
  ui.edit('Keep prose [#1]'); t.mock.timers.tick(15000); await settle(); assert.equal(calls, 1);
  assert.equal(ui.saved().body, 'Keep prose [#1]');
});

test('large visual now survives local draft save and export after remote success', async t => {
  let calls = 0;
  const ui = await setup(t, {callbacks: {retain: async capture => {calls++; return retained(capture);}}});
  const capture = fullCapture(); capture.visual = [{basis: 'runtime', capturedAt: capture.snapshot.capturedAt, mediaType: 'image/png', base64: 'AAAA'.repeat(260000)}];
  assert.equal(await ui.composer.addCapture(capture), true);
  t.mock.timers.tick(5000); await settle();
  assert.equal(ui.requests.length, 2); assert.equal(ui.body.disabled, false); assert.equal(ui.saved().references[0].visual[0].base64.length, 1040000);
  ui.edit('More writing [#1]'); assert.equal(ui.body.value, 'More writing [#1]');
  let blob;
  t.mock.method(URL, 'createObjectURL', value => {blob = value; return 'blob:large';});
  t.mock.method(URL, 'revokeObjectURL', () => {}); t.mock.method(ui.dom.window.HTMLAnchorElement.prototype, 'click', () => {});
  ui.button('下载上下文 JSON').click();
  const bundle = JSON.parse(await blob.text());
  assert.equal(bundle.references[0].visual[0].base64.length, 1040000); assert.equal(bundle.references[0].retention.state, 'saved');
  ui.button('移除 #1').click(); t.mock.timers.tick(5000); await settle();
  assert.equal(ui.saved().body, 'More writing '); assert.equal(calls, 1);
});

test('removed reference cannot be resurrected by late retention and transport error is unknown', async t => {
  let finish;
  const ui = await setup(t, {callbacks: {retain: () => new Promise(resolve => {finish = resolve;})}});
  const accepted = ui.composer.addCapture(fullCapture()); ui.button('移除 #1').click();
  finish(retained(fullCapture())); await accepted; t.mock.timers.tick(5000); await settle(); assert.equal(ui.saved().references.length, 0);
});

test('retention transport failure remains unknown with local data intact', async t => {
  const failed = await setup(t, {callbacks: {retain: async () => {throw Error('lost reply');}}});
  await failed.composer.addCapture(fullCapture()); t.mock.timers.tick(5000); await settle();
  assert.equal(failed.saved().references[0].retention.effect, 'unknown');
});

test('submission freezes current unsaved content, suppresses duplicate dispatch, and never replaces newer prose', async t => {
  let finish, submitted, calls = 0;
  const ui = await setup(t, {callbacks: {submission: {label: '保存反馈', submit: content => {calls++; submitted = content; return new Promise(resolve => {finish = resolve;});}}}});
  ui.edit('Original prose'); ui.composer.addReference(component());
  const local = ui.composer.getContent(); local.body = 'outside mutation'; local.references[0].context.component.displayName = 'outside';
  ui.button('保存反馈').click(); ui.button('保存反馈').click(); await settle();
  assert.equal(calls, 1); assert.equal(submitted.body, 'Original prose[#1]'); assert.equal(submitted.references[0].context.component.displayName, 'Account');
  assert.equal(ui.button('新建草稿').disabled, true);
  ui.edit('Newer local prose'); assert.equal(submitted.body, 'Original prose[#1]');
  submitted.body = 'host mutation'; finish({state: 'saved', address: 'feedback/original.json'}); await settle();
  assert.equal(ui.body.value, 'Newer local prose'); assert.equal(ui.root.querySelector('[aria-label="提交结果"]').textContent, '已提交');
  assert.equal(ui.button('保存反馈').disabled, false); assert.equal(ui.button('新建草稿').disabled, false);
});

for (const throws of [false, true]) test(`submission ${throws ? 'transport failure' : 'unknown receipt'} locks resubmit and new draft across close/show`, async t => {
  let calls = 0;
  const ui = await setup(t, {callbacks: {submission: {submit: async () => {calls++; if (throws) throw Error('lost reply'); return {state: 'unknown', message: 'Original request pending'};}}}});
  ui.edit('Keep original'); ui.button('提交反馈').click(); await settle();
  assert.equal(ui.button('提交反馈').disabled, true); assert.equal(ui.button('新建草稿').disabled, true);
  ui.button('新建草稿').click(); ui.button('关闭').click(); ui.composer.show(); ui.button('提交反馈').click();
  ui.edit('Keep newer words'); t.mock.timers.tick(5000); await settle();
  assert.equal(calls, 1); assert.equal(ui.body.value, 'Keep newer words');
  assert.ok(ui.requests.every(request => request.operation !== 'new-draft')); assert.match(ui.root.querySelector('[aria-label="提交结果"]').textContent, /勿重复提交/);
});

test('known failed submission allows explicit correction and host footer survives borrowed lifecycle', async t => {
  const hostDom = new JSDOM('<div id="parent"><div id="footer"><button>核对原提交</button></div><span>end</span></div>');
  const footer = hostDom.window.document.querySelector('#footer'), originalParent = footer.parentNode, next = footer.nextSibling;
  let recovered = 0, calls = 0; footer.querySelector('button').onclick = () => recovered++;
  const ui = await setup(t, {callbacks: {footer, submission: {submit: async () => {calls++; return {state: 'failed', message: 'Choose destination'};}}}});
  ui.edit('Feedback without target'); ui.button('提交反馈').click(); await settle();
  assert.equal(ui.button('提交反馈').disabled, false); assert.match(ui.root.textContent, /Choose destination/);
  ui.button('核对原提交').click(); assert.equal(recovered, 1);
  ui.button('提交反馈').click(); await settle(); assert.equal(calls, 2);
  ui.composer.dispose(); assert.equal(footer.parentNode, originalParent); assert.equal(footer.nextSibling, next);
  footer.querySelector('button').click(); assert.equal(recovered, 2); hostDom.window.close();
});


test('empty composer permits host-owned attachment-only submission', async t => {
  let submitted;
  const ui = await setup(t, {callbacks: {submission: {submit: async content => {submitted = content; return {state: 'saved', address: 'feedback/attachments.json'};}}}});
  assert.equal(ui.button('提交反馈').disabled, false);
  ui.button('提交反馈').click(); await settle();
  assert.deepEqual(submitted, {body: '', references: [], nextId: 1});
});

test('already retained capture appends cloned original materials/receipt without a second retain', async t => {
  let calls = 0;
  const ui = await setup(t, {callbacks: {retain: async capture => {calls++; return retained(capture);}}});
  ui.edit('Inspect this then explain'); ui.body.setSelectionRange(12, 12); ui.body.dispatchEvent(new ui.dom.window.Event('blur'));
  const capture = fullCapture(), receipt = retained(capture), originalUrl = receipt.reference.readUrl;
  assert.equal(ui.composer.addRetainedCapture(capture, receipt), true);
  capture.structure.nodes[0].label = 'live changed'; receipt.reference.readUrl = 'https://changed.test/'; receipt.steps[0].address = 'changed';
  assert.equal(ui.body.value, 'Inspect this[#1] then explain');
  t.mock.timers.tick(5000); await settle();
  const ref = ui.saved().references[0];
  assert.equal(calls, 0); assert.equal(ref.retention.reference.readUrl, originalUrl);
  assert.equal(ref.structure.nodes[0].label, 'Account'); assert.equal(ref.retention.steps[0].address, 'contexts/capture.json');
  assert.match(ui.root.querySelector('[aria-label="可复制的页面上下文"]').value, /127\.0\.0\.1/);
  ui.composer.dispose(); assert.equal(ui.composer.addRetainedCapture(fullCapture(), retained(fullCapture())), false);
});

test('retained entry rejects failed receipts and unsafe reader URLs before changing the draft', async t => {
  const ui = await setup(t);
  const capture = fullCapture();
  assert.throws(() => ui.composer.addRetainedCapture(capture, {state: 'failed', effect: 'unknown', message: 'pending', steps: []}));
  const invalid = retained(capture); invalid.reference.readUrl = 'javascript:alert(1)';
  assert.throws(() => ui.composer.addRetainedCapture(capture, invalid));
  assert.deepEqual(ui.composer.getContent(), {body: '', references: [], nextId: 1});
});

test('public readiness gates lazy retained handoff and resolves false on restoration failure', async t => {
  const ui = await setup(t);
  assert.equal(await ui.composer.ready, true);
  assert.equal(ui.composer.addRetainedCapture(fullCapture(), retained(fullCapture())), true);
  const dom = new JSDOM('', {url: 'https://example.test/'});
  const failed = mountContextComposer({document: dom.window.document, persistence: {request: async () => ({ok: false, error: 'unavailable'})}});
  assert.equal(await failed.ready, false); assert.equal(failed.addRetainedCapture(fullCapture(), retained(fullCapture())), false);
  failed.dispose(); dom.window.close();
});

test('disposing before a hanging initial restore settles ready false immediately', async t => {
  const dom = new JSDOM('', {url: 'https://example.test/'});
  globalThis.document = dom.window.document; t.after(() => {delete globalThis.document;});
  let resolve;
  const composer = mountContextComposer({document: dom.window.document, persistence: {request: () => new Promise(done => {resolve = done;})}});
  t.after(() => {composer.dispose(); dom.window.close();});
  composer.dispose(); assert.equal(await composer.ready, false);
  resolve({ok: true, draft: {revision: 0, body: 'late', references: [], nextId: 1}}); await settle();
  assert.equal(await composer.ready, false); assert.equal(composer.show(), false);
});


test('prototype writing surface keeps materials before the editor, fixed actions, and explicit settings', async t => {
  const ui = await setup(t, {callbacks: {onBrowse: () => {}, capture: async () => undefined, submission: {submit: async () => ({state: 'saved', address: 'a'})}}});
  assert.equal(ui.button('添加上下文').hidden, false); assert.equal(ui.button('选择页面位置').hidden, true);
  assert.equal(ui.button('提交反馈').dataset.variant, 'primary');
  assert.equal(ui.root.querySelectorAll('button[data-variant=primary]').length, 1);
  assert.ok(ui.root.querySelector('[aria-label="草稿操作"]'));
  assert.equal(ui.button('新建草稿').closest('details'), null);
  assert.equal(ui.button('新建草稿').hidden, false);
  assert.equal(ui.root.querySelector('.more-actions'), null);
  assert.equal(ui.button('添加组件结构').hidden, true);
  assert.ok(ui.root.querySelector('.references-block').compareDocumentPosition(ui.body) & ui.dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.equal(ui.root.querySelector('.composer-editor').children.length, 1);
  assert.equal(ui.button('新建草稿').closest('.composer-settings'), null);
  assert.ok(ui.button('新建草稿').closest('.resource-toolbar'));
  ui.button('编辑标题与标签').click();
  assert.equal(ui.root.querySelector('.composer-settings').hidden, false);
  ui.button('关闭反馈设置').click();
  assert.equal(ui.root.activeElement, ui.button('编辑标题与标签'));
  ui.composer.addReference(component());
  assert.equal(ui.root.querySelector('.references-header>span').textContent, '引用 1');
  assert.equal(ui.root.querySelector('.reference-row details'), null);
  const before = ui.composer.getContent();
  ui.composer.setEditingSuspended(true);
  assert.equal(ui.button('查看引用 #1').disabled, false); assert.equal(ui.button('移除 #1').disabled, true);
  ui.button('查看引用 #1').focus(); ui.button('查看引用 #1').click(); await new Promise(resolve => setImmediate(resolve));
  const detail = ui.root.querySelector('.composer-material-detail'); assert.equal(detail.open, true); assert.match(detail.textContent, /Runtime/); assert.match(detail.textContent, /example.test/);
  ui.button('关闭材料详情').click(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(ui.root.querySelector('.composer-material-detail'), null);
  assert.equal(ui.root.activeElement, ui.button('查看引用 #1'));
  assert.deepEqual(ui.composer.getContent(), before); ui.composer.setEditingSuspended(false);
});

test('storage-neutral saved identity renders feedback ID while malformed identity stays unknown', async t => {
  let result = {state:'saved',serverId:'server',spaceId:'space',feedbackId:'feedback-42'};
  const ui = await setup(t, {callbacks:{submission:{submit:async()=>result}}});
  ui.edit('Neutral feedback');ui.button('提交反馈').click();await settle();
  assert.equal(ui.root.querySelector('[aria-label="提交结果"]').textContent,'已提交');
  assert.equal(ui.body.value,'');assert.equal(ui.saved().body,'');
  result={state:'saved',serverId:'',spaceId:'space',feedbackId:'feedback-42'};
  ui.edit('new intent');
  ui.button('提交反馈').click();await settle();assert.equal(ui.button('提交反馈').disabled,true);
  assert.match(ui.root.querySelector('[aria-label="提交结果"]').textContent,/未确认/);
});

test('public flush drains pending CAS plus newer edits without rereading revision', async t => {
  const writes=[];
  const ui=await setup(t,{request:request=>request.operation==='read-draft'?Promise.resolve({ok:true,draft:{revision:4,body:'',references:[],nextId:1}}):new Promise(resolve=>writes.push({request,resolve}))});
  ui.edit('first');t.mock.timers.tick(5000);await settle();ui.edit('newer');
  let done=false;const flushing=ui.composer.flush().then(ok=>{done=true;return ok});await settle();assert.equal(done,false);
  writes[0].resolve({ok:true,draft:{...writes[0].request.content,revision:5}});await settle();
  assert.equal(writes.length,2);assert.equal(writes[1].request.expectedRevision,5);assert.equal(writes[1].request.content.body,'newer');assert.equal(done,false);
  writes[1].resolve({ok:true,draft:{...writes[1].request.content,revision:6}});assert.equal(await flushing,true);
  assert.equal(ui.requests.filter(r=>r.operation==='read-draft').length,1);
});
for(const outcome of ['conflict','throw','malformed']) test(`public flush preserves mounted local draft on ${outcome}`,async t=>{
 const ui=await setup(t,{request:async request=>{if(request.operation==='read-draft')return {ok:true,draft:{revision:0,body:'',references:[],nextId:1}};if(outcome==='throw')throw Error('lost');return outcome==='conflict'?{ok:false,conflict:true,error:'conflict'}:{ok:true,draft:{revision:NaN}};}});
 ui.edit('keep this');assert.equal(await ui.composer.flush(),false);assert.equal(ui.body.value,'keep this');assert.equal(ui.composer.show(),true);
 assert.equal(await ui.composer.flush(),false);assert.equal(ui.requests.length,2);
});

test('recovery correlates original frozen submission, keeps mismatch unknown and preserves newer prose on terminal',async t=>{
 let calls=0, recoveryCalls=0, mismatch=true, dispatched;
 const ui=await setup(t,{callbacks:{submission:{submit:async content=>{calls++;dispatched=structuredClone(content);content.body='host mutation';return {state:'unknown',message:'lost'};},recover:async original=>{
  recoveryCalls++;assert.deepEqual(original,dispatched);
  if(mismatch)return {state:'unknown',message:'journal does not match'};
  original.body='recovery mutation';return {state:'saved',serverId:'server',spaceId:'space',feedbackId:'restored'};
 }}}});
 assert.equal(await ui.composer.recoverSubmission(),undefined);
 ui.edit('original');ui.button('提交反馈').click();await settle();ui.edit('newer local');
 assert.equal((await ui.composer.recoverSubmission()).state,'unknown');assert.equal(await ui.composer.flush(),false);
 mismatch=false;assert.equal((await ui.composer.recoverSubmission()).feedbackId,'restored');assert.equal(ui.body.value,'newer local');
 assert.equal(await ui.composer.flush(),true);assert.equal(ui.saved().body,'newer local');assert.equal(calls,1);assert.equal(recoveryCalls,2);
 assert.equal(await ui.composer.recoverSubmission(),undefined);
});
test('inline recovery stays visible for unknown results, checks only the frozen request and hides after confirmation',async t=>{
 let finish,submits=0,recoveries=0;
 const ui=await setup(t,{callbacks:{submission:{submit:async()=>{submits++;return {state:'unknown',message:'提交结果未确认，请核对原请求。'};},recover:original=>{
  recoveries++;assert.equal(original.body,'original');return new Promise(resolve=>{finish=resolve;});
 }}}});
 const recover=ui.button('核对提交');assert.equal(recover.hidden,true);
 ui.edit('original');ui.button('提交反馈').click();await settle();ui.edit('newer local');
 assert.equal(recover.hidden,false);assert.equal(recover.closest('details'),null);
 assert.equal(ui.root.querySelector('[aria-label="提交结果"]').textContent,'提交结果未确认，请核对原请求。');
 recover.click();recover.click();assert.equal(recover.disabled,true);assert.equal(recoveries,1);
 finish({state:'unknown',message:'Still pending'});await settle();assert.equal(recover.hidden,false);assert.equal(recover.disabled,false);
 recover.click();finish({state:'saved',serverId:'server',spaceId:'space',feedbackId:'original'});await settle();
 assert.equal(recover.hidden,true);assert.equal(ui.body.value,'newer local');assert.equal(submits,1);assert.equal(recoveries,2);
 assert.equal(ui.root.querySelector('[aria-label="提交结果"]').textContent,'已提交');assert.equal(ui.button('新建草稿').disabled,false);
});
test('recovery coalesces clicks and ignores a late result after original composer disposal',async t=>{
 let finish,calls=0;
 const ui=await setup(t,{callbacks:{submission:{submit:async()=>({state:'unknown',message:'lost'}),recover:()=>{calls++;return new Promise(resolve=>{finish=resolve;});}}}});
 ui.edit('original');ui.button('提交反馈').click();await settle();
 const recovery=ui.composer.recoverSubmission();assert.equal(await ui.composer.recoverSubmission(),undefined);assert.equal(calls,1);
 ui.composer.dispose();finish({state:'saved',serverId:'server',spaceId:'space',feedbackId:'late'});assert.equal(await recovery,undefined);
 assert.equal(await ui.composer.flush(),false);
});

test('service retained references restore and copy scoped identity without a fabricated URL or re-retention',async t=>{
 let retains=0;const ui=await setup(t,{callbacks:{retain:async()=>{retains++;throw Error('must not retain');}}});
 const capture=fullCapture(),receipt=retained(capture);delete receipt.reference.readUrl;
 receipt.reference.service={serverId:'server-a',spaceId:'space-a'};
 assert.equal(ui.composer.addRetainedCapture(capture,receipt),true);
 receipt.reference.service.spaceId='mutated';assert.equal(await ui.composer.flush(),true);
 const saved=ui.saved();assert.equal(saved.references[0].retention.reference.service.spaceId,'space-a');validatePromptDraft(saved);
 const copy=ui.root.querySelector('[aria-label="可复制的页面上下文"]').value;
 assert.match(copy,/server-a \/ space-a/);assert.ok(copy.includes(saved.references[0].retention.reference.resourceAddress));assert.doesNotMatch(copy,/undefined/);assert.equal(retains,0);
 const linked=structuredClone(saved);linked.references[0].retention.reference.readUrl='https://example.test/api/v1/context/read?resourceAddress='+encodeURIComponent(linked.references[0].retention.reference.resourceAddress);validatePromptDraft(linked);
 assert.equal(linked.references[0].retention.reference.service.spaceId,'space-a');
 linked.references[0].retention.reference.readUrl='https://user:secret@example.test/reader';assert.throws(()=>validatePromptDraft(linked),/reader URL/);
});

test('real pasted PNG bytes share stable IDs with references and survive CAS, restoration and export', async t => {
  const ui = await setup(t);
  ui.edit('Before after'); ui.body.setSelectionRange(7, 7); ui.body.dispatchEvent(new ui.dom.window.Event('blur'));
  assert.equal(ui.composer.addReference(component()), true);
  const file = new ui.dom.window.File([Buffer.from(png, 'base64')], 'same.png', {type: 'image/png'});
  assert.equal(pasteFiles(ui, [file, file]).defaultPrevented, true);
  for (let i = 0; i < 50 && ui.composer.getContent().resources?.length !== 2; i++) await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(ui.composer.getContent().resources.map(image => image.id), [2, 3]);
  assert.equal(ui.composer.getContent().resources[0].base64, png);
  assert.equal(ui.composer.getContent().resources[0].source, 'clipboard');
  assert.equal('basis' in ui.composer.getContent().resources[0], false);
  ui.button('移除 #2').click(); ui.composer.addReference(component());
  assert.equal(ui.composer.getContent().references[1].id, 4); assert.equal(ui.composer.getContent().nextId, 5);
  assert.equal(await ui.composer.flush(), true);
  assert.equal(ui.saved().resources[0].id, 3); assert.equal(ui.saved().resources[0].base64, png);
  ui.button('加载最新草稿').click(); await settle();
  const content = ui.composer.getContent(), bundle = JSON.parse(serializeContextBundle(content));
  assert.equal(bundle.resources[0].base64, png); assert.equal(bundle.resources[0].id, 3);
  assert.deepEqual(getPromptImageAttachments(content), [{name: '[#3] same.png', mediaType: 'image/png', bytesBase64: png}]);
  assert.match(ui.body.value, /Before \[#1\]\[#3\]\[#4\]after/);
});

test('copy of unsent local Feedback includes full state/source/depth3 tags and image associations without retain or submit', async t => {
  let retains = 0, submits = 0, copied;
  const ui = await setup(t, {callbacks: {publishMaterials:async materials=>materials.map((item,index)=>({...item,readUrl:`https://service.test/material/${index}`})),copyText: async text => {copied = text;}, retain: async () => {retains++; throw Error('not allowed');}, submission: {submit: async () => {submits++; return {state: 'saved', address: 'feedback'};}}}});
  const capture = fullCapture(); capture.snapshot.state = {tail: 'x'.repeat(350) + 'full-state-tail'};
  capture.structure.nodes.push({id: 'b', parentId: 'a', label: 'Form'}, {id: 'c', parentId: 'b', label: 'SaveButton'});
  capture.visual = [{basis: 'runtime', role: 'selected', capturedAt: capture.snapshot.capturedAt, mediaType: 'image/png', base64: png}];
  ui.edit('Unsent words'); assert.equal(ui.composer.addLocalCapture(capture), true); assert.equal(ui.composer.addImage(pastedImage()), true);
  ui.button('复制给 AI').click(); await settle();
  assert.equal(ui.button('复制给 AI').closest('.composer-actions') !== null, true);
  assert.match(copied, /Unsent words/); assert.match(copied, /Account.tsx:12/); assert.match(copied, /full-state-tail/);
  assert.match(copied, /<Form>/); assert.match(copied, /<SaveButton \/>/);
  assert.match(copied, /Images: Selected object/); assert.doesNotMatch(copied, /are not included in the copied text/);assert.match(copied,/https:\/\/service.test\/material/); assert.match(copied, /\[#2\] Pasted image: same.png/); assert.doesNotMatch(copied, /iVBORw0KGgo|context-1-selected.png/);
  assert.equal(retains, 0); assert.equal(submits, 0); assert.equal(ui.requests.length, 1);
  const assets = getPromptAttachments(ui.composer.getContent());
  assert.equal(assets.find(item => item.name === 'context-1-selected.png').bytesBase64, png);
  const json = JSON.parse(Buffer.from(assets.find(item => item.name === 'context-1.json').bytesBase64, 'base64'));
  assert.equal(json.markerId, 1); assert.equal(json.visual[0].name, 'context-1-selected.png'); assert.equal('base64' in json.visual[0], false);
});

test('whole-page quick actions add locally with no selection or retention and reject stale capture completion', async t => {
  let retains = 0, finish, oldSignal;
  const ui = await setup(t, {callbacks: {retain: async () => {retains++; throw Error('not allowed');}, quickActions: {
    pageStructure: signal => {oldSignal = signal; return new Promise(resolve => {finish = resolve;});},
    pageScreenshot: async () => fullCapture(),
  }}});
  ui.button('添加页面结构').click(); await settle();
  ui.button('添加页面截图').click(); await settle(); assert.equal(oldSignal.aborted, true);
  finish(fullCapture()); await settle();
  assert.equal(ui.composer.getContent().references.length, 1); assert.equal(retains, 0);
  assert.equal(ui.composer.getContent().references[0].retention, undefined);
});

test('dynamic quick actions update mounted icons and callbacks without replacing the current draft or caret', async t => {
  let initialCalls = 0, replacedCalls = 0, latestCalls = 0;
  const ui = await setup(t, {callbacks: {quickActions: {pageStructure: async () => {initialCalls++; return fullCapture();}}}});
  ui.edit('Keep these words'); ui.composer.addImage(pastedImage());
  ui.body.focus(); ui.body.setSelectionRange(5, 5); ui.body.dispatchEvent(new ui.dom.window.Event('select'));
  const before = ui.composer.getContent();
  const labels = ['添加页面结构', '添加组件结构', '添加页面截图', '添加控制台错误'];
  const icons = labels.map(ui.button);
  assert.deepEqual(icons.map(icon => icon.hidden), [false, true, true, true]);
  ui.composer.setQuickActions({componentStructure: async () => {replacedCalls++; return fullCapture();}});
  assert.deepEqual(icons.map(icon => icon.hidden), [true, false, true, true]);
  assert.deepEqual(ui.composer.getContent(), before);
  assert.equal(ui.body.selectionStart, 5); assert.equal(ui.root.activeElement, ui.body);
  assert.equal(ui.requests.length, 1);
  ui.composer.setQuickActions({componentStructure: async () => {latestCalls++; return fullCapture();}});
  assert.deepEqual(labels.map(ui.button), icons);
  icons[1].click(); await settle();
  assert.deepEqual([initialCalls, replacedCalls, latestCalls], [0, 0, 1]);
  assert.equal(ui.composer.getContent().references[0].id, 2);
  assert.equal(ui.composer.getContent().resources[0].id, 1);
  assert.equal(ui.body.value, before.body.slice(0, 5) + '[#2]' + before.body.slice(5));
  const acquired = ui.composer.getContent();
  ui.composer.setQuickActions();
  assert.deepEqual(icons.map(icon => icon.hidden), [true, true, true, true]);
  for (const icon of icons) icon.dispatchEvent(new ui.dom.window.Event('click'));
  await settle();
  assert.deepEqual(ui.composer.getContent(), acquired);
  assert.deepEqual([initialCalls, replacedCalls, latestCalls], [0, 0, 1]);
  ui.composer.dispose();
  assert.doesNotThrow(() => ui.composer.setQuickActions({pageStructure: async () => fullCapture()}));
});

test('resource toolbar exposes supplied actions, uploads text files, previews bounded text and raster bytes, and keeps binary metadata only', async t => {
  const consoleText = 'console error: failed request';
  const ui = await setup(t, {callbacks: {quickActions: {
    componentStructure: async () => fullCapture(),
    consoleErrors: async () => ({source: 'console', name: 'console.txt', mediaType: 'text/plain', base64: btoa(consoleText), capturedAt: '2026-10-30T12:00:00Z', page: {url: 'https://example.test/', title: 'Example'}}),
  }}});
  assert.equal(ui.button('添加组件结构').hidden, false);
  assert.equal(ui.button('添加控制台错误').hidden, false);
  const fileInput = ui.root.querySelector('[aria-label="选择资源文件"]');
  const markdown = new ui.dom.window.File(['# uploaded\n' + 'x'.repeat(2_400)], 'notes.md', {type: 'text/markdown'});
  Object.defineProperty(fileInput, 'files', {configurable: true, value: [markdown]});
  fileInput.dispatchEvent(new ui.dom.window.Event('change'));
  for (let i = 0; i < 50 && ui.composer.getContent().resources?.length !== 1; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(ui.composer.getContent().resources[0].source, 'file');
  ui.button('查看资源 #1').click(); await new Promise(resolve => setImmediate(resolve));
  assert.match(ui.root.querySelector('.resource-text').textContent, /# uploaded/);
  assert.match(ui.root.querySelector('.resource-text').textContent, /omitted/);
  ui.button('关闭材料详情').click(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(ui.composer.addImage({...pastedImage(), basis: 'runtime'}), true);
  ui.button('查看资源 #2').click(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(ui.root.querySelectorAll('img[src^="data:image/png;base64,"]').length, 1);
  assert.equal('basis' in ui.composer.getContent().resources[1], false);
  ui.button('关闭材料详情').click(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(ui.composer.addResource({source: 'file', name: 'archive.bin', mediaType: 'application/octet-stream', base64: 'AQID'}), true);
  ui.button('查看资源 #3').click(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(ui.root.textContent.includes('application/octet-stream'), true);
  assert.equal(ui.root.textContent.includes('AQID'), false);
  ui.button('关闭材料详情').click(); await new Promise(resolve => setImmediate(resolve));
  ui.button('添加控制台错误').click(); await settle();
  assert.deepEqual(ui.composer.getContent().resources.map(resource => resource.id), [1, 2, 3, 4]);
  assert.equal(ui.composer.getContent().resources[3].source, 'console');
  assert.equal(ui.composer.getContent().resources[3].page.url, 'https://example.test/');
});

test('optional title persists in draft/export and precedes the unchanged body in copied text', async t => {
  let copied;
  const ui = await setup(t, {callbacks: {copyText: async value => {copied = value;}}});
  assert.equal(ui.button('添加标题').hidden, false);
  ui.button('添加标题').click();
  const title = ui.root.querySelector('[aria-label="反馈标题"]');
  title.value = '标题保留'; title.dispatchEvent(new ui.dom.window.Event('input', {bubbles: true})); title.dispatchEvent(new ui.dom.window.Event('blur'));
  ui.edit('body [#1] stays verbatim');
  assert.deepEqual(ui.composer.getContent(), {title: '标题保留', body: 'body [#1] stays verbatim', references: [], nextId: 1});
  assert.equal(await ui.composer.flush(), true);
  assert.equal(ui.saved().title, '标题保留');
  ui.button('复制给 AI').click(); await settle();
  assert.match(copied, /Title: 标题保留\n\nbody \[#1\] stays verbatim/);assert.match(copied,/I am reporting a page issue/);assert.match(copied,/Page: https:\/\/example.test/);
  let downloaded;
  t.mock.method(URL, 'createObjectURL', blob => {downloaded = blob; return 'blob:title';});
  t.mock.method(URL, 'revokeObjectURL', () => {});
  t.mock.method(ui.dom.window.HTMLAnchorElement.prototype, 'click', () => {});
  ui.button('下载上下文 JSON').click();
  assert.equal(JSON.parse(await downloaded.text()).title, '标题保留');
  assert.equal(JSON.parse(await downloaded.text()).body, 'body [#1] stays verbatim');
});

test('consecutive quick actions keep complete shared markers and insertion skips an existing marker', async t => {
  const ui = await setup(t, {callbacks: {quickActions: {
    pageStructure: async () => fullCapture(),
    componentStructure: async () => fullCapture(),
    pageScreenshot: async () => fullCapture(),
  }}});
  assert.equal(ui.composer.addReference(component()), true);
  for (const label of ['添加页面结构', '添加组件结构', '添加页面截图']) {ui.button(label).click(); await settle();}
  assert.equal(ui.body.value, '[#1][#2][#3][#4]');
  ui.body.setSelectionRange(2, 2); ui.body.dispatchEvent(new ui.dom.window.Event('blur'));
  assert.equal(ui.composer.addReference(component()), true);
  assert.equal(ui.body.value, '[#1][#5][#2][#3][#4]');
});

test('paste completion cannot append after close/reopen or overwrite a replacement draft', async t => {
  const ui = await setup(t); let reader;
  ui.dom.window.FileReader = class {constructor() {reader = this;} readAsDataURL() {}};
  const file = new ui.dom.window.File([new Uint8Array([1])], 'image.png', {type: 'image/png'});
  pasteFiles(ui, [file]); await settle();
  ui.button('关闭').click(); ui.composer.show();
  reader.result = `data:image/png;base64,${png}`; reader.onload(); await settle();
  assert.equal(ui.composer.getContent().resources, undefined);
  ui.button('新建草稿').click(); await settle(); assert.equal(ui.composer.getContent().nextId, 1);
});

test('image validation rejects duplicate marker IDs and unsupported material without consuming an ID', async t => {
  const ui = await setup(t); assert.equal(ui.composer.addImage(pastedImage()), true);
  const draft = ui.composer.getContent();
  assert.throws(() => validatePromptContent({...draft, references: [{id: 1, context: component()}]}), /重复/);
  for (const bad of [{...pastedImage(), base64: 'not-base64'}, {...pastedImage(), mediaType: 'image/svg+xml'}, {...pastedImage(), source: 'runtime'}]) assert.throws(() => ui.composer.addImage(bad));
  assert.throws(() => ui.composer.addResource({source: 'file', name: 'empty.txt', mediaType: 'text/plain', base64: ''}), /为空/);
  assert.equal(ui.composer.getContent().nextId, 2);
});

test('legacy images stay unchanged alongside resources and every attachment is emitted once', async t => {
  const legacy = {id: 2, ...pastedImage()};
  const resource = {id: 5, source: 'file', name: 'notes.md', mediaType: 'text/markdown', base64: btoa('# Original')};
  const draft = {revision: 7, body: '[#1][#2][#5]', references: [{id: 1, context: component()}], images: [legacy], resources: [resource], nextId: 6};
  const ui = await setup(t, {draft});
  assert.equal(ui.requests.length, 1);
  assert.deepEqual(ui.composer.getContent(), {body: draft.body, references: draft.references, images: [legacy], resources: [resource], nextId: 6});
  assert.equal(ui.composer.addResource({source: 'file', name: 'notes.md', mediaType: 'text/markdown', base64: btoa('# Another')}), true);
  const content = ui.composer.getContent();
  assert.deepEqual(content.images, [legacy]);
  assert.equal(content.resources[1].id, 6);
  const attachments = getPromptAttachments(content);
  assert.deepEqual(attachments.map(value => value.name), ['context-1.json', '[#2] same.png', '[#5] notes.md', '[#6] notes.md']);
  assert.equal(attachments[1].bytesBase64, png);
  assert.throws(() => validatePromptContent({...content, resources: [{...resource, id: 2}]}), /重复/);
  assert.equal(await ui.composer.flush(), true);
  assert.deepEqual(ui.saved().images, [legacy]);
});

test('host storage quota failure keeps Browse available and preserves pasted bytes for copy and export', async t => {
  let browsed = 0, acquired = 0;
  const ui = await setup(t, {request: async request => request.operation === 'read-draft' ? {ok: true, draft: {revision: 0, body: '', references: [], nextId: 1}} : {ok: false, error: 'host storage quota exceeded'}, callbacks: {onBrowse: () => {browsed++;}}});
  ui.composer.addImage(pastedImage()); assert.equal(await ui.composer.flush(), false);
  assert.equal(ui.composer.getContent().resources[0].base64, png);
  assert.equal(JSON.parse(serializeContextBundle(ui.composer.getContent())).resources[0].base64, png);
  assert.equal(ui.button('复制给 AI').disabled, false); assert.equal(ui.button('下载上下文 JSON').disabled, false);
  ui.edit('Local writing after quota failure');
  ui.composer.setQuickActions({pageStructure: async () => {acquired++; return fullCapture();}});
  assert.equal(ui.button('添加上下文').disabled, false);
  assert.equal(ui.button('添加页面结构').disabled, true);
  assert.equal(ui.button('添加文件').disabled, true);
  ui.button('添加上下文').click(); await settle();
  assert.equal(browsed, 1); assert.equal(acquired, 0);
  assert.equal(ui.composer.getContent().body, 'Local writing after quota failure');
  assert.equal(ui.composer.getContent().resources[0].base64, png);
  t.mock.timers.tick(10000); await settle();
  assert.equal(ui.requests.length, 2);
});

test('saved service locator restores from original CAS draft without rewriting its identity',async t=>{
 const capture=fullCapture(),receipt=retained(capture);delete receipt.reference.readUrl;receipt.reference.service={serverId:'saved-server',spaceId:'saved-space'};
 const draft={revision:7,body:'Stored [#4]',nextId:5,references:[{id:4,context:capture.snapshot,retention:receipt}]};
 const ui=await setup(t,{draft});assert.equal(await ui.composer.ready,true);assert.deepEqual(ui.composer.getContent().references,draft.references);
 assert.match(ui.root.querySelector('[aria-label="可复制的页面上下文"]').value,/saved-server \/ saved-space/);assert.equal(ui.requests.length,1);
});

test('saved receipt consumes the submitted draft and expires while new edits persist',async t=>{
 const ui=await setup(t,{callbacks:{submission:{submit:async()=>({state:'saved',serverId:'server',spaceId:'space',feedbackId:'opaque'})}}});
 ui.edit('submitted');ui.composer.addReference(component());ui.button('提交反馈').click();await settle();
 assert.equal(ui.body.value,'');assert.equal(ui.saved().body,'');assert.deepEqual(ui.saved().references,[]);
 assert.equal(ui.root.querySelector('[aria-label="提交结果"]').textContent,'已提交');
 t.mock.timers.tick(3000);await settle();assert.equal(ui.root.querySelector('[aria-label="提交结果"]').textContent,'');
 ui.edit('later');assert.equal(await ui.composer.flush(),true);assert.equal(ui.saved().body,'later');
});
test('saved feedback never hides an existing draft CAS failure',async t=>{
 const ui=await setup(t,{request:async request=>request.operation==='read-draft'?{ok:true,draft:{revision:0,body:'',references:[],nextId:1}}:{ok:false,error:'draft conflict',conflict:true},callbacks:{submission:{submit:async()=>({state:'saved',address:'opaque'})}}});
 ui.edit('submitted');assert.equal(await ui.composer.flush(),false);ui.button('提交反馈').click();await settle();
 assert.match(ui.root.querySelector('.composer-settings small').textContent,/draft conflict/);assert.equal(ui.root.querySelector('[aria-label="提交结果"]').textContent,'');
});

test('consumed empty draft cannot dispatch again; explicit new prose can submit',async t=>{
 let calls=0;const ui=await setup(t,{callbacks:{submission:{submit:async()=>{calls++;return {state:'saved',serverId:'server',spaceId:'space',feedbackId:'id'};}}}});
 ui.edit('first');ui.button('提交反馈').click();await settle();assert.equal(calls,1);assert.equal(ui.button('提交反馈').disabled,true);
 ui.button('提交反馈').click();assert.equal(calls,1);
 // A synthetic event bypasses native disabled-click behavior: the handler must also guard.
 ui.button('提交反馈').dispatchEvent(new ui.dom.window.Event('click'));await settle();assert.equal(calls,1);
 ui.edit('changed');assert.equal(ui.button('提交反馈').disabled,false);
 ui.edit('first');assert.equal(ui.button('提交反馈').disabled,false);
 ui.edit('actual new intent');ui.button('提交反馈').click();await settle();assert.equal(calls,2);assert.equal(ui.button('提交反馈').disabled,true);
});

 test('explicit new draft releases only the completed saved composition guard',async t=>{
 let calls=0;const ui=await setup(t,{callbacks:{submission:{submit:async()=>{calls++;return {state:'saved',address:'opaque'};}}}});
 ui.edit('same prose');ui.button('提交反馈').click();await settle();assert.equal(ui.button('提交反馈').disabled,true);
 ui.button('新建草稿').click();await settle();ui.edit('same prose');assert.equal(ui.button('提交反馈').disabled,false);
 ui.button('提交反馈').click();await settle();assert.equal(calls,2);
 });

test('host-owned new control preserves the original editor and standalone default stays available',async t=>{
  const ui=await setup(t,{draft:{revision:0,body:'Existing draft',references:[],nextId:1},callbacks:{newDraftControl:'host',onNewDraft:()=>{throw Error('No hidden control dispatch');}}});
  assert.equal(ui.button('新建草稿').hidden,true);assert.equal(ui.body.value,'Existing draft');
  assert.equal(ui.button('下载上下文 JSON').hidden,false);assert.equal(ui.button('复制给 AI').hidden,false);
  assert.equal(ui.requests.filter(request=>request.operation!=='read-draft').length,0);
});

test('one primary action follows current connection and never falls back after a remote failure', async t => {
  let available=false, listener, local=0, remote=0;
  const ui=await setup(t,{callbacks:{presentation:'inline',onFinishLocal:async()=>{local++;return true;},submission:{label:'发送反馈',available:()=>available,subscribe:fn=>{listener=fn;return()=>{listener=undefined;};},submit:async()=>{remote++;return {state:'failed',message:'Server refused'};}}}});
  ui.edit('same draft');assert.equal(ui.button('添加'),undefined);assert.ok(ui.button('保存到本地'));
  ui.button('保存到本地').click();await settle();assert.equal(local,1);assert.equal(remote,0);
  available=true;listener();assert.ok(ui.button('发送反馈'));assert.equal(ui.button('发送反馈').closest('.composer-more'),null);
  ui.button('发送反馈').click();await settle();assert.equal(remote,1);assert.equal(local,1);assert.equal(ui.body.value,'same draft');assert.match(ui.root.textContent,/Server refused/);
  available=false;listener();assert.ok(ui.button('保存到本地'));ui.composer.dispose();assert.equal(listener,undefined);
});

test('success cleanup CAS conflict preserves original local content and exposes recovery',async t=>{
 let revision=0;
 const ui=await setup(t,{request:async request=>{
  if(request.operation==='read-draft')return {ok:true,draft:{revision:0,body:'',references:[],nextId:1}};
  if(!request.content.body)return {ok:false,conflict:true,error:'cleanup conflict'};
  return {ok:true,draft:{...request.content,revision:++revision}};
 },callbacks:{submission:{submit:async()=>({state:'saved',address:'saved'})}}});
 ui.edit('keep until cleanup confirmed');ui.button('提交反馈').click();await settle();await settle();
 assert.equal(ui.body.value,'keep until cleanup confirmed');assert.equal(ui.button('加载最新草稿').hidden,false);
 assert.match(ui.root.querySelector('.composer-settings small').textContent,/cleanup conflict/);
});

test('each success keeps its own notice and link lifetime without erasing a later pending status',async t=>{
 let calls=0, finish;
 const ui=await setup(t,{callbacks:{submission:{
  submit:()=>++calls===1?Promise.resolve({state:'saved',address:'first'}):new Promise(resolve=>{finish=resolve;}),
  savedFeedbackUrl:result=>`https://example.test/feedback/${result.address}`,
 }}});
 const status=ui.root.querySelector('[aria-label="提交结果"]'), link=ui.root.querySelector('.composer-saved-link');
 ui.edit('first');ui.button('提交反馈').click();await settle();await settle();
 assert.equal(status.textContent,'已提交');assert.equal(link.hidden,false);assert.match(link.href,/\/first$/);
 t.mock.timers.tick(1000);await settle();
 ui.edit('second');ui.button('提交反馈').click();await settle();
 assert.equal(status.textContent,'正在提交…');assert.equal(link.hidden,true);assert.equal(ui.body.value,'second');
 finish({state:'saved',address:'second'});await settle();await settle();
 t.mock.timers.tick(2999);await settle();
 assert.equal(status.textContent,'已提交');assert.equal(link.hidden,false);assert.match(link.href,/\/second$/);
 t.mock.timers.tick(1);await settle();
 assert.equal(status.textContent,'');assert.equal(link.hidden,true);assert.equal(link.hasAttribute('href'),false);
 assert.equal(ui.body.disabled,false);assert.equal(calls,2);
});

test('restored saved journal preserves a newer draft without replaying success or dispatch',async t=>{
 let calls=0;
 const ui=await setup(t,{draft:{revision:7,body:'next draft',references:[],nextId:1},callbacks:{submission:{original:{content:{body:'old submitted',references:[],nextId:1},result:{state:'saved',address:'saved'}},submit:async()=>{calls++;throw Error('must not send');}}}});
 await ui.composer.ready;assert.equal(ui.body.value,'next draft');assert.equal(ui.saved().body,'next draft');assert.equal(ui.root.querySelector('[aria-label="提交结果"]').textContent,'');assert.equal(calls,0);
});
test('restored unknown journal checks only its original and consumes it after saved lookup',async t=>{
 let calls=0,lookups=0;
 const content={body:'original unresolved',references:[],nextId:1};
 const ui=await setup(t,{draft:{...content,revision:2},callbacks:{submission:{original:{content},submit:async()=>{calls++;throw Error('must not send');},recover:async original=>{lookups++;assert.deepEqual(original,content);return {state:'saved',address:'saved'};}}}});
 await ui.composer.ready;assert.equal(ui.body.value,content.body);assert.equal(ui.button('提交反馈').disabled,true);
 await ui.composer.recoverSubmission();assert.equal(ui.body.value,'');assert.equal(ui.saved().body,'');assert.equal(calls,0);assert.equal(lookups,1);
});

test('comment drafts persist independently and partial delivery cannot submit a second time', async t => {
  let calls = 0, sent;
  const ui = await setup(t, {callbacks: {submission: {submit: async content => {calls++; sent = structuredClone(content); return {state: 'partial', serverId: 'server', spaceId: 'space', message: 'One comment saved', receipt: {state: 'unknown'}};}}}});
  ui.edit('First independent comment'); ui.composer.addImage(pastedImage());
  ui.button('添加下一条评论').click(); await settle();
  ui.edit('Second independent comment'); ui.composer.addImage(pastedImage());
  const content = ui.composer.getContent();
  assert.equal(content.comments.length, 1); assert.equal(content.comments[0].resources[0].id, 1); assert.equal(content.resources[0].id, 1);
  assert.equal(content.comments[0].id, 'initial'); assert.notEqual(content.commentId, 'initial');
  ui.button('提交反馈').click(); await settle();
  assert.equal(calls, 1); assert.deepEqual(sent, content); assert.deepEqual(ui.composer.getContent(), content);
  assert.match(ui.root.querySelector('[aria-label="提交结果"]').textContent, /部分已提交/);
  assert.equal(ui.button('提交反馈').disabled, true);
  ui.button('提交反馈').dispatchEvent(new ui.dom.window.Event('click')); await settle();
  assert.equal(calls, 1); assert.equal(await ui.composer.flush(), false);
});


test('current component screenshot directly collects original bytes, cancels superseded capture and keeps draft on failure', async t => {
  let finish, oldSignal, retains = 0;
  const capture = fullCapture(); capture.visual = [{role: 'selected', basis: 'runtime', capturedAt: capture.snapshot.capturedAt, mediaType: 'image/png', base64: png}];
  const ui = await setup(t, {callbacks: {retain: async () => {retains++; throw Error('not expected');}, quickActions: {
    componentScreenshot: signal => {oldSignal = signal; return new Promise(resolve => {finish = resolve;});},
    pageScreenshot: async () => capture,
  }}});
  ui.edit('Keep body');
  ui.button('添加当前组件截图').click(); await settle();
  ui.button('添加页面截图').click(); await settle();
  assert.equal(oldSignal.aborted, true); finish(capture); await settle();
  assert.equal(ui.composer.getContent().references.length, 1);
  ui.composer.setQuickActions({componentScreenshot: async () => capture});
  ui.button('添加当前组件截图').click(); await settle();
  assert.equal(ui.composer.getContent().references.length, 2); assert.equal(retains, 0);
  assert.equal(ui.composer.getContent().references[1].visual[0].base64, capture.visual[0].base64);
  const before = ui.composer.getContent();
  ui.composer.setQuickActions({componentScreenshot: async () => {throw Error('capture failed');}});
  ui.button('添加当前组件截图').click(); await settle();
  assert.deepEqual(ui.composer.getContent(), before);
  assert.match(ui.root.querySelector('.composer-status').textContent, /capture failed/);
});

test('object quick actions collect original raster and scoped JSON resources without creating React context', async t => {
  const structure = {kind:'object-inspection',source:{id:'canvas'},range:{depth:0,scene:false},structure:{nodes:[{id:'selected'}]}};
  const screenshot = {source:'file',name:'object.png',mediaType:'image/png',base64:png};
  const resource = {source:'file',name:'inspection-object-structure.json',mediaType:'application/json',base64:btoa(JSON.stringify(structure))};
  const ui = await setup(t, {callbacks:{quickActions:{subject:'object',componentScreenshot:async()=>screenshot,componentStructure:async()=>resource}}});
  ui.edit('Canvas feedback');
  ui.button('添加当前对象截图').click();await settle();
  ui.button('添加当前对象结构').click();await settle();
  const content=ui.composer.getContent();
  assert.equal(content.references.length,0);
  assert.deepEqual(content.resources.map(({id,...value})=>value),[screenshot,resource]);
  assert.match(content.body,/Canvas feedback/);
  assert.deepEqual(JSON.parse(atob(content.resources[1].base64)),structure);
  ui.composer.setQuickActions({componentScreenshot:async()=>fullCapture()});
  assert.ok(ui.button('添加当前组件截图'));
});

// A material belongs to its comment: identical IDs in other comments must survive.
test('retained comment materials can be removed without removing another comment material with the same ID', async t => {
  const ui = await setup(t, {draft: {revision: 0, body: 'current [#1]', references: [], images: [{id: 1, ...pastedImage()}], nextId: 2,
    comments: [{id: 'earlier', body: 'earlier [#1]', references: [], images: [{id: 1, ...pastedImage()}], nextId: 2}]}});
  const earlier = ui.root.querySelector('.composer-comment-row');
  const remove = earlier.querySelector('[aria-label="移除 #1"]');
  assert.equal(remove.disabled, false); remove.click();
  const content = ui.composer.getContent();
  assert.equal(content.comments[0].body, 'earlier ');
  assert.equal(getPromptAttachments(content.comments[0]).length, 0);
  assert.equal(getPromptAttachments(content).length, 1);
  assert.equal(ui.body.value, 'current [#1]');
  assert.equal(await ui.composer.flush(), true);
  assert.equal(getPromptAttachments(ui.saved().comments[0]).length, 0);
});

test('one click clears the entire local draft and persists it before reopening', async t => {
  const ui = await setup(t, {draft: {revision: 0, title: 'Discard', body: 'unfinished [#2]', references: [{id: 1, context: domContext}],
    resources: [{id: 2, ...pastedImage()}], nextId: 3,
    comments: [{id: 'earlier', body: 'old [#1]', references: [], images: [{id: 1, ...pastedImage()}], nextId: 2}]}});
  ui.button('清空当前草稿').click(); await settle();
  assert.deepEqual(ui.composer.getContent(), {body: '', references: [], nextId: 1});
  assert.equal(ui.saved().body, ''); assert.equal(ui.saved().comments, undefined);
  assert.equal(ui.saved().title, undefined); assert.equal(ui.saved().resources, undefined);
  ui.composer.show(); assert.equal(ui.body.value, '');
  assert.equal(ui.composer.addImage(pastedImage()), true);
  assert.equal(ui.composer.getContent().resources[0].id, 1);
});

test('clear remains unavailable while a remote submission outcome is unknown', async t => {
  const ui = await setup(t, {callbacks: {submission: {submit: async () => ({state: 'unknown', message: 'Receipt unavailable'})}}});
  ui.edit('Preserve original request'); ui.button('提交反馈').click(); await settle();
  assert.equal(ui.button('清空当前草稿').disabled, true);
  ui.button('清空当前草稿').click();
  assert.equal(ui.body.value, 'Preserve original request');
});

test('clear invalidates an in-flight pasted image so its completion cannot restore discarded material', async t => {
  const ui = await setup(t); let reader;
  ui.dom.window.FileReader = class {constructor() {reader = this;} readAsDataURL() {}};
  const file = new ui.dom.window.File([new Uint8Array([1])], 'image.png', {type: 'image/png'});
  ui.edit('discard this'); pasteFiles(ui, [file]); await settle();
  ui.button('清空当前草稿').click();
  reader.result = `data:image/png;base64,${png}`; reader.onload(); await settle();
  assert.deepEqual(ui.composer.getContent(), {body: '', references: [], nextId: 1});
  assert.equal(await ui.composer.flush(), true);
  assert.equal(ui.saved().resources, undefined);
});

const settleHistory = async () => {await settle(); await new Promise(resolve => setImmediate(resolve)); await settle();};

test('message history opens read-only, copies retained prompt and returns to the untouched draft', async t => {
  let writes = 0, copied;
  const history = {
    async list() {return {items: [{id: 'original', title: 'Saved message', preview: 'Original prompt'}], complete: true};},
    async read(id) {assert.equal(id, 'original'); return {text: 'Original prompt\n\nimage.png：https://example.test/original-image'};},
  };
  const ui = await setup(t, {draft: {revision: 1, body: 'Unsent draft', references: [], nextId: 1}, callbacks: {submission: {history, submit: async () => {writes++; throw Error('must not submit');}}}});
  Object.defineProperty(ui.dom.window.navigator, 'clipboard', {value: {writeText: async text => {copied = text;}}});
  const snapshot = ui.composer.getContent();
  ui.button('已发送').click(); await settleHistory();
  assert.equal(ui.root.querySelector('[aria-label="已发送"]').hidden, false);
  ui.root.querySelector('.composer-history-row').click(); await settleHistory();
  const reader = ui.root.querySelector('[aria-label="已发送反馈正文"]');
  assert.equal(reader.readOnly, true); assert.match(reader.value, /^Original prompt/);
  ui.button('复制提示词').click(); await settleHistory(); assert.equal(copied, reader.value);
  ui.button('关闭已发送').click(); await settleHistory();
  assert.equal(ui.root.querySelector('[aria-label="已发送"]'), null);
  assert.deepEqual(ui.composer.getContent(), snapshot); assert.equal(writes, 0); assert.equal(ui.requests.length, 1);
  assert.equal(ui.root.activeElement, ui.button('已发送'));
});

test('history closes during a pending read without showing late content or changing the draft', async t => {
  let resolveRead, signal, lists = 0;
  const ui = await setup(t, {callbacks: {submission: {history: {
    async list() {lists++; return {items: [{id: 'old', title: 'Old', preview: 'Retained'}], complete: false};},
    read(id, originalSignal) {signal = originalSignal; return new Promise(resolve => {resolveRead = resolve;});},
  }, submit: async () => {throw Error('must not submit');}}}});
  ui.edit('Keep draft'); ui.button('已发送').click(); await settleHistory();
  assert.match(ui.root.querySelector('.composer-history').textContent, /仅显示本次载入的反馈/);
  ui.root.querySelector('.composer-history-row').click(); await settleHistory();
  ui.button('关闭已发送').dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', {key: 'Escape', bubbles: true})); await settleHistory();
  assert.equal(signal.aborted, true); resolveRead({text: 'Late original'}); await settleHistory();
  assert.equal(ui.root.querySelector('.composer-history'), null); assert.equal(ui.body.value, 'Keep draft');
  ui.button('已发送').click(); await settleHistory(); assert.equal(lists, 2);
});

test('history failure can be read again without submitting or replacing the draft', async t => {
  let calls = 0;
  const ui = await setup(t, {callbacks: {submission: {history: {
    async list() {if (++calls === 1) throw Error('Offline'); return {items: [], complete: true};},
    async read() {throw Error('unexpected read');},
  }, submit: async () => {throw Error('must not submit');}}}});
  ui.edit('Keep offline draft'); ui.button('已发送').click(); await settleHistory();
  assert.match(ui.root.querySelector('.composer-history').textContent, /Offline/);
  ui.button('重新读取').click(); await settleHistory();
  assert.match(ui.root.querySelector('.composer-history').textContent, /暂无已发送/); assert.equal(ui.body.value, 'Keep offline draft');
});


test('HTML material details show compact debugging facts first and preserve raw data on demand', async t => {
  const ui = await setup(t);
  const snapshot = {...domContext, capturedAt:'2026-11-17T12:00:00Z',children:[],viewport:{width:1908,height:962,scrollX:0,scrollY:0},
    element:{tag:'aside',role:'complementary',text:'DancingAI Playground'},
    locators:[{kind:'css',value:'#sidebar',matches:1}],rect:{x:0,y:0,width:180,height:962},
    gaps:['DOM-derived semantics are partial, not the browser accessibility tree or a source-code mapping.', 'Stylesheet read failed: denied']};
  const structure = {basis:'dom-derived',capturedAt:snapshot.capturedAt,selectedId:'aside',gaps:[],nodes:[
    {id:'aside',tag:'aside',label:'<aside>',childCount:1},
    {id:'nav',parentId:'aside',tag:'nav',label:'<nav> 开发场景',childCount:0}]};
  const value = {kind:'inspection-panel',version:1,origin:{kind:'html',view:'structure',scope:'selected',depth:2},capture:{snapshot,structure}};
  const base64 = Buffer.from(JSON.stringify(value)).toString('base64');
  ui.composer.addResource({source:'file',name:'inspection-html-structure.json',mediaType:'application/json',base64,page:snapshot.page});
  ui.button('查看资源 #1').click(); await new Promise(resolve => setImmediate(resolve));
  const detail = ui.root.querySelector('.composer-material-detail');
  const text = detail.querySelector('.resource-text').textContent;
  assert.match(text,/HTML <aside> · role=complementary/);
  assert.match(text,/Position: 0, 0 · Size: 180 × 962/);
  assert.match(text,/Element structure: Selected element · 2 descendant levels/);
  assert.match(text,/<nav label="开发场景" \/>/);
  assert.match(text,/Read limitations: Stylesheet read failed: denied/);
  assert.doesNotMatch(text,/DOM-derived semantics|gaps|capturedAt|nodeId|"capture"/);
  const raw = [...detail.querySelectorAll('details')].find(node => node.querySelector('summary')?.textContent === '原始数据');
  assert.equal(raw.open,false);
  assert.match(raw.textContent,/DOM-derived semantics/);
  raw.open = true; assert.match(raw.textContent,/"capture"/);
  assert.equal(ui.composer.getContent().resources[0].base64,base64);
  ui.button('关闭材料详情').click(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(ui.root.activeElement,ui.button('查看资源 #1'));
});
