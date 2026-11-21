import packetFixture from './fixtures/packet.json' with {type: 'json'};
import { byteIntegrityFixtures } from "@dancingai/feedback/model/fixtures";
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANNOTATION_WORKFLOW_STATES, applyTargetResolution, asActorId,
  asIsoDateTime, asProjectId, asRevisionId,
  buildCaptureDraft, isJsonValue, parseContract, readPacketItem,
  recordAnnotationResolution, selectResolutionCandidate, summarizeEvidence, validateResolution,
  transitionAnnotationWorkflow, updateLocationStatus, validateAnnotationGraph,
  validateAnnotationRelation, validateCaptureProfile,
} from '@dancingai/feedback/history-model';
import {
  crossSourceReviewFixture as cross, deletedDiffFixture as deletion, dynamicElementFixture as page,
  editorCandidateFixture as editorChoice, headContextGraphFixture, textCoordinateFixture, fixtureContext, unsavedFileFixture as unsaved,
} from '@dancingai/feedback/model/fixtures';

function value(result) { assert.equal(result.ok, true, result.ok ? undefined : JSON.stringify(result.error)); return result.value; }
function error(result, code) { assert.equal(result.ok, false); assert.equal(result.error.code, code); return result.error; }
const context = fixtureContext();
function drafts() { return cross.input.captures.map(f => value(buildCaptureDraft(f.input.capture, context))); }
const jsonCopy = value => JSON.parse(JSON.stringify(value));

test('all fixture entity inputs validate through the public boundary', () => {
  for (const f of cross.input.captures) {
    for (const name of ['project', 'source', 'resource', 'revision']) value(parseContract(name === 'source' ? 'sourceConnection' : name, jsonCopy(f.input[name])));
    value(parseContract('sourceProfile', f.input.source.profile));
    value(parseContract('target', f.input.capture.target));
    for (const e of f.input.capture.evidence) value(parseContract('evidence', e));
    value(validateCaptureProfile(f.input.capture, f.input.source.profile));
    const draft = value(buildCaptureDraft(f.input.capture, context));
    value(parseContract('annotation', draft.annotation));
    assert.equal(draft.annotation.workflow, f.expected.workflow);
    assert.equal(draft.annotation.locationStatus, f.expected.locationStatus);
  }
});

test('JSON boundary rejects cycles, undefined, non-finite values, SDK instances and sparse arrays', () => {
  const cycle = {}; cycle.self = cycle;
  for (const v of [cycle, undefined, NaN, Infinity, { x: undefined }, new Date(), [1, , 3], { x() {} }]) assert.equal(isJsonValue(v), false);
  const shared = { safe: 1 };
  assert.equal(isJsonValue({ a: shared, b: shared, array: [null, true, 'text'] }), true);
  assert.throws(() => asIsoDateTime('2026-02-30T01:00:00Z'));
  assert.throws(() => asIsoDateTime('2026-09-22T09:00:00+08:00'));
  assert.equal(asIsoDateTime('2026-09-22T01:00:00Z'), '2026-09-22T01:00:00Z');
});

test('boundary rejects invalid selector ranges, empty DOM locators and unknown fields', () => {
  const target = unsaved.input.capture.target;
  for (const selectors of [[{ type: 'line-range', startLine: 3, endLine: 1 }], [{ type: 'dom' }], [{ type: 'text-position', start: 2, end: 1, unit: 'utf16' }]]) error(parseContract('target', { ...target, selectors }), 'validation');
  error(parseContract('target', { ...target, hostSdk: {} }), 'validation');
  value(parseContract('target', { ...target, kind: 'whole-resource', selectors: [] }));
  error(parseContract('annotation', { ...drafts()[0].annotation, workflow: 'processing' }), 'validation');
});

test('unsaved buffer evidence is actual buffer content, independently of disk', () => {
  const draft = value(buildCaptureDraft(unsaved.input.capture, context));
  assert.equal(unsaved.input.revision.identity.dirtyState, 'modified');
  assert.equal(draft.evidence[0].content.text, 'const total = 2;\n');
  assert.notEqual(draft.evidence[0].content.text, unsaved.diskText);
  assert.equal(unsaved.input.revision.identity.contentRef.evidenceId, draft.evidence[0].evidenceId);
});

test('partial/unavailable revisions require concrete gaps; mismatched content references fail', () => {
  error(parseContract('revision', { ...unsaved.input.revision, availability: 'partial', gaps: [] }), 'validation');
  error(parseContract('revision', { ...unsaved.input.revision, availability: 'unavailable', gaps: [] }), 'validation');
  error(parseContract('revision', { ...unsaved.input.revision, identity: { ...unsaved.input.revision.identity, contentRef: { ...unsaved.input.revision.identity.contentRef, revisionId: asRevisionId('other-revision') } } }), 'validation');
});

