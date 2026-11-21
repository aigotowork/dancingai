import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getEventListeners } from 'node:events';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { projectHistoryFixture, deferred, extensionOrigin, ok } from '../../../../packages/capture/browser/test/fixtures/project-history.mjs';

const artifact = process.env.PROJECT_HISTORY_ARTIFACT_DIR;
assert.ok(artifact, 'Explicit owned private or published artifact path is required; these are controlled host-boundary tests, not Chrome/native proof.');
const { createBrowserProjectHistory } = await import(pathToFileURL(resolve(artifact, 'src/project-history.js')));
const value = result => { assert.equal(result.ok, true, result.ok ? undefined : JSON.stringify(result)); return result.value; };
const flush = async () => { for (let index = 0; index < 8; index++) await Promise.resolve(); };

function documentDouble(url = `${extensionOrigin}/project-view.html`) {
  const elements = [];
  function element(tag) {
    const node = { tag, dataset: {}, style: {}, children: [], textContent: '', removed: false,
      append(...children) { this.children.push(...children); },
      attachShadow() { return this.shadow = element('shadow'); },
      remove() { this.removed = true; },
    };
    elements.push(node); return node;
  }
  return { URL: url, createElement: element, documentElement: element('html'), elements };
}

test('controlled extension presenter uses the accepted view and releases only its own URLs/views', async () => {
  const fixture = projectHistoryFixture(), history = createBrowserProjectHistory(fixture.options), document = documentDouble();
  const snapshot = value(await history.read(fixture.basis));
  const originalCreate = URL.createObjectURL, originalRevoke = URL.revokeObjectURL, created = [], revoked = [];
  try {
    URL.createObjectURL = blob => { const url = `blob:controlled-${created.length}`; created.push({ url, blob }); return url; };
    URL.revokeObjectURL = url => revoked.push(url);
    assert.equal(value(snapshot.present(document)).status, 'presented');
    assert.equal(created.length, 1);
    assert.deepEqual(new Uint8Array(await created[0].blob.arrayBuffer()), fixture.bytes);
    assert.ok(document.elements.find(node => node.tag === 'pre' && node.textContent.includes('body-v1')));
    assert.equal(snapshot.present(documentDouble('https://example.invalid/page')).ok, false);
    assert.equal(snapshot.present(documentDouble(`chrome-extension://${'b'.repeat(32)}/project-view.html`)).ok, false);
    assert.equal(snapshot.present(documentDouble('bad url')).ok, false);
    assert.equal(created.length, 1);
    history.dispose(); history.dispose();
    assert.equal(document.elements.find(node => node.tag === 'aside').removed, true);
    assert.deepEqual(revoked, created.map(entry => entry.url)); assert.equal(fixture.closeCalls, 0); assert.deepEqual(fixture.writes, []);
    assert.equal(getEventListeners(fixture.invalidation.signal, 'abort').length, 0);
  } finally { URL.createObjectURL = originalCreate; URL.revokeObjectURL = originalRevoke; history.dispose(); }
});

test('late original read cannot replace a newer generation or close the borrowed session', async () => {
  const fixture = projectHistoryFixture(), slow = deferred();
  let count = 0;
  fixture.client.readAnnotationContext = async () => ++count === 1 ? slow.promise : ok(structuredClone(fixture.context));
  const history = createBrowserProjectHistory(fixture.options), first = history.read(fixture.basis);
  await flush();
  const second = value(await history.read(fixture.basis));
  assert.equal((await first).error.code, 'cancelled');
  slow.resolve(ok(structuredClone(fixture.context))); await flush();
  assert.equal(second.history.read().outcome.status, 'presented'); assert.equal(fixture.closeCalls, 0);
  history.dispose();
});

test('cancel, disposal and connection invalidation end pending waits and reject late evidence', async () => {
  for (const end of ['cancel', 'dispose', 'invalidate']) {
    const fixture = projectHistoryFixture(), slow = deferred(), entered = deferred();
    fixture.client.readAnnotationEvidence = async () => { entered.resolve(); return slow.promise; };
    const history = createBrowserProjectHistory(fixture.options), pending = history.read(fixture.basis);
    await entered.promise;
    if (end === 'invalidate') fixture.invalidation.abort(); else history[end]();
    assert.equal((await pending).error.code, 'cancelled');
    slow.reject(new Error('Controlled late rejection')); await flush();
    assert.equal(fixture.closeCalls, 0); assert.deepEqual(fixture.writes, []);
    history.dispose(); assert.equal(getEventListeners(fixture.invalidation.signal, 'abort').length, 0);
  }
});

test('caller cancellation cleans its listeners without closing the borrowed session', async () => {
  const fixture = projectHistoryFixture(), slow = deferred(), entered = deferred(), controller = new AbortController();
  fixture.client.readAnnotationContext = async () => { entered.resolve(); return slow.promise; };
  const history = createBrowserProjectHistory(fixture.options), pending = history.read(fixture.basis, { signal: controller.signal });
  await entered.promise; controller.abort();
  assert.equal((await pending).error.code, 'cancelled');
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
  slow.resolve(ok(structuredClone(fixture.context))); await flush();
  assert.equal(fixture.closeCalls, 0); history.dispose();
});

test('project/source/document generation change and target replacement invalidate retained presentation', async () => {
  for (const change of [
    fixture => fixture.setCurrent(false),
    fixture => { fixture.association.sourceId = 'another-source'; },
    fixture => { fixture.association.projectId = 'another-project'; },
    fixture => { fixture.association.sessionId = 'another-document-generation'; },
    fixture => { fixture.session.target.dataDir = '/another-original-target'; },
    fixture => fixture.invalidation.abort(),
  ]) {
    const fixture = projectHistoryFixture(), history = createBrowserProjectHistory(fixture.options);
    const snapshot = value(await history.read(fixture.basis)); change(fixture);
    assert.equal(snapshot.history.read().outcome.status, 'unavailable');
    assert.equal(snapshot.history.matches(snapshot.context.annotation.target, snapshot.context.target.revision), false);
    assert.equal(snapshot.present(documentDouble()).ok, false);
    assert.equal((await history.read(fixture.basis)).error.code, 'cancelled');
    assert.equal(fixture.closeCalls, 0); history.dispose();
  }
});

test('new history selection disposes previous snapshot without invoking current navigation', async () => {
  const fixture = projectHistoryFixture(), history = createBrowserProjectHistory(fixture.options);
  const original = value(await history.read(fixture.basis));
  const next = value(await history.read(fixture.basis));
  assert.equal(original.history.read().outcome.status, 'unavailable'); assert.equal(original.slots.length, 0);
  assert.equal(next.history.read().outcome.status, 'presented');
  assert.ok(fixture.calls.every(call => ['context', 'evidence'].includes(call.method))); assert.deepEqual(fixture.writes, []);
  history.dispose();
});

test('association change during a context read stops before evidence dispatch', async () => {
  const fixture = projectHistoryFixture(), slow = deferred(), entered = deferred();
  fixture.client.readAnnotationContext = async () => { entered.resolve(); return slow.promise; };
  const history = createBrowserProjectHistory(fixture.options), pending = history.read(fixture.basis);
  await entered.promise; fixture.setCurrent(false); slow.resolve(ok(structuredClone(fixture.context)));
  assert.equal((await pending).error.code, 'cancelled');
  assert.equal(fixture.calls.length, 0); assert.deepEqual(fixture.writes, []); history.dispose();
});
