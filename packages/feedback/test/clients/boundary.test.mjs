import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as C from '@dancingai/feedback/history-model';
import { parseCaptureGraph, parseClientCommandRequest, parseClientCommandResult, parseClientQueryResult, parseClientReceiptLookup } from '@dancingai/feedback/clients';
import { actor, now, expiresAt, original, initialization, key, receipt, committed, graph, captureRequest, captureValue, draft, submitted, packet, value } from './boundary-fixtures.mjs';

const invalid = result => { assert.equal(result.ok, false, JSON.stringify(result)); assert.equal(result.error.code, 'validation'); };
const copy = value => structuredClone(value);
const ref = { ...original.resource }; delete ref.createdAt;
const review = initialization.review;
const thread = { threadId: draft.annotation.threadId, projectId: original.project.projectId, annotationId: draft.annotation.annotationId, messages: [], version: 1 };
const resolution = { resolutionId: 'resolution-client', targetId: original.capture.target.targetId, requestedRevisionId: original.revision.revisionId, status: 'not-attempted', candidates: [], resolvedAt: now, resolverSourceId: original.source.sourceId };
const aliasKey = { projectId: original.project.projectId, sourceId: original.source.sourceId, policyNamespace: 'file', policyVersion: '1', identityKey: 'workspace/file' };
const cases = {
  initializeProject: [{ initialization }, initialization],
  submitCapture: [captureRequest, captureValue],
  editBody: [{ annotationId: draft.annotation.annotationId, expectedVersion: 1, body: { text: 'updated' } }, draft.annotation],
  setReviewMembers: [{ reviewId: review.reviewId, expectedVersion: 1, observedMembers: [] }, review],
  submitReview: [{ reviewId: review.reviewId, expectedVersion: 1, observedMembers: submitted.review.submittedSnapshot }, submitted],
  createPacket: [{ reviewId: review.reviewId, readPolicy: 'hybrid' }, packet],
  appendMessage: [{ threadId: thread.threadId, expectedVersion: 1, text: 'manual comment', kind: 'comment' }, thread],
  transitionAnnotation: [{ annotationId: draft.annotation.annotationId, expectedVersion: 1, action: 'start-processing' }, draft.annotation],
  recordResolution: [{ annotationId: draft.annotation.annotationId, expectedVersion: 1, outcome: 'verified', summary: 'Human checked', evidenceIds: [] }, { annotation: draft.annotation, record: { resolutionRecordId: 'resolution-record', annotationId: draft.annotation.annotationId, outcome: 'verified', summary: 'Human checked', evidenceIds: [], actor, createdAt: now, authority: { kind: 'human' } } }],
  applyTargetResolution: [{ annotationId: draft.annotation.annotationId, expectedVersion: 1, resolution, observedRevision: original.revision }, draft.annotation],
  appendResourceAlias: [{ resourceId: original.resource.resourceId, claim: { key: aliasKey, expected: { kind: 'absent' } }, alias: 'renamed.ts', continuity: { reason: 'observed' } }, { resource: ref, bindingVersion: 1 }],
};

for (const [operation, [input, output]] of Object.entries(cases)) {
  test(`${operation}: public request, committed value and original receipt decode`, () => {
    const request = { ...input, clientMutationId: key(operation).clientMutationId };
    assert.deepEqual(value(parseClientCommandRequest(operation, request)), request);
    assert.deepEqual(value(parseClientCommandResult(key(operation), committed(operation, output))), committed(operation, output));
    assert.deepEqual(value(parseClientReceiptLookup(key(operation), { status: 'found', receipt: receipt(operation, output) })).receipt.value, output);
  });
}

