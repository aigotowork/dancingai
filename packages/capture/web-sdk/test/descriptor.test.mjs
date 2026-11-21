import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { WEB_IDENTITY_PROTOCOL, WEB_IDENTITY_SCHEMA_VERSION } from '@icomment/sources/web-sdk';

const { decodeWebIdentitySnapshot: decode } = await import(process.env.WEB_IDENTITY_CODEC_MODULE
  ? pathToFileURL(process.env.WEB_IDENTITY_CODEC_MODULE).href
  : '@icomment/sources/web-sdk');
const policy = { maxRootBytes: 2048, maxNodeBytes: 2048, maxCandidates: 8, maxTotalBytes: 8192 };
const root = {
  protocol: WEB_IDENTITY_PROTOCOL, schemaVersion: WEB_IDENTITY_SCHEMA_VERSION,
  registrationKey: 'registration-1', generation: 1, publicationRevision: 1,
  state: 'ready', buildId: 'build-1', projectKey: 'page-hint',
};
const node = {
  registrationKey: root.registrationKey, generation: root.generation,
  instanceKey: 'instance-1', stableId: 'pricing-card', component: 'PricingCard',
  sourceRef: { buildId: root.buildId, path: 'src/PricingCard.tsx', line: 12, column: 3 },
};
const json = JSON.stringify;
const snapshot = (patch = {}) => ({ rootBefore: json(root), nodes: [json(node)], rootAfter: json(root), ...patch });
const available = (result) => { assert.equal(result.status, 'available', json(result)); return result; };
const unavailable = (result, reason) => { assert.equal(result.status, 'unavailable', json(result)); assert.equal(result.reason, reason); };

test('normal version-1 JSON preserves selected identity, duplicate stable IDs and captured source build', () => {
  const second = { ...node, instanceKey: 'instance-2', component: 'ProCard' };
  const input = snapshot({ nodes: [json(node), json(second)] });
  Object.freeze(input.nodes);
  Object.freeze(input);
  const result = available(decode(input, Object.freeze({ ...policy })));
  assert.deepEqual(result, { status: 'available', root, nodes: [node, second], completeness: 'complete', warnings: [] });
  assert.deepEqual(JSON.parse(json(result.nodes)), [node, second]);
  assert.deepEqual(decode(input, policy), result);
});

test('missing SDK roots, selected descriptors and empty candidate sets remain unavailable', () => {
  for (const patch of [{ rootBefore: null }, { rootAfter: null }, { nodes: [] }, { nodes: [null] }]) {
    unavailable(decode(snapshot(patch), policy), 'missing-sdk');
  }
});

test('unknown protocol or positive schema version falls back explicitly', () => {
  for (const patch of [{ protocol: 'other.protocol' }, { schemaVersion: 2 }]) {
    for (const side of ['rootBefore', 'rootAfter']) {
      unavailable(decode(snapshot({ [side]: json({ ...root, ...patch }) }), policy), 'unsupported-protocol');
    }
  }
});

test('invalid containers and every missing or invalid policy dimension are rejected', () => {
  for (const input of [null, false, [], {}, snapshot({ nodes: {} }), snapshot({ truncated: 1 }), snapshot({ rootBefore: 1 }), snapshot({ rootAfter: undefined }), snapshot({ nodes: [undefined] })]) {
    unavailable(decode(input, policy), 'invalid-input');
  }
  for (const value of [null, {}, [], 'budget']) unavailable(decode(snapshot(), value), 'invalid-input');
  for (const field of Object.keys(policy)) {
    for (const value of [undefined, 0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '2', true]) {
      unavailable(decode(snapshot(), { ...policy, [field]: value }), 'invalid-input');
    }
  }
});

