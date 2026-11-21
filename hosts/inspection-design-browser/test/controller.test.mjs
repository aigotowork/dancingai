import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { installDesignBrowser, mountDesignBrowserShell } from '../dist/inspection-design.mjs';

const publication = JSON.parse(await readFile(new URL('../examples/design-manifest.json', import.meta.url), 'utf8'));
const copy = () => structuredClone(publication);
const turn = () => new Promise(resolve => setTimeout(resolve, 0));
function scene() {
  const dom = new JSDOM('<!doctype html><html data-design-project="checkout-demo" data-design-revision="preview-1" data-design-document="checkout-document" data-design-page="checkout"><body><button id="a" data-design-instance="confirm-top">Top</button><button id="b" data-design-instance="confirm-bottom">Bottom</button><button id="missing" data-design-id="absent">Missing</button></body></html>', { url: 'https://consumer.example/checkout' });
  return { dom, document: dom.window.document, window: dom.window };
}
const inline = () => ({ kind: 'inline', publication: copy() });

test('singleton, repeated design instances, inactive click, active pick and complete disposal', async t => {
  const { dom, document, window } = scene();
  t.after(() => dom.window.close());
  const controller = installDesignBrowser({ document, source: inline() });
  t.after(() => controller.dispose());
  assert.equal(installDesignBrowser({ document, source: { kind: 'inline', publication: {} } }), controller);
  assert.equal((await controller.ready).reading.status, 'ready');
  const first = controller.inspect(document.getElementById('a'));
  const second = controller.inspect(document.getElementById('b'));
  assert.deepEqual(first.subjects.map(subject => subject.id), ['component.confirm']);
  assert.deepEqual(second.subjects, first.subjects);
  assert.notEqual(first.bindings[0].id, second.bindings[0].id);
  let businessClicks = 0;
  document.getElementById('a').addEventListener('click', () => businessClicks++);
  document.getElementById('a').click();
  assert.equal(businessClicks, 1);
  const shell = mountDesignBrowserShell(controller);
  assert.equal(mountDesignBrowserShell(controller), shell);
  controller.setPicking(true);
  document.getElementById('a').click();
  assert.equal(businessClicks, 1);
  assert.equal(controller.getState().selection.id, 'a');
  assert.equal(controller.getState().picking, false);
  controller.setPicking(true);
  window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  assert.equal(controller.getState().picking, false);
  let notifications = 0;
  controller.subscribe(() => notifications++);
  controller.dispose();
  const afterDispose = notifications;
  assert.equal(document.querySelector('[data-inspection-design-tool]'), null);
  document.documentElement.setAttribute('data-design-revision', 'changed');
  window.dispatchEvent(new window.PopStateEvent('popstate'));
  await turn();
  assert.equal(notifications, afterDispose);
  document.getElementById('a').click();
  assert.equal(businessClicks, 2);
  const fresh = installDesignBrowser({ document, source: inline() });
  assert.notEqual(fresh, controller);
  fresh.dispose();
});

test('canonical missing, stale, mismatch, ambiguity and dynamic association are retained', async t => {
  const { dom, document } = scene();
  t.after(() => dom.window.close());
  const controller = installDesignBrowser({ document, source: inline() });
  t.after(() => controller.dispose());
  await controller.ready;
  assert.equal(controller.inspect(document.getElementById('missing')).status, 'missing');
  controller.inspect(document.getElementById('a'));
  document.documentElement.setAttribute('data-design-revision', 'preview-2');
  await turn();
  assert.equal(controller.getState().reading.status, 'stale');
  assert.equal(controller.getState().reading.subjects.length, 0);
  document.documentElement.setAttribute('data-design-revision', 'preview-1');
  document.documentElement.setAttribute('data-design-document', 'other-document');
  await turn();
  // Explicit binding ID must reject a different document rather than choose by name.
  document.getElementById('a').setAttribute('data-design-binding', 'confirm-top-binding');
  await turn();
  assert.equal(controller.getState().reading.status, 'mismatch');
  document.documentElement.setAttribute('data-design-document', 'checkout-document');
  const conflict = copy();
  conflict.bindings.bindings.push({ ...conflict.bindings.bindings[2], id: 'conflicting-binding', subjectIds: ['region.payment'] });
  await controller.update({ source: { kind: 'inline', publication: conflict } });
  assert.equal(controller.getState().reading.status, 'ambiguous');
  await controller.update({ source: inline() });
  document.getElementById('a').remove();
  await turn();
  assert.equal(controller.getState().selection, document.documentElement);
  assert.equal(controller.getState().reading.subjects[0].id, 'page.checkout');
});