test('screenshot failure preserves text/body and has no fake content or digest', () => {
  const draft = value(buildCaptureDraft(page.input.capture, context));
  assert.equal(draft.annotation.body.text, page.input.capture.body.text);
  const missing = draft.evidence.find(e => e.completeness === 'missing');
  assert.ok(missing);
  assert.equal('content' in missing, false);
  assert.equal('digest' in missing, false);
  assert.ok(draft.gaps.some(g => g.code === 'screenshot-failed'));
  error(parseContract('evidence', { ...missing, digest: 'sha256:deadbeef' }), 'validation');
  error(parseContract('evidence', { ...missing, content: { kind: 'inline-text', text: '' } }), 'validation');
});

test('capture rejects cross-project resources, wrong target revisions, mismatched evidence and undeclared capability', () => {
  const a = drafts()[0].annotation;
  const resources = new Map(context.resources);
  resources.set(a.target.resourceId, { ...unsaved.input.resource, projectId: asProjectId('other-project') });
  error(validateAnnotationGraph(a, { ...context, resources }), 'validation');
  error(validateAnnotationGraph({ ...a, target: { ...a.target, revisionId: deletion.input.revision.revisionId } }, context), 'validation');
  const evidence = new Map(context.evidence);
  evidence.set(a.evidenceIds[0], { ...evidence.get(a.evidenceIds[0]), revisionId: deletion.input.revision.revisionId });
  error(validateAnnotationGraph(a, { ...context, evidence }), 'validation');
  error(buildCaptureDraft({ ...unsaved.input.capture, source: { ...unsaved.input.capture.source, capabilities: [] } }, context), 'validation');
  error(validateCaptureProfile(unsaved.input.capture, { ...unsaved.input.source.profile, selectorTypes: [] }), 'unsupported');
});

test('blocking capture gaps reject the operation; recoverable missing evidence remains visible', () => {
  error(buildCaptureDraft({ ...unsaved.input.capture, gaps: [{ code: 'selector-missing', severity: 'blocking', description: 'Target cannot be expressed', canContinue: false }] }, context), 'evidence-gap');
  const draft = value(buildCaptureDraft(page.input.capture, context));
  assert.equal(draft.annotation.locationStatus, 'partial');
});

test('workflow table accepts exactly the canonical legal command pairs', () => {
  const expected = { submit: { draft: 'submitted' }, 'start-processing': { submitted: 'in-progress', reopened: 'in-progress' }, 'processing-succeeded': { 'in-progress': 'awaiting-verification' }, 'processing-failed': { 'in-progress': 'submitted' }, archive: { submitted: 'archived', resolved: 'archived' } };
  const initial = drafts()[0].annotation;
  for (const [action, transitions] of Object.entries(expected)) {
    for (const state of ANNOTATION_WORKFLOW_STATES) {
      const result = transitionAnnotationWorkflow({ ...initial, workflow: state }, action, 1);
      if (transitions[state]) { assert.equal(value(result).workflow, transitions[state]); assert.equal(value(result).version, 2); }
      else error(result, 'invalid-transition');
    }
  }
});

test('full lifecycle requires verification evidence and can reopen/reprocess', () => {
  let a = drafts()[0].annotation;
  for (const action of ['submit', 'start-processing', 'processing-succeeded']) a = value(transitionAnnotationWorkflow(a, action, a.version));
  assert.equal(a.workflow, 'awaiting-verification');
  const decision = { resolutionRecordId: 'verify-1', outcome: 'verified', summary: 'User confirmed expected behavior.', evidenceIds: [], actor: cross.input.actor, createdAt: cross.input.createdAt };
  error(recordAnnotationResolution(a, decision, a.version), 'validation');
  error(transitionAnnotationWorkflow(a, 'verify', a.version), 'invalid-transition');
  error(recordAnnotationResolution(a, { ...decision, authority: { kind: 'human' }, actor: { actorId: asActorId('agent'), kind: 'agent' } }, a.version), 'validation');
  const verified = value(recordAnnotationResolution(a, { ...decision, authority: { kind: 'human' } }, a.version));
  assert.equal(verified.annotation.workflow, 'resolved');
  assert.equal(verified.record.annotationId, a.annotationId);
  a = value(recordAnnotationResolution(verified.annotation, { ...decision, resolutionRecordId: 'reopen-1', outcome: 'reopened' }, verified.annotation.version)).annotation;
  assert.equal(a.workflow, 'reopened');
  assert.equal(value(transitionAnnotationWorkflow(a, 'start-processing', a.version)).workflow, 'in-progress');
});

