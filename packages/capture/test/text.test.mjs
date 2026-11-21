import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as Core from '@dancingai/feedback/history-model';
import { captureFrozenText, bindCaptureFacts, inspectText, toClientByteRepresentation, SOURCE_SDK_CONTRACT_VERSION } from '@icomment/sources';
import { captureFrozenTextNode, freezeUtf8Text, manifestForBytes, hashBytes, SOURCE_PACKAGE_VERSION } from '@icomment/sources/node';

const vsc = JSON.parse(await readFile(new URL('../vscode/.sketches/fixtures.json', import.meta.url), 'utf8'));
const cli = JSON.parse(await readFile(new URL('../cli/.sketches/cli-fixtures.json', import.meta.url), 'utf8')).normal.input;
const timestamp = Core.asIsoDateTime('2026-09-22T00:00:00.000Z');
const descriptor = {
  profile: { sourceType: 'shared-text-test', version: 'text-profile/1', targetKinds: ['text', 'whole-resource'], selectorTypes: ['text-quote', 'text-position', 'line-range', 'path'], evidenceKinds: ['inline-text', 'blob'], canResolve: false, canCaptureFullRevision: true },
  sourceVersion: SOURCE_PACKAGE_VERSION, sdkContractVersion: SOURCE_SDK_CONTRACT_VERSION,
  operations: { capture: { status: 'available', description: 'Explicit frozen test input' }, resolve: { status: 'unsupported', description: 'No host' }, open: { status: 'unsupported', description: 'No host' } },
};
const input = (patch = {}) => ({
  descriptor, captureId: 'test-capture', capturedAt: timestamp, text: vsc.texts['dirty-buffer'].text,
  mediaType: 'text/plain; charset=utf-8', resourceHint: { kind: 'file', label: 'test.txt', addresses: [{ value: 'test.txt', kind: 'path', redactions: [] }] },
  identity: { kind: 'file', workspaceId: 'explicit-test-workspace', relativePath: 'test.txt', dirtyState: 'modified' },
  selection: { kind: 'range', anchor: 9, active: 22 }, policy: { context: 'full', maxInlineBytes: 1024, maxCaptureBytes: 4096 }, ...patch,
});
const value = (result) => { assert.equal(result.ok, true, JSON.stringify(result)); return result.value; };
const fail = (result, pattern) => { assert.equal(result.ok, false); assert.match(result.error.message, pattern); };

test('public package exposes distinct runtime/profile/contract versions and exact VSC-N01 bytes', async () => {
  const facts = value(await captureFrozenTextNode(input()));
  const full = facts.evidenceFacts.find(item => item.evidenceKey === 'full');
  assert.equal(full.content.text, vsc.texts['dirty-buffer'].text);
  assert.equal(full.digest, `sha256:${vsc.texts['dirty-buffer'].sha256}`);
  assert.equal(facts.revisionFacts[0].sizeBytes, 38);
  assert.equal(full.content.text.length, 36);
  assert.equal(facts.evidenceFacts[0].content.text, 'keeps legacy.');
  assert.equal(facts.source.sourceVersion, SOURCE_PACKAGE_VERSION);
  assert.notEqual(descriptor.profile.version, descriptor.sourceVersion);
  assert.notEqual(descriptor.sdkContractVersion, descriptor.sourceVersion);
  assert.deepEqual(facts.targetFact.selectors.find(item => item.type === 'line-range'), { type: 'line-range', startLine: 1, startColumn: 10, endLine: 1, endColumn: 23 });
});

test('reversed UTF-16 selections and cross-line exclusive endpoint preserve emoji and CRLF', async () => {
  const forward = value(await captureFrozenTextNode(input({ selection: { kind: 'range', anchor: 6, active: 24 } })));
  const reversed = value(await captureFrozenTextNode(input({ selection: { kind: 'range', anchor: 24, active: 6 } })));
  assert.deepEqual(reversed, forward);
  assert.equal(forward.evidenceFacts[0].content.text, '😀 keeps legacy.\r\n');
  assert.deepEqual(forward.targetFact.selectors.find(item => item.type === 'line-range'), { type: 'line-range', startLine: 1, startColumn: 7, endLine: 2, endColumn: 1 });
});

