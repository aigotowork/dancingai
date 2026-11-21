import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WEB_IDENTITY_PROTOCOL, WEB_IDENTITY_ROOT_ATTRIBUTE, WEB_IDENTITY_NODE_ATTRIBUTE } from '@icomment/sources/web-sdk';
const artifact = process.env.BROWSER_ARTIFACT_DIR ?? fileURLToPath(new URL('../../dist/browser', import.meta.url));
const { readBrowserWebIdentity, BROWSER_IDENTITY_POLICY } = await import(pathToFileURL(resolve(artifact, 'src/web-identity.js')));

function fixture() {
  const calls = [], rootValue = { protocol: WEB_IDENTITY_PROTOCOL, schemaVersion: 1, registrationKey: 'registration', generation: 1, publicationRevision: 1, state: 'ready', buildId: 'build' };
  let text = JSON.stringify(rootValue), current = true;
  const win = { location: { protocol: 'https:' } }, doc = { defaultView: win }; win.document = doc; win.top = win;
  const root = { getAttribute(name) { assert.equal(name, WEB_IDENTITY_ROOT_ATTRIBUTE); calls.push('root'); return text; } }; doc.documentElement = root;
  const elements = ['a', 'b'].map(key => ({ ownerDocument: doc, isConnected: true, getRootNode: () => doc, text: JSON.stringify({ registrationKey: 'registration', generation: 1, instanceKey: key, stableId: 'pro', component: 'Plan' }), getAttribute(name) { assert.equal(name, WEB_IDENTITY_NODE_ATTRIBUTE); calls.push(key); return this.text; } }));
  const options = { policy: BROWSER_IDENTITY_POLICY, isCurrent: () => current };
  return { calls, doc, root, rootValue, elements, options, setRoot: value => { text = value; }, expire: () => { current = false; } };
}

test('Browser descriptor reader owns root/node/root order, node mapping and session validity', () => {
  const f = fixture(), read = readBrowserWebIdentity(f.doc, f.options, f.elements);
  assert.equal(read.result.status, 'available'); assert.equal(read.result.completeness, 'complete'); assert.deepEqual(f.calls, ['root', 'a', 'b', 'root']);
  assert.equal(read.entries[1].element, f.elements[1]); assert.equal(read.entries[1].identity.instanceKey, 'b');
  assert.equal(read.isCurrent(), true); f.expire(); assert.equal(read.isCurrent(), false);
});

test('no SDK, unknown major, mixed node generation, foreign document and changed root fall back explicitly', () => {
  const cases = [
    [f => f.setRoot(null), 'missing-sdk'],
    [f => f.setRoot(JSON.stringify({ ...f.rootValue, schemaVersion: 2 })), 'unsupported-protocol'],
    [f => { f.elements[1].text = JSON.stringify({ ...JSON.parse(f.elements[1].text), generation: 2 }); }, 'context-changed'],
    [f => { f.elements[1].ownerDocument = {}; }, 'context-changed'],
    [f => { let n = 0; f.root.getAttribute = () => JSON.stringify({ ...f.rootValue, publicationRevision: ++n }); }, 'context-changed'],
  ];
  for (const [change, expected] of cases) { const f = fixture(); change(f); const read = readBrowserWebIdentity(f.doc, f.options, f.elements); assert.equal(read.result.status, 'unavailable'); assert.equal(read.result.reason, expected); assert.deepEqual(read.entries, []); }
});

test('host reader bounds candidates and byte budgets before treating descriptors as complete', () => {
  const f = fixture();
  const read = readBrowserWebIdentity(f.doc, { ...f.options, policy: { ...BROWSER_IDENTITY_POLICY, maxCandidates: 1 } }, f.elements);
  assert.equal(read.result.status, 'available'); assert.equal(read.result.completeness, 'incomplete'); assert.equal(read.entries.length, 1);
  assert.equal(readBrowserWebIdentity(f.doc, { ...f.options, policy: { ...BROWSER_IDENTITY_POLICY, maxRootBytes: 8 } }, f.elements).result.reason, 'budget-exceeded');
  assert.equal(readBrowserWebIdentity(f.doc, { ...f.options, policy: { maxCandidates: 1 } }, f.elements).result.reason, 'invalid-input');
});