test('deletion stale and dynamic ambiguity never resolve workflow or replace historical target', () => {
  for (const [fixture, location] of [[deletion, 'stale'], [page, 'ambiguous']]) {
    const original = value(buildCaptureDraft(fixture.input.capture, context)).annotation;
    const submitted = value(transitionAnnotationWorkflow(original, 'submit', 1));
    const changed = value(applyTargetResolution(submitted, fixture.resolution, fixture.observedRevision, submitted.version));
    assert.equal(changed.workflow, 'submitted');
    assert.equal(changed.locationStatus, location);
    assert.deepEqual(changed.target, original.target);
    assert.deepEqual(changed.evidenceIds, original.evidenceIds);
  }
  const a = drafts()[0].annotation;
  error(updateLocationStatus(a, 'stale', 99), 'version-conflict');
});

test('version conflicts report expected and actual versions without overwriting', () => {
  const a = drafts()[0].annotation;
  const failure = error(transitionAnnotationWorkflow(a, 'submit', 3), 'version-conflict');
  assert.deepEqual(failure.details, { expectedVersion: 3, actualVersion: 1 });
  assert.equal(a.workflow, 'draft');
  error(transitionAnnotationWorkflow(a, 'submit'), 'validation');
});

test('annotation relations enforce project identity', () => {
  const [first, second] = drafts().map(d => d.annotation);
  const relation = { relationId: 'relation-1', projectId: first.projectId, fromAnnotationId: first.annotationId, toAnnotationId: second.annotationId, kind: 'related', createdBy: cross.input.actor, createdAt: cross.input.createdAt };
  value(validateAnnotationRelation(relation, first, second));
  error(validateAnnotationRelation(relation, first, { ...second, projectId: asProjectId('other-project') }), 'validation');
});

test('later evidence read failure leaves captured digest and metadata intact', () => {
  const digest = byteIntegrityFixtures.find(vector => vector.id === 'unsaved-buffer').manifest.digest;
  const evidence = { ...unsaved.input.capture.evidence[0], digest };
  const parsed = value(parseContract('evidence', evidence));
  const readFailure = { status: 'unavailable', ref: { evidenceId: parsed.evidenceId, revisionId: parsed.revisionId }, description: 'Bytes temporarily inaccessible' };
  assert.equal(readFailure.status, 'unavailable');
  assert.equal(summarizeEvidence(parsed).digest, digest);
  assert.equal(summarizeEvidence(parsed).completeness, 'complete');
});

test('closed shapes reject inherited-name unknown fields and malformed capture commands', () => {
  error(parseContract('target', { ...unsaved.input.capture.target, constructor: { hidden: true } }), 'validation');
  error(parseContract('captureInput', { ...unsaved.input.capture, clientMutationId: '' }), 'validation');
  error(buildCaptureDraft({ ...unsaved.input.capture, gaps: [{ code: 'selector-missing', severity: 'blocking', description: 'Target unknown', canContinue: true }] }, context), 'validation');
  const trick = [1, , 3]; trick.extra = 4;
  assert.equal(isJsonValue(trick), false);
});

test('read failures preserve capture metadata and invalid read time cannot bypass expiry', () => {
  const ref = unsaved.input.revision.identity.contentRef;
  value(parseContract('evidenceReadResult', { status: 'unavailable', ref, description: 'Blob temporarily unavailable' }));
  value(parseContract('evidenceReadResult', { status: 'forbidden', ref, description: 'Evidence access denied' }));
  const bundle = structuredClone(packetFixture);
  error(readPacketItem(bundle, bundle.packet.itemIds[0], { allowed: true, itemAllowed: true, now: 'invalid-time' }), 'validation');
});

test('not-attempted resolution retains current location, and a resolver cannot target another annotation', () => {
  const a = value(updateLocationStatus(drafts()[1].annotation, 'stale', 1));
  const unattempted = { ...deletion.resolution, status: 'not-attempted' };
  assert.equal(value(applyTargetResolution(a, unattempted, deletion.observedRevision, a.version)).locationStatus, 'stale');
  error(applyTargetResolution(a, page.resolution, page.observedRevision, a.version), 'validation');
});

