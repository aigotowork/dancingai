import test from 'node:test';
import assert from 'node:assert/strict';
import { createModuleRegistry, objectLocation, moduleLocation, createNavigation, createScopeSession, createReadFence } from '../../ui/src/files/application/index.ts';
import { feedbackModule } from '../../ui/src/files/features/feedback/location.ts';
import { describeOriginalMutation } from './original-types.ts';

// A read-only location contribution, deliberately without a query service or action method.
const files = {
  id: 'files', label: '文件', codec: {
    decode: value => value && typeof value === 'object' && Object.keys(value).sort().join(',') === 'address,version'
      && value.version === 1 && typeof value.address === 'string' && value.address
      ? { kind: 'valid', locator: { version: 1, address: value.address } } : { kind: 'invalid', message: 'Invalid file address' },
    encode: value => ({ version: value.version, address: value.address }), key: value => value.address,
  },
};
const scope = source => ({ id: source, label: source, sources: [{ module: 'files', source }] });
const at = (source, address = 'comments.yaml#comments/c100') => objectLocation(files, source, { version: 1, address });
function registry() { const result = createModuleRegistry(); result.register(files); return result; }
function deferred() { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; }

test('U3/U8: read-only file module needs no Run; original source and full carrier distinguish c100', () => {
  const modules = registry();
  const positions = [at('a'), at('b'), at('a', 'other/comments.yaml#comments/c100')];
  assert.equal(new Set(positions.map(modules.key)).size, 3);
  for (const location of positions) {
    const encoded = modules.encode(location);
    assert.deepEqual(modules.decode(encoded), { kind: 'located', location });
    assert.deepEqual(moduleLocation(files, location), location);
  }
  assert.throws(() => modules.register(files), /Duplicate/);
  assert.equal(moduleLocation(files, { module: 'missing', source: 'a', locator: {} }), undefined);
});

test('U3: actual Feedback codec keeps carrier/key and view scope without putting grants or drafts into links', () => {
  const modules = createModuleRegistry(); modules.register(feedbackModule);
  const locator = { directory: '.', mode: 'direct', address: '.icomments/comments.yaml#comments/c100' };
  const positions = [
    objectLocation(feedbackModule, 'root-a', locator),
    objectLocation(feedbackModule, 'root-b', locator),
    objectLocation(feedbackModule, 'root-a', { ...locator, address: 'nested/.icomments/comments.yaml#comments/c100' }),
  ];
  assert.equal(new Set(positions.map(modules.key)).size, 3);
  for (const location of positions) assert.deepEqual(modules.decode(modules.encode(location)), { kind: 'located', location });
  assert.throws(() => objectLocation(feedbackModule, 'root-a', { ...locator, token: 'temporary-grant' }));
  assert.throws(() => objectLocation(feedbackModule, 'root-a', { ...locator, content: 'unsent draft' }));
  const badVersion = '#workbench/v1/feedback/root-a/' + encodeURIComponent(JSON.stringify({ ...locator, version: 2 }));
  assert.equal(modules.decode(badVersion).kind, 'invalid');
});

