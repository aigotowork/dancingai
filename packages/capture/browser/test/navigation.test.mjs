import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const artifact = process.env.BROWSER_ARTIFACT_DIR ?? fileURLToPath(new URL('../../dist/browser', import.meta.url));
const { openBrowserRequest } = await import(pathToFileURL(resolve(artifact, 'src/open.js')));
const { createBrowserHistory } = await import(pathToFileURL(resolve(artifact, 'src/history.js')));
const html = await readFile(new URL('./fixtures/repeated-targets.html', import.meta.url), 'utf8');
const basis = JSON.parse(html.match(/<script type="application\/json" id="basis">\s*([\s\S]*?)\s*<\/script>/)[1]);
const clone = structuredClone;

function observed() {
  const revision = basis.originalRevision;
  return {
    observationId: 'controlled-observation', targetId: basis.target.targetId, status: 'ambiguous', observedAt: revision.capturedAt,
    revisionFacts: [{ revisionKey: 'page', identity: revision.identity, capturedAt: revision.capturedAt, availability: 'partial', gaps: revision.gaps }],
    candidateFacts: ['a', 'b'].map(key => ({ candidateKey: key, revisionKey: 'page', label: `Complete landing ${key}`, locators: [{ type: 'dom', css: `#${key}` }, { type: 'text-quote', exact: 'Pro' }], reasons: [{ selectorType: 'dom', reason: 'Controlled complete landing.' }, { selectorType: 'text-quote', reason: 'Same quote supports this landing.' }] })),
    validity: { provider: 'icomment.browser', version: '1', context: { ...basis.association, documentKey: 'fixture-document', frame: 'top', navigationGeneration: 0 } },
  };
}
function setup() {
  const observation = observed(), target = clone(basis.target), originalRevision = clone(basis.originalRevision), landed = [];
  let current = true;
  const retained = { observation: clone(observation), target: clone(target), originalRevision: clone(originalRevision), isCurrent: () => current, land: key => { landed.push(key); return true; }, release() { current = false; } };
  const host = { get: id => id === observation.observationId ? retained : undefined, associated: () => true, sourceId: () => basis.association.sourceId, current: () => true };
  return { request: { intent: 'observed-candidate', target, originalRevision, observation, selection: { observationId: observation.observationId, candidateKey: 'b' } }, host, retained, landed };
}

test('local history freezes exact text and bytes, preserves gaps and releases only its copies', () => {
  const bytes = new Uint8Array([1, 2, 3]);
  const input = { kind: 'local', facts: { gaps: basis.originalRevision.gaps, evidenceFacts: [{ state: 'inline', content: { kind: 'inline-text', text: 'saved-local-v1' } }], attachments: [{ evidenceKey: 'frozen-bytes', bytes, manifest: { mediaType: 'image/png', byteLength: 3, digest: 'sha256:' + '0'.repeat(64) } }] } };
  const history = createBrowserHistory(input);
  input.facts.evidenceFacts[0].content.text = 'current-v2'; bytes[0] = 9;
  const first = history.read(); first.attachments[0].bytes[1] = 8;
  assert.equal(first.text, 'saved-local-v1'); assert.equal(first.provenance, 'local'); assert.equal(first.scope, 'fragment');
  assert.deepEqual([...history.read().attachments[0].bytes], [1, 2, 3]); assert.ok(first.gaps.length);
  history.dispose(); assert.equal(history.read().outcome.status, 'unavailable'); assert.deepEqual([...bytes], [9, 2, 3]);
});

test('complete D-024 B choice survives separate display reordering and produces no input mutation', () => {
  const { request, host, landed } = setup(), before = JSON.stringify(request);
  const display = [...request.observation.candidateFacts].reverse(); assert.equal(display[0].candidateKey, 'b');
  assert.equal(openBrowserRequest(request, host).value.status, 'opened'); assert.deepEqual(landed, ['b']); assert.equal(JSON.stringify(request), before);
});

test('malformed, cross-attempt and valid-shaped forged observations fail before host side effects', () => {
  const cases = [
    req => { req.selection.candidateKey = 'missing'; },
    req => { req.selection.observationId = 'other'; },
    req => { req.observation.observationId = 'other'; req.selection.observationId = 'other'; },
    req => { req.observation.candidateFacts[1].candidateKey = 'a'; },
    req => { req.observation.revisionFacts = []; },
    req => { req.observation.candidateFacts[1].revisionKey = 'unknown'; },
    req => { req.target.targetId = 'foreign-target'; },
    req => { req.originalRevision.sourceId = 'foreign-source'; },
    req => { req.observation.candidateFacts[1].locators[0].css = '#forged'; },
    req => { req.observation.validity.context.documentKey = 'forged-document'; },
    req => { req.observation.candidateFacts.reverse(); },
  ];
  for (const change of cases) {
    const { request, host, landed } = setup(); change(request);
    const result = openBrowserRequest(request, host); assert.equal(result.ok, false, JSON.stringify(result)); assert.equal(result.error.code, 'invalid-input'); assert.deepEqual(landed, []);
  }
});

