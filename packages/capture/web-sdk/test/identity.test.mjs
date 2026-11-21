import test from 'node:test';
import assert from 'node:assert/strict';

const { register } = await import(process.env.ICOMMENT_WEB_IDENTITY_MODULE ?? new URL('../src/identity.js', import.meta.url).href);
const input = { buildId: 'build-a', projectKey: 'catalog' };
const identity = { stableId: 'pricing:pro:purchase', component: 'PurchaseButton' };
const success = result => { assert.equal(result.ok, true, result.ok ? undefined : result.error.message); return result.value; };
const failure = (result, code = 'invalid-input') => { assert.equal(result.ok, false); assert.equal(result.error.code, code); };
// Structural doubles exercise registry transitions only. Real DOM checks are in identity-host.test.mjs.
const document = () => ({ nodeType: 9, documentElement: {}, defaultView: null });
const element = doc => ({ nodeType: 1, ownerDocument: doc, isConnected: true });

test('registration and same-node calls are idempotent; duplicate IDs retain separate instances', () => {
  const doc = document(), first = element(doc), second = element(doc);
  const registration = success(register(doc, input));
  assert.equal(success(register(doc, { ...input })), registration);
  const a = success(registration.identifyElement(first, identity));
  const b = success(registration.identifyElement(second, identity));
  assert.equal(success(registration.identifyElement(first, { ...identity })), a);
  assert.notEqual(a.identity.instanceKey, b.identity.instanceKey);
  assert.equal(a.identity.registrationKey, registration.registrationKey);
  assert.equal(a.identity.generation, registration.generation);
  a.dispose(); a.dispose();
  assert.equal(a.isCurrent(), false);
  assert.equal(b.isCurrent(), true);
  registration.dispose();
});

test('changed registration or identity inputs require explicit disposal', () => {
  const doc = document(), node = element(doc);
  const registration = success(register(doc, input));
  for (const change of [{ buildId: 'build-b' }, { projectKey: 'other' }]) failure(register(doc, { ...input, ...change }));
  const a = success(registration.identifyElement(node, identity));
  for (const change of [{ stableId: 'other' }, { component: 'OtherButton' }, { sourceRef: { buildId: 'build-a', path: 'src/button.ts' } }]) {
    failure(registration.identifyElement(node, { ...identity, ...change }));
    assert.equal(a.isCurrent(), true);
  }
  a.dispose();
  const b = success(registration.identifyElement(node, { ...identity, stableId: 'other' }));
  assert.notEqual(a.identity.instanceKey, b.identity.instanceKey);
  a.dispose();
  assert.equal(b.isCurrent(), true);
  assert.equal(a.identity.stableId, identity.stableId);
  registration.dispose();
});

test('same-build HMR advances generation and late old callbacks cannot change new bindings', () => {
  const doc = document(), node = element(doc);
  const first = success(register(doc, input)), a = success(first.identifyElement(node, identity));
  const delayed = () => { a.dispose(); first.dispose(); return first.identifyElement(node, identity); };
  first.dispose();
  const second = success(register(doc, input)), b = success(second.identifyElement(node, identity));
  assert.equal(second.generation, first.generation + 1);
  assert.notEqual(second.registrationKey, first.registrationKey);
  assert.notEqual(a.identity.instanceKey, b.identity.instanceKey);
  failure(delayed(), 'context-changed');
  assert.equal(first.isCurrent(), false); assert.equal(a.isCurrent(), false);
  assert.equal(second.isCurrent(), true); assert.equal(b.isCurrent(), true);
  second.dispose();
});

test('a disconnected observation is sticky and acquisition requires disposal before remount', () => {
  const doc = document(), node = element(doc), registration = success(register(doc, input));
  const handle = success(registration.identifyElement(node, identity));
  node.isConnected = false;
  assert.equal(handle.isCurrent(), false);
  failure(registration.identifyElement(node, identity));
  node.isConnected = true;
  assert.equal(handle.isCurrent(), false);
  failure(registration.identifyElement(node, identity), 'context-changed');
  handle.dispose();
  const remount = success(registration.identifyElement(node, identity));
  assert.equal(remount.identity.stableId, handle.identity.stableId);
  assert.notEqual(remount.identity.instanceKey, handle.identity.instanceKey);
  registration.dispose();
});