test('invalid range boundaries reject; empty selection does not expand into a whole file', async () => {
  for (const selection of [{ kind: 'range', anchor: 1, active: 1 }, { kind: 'range', anchor: -1, active: 2 }, { kind: 'range', anchor: 0, active: 100 }, { kind: 'range', anchor: 7, active: 8 }, { kind: 'range', anchor: 0, active: 23 }, { kind: 'range', anchor: 1.5, active: 4 }]) {
    assert.equal((await captureFrozenTextNode(input({ selection }))).ok, false);
  }
  const empty = value(await captureFrozenTextNode(input({ text: '', selection: { kind: 'whole' } })));
  assert.equal(empty.targetFact.kind, 'whole-resource');
  assert.equal(empty.revisionFacts[0].sizeBytes, 0);
  assert.equal(empty.evidenceFacts.length, 1);
});

test('budgets keep a quote and explicit missing revision without retaining full bytes or digest', async () => {
  const facts = value(await captureFrozenTextNode(input({ policy: { context: 'full', maxInlineBytes: 20, maxCaptureBytes: 20 } })));
  assert.equal(facts.evidenceFacts[0].content.text, 'keeps legacy.');
  const full = facts.evidenceFacts[1];
  assert.equal(full.state, 'missing');
  for (const key of ['content', 'bytes', 'digest', 'manifest']) assert.equal(key in full, false);
  assert.equal(facts.revisionFacts[0].availability, 'partial');
  assert.equal('contentDigest' in facts.revisionFacts[0], false);
  assert.equal(facts.textRepresentation, undefined);
  assert.deepEqual(facts.attachments, []);
  assert.equal(facts.gaps[0].code, 'full-revision-unavailable');
  const blocked = value(await captureFrozenTextNode(input({ policy: { context: 'full', maxInlineBytes: 1, maxCaptureBytes: 1 } })));
  assert.equal(blocked.gaps[0].severity, 'blocking');
  assert.equal(blocked.gaps[0].canContinue, false);
  assert.equal(blocked.targetFact.selectors.some(item => item.type === 'text-quote'), false);
});

test('selection-only policy never claims a full snapshot even when text fits the budget', async () => {
  const facts = value(await captureFrozenTextNode(input({ text: 'permitted', selection: { kind: 'range', anchor: 0, active: 9 }, identity: { kind: 'snapshot', mediaType: 'text/plain; charset=utf-8' }, policy: { context: 'selection', maxInlineBytes: 100, maxCaptureBytes: 100 } })));
  assert.equal(facts.evidenceFacts[0].content.text, 'permitted');
  assert.equal(facts.revisionFacts[0].identity.snapshotEvidenceKey, 'full');
  assert.equal(facts.revisionFacts[0].availability, 'partial');
  assert.equal(facts.evidenceFacts[1].state, 'missing');
});

test('CLI-N1 byte recipe produces real acquired evidence and matching Core/Client integrity', async () => {
  const facts = value(await captureFrozenTextNode(input({ text: cli.attachmentText, selection: { kind: 'whole' }, identity: { kind: 'snapshot', mediaType: 'text/plain; charset=utf-8' }, policy: { context: 'full', maxInlineBytes: 1, maxCaptureBytes: 100 } })));
  const acquired = facts.evidenceFacts[0], attachment = facts.attachments[0];
  assert.equal(acquired.state, 'acquired');
  assert.equal(attachment.bytes.byteLength, cli.attachmentByteLength);
  assert.equal(attachment.manifest.digest, cli.attachmentDigest);
  assert.equal(hashBytes(attachment.bytes), cli.attachmentDigest);
  assert.deepEqual(acquired.bytes, toClientByteRepresentation(attachment.manifest));
  const evidence = { evidenceId: Core.asEvidenceId('e'), revisionId: Core.asRevisionId('r'), role: 'primary', mediaType: attachment.manifest.mediaType, capturedAt: timestamp, completeness: 'complete', content: { kind: 'blob', blobRef: 'test-only-already-staged', byteLength: attachment.bytes.byteLength }, digest: attachment.manifest.digest };
  assert.equal(Core.validateEvidenceManifest(evidence, attachment.manifest).ok, true);
  const graph = value(bindCaptureFacts(facts, { sourceId: Core.asSourceId('explicit-source') }));
  assert.equal(graph.evidence[0].bytes.digest.value, cli.attachmentDigest.slice(7));
  assert.equal('attachments' in graph, false);
  assert.equal('blobRef' in graph.evidence[0], false);
});

