import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { installDesignBrowser, mountDesignBrowserShell, mountDesignDocumentWorkspace } from '../dist/inspection-design.mjs';

const publication = JSON.parse(await readFile(new URL('../examples/design-manifest.json', import.meta.url), 'utf8'));
const source = () => ({ kind: 'inline', publication: structuredClone(publication) });
const turn = () => new Promise(resolve => setTimeout(resolve, 0));
function business(document) {
  const root = document.documentElement;
  for (const [name, value] of Object.entries({ project: 'checkout-demo', revision: 'preview-1', document: 'checkout-document', page: 'checkout' })) root.setAttribute(`data-design-${name}`, value);
  document.body.innerHTML = '<button id="a" data-design-instance="confirm-top">Confirm first</button><button id="b" data-design-instance="confirm-bottom">Confirm second</button><output id="count">0</output>';
  let count = 0;
  for (const button of document.querySelectorAll('button')) button.addEventListener('click', () => { document.getElementById('count').value = String(++count); });
}
function pair() {
  const parent = new JSDOM('<!doctype html><body><main id="host"></main></body>', { url: 'https://consumer.example/workspace' });
  const target = new JSDOM('<!doctype html><body></body>', { url: 'https://consumer.example/business' });
  business(target.window.document);
  return { parent, target, container: parent.window.document.getElementById('host') };
}
const tab = (element, source) => element.shadowRoot.querySelector(`[data-source="${source}"]`).click();

test('parent shell keeps actual target identity, observation, native evidence and independent business interaction', async t => {
  const { parent, target, container } = pair(); t.after(() => { parent.window.close(); target.window.close(); });
  const document = target.window.document;
  const controller = installDesignBrowser({ document, source: source() }); t.after(() => controller.dispose()); await controller.ready;
  const a = document.getElementById('a'); controller.inspect(a);
  const native = { componentId: 'original-runtime-component', state: { kind: 'actual-provider-value', confirmed: false }, originalNotes: 'x'.repeat(16500), end: 'original-value-end' };
  const shell = mountDesignBrowserShell(controller, { container, evidenceProvider: async request => {
    assert.equal(request.document, document); assert.equal(request.element, a);
    return { implementation: { status: 'available', source: 'Existing component index', value: native }, runtime: { status: 'available', source: 'Existing readState', value: native, facts: [{ label: 'confirmed / useState', value: false }] } };
  } }); t.after(() => shell.dispose());
  assert.equal(shell.element.ownerDocument, parent.window.document);
  a.click(); assert.equal(document.getElementById('count').value, '1');
  tab(shell.element, 'implementation'); await turn();
  assert.equal(shell.getViewState().evidence.result.implementation.value, native);
  assert.deepEqual(shell.getViewState().subjectIds, ['component.confirm']);
  tab(shell.element, 'observation'); await turn();
  const observed = shell.getViewState().observation;
  assert.equal(observed.id, 'a'); assert.equal(observed.documentUrl, document.URL);
  assert.equal(observed.viewport.width, target.window.innerWidth); assert.equal(typeof observed.computedStyle.display, 'string');
  assert.equal(controller.getState().selection, a);
  const root = shell.element.shadowRoot;
  assert.match(root.querySelector('.reader-subject-header').textContent, /confirm-top-binding/);
  assert.match(root.querySelector('.workspace-status').textContent, /confirm-top-binding/);
  assert.match(root.querySelector('.source-availability').textContent, /confirmed \/ useStatefalse/);
  const raw = [...root.querySelectorAll('.native-details')].find(node => node.querySelector('summary').textContent === '原生 Runtime 数据');
  assert.equal(raw.open, false); assert.deepEqual(JSON.parse(raw.querySelector('pre').textContent), native);
  assert.equal(shell.getViewState().evidence.result.runtime.value, native);
  controller.setPicking(true); a.click(); assert.equal(document.getElementById('count').value, '1');
  assert.equal(controller.getState().picking, false);
  const originalRemove = Object.getOwnPropertyDescriptor(target.window, 'removeEventListener');
  Object.defineProperty(target.window, 'removeEventListener', { configurable: true, get() { throw new target.window.DOMException('WindowProxy became foreign', 'SecurityError'); } });
  shell.dispose(); controller.dispose();
  if (originalRemove) Object.defineProperty(target.window, 'removeEventListener', originalRemove); else delete target.window.removeEventListener;
  a.click(); assert.equal(document.getElementById('count').value, '2');
  assert.equal(parent.window.document.querySelector('[data-inspection-design-tool]'), null);
  assert.equal(document.querySelector('[data-inspection-design-tool]'), null);
});

test('late host evidence is fenced by selected actual element and shell disposal', async t => {
  const { parent, target, container } = pair(); t.after(() => { parent.window.close(); target.window.close(); });
  const controller = installDesignBrowser({ document: target.window.document, source: source() }); t.after(() => controller.dispose()); await controller.ready;
  controller.inspect(target.window.document.getElementById('a'));
  const requests = [];
  const shell = mountDesignBrowserShell(controller, { container, evidenceProvider: request => new Promise(resolve => { requests.push({ request, resolve }); }) });
  tab(shell.element, 'observation'); await turn();
  controller.inspect(target.window.document.getElementById('b')); await turn();
  assert.equal(requests[0].request.signal.aborted, true);
  const result = { implementation: { status: 'available', source: 'Late provider', value: { stale: true } }, runtime: { status: 'unavailable', source: 'Runtime', reason: 'Unavailable' } };
  requests[0].resolve(result); await turn();
  assert.equal(shell.getViewState().observation.id, 'b'); assert.equal(shell.getViewState().evidence.result, null);
  shell.dispose(); requests.at(-1).resolve(result); await turn();
  assert.equal(shell.element.isConnected, false); assert.equal(requests.at(-1).request.signal.aborted, true);
});