test('malformed JSON, nonobjects and malformed mandatory fields reject the entire identity snapshot', () => {
  for (const text of ['', '{', 'null', '[]', '42', '"root"']) {
    unavailable(decode(snapshot({ rootBefore: text }), policy), 'invalid-input');
    unavailable(decode(snapshot({ rootAfter: text }), policy), 'invalid-input');
    unavailable(decode(snapshot({ nodes: [text] }), policy), 'invalid-input');
  }
  for (const field of ['protocol', 'schemaVersion', 'registrationKey', 'generation', 'publicationRevision', 'state', 'buildId']) {
    const value = { ...root };
    delete value[field];
    unavailable(decode(snapshot({ rootBefore: json(value) }), policy), 'invalid-input');
  }
  for (const field of ['registrationKey', 'generation', 'instanceKey', 'stableId', 'component']) {
    const value = { ...node };
    delete value[field];
    unavailable(decode(snapshot({ nodes: [json(value)] }), policy), 'invalid-input');
  }
  for (const patch of [{ schemaVersion: 0 }, { generation: 0 }, { generation: Number.MAX_SAFE_INTEGER + 1 }, { publicationRevision: 1.2 }, { buildId: ' ' }, { projectKey: null }, { state: 'done' }]) {
    unavailable(decode(snapshot({ rootBefore: json({ ...root, ...patch }) }), policy), 'invalid-input');
  }
  for (const patch of [{ generation: -1 }, { generation: 1.2 }, { component: [] }, { stableId: '' }, { instanceKey: ' ' }]) {
    unavailable(decode(snapshot({ nodes: [json({ ...node, ...patch })] }), policy), 'invalid-input');
  }
});

test('both root reads must be ready with identical registration, generation, revision and build context', () => {
  for (const patch of [{ state: 'updating' }, { registrationKey: 'replacement' }, { generation: 2 }, { publicationRevision: 2 }, { buildId: 'new-build' }, { projectKey: 'new-hint' }]) {
    unavailable(decode(snapshot({ rootAfter: json({ ...root, ...patch }) }), policy), 'context-changed');
  }
  unavailable(decode(snapshot({ rootBefore: json({ ...root, state: 'updating' }) }), policy), 'context-changed');
  const withoutProject = { ...root };
  delete withoutProject.projectKey;
  unavailable(decode(snapshot({ rootAfter: json(withoutProject) }), policy), 'context-changed');
});

test('foreign or old node registrations and generations cannot mix; instance keys identify distinct nodes', () => {
  for (const patch of [{ registrationKey: 'foreign' }, { generation: 2 }]) {
    unavailable(decode(snapshot({ nodes: [json({ ...node, ...patch })] }), policy), 'context-changed');
  }
  unavailable(decode(snapshot({ nodes: [json(node), json(node)] }), policy), 'invalid-input');
});

test('valid optional sourceRef fields are projected; absent sourceRef and projectKey stay absent', () => {
  const minimalRoot = { ...root };
  const minimalNode = { ...node };
  delete minimalRoot.projectKey;
  delete minimalNode.sourceRef;
  const result = available(decode(snapshot({ rootBefore: json(minimalRoot), rootAfter: json(minimalRoot), nodes: [json(minimalNode)] }), policy));
  assert.deepEqual(result.root, minimalRoot);
  assert.deepEqual(result.nodes, [minimalNode]);
  for (const path of ['src/组件.tsx', 'src\\Component.tsx', 'component.test.ts']) {
    const sourceRef = { buildId: root.buildId, path };
    assert.deepEqual(available(decode(snapshot({ nodes: [json({ ...node, sourceRef })] }), policy)).nodes[0].sourceRef, sourceRef);
  }
});

test('invalid optional sourceRef is omitted with a node-indexed warning without losing identity', () => {
  const invalid = [null, [], {}, { ...node.sourceRef, buildId: 'other-build' }];
  for (const path of ['', ' ', '/Users/me/file.ts', '\\server\\file.ts', 'C:\\src\\file.ts', 'C:src/file.ts', 'https://example.test/file.ts', 'file:///tmp/file.ts', '../file.ts', 'src/../file.ts', 'src\\..\\file.ts', './file.ts', 'src//file.ts', 'src/\u0000file.ts']) {
    invalid.push({ ...node.sourceRef, path });
  }
  for (const field of ['line', 'column']) {
    for (const value of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, null, '1']) invalid.push({ ...node.sourceRef, [field]: value });
  }
  for (const sourceRef of invalid) {
    const result = available(decode(snapshot({ nodes: [json({ ...node, sourceRef })] }), policy));
    assert.equal('sourceRef' in result.nodes[0], false);
    assert.equal(result.nodes[0].stableId, node.stableId);
    assert.deepEqual(result.warnings.map(({ code, nodeIndex }) => ({ code, nodeIndex })), [{ code: 'source-ref-omitted', nodeIndex: 0 }]);
  }
});