test('BOM text stays acquired and unpaired surrogates are rejected before encoder replacement', async () => {
  const original = '\uFEFFA😀\r\n';
  const { bytes, manifest } = freezeUtf8Text(original, 'text/plain');
  assert.deepEqual([...bytes.slice(0, 3)], [239, 187, 191]);
  assert.deepEqual(manifest.representation, { kind: 'text', encoding: 'utf-8', newline: 'crlf', bom: true });
  const facts = value(await captureFrozenTextNode(input({ text: original, selection: { kind: 'whole' } })));
  assert.equal(facts.evidenceFacts[0].state, 'acquired');
  assert.throws(() => freezeUtf8Text('\uD800', 'text/plain'), /unpaired surrogate/);
  let hashed = false;
  fail(await captureFrozenText(input({ text: '\uD800', selection: { kind: 'whole' } }), async bytes => { hashed = true; return hashBytes(bytes); }), /unpaired surrogate/);
  assert.equal(hashed, false);
  assert.equal(inspectText('a\nb\rc\r\n').representation.newline, 'mixed');
});

test('input mutation and cancellation during hashing cannot publish mixed captures', async () => {
  const source = input();
  let hashCount = 0;
  const captured = await captureFrozenText(source, async bytes => { hashCount++; source.text = 'changed'; source.resourceHint.label = 'changed'; return hashBytes(bytes); });
  const facts = value(captured);
  assert.equal(hashCount, 2);
  assert.equal(facts.resourceHint.label, 'test.txt');
  assert.equal(facts.evidenceFacts[1].content.text, vsc.texts['dirty-buffer'].text);
  const controller = new AbortController();
  const cancelled = await captureFrozenText(input({ signal: controller.signal }), async bytes => { controller.abort(); return hashBytes(bytes); });
  assert.equal(cancelled.ok, false);
  assert.equal(cancelled.error.code, 'cancelled');
});

test('redacted capture contains permitted text and preserves provenance', async () => {
  const redaction = { rule: 'caller-permitted-text', appliedAt: timestamp, summary: 'Removed prohibited content before capture' };
  const facts = value(await captureFrozenTextNode(input({ text: 'allowed [redacted]', redactions: [redaction], selection: { kind: 'whole' } })));
  assert.equal(facts.evidenceFacts[0].content.text, 'allowed [redacted]');
  assert.deepEqual(facts.evidenceFacts[0].redactions, [redaction]);
  assert.equal(facts.gaps[0].code, 'redacted');
});

test('explicit binding preserves local graph provenance and rejects dangling or missing-content forgeries', async () => {
  const facts = value(await captureFrozenTextNode(input()));
  const secondary = structuredClone(facts.revisionFacts[0]); secondary.revisionKey = 'other'; secondary.identity.contentEvidenceKey = 'other-full'; secondary.parentRevisionKeys = ['revision'];
  const context = structuredClone(facts.evidenceFacts[1]); context.evidenceKey = 'other-full'; context.revisionKey = 'other';
  const expanded = { ...facts, revisionFacts: [...facts.revisionFacts, secondary], evidenceFacts: [...facts.evidenceFacts, context] };
  const graph = value(bindCaptureFacts(expanded, { sourceId: Core.asSourceId('source'), knownResourceId: Core.asResourceId('resource') }));
  assert.equal(graph.revisions[1].parentRevisionKeys[0], 'revision');
  assert.equal(graph.evidence[2].revisionKey, 'other');
  assert.equal(graph.resourceHint.knownResourceId, 'resource');
  graph.evidence[0].content.text = 'application-copy';
  assert.equal(facts.evidenceFacts[0].content.text, 'keeps legacy.');
  fail(bindCaptureFacts({ ...facts, targetFact: { ...facts.targetFact, revisionKey: 'absent' } }, { sourceId: 'source' }), /unknown revision/);
  fail(bindCaptureFacts({ ...facts, revisionFacts: [...facts.revisionFacts, facts.revisionFacts[0]] }, { sourceId: 'source' }), /unique/);
  const partial = value(await captureFrozenTextNode(input({ policy: { context: 'selection', maxInlineBytes: 100, maxCaptureBytes: 100 } })));
  const forged = structuredClone(partial); forged.evidenceFacts[1].digest = facts.evidenceFacts[1].digest;
  fail(bindCaptureFacts(forged, { sourceId: 'source' }), /Missing evidence/);
});