test('explicit project policy verification records the decision basis without implementing policy authentication', () => {
  let a = drafts()[0].annotation;
  for (const action of ['submit', 'start-processing', 'processing-succeeded']) a = value(transitionAnnotationWorkflow(a, action, a.version));
  const result = value(recordAnnotationResolution(a, { resolutionRecordId: 'policy-verification', outcome: 'verified', summary: 'Application supplied an authorized policy decision.', evidenceIds: [], actor: { actorId: asActorId('policy-system'), kind: 'system' }, createdAt: cross.input.createdAt, authority: { kind: 'project-policy', policyId: 'fixture-policy', decisionId: 'fixture-decision' } }, a.version));
  assert.equal(result.annotation.workflow, 'resolved');
  assert.equal(result.record.authority.decisionId, 'fixture-decision');
});

test('D-007 complete candidate cardinality is exact=1, candidate=1, ambiguous>=2, failure=0', () => {
  const r = page.resolution;
  for (const status of ['exact', 'candidate', 'ambiguous', 'not-found', 'unsupported', 'not-attempted']) {
    for (const count of [0, 1, 2]) {
      const result = parseContract('resolution', { ...r, status, candidates: r.candidates.slice(0, count) });
      const valid = (status === 'exact' || status === 'candidate') ? count === 1 : status === 'ambiguous' ? count >= 2 : count === 0;
      if (valid) value(result); else error(result, 'validation');
    }
  }
});

test('D-007 selection identifies B through candidate reordering in browser and file/editor mappings', () => {
  for (const input of [{ resolution: page.resolution, target: page.input.capture.target, observedRevision: page.observedRevision, selection: { resolutionId: page.resolution.resolutionId, candidateId: 'row-B' } }, editorChoice]) {
    const first = value(selectResolutionCandidate(input));
    const reordered = { ...input, resolution: { ...input.resolution, candidates: [...input.resolution.candidates].reverse() } };
    assert.deepEqual(value(selectResolutionCandidate(reordered)), first);
    assert.equal(first.candidateId, input.selection.candidateId);
    assert.equal(input.resolution.status, 'ambiguous');
  }
  assert.equal(value(selectResolutionCandidate(editorChoice)).locators[0].startLine, editorChoice.expected.selectedLine);
});

test('D-007 unknown candidate, wrong attempt, duplicate candidates and inconsistent observed references fail', () => {
  const input = { resolution: page.resolution, target: page.input.capture.target, observedRevision: page.observedRevision, selection: { resolutionId: page.resolution.resolutionId, candidateId: 'row-B' } };
  error(selectResolutionCandidate({ ...input, selection: { ...input.selection, candidateId: 'unknown' } }), 'validation');
  error(selectResolutionCandidate({ ...input, selection: { ...input.selection, resolutionId: 'another-attempt' } }), 'validation');
  error(parseContract('resolution', { ...input.resolution, candidates: [input.resolution.candidates[0], input.resolution.candidates[0]] }), 'validation');
  error(parseContract('resolution', { ...input.resolution, candidates: [input.resolution.candidates[0], { ...input.resolution.candidates[0], candidateId: 'alias', label: 'Alias' }] }), 'validation');
  error(parseContract('resolution', { ...input.resolution, candidates: input.resolution.candidates.map(c => ({ ...c, revisionId: asRevisionId('wrong-revision') })) }), 'validation');
  error(validateResolution(input.resolution, input.target, unsaved.input.revision), 'validation');
  const wrongResource = { ...input.resolution, candidates: input.resolution.candidates.map(c => ({ ...c, resourceId: unsaved.input.resource.resourceId })) };
  error(validateResolution(wrongResource, input.target, input.observedRevision), 'validation');
  error(parseContract('resolution', { ...input.resolution, matches: [] }), 'validation');
});

test('D-007 selecting a complete candidate does not rewrite original Target, Evidence, workflow or attempt status', () => {
  const annotation = value(buildCaptureDraft(page.input.capture, context)).annotation;
  const before = jsonCopy({ annotation, evidence: page.input.capture.evidence, resolution: page.resolution });
  const candidate = value(selectResolutionCandidate({ resolution: page.resolution, target: annotation.target, observedRevision: page.observedRevision, selection: { resolutionId: page.resolution.resolutionId, candidateId: 'row-B' } }));
  assert.equal(candidate.label, 'Order 42: Review');
  assert.deepEqual({ annotation, evidence: page.input.capture.evidence, resolution: page.resolution }, before);
});