test('missing source, invalid JSON, invalid publication, URL failure and metadata recovery', async t => {
  const { dom, document } = scene();
  t.after(() => dom.window.close());
  const controller = installDesignBrowser({ document });
  t.after(() => controller.dispose());
  assert.equal((await controller.ready).failure.code, 'missing-source');
  const script = document.createElement('script');
  script.type = 'application/json'; script.id = 'publication'; script.textContent = '{bad'; document.body.append(script);
  assert.equal((await controller.update({ source: { kind: 'script', id: script.id } })).failure.code, 'invalid-json');
  assert.equal((await controller.update({ source: { kind: 'inline', publication: {} } })).failure.code, 'invalid-publication');
  assert.equal(controller.getState().publication, null);
  assert.equal((await controller.update({ source: { kind: 'url', url: './not-found.json' }, fetch: async () => new Response('', { status: 404 }) })).failure.code, 'load-failed');
  script.textContent = JSON.stringify(publication);
  document.documentElement.removeAttribute('data-design-document');
  const noContext = await controller.update({ source: { kind: 'script', id: script.id } });
  assert.equal(noContext.status, 'ready');
  assert.equal(noContext.associationFailure.code, 'missing-context');
  document.documentElement.setAttribute('data-design-document', 'checkout-document');
  await turn();
  assert.equal(controller.getState().status, 'ready');
  assert.equal(controller.getState().reading.status, 'ready');
});

test('superseded and disposed pending fetches settle even when transport ignores abort', async t => {
  const { dom, document } = scene();
  t.after(() => dom.window.close());
  let resolveOld;
  const controller = installDesignBrowser({ document, source: { kind: 'url', url: './old.json' }, fetch: () => new Promise(resolve => { resolveOld = resolve; }) });
  t.after(() => controller.dispose());
  const oldReady = controller.ready;
  await controller.update({ source: inline() });
  await oldReady;
  resolveOld(new Response(JSON.stringify({ manifest: { ...publication.manifest, revision: 'obsolete' } })));
  await turn();
  assert.equal(controller.getState().publication.manifest.revision, 'preview-1');
  assert.equal(controller.getState().resourceBaseUrl, document.baseURI);
  const pending = controller.update({ source: { kind: 'url', url: './never.json' }, fetch: () => new Promise(() => {}) });
  controller.setPicking(true);
  controller.dispose();
  assert.equal((await pending).status, 'disposed');
  assert.equal(controller.getState().picking, false);
});

test('URL timeout is visible and does not wait forever for an uncooperative transport', async t => {
  const { dom, document } = scene();
  t.after(() => dom.window.close());
  const controller = installDesignBrowser({ document, source: { kind: 'url', url: './never.json' }, fetch: () => new Promise(() => {}), timeoutMs: 5 });
  t.after(() => controller.dispose());
  assert.equal((await controller.ready).failure.code, 'timeout');
});

test('a subscriber can replace a loading request without losing latest completion or cancellation', async t => {
  const { dom, document } = scene();
  t.after(() => dom.window.close());
  const controller = installDesignBrowser({ document, source: inline() });
  t.after(() => controller.dispose());
  await controller.ready;
  let replaced = false;
  controller.subscribe(state => {
    if (state.status === 'loading' && !replaced) {
      replaced = true;
      void controller.update({ source: inline() });
    }
  });
  const superseded = controller.update({ source: { kind: 'url', url: './pending.json' }, fetch: () => new Promise(() => {}) });
  assert.equal((await controller.ready).status, 'ready');
  await superseded;
  assert.equal(controller.getState().publication.manifest.revision, 'preview-1');
});