test('initialization preserves independent versions and exact signature input', () => {
  const request = value(parseClientCommandRequest('initializeProject', { initialization, clientMutationId: key('initializeProject').clientMutationId }));
  assert.equal(request.initialization.source.sourceVersion, 'producer/7');
  assert.equal(request.initialization.source.profile.version, 'profile/2');
  assert.equal(C.canonicalJson(request.initialization), C.canonicalJson(initialization));
  invalid(parseClientCommandRequest('initializeProject', { initialization: { project: initialization.project }, clientMutationId: 'same-plan' }));
  const changed = copy(initialization); changed.source.projectId = 'foreign';
  invalid(parseClientCommandRequest('initializeProject', { initialization: changed, clientMutationId: 'same-plan' }));
  const wrongActor = { ...key('initializeProject'), actorId: 'other-actor' };
  invalid(parseClientCommandResult(wrongActor, { status: 'committed', receipt: { ...receipt('initializeProject', initialization), key: wrongActor } }));
});

test('all command result and receipt keys match operation, actor, project and mutation', () => {
  for (const field of ['operation', 'actorId', 'projectId', 'clientMutationId']) {
    const response = committed('editBody', draft.annotation);
    response.receipt.key[field] = field === 'operation' ? 'appendMessage' : 'foreign';
    invalid(parseClientCommandResult(key('editBody'), response));
    invalid(parseClientReceiptLookup(key('editBody'), { status: 'found', receipt: response.receipt }));
    invalid(parseClientCommandResult(key('editBody'), { status: 'unknown', key: response.receipt.key, cause: 'transport' }));
  }
  const foreign = copy(draft.annotation); foreign.projectId = 'other-project';
  invalid(parseClientCommandResult(key('editBody'), committed('editBody', foreign)));
  invalid(parseClientCommandResult(key('initializeProject'), committed('initializeProject', captureValue)));
});

test('not-found, expired and unavailable receipt results remain inconclusive', () => {
  const commandKey = key('submitCapture');
  for (const lookup of [{ status: 'not-found', key: commandKey }, { status: 'not-found', key: commandKey, replaySafeUntil: expiresAt }, { status: 'expired', key: commandKey }, { status: 'unavailable', key: commandKey, reason: 'offline' }]) {
    assert.deepEqual(value(parseClientReceiptLookup(commandKey, lookup)), lookup);
  }
  invalid(parseClientReceiptLookup(commandKey, { status: 'expired', key: commandKey, replaySafeUntil: expiresAt }));
});

test('domain/application/provider/client failures preserve exact codes and details', () => {
  const errors = [
    { kind: 'domain', error: { code: 'version-conflict', message: 'stale', retryable: false, details: { expected: 'absent', actual: 'exists' } } },
    ...['stage-expired', 'stage-not-ready', 'query-snapshot-expired', 'query-cursor-invalid', 'external-record-conflict', 'alias-conflict', 'resource-conflict', 'identity-insufficient', 'signature-profile-unsupported', 'signature-profile-conflict'].map(code => ({ kind: 'application', code, message: 'application detail', retryable: false, details: { original: true } })),
    ...['unavailable', 'schema-unsupported', 'migration-incomplete', 'integrity'].map(code => ({ kind: 'provider', code, message: 'provider detail', retryable: true })),
    ...['transport-unavailable', 'invalid-response', 'cancelled', 'unsupported-contract'].map(code => ({ kind: 'client', code, message: 'delivery detail' })),
  ];
  for (const error of errors) {
    assert.deepEqual(value(parseClientCommandResult(key('editBody'), { status: 'rejected', error })), { status: 'rejected', error });
    assert.deepEqual(value(parseClientQueryResult({ ok: false, error }, () => assert.fail('do not parse error as value'))), { ok: false, error });
  }
  invalid(parseClientQueryResult({ ok: false, error: { kind: 'application', code: 'cursor-expired', message: 'obsolete', retryable: false } }, () => assert.fail()));
  invalid(parseClientCommandResult(key('editBody'), { status: 'rejected', error: { kind: 'provider', code: 'unavailable', message: 'lost retryable' } }));
});