test('native graph and resource dialog use authored data and restore exact resource trigger', async t => {
  const { parent, target, container } = pair(); t.after(() => { parent.window.close(); target.window.close(); });
  const controller = installDesignBrowser({ document: target.window.document, source: source() }); t.after(() => controller.dispose()); await controller.ready;
  controller.selectSubjects(['page.checkout']);
  const shell = mountDesignBrowserShell(controller, { container }); t.after(() => shell.dispose());
  const root = shell.element.shadowRoot;
  assert.ok(root.querySelector('.design-subject').compareDocumentPosition(root.querySelector('.design-graph')) & parent.window.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.equal(root.querySelectorAll('.graph-node').length, publication.manifest.processes[0].steps.length);
  root.querySelector('.graph-node').dispatchEvent(new parent.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.match(root.querySelector('.graph-outcome').textContent, /Review total/);
  controller.selectSubjects(['component.confirm']);
  assert.equal(root.querySelector('.design-subject h2'), null);
  assert.ok(root.querySelector('.design-resources'));
  const trigger = [...root.querySelectorAll('button')].find(button => button.textContent === '阅读资源');
  trigger.click();
  assert.equal(root.querySelector('dialog').open, true);
  assert.equal(root.querySelector('dialog iframe').src, 'https://consumer.example/resources/confirmation.html');
  [...root.querySelectorAll('dialog button')].find(button => button.textContent === '关闭资源').click();
  assert.equal(root.querySelector('dialog').open, false); assert.equal(root.activeElement, trigger);
});

test('workspace scopes the real iframe, refuses inaccessible Documents and leaves business Document on teardown', async t => {
  const parent = new JSDOM('<!doctype html><body><div id="host"></div><iframe title="Business"></iframe></body>', { url: 'https://consumer.example/workspace' });
  t.after(() => parent.window.close());
  const document = parent.window.document, frame = document.querySelector('iframe');
  const workspace = mountDesignDocumentWorkspace({ container: document.getElementById('host'), frame, browser: { source: source() } });
  t.after(() => workspace.dispose());
  business(frame.contentDocument);
  await workspace.ready; await turn();
  const targetDocument = frame.contentDocument, controller = workspace.getState().controller;
  assert.equal(controller.document, targetDocument); assert.equal(workspace.element.ownerDocument, document);
  const selected = targetDocument.getElementById('a');
  let reveals = 0; selected.scrollIntoView = () => { ++reveals; };
  controller.inspect(selected); await turn(); await turn();
  assert.equal(reveals, 1);
  tab(workspace.element, 'observation'); selected.dispatchEvent(new parent.window.Event('input', { bubbles: true }));
  await turn(); await turn(); assert.equal(reveals, 1);
  const expand = [...workspace.element.shadowRoot.querySelectorAll('button')].find(button => button.textContent === '展开预览');
  expand.click(); await turn(); await turn();
  assert.equal(expand.textContent, '收起预览'); assert.equal(expand.getAttribute('aria-expanded'), 'true'); assert.equal(reveals, 2);
  expand.click(); await turn(); await turn();
  assert.equal(expand.getAttribute('aria-expanded'), 'false'); assert.equal(reveals, 3); assert.equal(frame.contentDocument, targetDocument);
  selected.click();
  assert.equal(targetDocument.getElementById('count').value, '1');
  Object.defineProperty(frame, 'contentDocument', { configurable: true, get() { throw new Error('Blocked by origin'); } });
  frame.dispatchEvent(new parent.window.Event('load'));
  assert.equal(workspace.getState().status, 'unavailable'); assert.equal(controller.getState().status, 'disposed');
  assert.equal(workspace.selectSubjects(['component.confirm']).status, 'ready');
  assert.deepEqual(workspace.getState().catalogReading.bindings, []);
  assert.equal(workspace.getState().controller, null); assert.equal(workspace.getViewState().observation, null);
  delete frame.contentDocument; workspace.refresh(); await workspace.ready; await turn();
  const currentDocument = frame.contentDocument;
  workspace.dispose();
  assert.equal(frame.contentDocument, currentDocument); assert.equal(frame.isConnected, true);
  assert.equal(document.querySelector('[data-inspection-design-tool]'), null);
  currentDocument.getElementById('a').click(); assert.equal(currentDocument.getElementById('count').value, '2');
});

test('an initially inaccessible target reads parent JSON catalog without inventing a document association', async t => {
  const parent = new JSDOM('<!doctype html><body><div id="host"></div><iframe title="Foreign business"></iframe><script type="application/json" id="publication"></script></body>', { url: 'https://consumer.example/review/workspace.html' });
  const document = parent.window.document, frame = document.querySelector('iframe');
  document.getElementById('publication').textContent = JSON.stringify(publication);
  Object.defineProperty(frame, 'contentDocument', { configurable: true, get() { throw new Error('Cross-origin refusal'); } });
  const workspace = mountDesignDocumentWorkspace({ container: document.getElementById('host'), frame, browser: { source: { kind: 'script', id: 'publication' } } });
  t.after(() => { workspace.dispose(); delete frame.contentDocument; parent.window.close(); });
  const loaded = await workspace.ready;
  assert.equal(loaded.status, 'unavailable'); assert.equal(loaded.controller, null);
  assert.equal(loaded.publication.manifest.projectId, publication.manifest.projectId);
  const reading = workspace.selectSubjects(['component.confirm']);
  assert.equal(reading.status, 'ready'); assert.deepEqual(reading.bindings, []);
  assert.equal(workspace.getViewState().observation, null);
  assert.equal(workspace.element.shadowRoot.querySelector('a').href, 'https://consumer.example/review/resources/confirmation.html');
});
