import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { asByteDigest, canonicalJson, parseContract, summarizeEvidence, validateEvidenceManifest } from '@dancingai/feedback/history-model';
import { byteIntegrityFixtures, dynamicElementFixture, unsavedFileFixture } from '@dancingai/feedback/model/fixtures';

const vector = id => byteIntegrityFixtures.find(item => item.id === id);
const hash = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
const base = unsavedFileFixture.input.capture.evidence[0];
const present = item => ({ ...base, mediaType: item.manifest.mediaType, digest: item.manifest.digest, content: { kind: 'inline-text', text: item.text } });
const valid = result => { assert.equal(result.ok, true, JSON.stringify(result)); return result.value; };
const invalid = result => { assert.equal(result.ok, false); assert.equal(result.error.code, 'validation'); };

test('published frozen-byte vectors have genuine SHA-256 digests and byte lengths', () => {
  for (const item of byteIntegrityFixtures) {
    const bytes = Buffer.from(item.bytes);
    assert.deepEqual(bytes, Buffer.from(item.text, 'utf8'), item.id);
    assert.equal(bytes.byteLength, item.manifest.byteLength, item.id);
    assert.equal(hash(bytes), item.manifest.digest, item.id);
    valid(parseContract('byteManifest', item.manifest));
  }
  assert.notEqual(vector('json-compact').manifest.digest, vector('json-spaced').manifest.digest);
  assert.notEqual(vector('redaction-original').manifest.digest, vector('redaction-permitted').manifest.digest);
  assert.deepEqual(vector('bom').bytes.slice(0, 3), [239, 187, 191]);
});

test('all published domain digest fields enforce the strict tagged format without filling absence', () => {
  const digest = vector('empty').manifest.digest;
  assert.equal(asByteDigest(digest), digest);
  assert.equal(valid(parseContract('byteDigest', digest)), digest);
  for (const value of ['sha256:deadbeef', digest.toUpperCase(), `sha256:${'0'.repeat(63)}`, `${digest}0`, `${digest}\n`, digest.replace('sha256', 'sha1'), '', null, 1]) {
    assert.throws(() => asByteDigest(value), TypeError);
    invalid(parseContract('byteDigest', value));
    invalid(parseContract('evidence', { ...base, digest: value }));
    invalid(parseContract('evidenceSummary', { ...summarizeEvidence(base), digest: value }));
    invalid(parseContract('revision', { ...unsavedFileFixture.input.revision, contentDigest: value }));
  }
  assert.equal(Object.hasOwn(valid(parseContract('evidence', base)), 'digest'), false);
  assert.equal(Object.hasOwn(valid(parseContract('revision', unsavedFileFixture.input.revision)), 'contentDigest'), false);
});

test('manifest parsing rejects invalid sizes, incomplete representations and unknown fields', () => {
  const manifest = vector('empty').manifest;
  for (const byteLength of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, Infinity, NaN, '0']) invalid(parseContract('byteManifest', { ...manifest, byteLength }));
  for (const representation of [
    { kind: 'text', encoding: 'utf-8', newline: 'none' },
    { kind: 'text', encoding: 'ascii', newline: 'none', bom: false },
    { kind: 'text', encoding: 'utf-8', newline: 'normalized', bom: false },
    { kind: 'binary', encoding: 'utf-8' },
    { kind: 'json', encoding: 'utf-8', serialization: '' },
    { kind: 'json', encoding: 'utf-16le', serialization: 'custom' },
  ]) invalid(parseContract('byteManifest', { ...manifest, representation }));
  invalid(parseContract('byteManifest', { ...manifest, mediaType: ' ' }));
  invalid(parseContract('byteManifest', { ...manifest, vendorPath: '/private' }));
  valid(parseContract('byteRepresentation', { kind: 'binary' }));
  for (const encoding of ['utf-16le', 'utf-16be']) valid(parseContract('byteRepresentation', { kind: 'text', encoding, newline: 'none', bom: true }));
});

test('inline manifests preserve exact UTF-8 length, newline form and Unicode content', () => {
  for (const id of ['empty', 'emoji', 'crlf', 'redaction-permitted', 'unsaved-buffer']) {
    const item = vector(id);
    valid(validateEvidenceManifest(present(item), item.manifest));
    invalid(validateEvidenceManifest(present(item), { ...item.manifest, byteLength: item.manifest.byteLength + 1 }));
    invalid(validateEvidenceManifest(present(item), { ...item.manifest, representation: { ...item.manifest.representation, bom: true } }));
  }
  const item = vector('crlf');
  invalid(validateEvidenceManifest(present(item), { ...item.manifest, representation: { ...item.manifest.representation, newline: 'lf' } }));
  invalid(validateEvidenceManifest({ ...present(item), content: { kind: 'inline-text', text: item.text.replaceAll('\r\n', '\n') } }, item.manifest));
  for (const text of ['\ud800', '\udc00', 'x\ud800x']) invalid(validateEvidenceManifest({ ...present(vector('empty')), content: { kind: 'inline-text', text } }, vector('empty').manifest));
  invalid(validateEvidenceManifest(present(vector('bom')), vector('bom').manifest));
  for (const [text, newline] of [['a\rb', 'cr'], ['a\r\nb\nc\r', 'mixed']]) {
    const bytes = Buffer.from(text);
    const manifest = { digest: asByteDigest(hash(bytes)), byteLength: bytes.length, mediaType: 'text/plain', representation: { kind: 'text', encoding: 'utf-8', newline, bom: false } };
    valid(validateEvidenceManifest({ ...base, mediaType: 'text/plain', content: { kind: 'inline-text', text } }, manifest));
  }
  assert.notEqual(hash(Buffer.from('é')), hash(Buffer.from('e\u0301')));
});