test('unknown fields never leak capabilities, props, prototype keys or nested source context', () => {
  const rootText = json({ ...root, command: { run: true } });
  const nodeText = `{"__proto__":{"polluted":true},${json({ ...node, props: { secret: 'ignored' }, sourceRef: { ...node.sourceRef, execute: true } }).slice(1)}`;
  const result = available(decode(snapshot({ rootBefore: rootText, rootAfter: rootText, nodes: [nodeText] }), policy));
  assert.deepEqual(result.root, root);
  assert.deepEqual(result.nodes, [node]);
  assert.equal(result.warnings.length, 4);
  assert.ok(result.warnings.every(warning => warning.code === 'unknown-field-ignored'));
  assert.equal({}.polluted, undefined);
});

test('UTF-8 root, node and total byte limits accept exact boundaries and reject one byte less', () => {
  const rootText = json({ ...root, buildId: '构建😀é' });
  const nodeText = json({ ...node, component: '组件😀é', sourceRef: undefined });
  const input = snapshot({ rootBefore: rootText, rootAfter: rootText, nodes: [nodeText] });
  const exact = { maxRootBytes: Buffer.byteLength(rootText), maxNodeBytes: Buffer.byteLength(nodeText), maxCandidates: 1, maxTotalBytes: 2 * Buffer.byteLength(rootText) + Buffer.byteLength(nodeText) };
  available(decode(input, exact));
  for (const field of ['maxRootBytes', 'maxNodeBytes', 'maxTotalBytes']) {
    unavailable(decode(input, { ...exact, [field]: exact[field] - 1 }), 'budget-exceeded');
  }
  const longerAfter = `${rootText} `;
  unavailable(decode({ ...input, rootAfter: longerAfter }, { ...exact, maxTotalBytes: exact.maxTotalBytes + 1 }), 'budget-exceeded');
});

test('all byte budgets are checked before any JSON.parse call, including late nodes and both roots', () => {
  const parse = JSON.parse;
  let calls = 0;
  JSON.parse = (...args) => { calls++; return parse(...args); };
  try {
    unavailable(decode(snapshot(), { ...policy, maxRootBytes: 1 }), 'budget-exceeded');
    unavailable(decode(snapshot({ rootAfter: 'x'.repeat(2049) }), policy), 'budget-exceeded');
    unavailable(decode(snapshot({ nodes: [json(node), 'x'.repeat(2049)] }), policy), 'budget-exceeded');
    unavailable(decode(snapshot(), { ...policy, maxTotalBytes: 2 * Buffer.byteLength(json(root)) + Buffer.byteLength(json(node)) - 1 }), 'budget-exceeded');
    assert.equal(calls, 0);
  } finally {
    JSON.parse = parse;
  }
});

test('candidate limits stop before reading excess entries and retain incomplete plus explicit truncation', () => {
  const nodes = [json(node)];
  Object.defineProperty(nodes, 1, { get() { throw new Error('excess candidate accessed'); } });
  const result = available(decode(snapshot({ nodes }), { ...policy, maxCandidates: 1 }));
  assert.deepEqual(result.nodes, [node]);
  assert.equal(result.completeness, 'incomplete');
  assert.ok(result.warnings.some(warning => warning.code === 'truncated'));
  const callerTruncated = available(decode(snapshot({ truncated: true }), policy));
  assert.equal(callerTruncated.completeness, 'incomplete');
  assert.equal(callerTruncated.warnings[0].code, 'truncated');
  assert.equal(available(decode(snapshot({ truncated: false }), policy)).completeness, 'complete');
});