test('foreign and adopted nodes cannot inherit identity; documents have independent slots', () => {
  const one = document(), two = document(), node = element(one);
  const first = success(register(one, input)), second = success(register(two, input));
  failure(first.identifyElement(element(two), identity));
  const before = success(first.identifyElement(node, identity));
  node.ownerDocument = two;
  assert.equal(before.isCurrent(), false);
  const after = success(second.identifyElement(node, identity));
  assert.notEqual(before.identity.instanceKey, after.identity.instanceKey);
  before.dispose();
  assert.equal(after.isCurrent(), true);
  first.dispose(); second.dispose();
});

test('a failed disconnected acquisition also invalidates its previous binding', () => {
  const doc = document(), node = element(doc), registration = success(register(doc, input));
  const child = success(registration.identifyElement(node, identity));
  node.isConnected = false;
  failure(registration.identifyElement(node, identity));
  node.isConnected = true;
  assert.equal(child.isCurrent(), false);
  failure(registration.identifyElement(node, identity), 'context-changed');
  registration.dispose();
});

test('document element replacement and window document replacement invalidate registrations', () => {
  for (const change of ['root', 'window', 'detached-window']) {
    const doc = document(); doc.defaultView = { document: doc };
    const originalView = doc.defaultView;
    const registration = success(register(doc, input));
    const child = success(registration.identifyElement(element(doc), identity));
    const oldRoot = doc.documentElement;
    if (change === 'root') doc.documentElement = {};
    else if (change === 'window') doc.defaultView.document = document();
    else doc.defaultView = null;
    assert.equal(registration.isCurrent(), false); assert.equal(child.isCurrent(), false);
    doc.documentElement = oldRoot; doc.defaultView = originalView; doc.defaultView.document = doc;
    assert.equal(registration.isCurrent(), false);
    failure(register(doc, input), 'context-changed');
    registration.dispose();
    const next = success(register(doc, input));
    assert.equal(next.generation, registration.generation + 1);
    next.dispose();
  }
});

test('disposal subscriptions unsubscribe, run once and call immediately after disposal', () => {
  const doc = document(), registration = success(register(doc, input));
  const child = success(registration.identifyElement(element(doc), identity));
  for (const handle of [child, registration]) {
    let called = 0, removed = 0;
    const callback = () => { called++; assert.equal(handle.isCurrent(), false); handle.dispose(); };
    const remove = handle.onDispose(() => { removed++; });
    const one = handle.onDispose(callback);
    handle.onDispose(callback);
    remove(); remove(); one();
    handle.dispose(); handle.dispose();
    assert.equal(called, 1); assert.equal(removed, 0);
    const lateUnsubscribe = handle.onDispose(() => { called++; });
    lateUnsubscribe(); assert.equal(called, 2);
  }
});

test('parent releases all children and listeners even when a callback throws', () => {
  const doc = document(), registration = success(register(doc, input));
  const a = success(registration.identifyElement(element(doc), identity));
  const b = success(registration.identifyElement(element(doc), identity));
  const calls = [];
  a.onDispose(() => { calls.push('throw'); throw new Error('expected test callback failure'); });
  a.onDispose(() => calls.push('a'));
  b.onDispose(() => calls.push('b'));
  registration.onDispose(() => calls.push('parent'));
  assert.throws(() => registration.dispose(), AggregateError);
  assert.deepEqual(calls, ['throw', 'a', 'b', 'parent']);
  assert.equal(a.isCurrent(), false); assert.equal(b.isCurrent(), false);
  registration.dispose(); a.dispose(); b.dispose();
  const next = success(register(doc, input));
  assert.equal(next.generation, registration.generation + 1);
  next.dispose();
});