test('originally valid release expires; cancellation and unknown requests never land', () => {
  const { request, host, retained, landed } = setup(); retained.release();
  assert.equal(openBrowserRequest(request, host).value.status, 'selection-expired');
  assert.equal(openBrowserRequest({ ...request, signal: AbortSignal.abort() }, host).error.code, 'cancelled');
  assert.equal(openBrowserRequest({ intent: 'invented' }, host).error.code, 'invalid-input'); assert.deepEqual(landed, []);
});

test('canonical form requires complete bijection and unchanged observed revision/locators', () => {
  const { request: local, host, landed } = setup();
  const { revisionKey, ...revisionFact } = local.observation.revisionFacts[0];
  const revision = { revisionId: 'controlled-canonical-current', resourceId: local.target.resourceId, sourceId: local.originalRevision.sourceId, ...revisionFact };
  const resolution = { resolutionId: 'controlled-canonical-resolution', targetId: local.target.targetId, resolvedRevisionId: revision.revisionId, status: 'ambiguous', resolvedAt: local.observation.observedAt, resolverSourceId: revision.sourceId, candidates: local.observation.candidateFacts.map(({ candidateKey, revisionKey, ...fact }) => ({ candidateId: `canonical-${candidateKey}`, resourceId: revision.resourceId, revisionId: revision.revisionId, ...fact })) };
  const request = { intent: 'candidate', target: local.target, revision, resolution, selection: { resolutionId: resolution.resolutionId, candidateId: 'canonical-b' }, validity: local.observation.validity, observationBinding: { observationId: local.observation.observationId, resolutionId: resolution.resolutionId, revisionBindings: [{ revisionKey, revisionId: revision.revisionId }], candidateBindings: ['a', 'b'].map(key => ({ candidateKey: key, candidateId: `canonical-${key}` })) } };
  assert.equal(openBrowserRequest(request, host).value.status, 'opened'); assert.deepEqual(landed, ['b']);
  for (const change of [r => r.observationBinding.candidateBindings.pop(), r => { r.revision.identity.title = 'forged'; }, r => { r.resolution.candidates[1].locators[0].css = '#a'; }, r => { r.observationBinding.revisionBindings[0].revisionKey = 'foreign'; }]) {
    const wrong = clone(request); change(wrong); assert.equal(openBrowserRequest(wrong, host).error.code, 'invalid-input');
  }
  assert.deepEqual(landed, ['b']);
});

test('historical/current-resource keep explicit association and unavailable-history semantics', () => {
  const { request, host } = setup();
  const base = { target: request.target, revision: request.originalRevision };
  assert.equal(openBrowserRequest({ ...base, intent: 'historical' }, host).value.status, 'unavailable');
  assert.equal(openBrowserRequest({ ...base, intent: 'current-resource' }, host).value.targetLocated, false);
  assert.equal(openBrowserRequest({ ...base, intent: 'current-resource' }, { ...host, associated: () => false }).error.code, 'invalid-input');
});

test('authorized historical opening reports presentation only through an actual connected presenter', () => {
  const { request, host } = setup(), base = { intent: 'historical', target: request.target, revision: request.originalRevision };
  const history = createBrowserHistory({ kind: 'authorized', target: request.target, revision: request.originalRevision, evidence: [], scope: 'fragment', gaps: [] });
  assert.equal(openBrowserRequest(base, { ...host, history }).value.status, 'unsupported');
  let presentations = 0;
  const presentHistory = () => { presentations++; return { status: 'presented', representation: 'historical', scope: 'fragment', targetLocated: false, description: 'Connected test presenter invoked.' }; };
  assert.equal(openBrowserRequest(base, { ...host, history, presentHistory }).value.status, 'presented'); assert.equal(presentations, 1);
  const foreign = clone(base); foreign.target.targetId = 'foreign';
  assert.equal(openBrowserRequest(foreign, { ...host, history, presentHistory }).value.status, 'unavailable'); assert.equal(presentations, 1);
});