test('blob representation metadata checks are distinct from actual byte verification', () => {
  for (const id of ['bom', 'json-compact', 'json-spaced']) {
    const item = vector(id);
    const evidence = { ...present(item), content: { kind: 'blob', blobRef: `synthetic:${id}`, byteLength: item.manifest.byteLength } };
    valid(validateEvidenceManifest(evidence, item.manifest));
    const ref = { evidenceId: evidence.evidenceId, revisionId: evidence.revisionId };
    valid(validateEvidenceManifest(evidence, item.manifest, ref));
    invalid(validateEvidenceManifest(evidence, item.manifest, { ...ref, evidenceId: 'other-evidence' }));
    invalid(validateEvidenceManifest(evidence, item.manifest, { ...ref, revisionId: 'other-revision' }));
    invalid(validateEvidenceManifest(evidence, { ...item.manifest, byteLength: item.manifest.byteLength + 1 }));
    invalid(validateEvidenceManifest(evidence, { ...item.manifest, digest: vector('empty').manifest.digest }));
    invalid(validateEvidenceManifest(evidence, { ...item.manifest, mediaType: 'application/octet-stream' }));
  }
  const item = vector('json-compact');
  invalid(validateEvidenceManifest({ ...present(item), content: { kind: 'structured', value: { a: 1, b: 2 } } }, item.manifest));
  invalid(validateEvidenceManifest({ ...present(item), content: { kind: 'external', uri: 'https://fixture.invalid/object' } }, item.manifest));
  const wrongButFormatted = { ...vector('emoji').manifest, digest: vector('empty').manifest.digest };
  const evidence = { ...base, mediaType: 'text/plain', content: { kind: 'inline-text', text: vector('emoji').text } };
  valid(validateEvidenceManifest(evidence, wrongButFormatted)); // Value checking makes no cryptographic claim.
  assert.notEqual(hash(Buffer.from(vector('emoji').bytes)), wrongButFormatted.digest);
});

test('missing capture evidence has no content, digest or manifest; redaction provenance survives', () => {
  const missing = dynamicElementFixture.input.capture.evidence.find(item => item.completeness === 'missing');
  valid(parseContract('evidence', missing));
  for (const [key, value] of [['content', { kind: 'inline-text', text: '' }], ['digest', vector('empty').manifest.digest], ['manifest', vector('empty').manifest]]) invalid(parseContract('evidence', { ...missing, [key]: value }));
  invalid(validateEvidenceManifest(missing, vector('empty').manifest));
  const item = vector('redaction-permitted');
  const evidence = { ...present(item), redactions: [{ rule: 'synthetic-account-mask', appliedAt: base.capturedAt, summary: 'Only permitted representation retained' }] };
  const parsed = valid(parseContract('evidence', evidence));
  valid(validateEvidenceManifest(parsed, item.manifest));
  assert.deepEqual(parsed.redactions, evidence.redactions);
  invalid(validateEvidenceManifest(parsed, vector('redaction-original').manifest));
  assert.equal(summarizeEvidence(parsed).digest, item.manifest.digest);
});

test('public canonical JSON preserves the existing valid-input signature rule', () => {
  const request = { z: ['\r\n', 'e\u0301', 'é', { b: true, a: null }], a: -0, '10': 'ten', '2': 'two' };
  assert.equal(canonicalJson(request), '{"10":"ten","2":"two","a":0,"z":["\\r\\n","é","é",{"a":null,"b":true}]}');
  assert.equal(canonicalJson({ b: 2, a: 1 }), canonicalJson({ a: 1, b: 2 }));
  assert.notEqual(canonicalJson([1, 2]), canonicalJson([2, 1]));
});

test('public canonical JSON rejects non-JSON input before serialization', () => {
  const cycle = {}; cycle.self = cycle;
  const accessor = { get value() { throw new Error('must not execute accessor'); } };
  for (const value of [undefined, NaN, Infinity, { x: undefined }, new Map(), new Date(), () => 1, [1, , 2], cycle, accessor, { [Symbol('x')]: 1 }]) assert.throws(() => canonicalJson(value), TypeError);
});