test('U7: domain-owned draft and late unknown remain at original target while B is selected', async () => {
  const modules = createModuleRegistry(); modules.register(feedbackModule);
  const selection = { directory: '.', mode: 'direct', address: '.icomments/comments.yaml#comments/c100' };
  const locationA = objectLocation(feedbackModule, 'root-a', selection);
  const locationB = objectLocation(feedbackModule, 'root-b', selection);
  const selected = source => ({ id: source, label: source, sources: [{ module: 'feedback', source }] });
  const session = createScopeSession(selected('root-a'));
  const lease = session.admit({ selection: locationA, ports: {}, release() {} });
  const fence = createReadFence(lease, locationA, modules.key);
  const ticket = fence.begin();
  // This is a local recovery holder, not a fake Feedback writer or proof of an external effect.
  const original = { target: locationA, draft: { address: selection.address, content: 'original A draft',
    metadata: { schema: 'feedback-annotation', target: { kind: 'directory', ref: '.' }, status: 'open' } }, result: undefined };
  const recovery = new Map([[modules.key(locationA), original]]);
  const pending = deferred();
  const ownerCompletion = pending.promise.then(result => { original.result = result; });
  await session.select(selected('root-b'));
  const unknown = { state: 'unknown', requestId: 'original-attempt', address: selection.address,
    originalRequest: { requestId: 'original-attempt', address: selection.address, content: 'original A draft' } };
  pending.resolve(unknown); await ownerCompletion;
  assert.equal(ticket.isCurrent(), false);
  assert.equal(recovery.has(modules.key(locationB)), false);
  assert.strictEqual(recovery.get(modules.key(locationA)).target, locationA);
  assert.strictEqual(original.result, unknown);
  assert.equal(describeOriginalMutation(original.result), 'original-attempt');
  assert.equal(original.draft.content, 'original A draft');
  fence.dispose(); await session.close();
});

test('U2/U8: invalid or absent module deep links retain a return path without admission', () => {
  const modules = registry();
  const original = at('a', '中文/#quoted /comments.yaml#comments.c100');
  const navigation = createNavigation({ scope: scope('a'), target: { kind: 'object', location: original }, context: { filter: 'open', focus: 'row-1' } });
  const first = navigation.current();
  const errors = [
    modules.decode('#workbench/v1/files/a/%zz'),
    modules.decode('#workbench/v2/files/a/%7B%7D'),
    modules.decode('#workbench/v1/files/a/' + encodeURIComponent('{"version":2,"address":"x"}')),
    modules.decode('#workbench/v1/absent/a/%7B%7D'),
  ];
  assert.deepEqual(errors.map(error => error.kind), ['invalid', 'invalid', 'invalid', 'module_unavailable']);
  for (const error of errors) {
    assert.equal(navigation.openResolution(scope('a'), error, undefined).target.kind, 'unavailable');
    assert.strictEqual(navigation.back(), first);
  }
  assert.deepEqual(modules.decode(modules.encode(original)), { kind: 'located', location: original });
});

test('U2/U7: exact return restores selection and memory context while branch navigation drops forward history', () => {
  const modules = registry();
  const selection = {version: 1, address: 'original.md'};
  const location = objectLocation(files, 'a', selection);
  const mixed = scope('a');
  const navigation = createNavigation({ scope: mixed, target: { kind: 'object', location }, context: { filter: 'failed', focus: 'step-7' } });
  const first = navigation.current();
  selection.address = 'changed.md';
  navigation.open({ scope: scope('a'), target: { kind: 'object', location: at('a') }, context: { filter: 'reply' } });
  navigation.remember({ filter: 'reply', focus: 'reply-editor' });
  assert.strictEqual(navigation.back(), first);
  assert.equal(first.target.location.locator.address, 'original.md');
  assert.equal(first.context.focus, 'step-7');
  assert.equal(navigation.forward().context.focus, 'reply-editor');
  navigation.back();
  navigation.open({ scope: scope('b'), target: { kind: 'home' }, context: undefined });
  assert.equal(navigation.canGoForward(), false);
  assert.equal(navigation.entries().length, 2);
  assert.throws(() => { first.target.location.locator.address = 'changed.md'; }, TypeError);
});

