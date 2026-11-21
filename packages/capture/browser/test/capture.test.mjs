import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { bindCaptureFacts, SOURCE_SDK_CONTRACT_VERSION } from '@icomment/sources';
import { asSourceId, parseContract } from '@dancingai/feedback/history-model';
import { createBrowserSource } from '@icomment/sources/browser';

const root = process.env.BROWSER_ARTIFACT_DIR ?? fileURLToPath(new URL('../../dist/browser/', import.meta.url));
const { captureBrowserSample } = await import(pathToFileURL(resolve(root, 'src/capture.js')));
const timestamp = '2026-09-24T10:00:00.000Z';
const gap = { code: 'full-revision-unavailable', severity: 'warning', canContinue: true, description: 'Selected top-document text only.' };
const sample = (patch = {}) => ({
  kind: 'text', quote: 'selected café 中文 😀', url: 'https://example.test/review', title: 'Review',
  loadedAt: timestamp, capturedAt: timestamp, selectors: [{ type: 'dom', css: 'html > body > p' }, { type: 'text-quote', exact: 'selected café 中文 😀' }],
  viewport: { width: 1000, height: 700 }, redactions: [], gaps: [gap], ...patch,
});
const descriptor = {
  sourceVersion: '0.1.0', sdkContractVersion: SOURCE_SDK_CONTRACT_VERSION,
  profile: { sourceType: 'browser', version: '1', targetKinds: ['text', 'element'], selectorTypes: ['dom', 'text-quote', 'rect'], evidenceKinds: ['inline-text'], canResolve: false, canCaptureFullRevision: false },
  operations: { capture: { status: 'available', description: 'test' }, resolve: { status: 'unsupported', description: 'test' }, open: { status: 'unsupported', description: 'test' } },
};
const policy = { context: 'selection', maxInlineBytes: 1024, maxCaptureBytes: 8192 };
const value = (result) => { assert.equal(result.ok, true, JSON.stringify(result)); return result.value; };

test('web facts consume the actual portable public binding and Core contract', () => {
  const facts = value(captureBrowserSample(sample(), descriptor, policy));
  assert.equal(facts.revisionFacts[0].identity.kind, 'web');
  assert.equal(facts.revisionFacts[0].availability, 'partial');
  assert.equal(facts.evidenceFacts[0].completeness, 'bounded');
  assert.equal(facts.source.sourceVersion, '0.1.0');
  assert.deepEqual(facts.attachments, []);
  assert.equal(facts.textRepresentation, undefined);
  const bound = value(bindCaptureFacts(facts, { sourceId: asSourceId('controlled-browser') }));
  assert.equal(bound.revisions[0].identity.url, sample().url);
  assert.equal(bound.evidence[0].content.text, sample().quote);
  assert.equal(parseContract('sourceProfile', descriptor.profile).ok, true);
});

test('exact Unicode, complementary selectors and immutability survive caller mutation attempts', () => {
  const facts = value(captureBrowserSample(sample(), descriptor, policy));
  assert.equal(facts.targetFact.selectors.find((item) => item.type === 'text-quote').exact, sample().quote);
  assert.equal(facts.targetFact.selectors.some((item) => item.type === 'text-position'), false);
  assert.throws(() => { facts.evidenceFacts[0].content.text = 'changed'; }, TypeError);
  assert.throws(() => { facts.revisionFacts[0].identity.url = 'https://changed.invalid'; }, TypeError);
});

test('inline UTF-8 and total serialized budgets reject without truncated success', () => {
  const bytes = new TextEncoder().encode(sample().quote).byteLength;
  assert.equal(captureBrowserSample(sample(), descriptor, { ...policy, maxInlineBytes: bytes - 1 }).error.code, 'invalid-input');
  assert.equal(captureBrowserSample(sample(), descriptor, { ...policy, maxInlineBytes: 64, maxCaptureBytes: 128 }).error.code, 'invalid-input');
  assert.equal(captureBrowserSample(sample(), descriptor, { ...policy, maxInlineBytes: bytes }).ok, true);
  for (const limit of [0, -1, Infinity, NaN, 1.5]) {
    assert.equal(captureBrowserSample(sample(), descriptor, { ...policy, maxInlineBytes: limit }).ok, false);
  }
  assert.equal(captureBrowserSample(sample(), descriptor, { ...policy, context: 'unknown' }).ok, false);
});

test('full-context request honestly retains partial history and URL redaction provenance', () => {
  const redaction = { rule: 'browser-origin-path', appliedAt: timestamp, summary: 'Query/fragment omitted.' };
  const facts = value(captureBrowserSample(sample({ redactions: [redaction] }), descriptor, { ...policy, context: 'full' }));
  assert.deepEqual(facts.resourceHint.addresses[0].redactions, [redaction]);
  assert.equal(facts.revisionFacts[0].availability, 'partial');
  assert.equal('contentDigest' in facts.revisionFacts[0], false);
  assert.equal(facts.revisionFacts[0].gaps[0].code, 'full-revision-unavailable');
});

test('descriptor requires artifact metadata and explicit navigation/screenshot capabilities', async () => {
  const document = { defaultView: null };
  assert.throws(() => createBrowserSource({ document, artifact: { version: '' }, isPagePermitted: () => true }), TypeError);
  const source = createBrowserSource({ document, artifact: { version: '3.2.1' }, isPagePermitted: () => true });
  const profile = await source.profile();
  assert.equal(profile.sourceVersion, '3.2.1');
  assert.equal(profile.sdkContractVersion, SOURCE_SDK_CONTRACT_VERSION);
  assert.equal(profile.profile.canResolve, true);
  assert.equal(profile.profile.canCaptureFullRevision, false);
  assert.equal(profile.profile.targetKinds.includes('region'), false);
  assert.equal(profile.operations.resolve.status, 'conditional');
  assert.equal((await source.resolve({})).ok, false);
  assert.equal((await source.open({})).ok, false);
  profile.sourceVersion = 'tampered';
  assert.equal((await source.profile()).sourceVersion, '3.2.1');
  source.dispose();
});