test('catalog selection works without document metadata or bindings and preserves independent DOM state', async t => {
  const { dom, document, window } = scene();
  t.after(() => dom.window.close());
  for (const element of document.querySelectorAll('*')) {
    for (const attribute of [...element.attributes]) if (attribute.name.startsWith('data-design-')) element.removeAttribute(attribute.name);
  }
  const authoredOnly = copy();
  delete authoredOnly.bindings;
  const controller = installDesignBrowser({ document, source: { kind: 'inline', publication: authoredOnly } });
  t.after(() => controller.dispose());
  const loaded = await controller.ready;
  assert.equal(loaded.status, 'ready');
  assert.equal(loaded.context, null);
  assert.equal(loaded.reading, null);
  assert.equal(loaded.associationFailure.code, 'missing-context');
  const domSelection = loaded.selection;
  const shell = mountDesignBrowserShell(controller);
  const selector = shell.element.shadowRoot.querySelector('select');
  assert.equal(selector.options.length, authoredOnly.manifest.subjects.length + 1);
  selector.value = 'component.confirm';
  selector.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(controller.getState().catalogReading.status, 'ready');
  assert.deepEqual(controller.getState().catalogReading.subjects.map(subject => subject.id), ['component.confirm']);
  assert.deepEqual(controller.getState().catalogReading.bindings, []);
  assert.equal(controller.getState().selection, domSelection);
  assert.equal(controller.getState().reading, null);
  assert.equal(controller.getState().context, null);
  assert.match(shell.element.shadowRoot.textContent, /Authored catalog/);
  assert.match(shell.element.shadowRoot.textContent, /Confirm the reviewed amount/);
  controller.selectSubjects(['page.checkout', 'component.confirm']);
  assert.equal(controller.getState().catalogReading.subjects.length, 2);
  controller.selectSubjects([]);
  assert.equal(controller.getState().catalogReading, null);
  assert.equal(controller.getState().selection, domSelection);
});

test('resources resolve from admitted redirected publication URL and stable inline bases', async t => {
  const { dom, document } = scene();
  t.after(() => dom.window.close());
  const response = new Response(JSON.stringify(publication));
  Object.defineProperty(response, 'url', { value: 'https://assets.example/designs/release-1/design-manifest.json' });
  const controller = installDesignBrowser({ document, source: { kind: 'url', url: 'https://cdn.example/current.json' }, fetch: async url => {
    assert.equal(url, 'https://cdn.example/current.json');
    return response;
  } });
  t.after(() => controller.dispose());
  await controller.ready;
  controller.inspect(document.getElementById('a'));
  const shell = mountDesignBrowserShell(controller);
  const resourceHref = () => shell.element.shadowRoot.querySelector('a').href;
  assert.equal(controller.getState().resourceBaseUrl, response.url);
  assert.equal(resourceHref(), 'https://assets.example/designs/release-1/resources/confirmation.html');
  const base = document.createElement('base');
  base.href = 'https://unrelated.example/page/';
  document.head.append(base);
  await turn();
  assert.equal(resourceHref(), 'https://assets.example/designs/release-1/resources/confirmation.html');
  await controller.update({ source: { kind: 'inline', publication: copy(), resourceBaseUrl: 'https://docs.example/review/' } });
  assert.equal(resourceHref(), 'https://docs.example/review/resources/confirmation.html');
  await controller.update({ source: inline() });
  assert.equal(resourceHref(), 'https://unrelated.example/page/resources/confirmation.html');
  base.href = 'https://later.example/';
  controller.inspect(document.getElementById('a'));
  assert.equal(resourceHref(), 'https://unrelated.example/page/resources/confirmation.html');
});