test('reentrant disposal can create replacements without old cleanup deleting them', () => {
  const doc = document(), node = element(doc), registration = success(register(doc, input));
  const child = success(registration.identifyElement(node, identity));
  let next, nextChild;
  child.onDispose(() => {
    next = success(register(doc, { buildId: 'next-build' }));
    nextChild = success(next.identifyElement(node, identity));
  });
  registration.onDispose(() => { child.dispose(); registration.dispose(); });
  registration.dispose();
  assert.equal(next.isCurrent(), true); assert.equal(nextChild.isCurrent(), true);
  assert.equal(success(register(doc, { buildId: 'next-build' })), next);
  next.dispose();
});

test('input snapshots and exposed identity cannot be mutated or leak extra fields', () => {
  const doc = document(), node = element(doc);
  const options = { ...input, extra: 'drop' };
  const registration = success(register(doc, options));
  const optionsIdentity = { ...identity, extra: 'drop', sourceRef: { buildId: input.buildId, path: 'src/button.ts', line: 1, column: 2, extra: 'drop' } };
  const child = success(registration.identifyElement(node, optionsIdentity));
  options.buildId = 'changed'; optionsIdentity.stableId = 'changed'; optionsIdentity.sourceRef.line = 99;
  assert.equal(registration.buildId, input.buildId);
  assert.equal(child.identity.stableId, identity.stableId); assert.equal(child.identity.sourceRef.line, 1);
  assert.equal(child.identity.extra, undefined); assert.equal(child.identity.sourceRef.extra, undefined);
  assert.throws(() => { child.identity.stableId = 'changed'; }, TypeError);
  assert.throws(() => { child.identity.sourceRef.line = 99; }, TypeError);
  assert.throws(() => { registration.generation = 99; }, TypeError);
  const same = { ...identity, sourceRef: { column: 2, line: 1, path: 'src/button.ts', buildId: input.buildId } };
  assert.equal(success(registration.identifyElement(node, same)), child);
  registration.dispose();
});

test('malformed local API inputs return explicit invalid-input results', () => {
  for (const doc of [null, {}, { nodeType: 1 }, { nodeType: 9, documentElement: null }]) failure(register(doc, input));
  for (const value of [null, [], {}, { buildId: '' }, { buildId: '  ' }, { buildId: 1 }, { buildId: 'ok', projectKey: null }, { buildId: 'ok', projectKey: '' }]) failure(register(document(), value));
  const doc = document(), registration = success(register(doc, input));
  for (const value of [null, [], {}, { ...identity, stableId: '' }, { ...identity, component: 1 }]) failure(registration.identifyElement(element(doc), value));
  for (const node of [null, {}, { ...element(doc), nodeType: 3 }, { ...element(doc), isConnected: false }]) failure(registration.identifyElement(node, identity));
  registration.dispose();
});

test('local source hints reject unsafe paths, build mismatch and invalid positions', () => {
  const doc = document(), registration = success(register(doc, input));
  const valid = { buildId: input.buildId, path: 'src/button.ts', line: 1, column: 1 };
  const changes = [
    { buildId: 'other-build' }, ...['/tmp/x', '../x', 'src/../x', './x', 'src//x', 'C:\\x', 'https://example.test/x', 'a\u0000b', 'src/x?raw'].map(path => ({ path })),
    ...[0, -1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1, '1'].map(line => ({ line })), { column: 0 }
  ];
  for (const change of changes) failure(registration.identifyElement(element(doc), { ...identity, sourceRef: { ...valid, ...change } }));
  for (const sourceRef of [null, [], {}, 'bad']) failure(registration.identifyElement(element(doc), { ...identity, sourceRef }));
  const child = success(registration.identifyElement(element(doc), { ...identity, sourceRef: valid }));
  assert.deepEqual(child.identity.sourceRef, valid);
  registration.dispose();
});