test('U7: A read finishing after B or re-admitted A never publishes; borrowed release never stops execution', async () => {
  const modules = registry();
  const session = createScopeSession(scope('a'));
  let releases = 0;
  let stops = 0;
  const originalOwner = { stop() { stops++; } };
  const leaseA = session.admit({ selection: { module: 'files', source: 'a' }, ports: originalOwner, release: () => { releases++; } });
  const fenceA = createReadFence(leaseA, at('a'), modules.key);
  const ticketA = fenceA.begin();
  const late = deferred();
  const visible = [];
  const read = late.promise.then(value => { if (ticketA.isCurrent()) visible.push(value); });
  const releaseA = session.select(scope('b'));
  assert.equal(leaseA.isCurrent(), false);
  assert.equal(ticketA.signal.aborted, true);
  assert.throws(() => session.admit({ selection: { module: 'files', source: 'a' }, ports: {}, release() {} }), /outside/);
  const leaseB = session.admit({ selection: { module: 'files', source: 'b' }, ports: {}, release() {} });
  assert.throws(() => createReadFence(leaseB, at('a'), modules.key), /borrowed source/);
  await session.select(scope('a'));
  const nextA = session.admit({ selection: { module: 'files', source: 'a' }, ports: originalOwner, release() {} });
  assert.equal(nextA.isCurrent(), true);
  late.resolve('original A result');
  await read; await releaseA;
  assert.deepEqual(visible, []);
  assert.equal(releases, 1);
  assert.equal(stops, 0);
  fenceA.dispose(); await session.close();
});

test('U7: newer reads and object selection invalidate old tickets; withdrawn admission cannot revive them', async () => {
  const session = createScopeSession(scope('a'));
  const lease = session.admit({ selection: { module: 'files', source: 'a' }, ports: {}, release() {} });
  const fence = createReadFence(lease, at('a'), registry().key);
  const first = fence.begin();
  const second = fence.begin();
  assert.equal(first.isCurrent(), false);
  assert.equal(second.isCurrent(), true);
  fence.select(at('a', 'another.yaml#comments.c100'));
  assert.equal(second.isCurrent(), false);
  const third = fence.begin();
  await session.withdraw(lease.selection, { kind: 'offline', reason: 'Original connection closed' });
  assert.equal(third.isCurrent(), false);
  assert.deepEqual(session.availability(lease.selection), { kind: 'offline', reason: 'Original connection closed' });
  fence.dispose();
  assert.equal(fence.begin().isCurrent(), false);
  await session.close();
});

test('cleanup remains once-only under abort re-entry, failures stay visible, and close waits already released borrows', async () => {
  const session = createScopeSession(scope('a'));
  const gate = deferred(); let releases = 0;
  const lease = session.admit({ selection: { module: 'files', source: 'a' }, ports: {}, release: async () => {
    releases++; await gate.promise; throw new Error('Observer cleanup failed');
  } });
  let nested;
  lease.signal.addEventListener('abort', () => { nested = lease.release(); });
  const cleanup = lease.release();
  assert.strictEqual(cleanup, nested);
  let closed = false;
  const closing = session.close().then(result => { closed = true; return result; });
  await Promise.resolve();
  assert.equal(closed, false);
  assert.equal(lease.isCurrent(), false);
  gate.resolve();
  const failures = await closing;
  assert.equal(failures.length, 1);
  assert.equal(failures[0].error.message, 'Observer cleanup failed');
  assert.equal(releases, 1);
  assert.strictEqual(lease.release(), cleanup);
});

test('scope transition invalidates all leases before abort observers can publish or acquire another lease', async () => {
  const session = createScopeSession({ id: 'mixed', label: 'Mixed', sources: [scope('a').sources[0], scope('b').sources[0]] });
  const a = session.admit({ selection: scope('a').sources[0], ports: {}, release() {} });
  const b = session.admit({ selection: scope('b').sources[0], ports: {}, release() {} });
  let stillCurrent; let refused = false;
  a.signal.addEventListener('abort', () => {
    stillCurrent = b.isCurrent();
    try { session.admit({ selection: a.selection, ports: {}, release() {} }); } catch { refused = true; }
  });
  await session.select(scope('b'));
  assert.equal(stillCurrent, false);
  assert.equal(refused, true);
  assert.equal(b.isCurrent(), false);
  await session.close();
});