test('explicit byte representation and profile input are validated', async () => {
  const raw = Uint8Array.of(0, 1, 2);
  const manifest = manifestForBytes(raw, 'application/octet-stream', { kind: 'binary' });
  assert.equal(manifest.byteLength, 3);
  assert.equal(manifest.digest, hashBytes(raw));
  assert.throws(() => manifestForBytes(raw, '', { kind: 'binary' }));
  fail(await captureFrozenTextNode(input({ identity: { kind: 'file', workspaceId: 'w', relativePath: '../escape', dirtyState: 'unknown' } })), /relative path/);
  fail(await captureFrozenTextNode(input({ policy: { context: 'full', maxInlineBytes: -1, maxCaptureBytes: 100 } })), /nonnegative/);
});

test('binding accepts reordered envelope fields and rejects dangling representation keys', async () => {
  const facts = value(await captureFrozenTextNode(input({ selection: { kind: 'whole' }, policy: { context: 'full', maxInlineBytes: 1, maxCaptureBytes: 100 } })));
  const original = facts.evidenceFacts[0].bytes;
  facts.evidenceFacts[0].bytes = { redactions: original.redactions, normalization: original.normalization, digest: { value: original.digest.value, algorithm: original.digest.algorithm }, representation: original.representation, byteLength: original.byteLength };
  assert.equal(bindCaptureFacts(facts, { sourceId: 'source' }).ok, true);
  const dangling = { ...facts, textRepresentation: { evidenceKey: 'absent', unit: 'utf16', description: 'not captured' } };
  fail(bindCaptureFacts(dangling, { sourceId: 'source' }), /must refer to captured evidence/);
});

test('a profile that cannot capture full revisions never emits an available full revision', async () => {
  const restricted = { ...descriptor, profile: { ...descriptor.profile, canCaptureFullRevision: false } };
  const facts = value(await captureFrozenTextNode(input({ descriptor: restricted, selection: { kind: 'whole' } })));
  assert.equal(facts.revisionFacts[0].availability, 'unavailable');
  assert.equal(facts.evidenceFacts[0].state, 'missing');
  assert.equal(facts.targetFact.selectors.some(item => item.type === 'text-quote'), false);
});

test('display labels satisfy Core while complete CRLF/BOM/empty source representations remain unchanged', async () => {
  for (const text of ['Alpha 😀\r\nNext line.\r\n', '\uFEFFAlpha 😀\r\nNext line.', '', '\r\n\t']) {
    const facts = value(await captureFrozenTextNode(input({ text, selection: { kind: 'whole' } })));
    const { revisionKey, ...target } = facts.targetFact;
    assert.equal(revisionKey, 'revision');
    const parsed = Core.parseContract('target', { ...target, targetId: 'target', resourceId: 'resource', revisionId: 'revision' });
    assert.equal(parsed.ok, true, JSON.stringify(parsed));
    if (text.trim()) assert.equal(target.selectors.find(selector => selector.type === 'text-quote').exact, text);
    else assert.equal(target.capturedLabel, undefined);
    const evidence = facts.evidenceFacts[0];
    if (evidence.state === 'inline') assert.equal(evidence.content.text, text);
    else {
      assert.equal(evidence.state, 'acquired');
      assert.deepEqual(facts.attachments[0].bytes, new TextEncoder().encode(text));
      assert.equal(facts.attachments[0].manifest.digest, hashBytes(new TextEncoder().encode(text)));
    }
  }
});