test('closed JSON rejects unknown fields, undefined, nonfinite values and accessors without invoking them', () => {
  const operation = 'editBody';
  const good = { ...cases[operation][0], clientMutationId: 'frozen' };
  for (const bad of [{ ...good, extra: true }, { ...good, expectedVersion: undefined }, { ...good, expectedVersion: Infinity }, { ...good, expectedVersion: 1.5 }, { ...good, expectedVersion: 0 }, { ...good, body: { text: 'x', template: null } }]) invalid(parseClientCommandRequest(operation, bad));
  const circular = { ...good }; circular.body = circular; invalid(parseClientCommandRequest(operation, circular));
  let getterCalls = 0;
  const getter = { ...good }; Object.defineProperty(getter, 'body', { enumerable: true, get() { getterCalls++; return { text: 'x' }; } });
  invalid(parseClientCommandRequest(operation, getter));
  const error = {}; Object.defineProperty(error, 'kind', { enumerable: true, get() { getterCalls++; return 'client'; } });
  invalid(parseClientQueryResult({ ok: false, error }, () => assert.fail()));
  const hiddenError = {}; Object.defineProperty(hiddenError, 'kind', { get() { getterCalls++; return 'client'; } });
  invalid(parseClientQueryResult({ ok: false, error: hiddenError }, () => assert.fail()));
  const hiddenPlan = copy(initialization); Object.defineProperty(hiddenPlan.source, 'hidden', { get() { getterCalls++; return 'secret'; } });
  invalid(parseClientCommandRequest('initializeProject', { initialization: hiddenPlan, clientMutationId: 'frozen' }));
  assert.equal(getterCalls, 0);
  invalid(parseClientCommandRequest('toString', good));
});

test('request variants retain version/member/AI provenance requirements', () => {
  const missingVersion = { ...cases.editBody[0], clientMutationId: 'm' }; delete missingVersion.expectedVersion;
  invalid(parseClientCommandRequest('editBody', missingVersion));
  const members = { ...cases.setReviewMembers[0], clientMutationId: 'm', observedMembers: [{ annotationId: 'a', version: 1 }] };
  invalid(parseClientCommandRequest('setReviewMembers', members));
  invalid(parseClientCommandRequest('appendMessage', { ...cases.appendMessage[0], clientMutationId: 'm', kind: 'ai-response' }));
  value(parseClientCommandRequest('appendMessage', { ...cases.appendMessage[0], clientMutationId: 'm', kind: 'ai-response', basis: { packetId: packet.packetId, itemId: packet.itemIds[0], annotationVersion: 2 } }));
  invalid(parseClientCommandRequest('transitionAnnotation', { ...cases.transitionAnnotation[0], clientMutationId: 'm', action: 'verified' }));
  value(parseClientCommandRequest('submitCapture', { ...captureRequest, resourceChoice: { kind: 'existing', resourceId: ref.resourceId, binding: { key: aliasKey, version: 1 } } }));
});

test('local capture graph preserves frozen text and rejects dangling/duplicate keys', () => {
  const changed = copy(graph); changed.evidence[0].content.text = '\uFEFFline\r\n😀';
  assert.equal(value(parseCaptureGraph(changed)).evidence[0].content.text, '\uFEFFline\r\n😀');
  for (const mutate of [v => { v.target.revisionKey = 'missing'; }, v => v.revisions.push(copy(v.revisions[0])), v => { v.evidence[0].revisionKey = 'foreign'; }, v => { v.revisions[0].identity.contentEvidenceKey = 'missing'; }, v => { v.target.selectors = [{ type: 'line-range', startLine: 1, endLine: 1, startColumn: 2 }]; }, v => { v.target.selectors = [{ type: 'text-position', start: 2, end: 1, unit: 'utf16' }]; }]) {
    const bad = copy(graph); mutate(bad); invalid(parseCaptureGraph(bad));
  }
});