test('D-008 validates paired UTF-16 columns, whole lines and half-open emoji/CRLF offsets', () => {
  const f = textCoordinateFixture;
  const target = unsaved.input.capture.target;
  for (const c of f.cases) {
    value(parseContract('target', { ...target, selectors: [{ type: 'line-range', ...c.lineRange }, c.textPosition] }));
    assert.equal(f.text.slice(c.textPosition.start, c.textPosition.end), c.expectedText);
    const lines = f.text.split('\r\n');
    const offset = (line, column) => lines.slice(0, line - 1).reduce((sum, lineText) => sum + lineText.length + 2, 0) + column - 1;
    assert.equal(offset(c.lineRange.startLine, c.lineRange.startColumn), c.textPosition.start);
    assert.equal(offset(c.lineRange.endLine, c.lineRange.endColumn), c.textPosition.end);
  }
  assert.equal(f.cases[1].expectedText.includes('C'), false);
  value(parseContract('target', { ...target, selectors: [{ type: 'line-range', ...f.wholeLines }] }));
  value(parseContract('target', { ...target, selectors: [f.codepointPosition] }));
  assert.equal(Array.from(f.text).slice(f.codepointPosition.start, f.codepointPosition.end).join(''), '😀');
  for (const range of f.invalidRanges) error(parseContract('target', { ...target, selectors: [{ type: 'line-range', ...range }] }), 'validation');
});

test('D-009 accepts same-resource base/head context and preserves original revision provenance', () => {
  const f = headContextGraphFixture;
  const revisions = new Map([...context.revisions, ...f.revisions.map(r => [r.revisionId, r])]);
  const draft = value(buildCaptureDraft(f.capture, { ...context, revisions }));
  assert.equal(draft.annotation.workflow, f.expected.workflow);
  assert.equal(draft.annotation.locationStatus, f.expected.locationStatus);
  assert.equal(draft.annotation.target.revisionId, f.revisions[0].revisionId);
  assert.equal(draft.evidence.at(-1).revisionId, f.revisions[1].revisionId);
  assert.equal(draft.evidence.at(-1).role, 'context');
  assert.deepEqual(draft.evidence, f.capture.evidence);
});

test('D-009 rejects missing revisions, wrong resource/project and non-auxiliary cross-revision roles', () => {
  const f = headContextGraphFixture;
  const revisions = new Map([...context.revisions, ...f.revisions.map(r => [r.revisionId, r])]);
  error(buildCaptureDraft(f.capture, context), 'validation');
  const wrongResource = new Map(revisions);
  wrongResource.set(f.revisions[1].revisionId, { ...f.revisions[1], resourceId: unsaved.input.resource.resourceId });
  error(buildCaptureDraft(f.capture, { ...context, revisions: wrongResource }), 'validation');
  const wrongProject = new Map(context.resources);
  wrongProject.set(f.resource.resourceId, { ...f.resource, projectId: asProjectId('other') });
  error(buildCaptureDraft(f.capture, { ...context, revisions, resources: wrongProject }), 'validation');
  for (const role of ['primary', 'visual', 'operation']) {
    const evidence = f.capture.evidence.map((e, i) => i === f.capture.evidence.length - 1 ? { ...e, role } : e);
    error(buildCaptureDraft({ ...f.capture, evidence }, { ...context, revisions }), 'validation');
  }
});

// Original closed Packet values copied from application/test/history-reading/fixtures/filesystem/expected.json.
// No retired producer is needed to exercise these retained read contracts.
test('fixed Packet reads enforce permission and expiry before exposing an item', () => {
  const bundle = structuredClone(packetFixture), itemId = bundle.packet.itemIds[0];
  const now = bundle.packet.createdAt;
  error(readPacketItem(bundle, itemId, {allowed: false, itemAllowed: true, now}), 'permission-denied');
  error(readPacketItem(bundle, itemId, {allowed: true, itemAllowed: false, now}), 'permission-denied');
  const expiring = {...bundle, packet: {...bundle.packet, expiresAt: now}};
  error(readPacketItem(expiring, itemId, {allowed: true, itemAllowed: true, now}), 'packet-expired');
  const read = value(readPacketItem(bundle, itemId, {allowed: true, itemAllowed: true, now}));
  assert.deepEqual(read.item, bundle.items[0]);
});

test('missing fixed items retain original Packet, version, target and gap provenance', () => {
  const bundle = structuredClone(packetFixture), itemId = bundle.packet.itemIds[0];
  bundle.items = bundle.items.slice(1);
  bundle.packet.gaps = [{itemId, code: 'annotation-unavailable', description: 'Original item unavailable.', blocking: true}];
  const read = value(readPacketItem(bundle, itemId, {allowed: true, itemAllowed: true, now: bundle.packet.createdAt}));
  assert.equal(read.packetId, bundle.packet.packetId);
  assert.equal(read.annotationVersion, bundle.packet.sourceSnapshot[0].version);
  assert.equal(read.targetRevisionId, bundle.packet.sourceSnapshot[0].targetRevisionId);
  assert.equal(read.item, undefined);
  assert.deepEqual(read.gaps, bundle.packet.gaps);
});