test('external-import maps require every local key and preserve explicit missing time', () => {
  const request = copy(captureRequest);
  request.external = { key: { projectId: original.project.projectId, provider: 'cli', collection: 'records', externalRecordId: 'original-record' }, signatureProfile: 'external-import/1', mappingVersion: 'native/1', provenance: { provider: 'cli' }, resourceIdentity: { path: 'src/total.ts' }, upstreamCaptureTimes: { revisions: { 'revision-1': null }, evidence: { [graph.evidence[0].evidenceKey]: null } } };
  assert.equal(value(parseClientCommandRequest('submitCapture', request)).external.upstreamCaptureTimes.revisions['revision-1'], null);
  const incomplete = copy(request); delete incomplete.external.upstreamCaptureTimes.evidence[graph.evidence[0].evidenceKey]; invalid(parseClientCommandRequest('submitCapture', incomplete));
  const extra = copy(request); extra.external.upstreamCaptureTimes.revisions.unknown = now; invalid(parseClientCommandRequest('submitCapture', extra));
  const badTime = copy(request); badTime.external.upstreamCaptureTimes.revisions['revision-1'] = 'local time'; invalid(parseClientCommandRequest('submitCapture', badTime));
});

test('acquired bytes preserve matching supplied stages and never become captured-missing', () => {
  const request = copy(captureRequest);
  const bytes = new TextEncoder().encode('frozen\r\n😀');
  const digest = createHash('sha256').update(bytes).digest('hex');
  const representation = { kind: 'text', encoding: 'utf-8', newline: 'crlf', bom: false };
  const evidence = request.graph.evidence[0];
  delete evidence.content; evidence.state = 'acquired';
  evidence.bytes = { byteLength: bytes.length, representation, digest: { algorithm: 'sha256', value: digest }, normalization: { kind: 'none' }, redactions: [] };
  const stageKey = { mutation: key('submitCapture'), captureId: graph.captureId, evidenceKey: evidence.evidenceKey };
  const manifest = { digest: `sha256:${digest}`, byteLength: bytes.length, mediaType: evidence.mediaType, representation };
  request.stages = [{ stageKey, stageId: 'stage-1', manifest, expiresAt, projectId: original.project.projectId, captureId: graph.captureId, evidenceKey: evidence.evidenceKey }];
  assert.equal(value(parseClientCommandRequest('submitCapture', request)).graph.evidence[0].state, 'acquired');
  const awaitingStage = copy(request); awaitingStage.stages = [];
  assert.equal(value(parseClientCommandRequest('submitCapture', awaitingStage)).graph.evidence[0].state, 'acquired', 'Product owns stage-not-ready; decoding does not recast it as capture-time missing');
  for (const mutate of [v => { v.stages[0].manifest.byteLength++; }, v => { v.stages[0].stageKey.mutation.clientMutationId = 'new-attempt'; }, v => { v.stages.push(copy(v.stages[0])); }, v => { v.graph.evidence[0].bytes.digest.value = digest.toUpperCase(); }]) {
    const bad = copy(request); mutate(bad); invalid(parseClientCommandRequest('submitCapture', bad));
  }
  const missing = copy(captureRequest); const item = missing.graph.evidence[0]; delete item.content; delete item.completeness; item.state = 'missing'; item.gap = { code: 'missing-evidence', severity: 'warning', description: 'Not captured at source', canContinue: true };
  missing.acceptedMissingEvidenceKeys = [item.evidenceKey]; value(parseClientCommandRequest('submitCapture', missing));
  const fabricated = copy(captureRequest); fabricated.graph.evidence[0].content = { kind: 'blob', blobRef: 'caller-invented', byteLength: 3 }; invalid(parseClientCommandRequest('submitCapture', fabricated));
});

test('query value decoder handles binary values explicitly and propagates a canonical failure', () => {
  const bytes = Uint8Array.of(1, 2);
  const result = value(parseClientQueryResult({ ok: true, value: bytes }, input => ({ ok: true, value: input })));
  assert.ok(result.value instanceof Uint8Array);
  invalid(parseClientQueryResult({ ok: true, value: 9 }, () => ({ ok: false, error: { code: 'validation', message: 'bad value', retryable: false } })));
  invalid(parseClientQueryResult({ ok: true, value: 9, error: 'both' }, input => ({ ok: true, value: input })));
});
