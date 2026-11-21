import assert from 'node:assert/strict';
import * as C from '@dancingai/feedback/history-model';
import { unsavedFileFixture, crossSourceReviewFixture, fixtureContext } from '@dancingai/feedback/model/fixtures';

export const value = result => { assert.equal(result.ok, true, JSON.stringify(result)); return result.value; };
export const original = unsavedFileFixture.input;
export const actor = original.capture.createdBy;
export const now = original.capture.createdAt;
export const expiresAt = '2026-10-22T01:00:00.000Z';
export const initialization = {
  project: { ...original.project, sourceIds: [original.source.sourceId], resourceIds: [] },
  source: { ...original.source, sourceVersion: 'producer/7', profile: { ...original.source.profile, version: 'profile/2' } },
  review: { ...crossSourceReviewFixture.input.review, annotationIds: [] },
};
export const key = operation => ({ projectId: original.project.projectId, actorId: actor.actorId, operation, clientMutationId: `client-${operation}` });
export const receipt = (operation, resultValue) => ({ key: key(operation), requestSignature: C.canonicalJson({ operation }), value: resultValue, expiresAt, replayed: false });
export const committed = (operation, resultValue) => ({ status: 'committed', receipt: receipt(operation, resultValue) });

export function graphFrom(fixture = original) {
  const revisionKey = 'revision-1';
  const evidenceKey = id => `local-${id}`;
  const { revisionId, resourceId, sourceId, parentRevisionIds, identity, ...revisionFacts } = fixture.revision;
  const localIdentity = identity.kind === 'file'
    ? { kind: identity.kind, workspaceId: identity.workspaceId, relativePath: identity.relativePath, dirtyState: identity.dirtyState, contentEvidenceKey: evidenceKey(identity.contentRef.evidenceId) }
    : identity.kind === 'snapshot' ? { kind: identity.kind, mediaType: identity.mediaType, snapshotEvidenceKey: evidenceKey(identity.snapshotRef.evidenceId) } : identity;
  const { targetId, resourceId: targetResource, revisionId: targetRevision, ...target } = fixture.capture.target;
  return {
    captureId: 'capture-1', source: fixture.capture.source,
    resourceHint: { sourceId: fixture.source.sourceId, kind: fixture.resource.kind, label: fixture.resource.label, addresses: [] },
    revisions: [{ ...revisionFacts, revisionKey, identity: localIdentity }],
    target: { ...target, revisionKey },
    evidence: fixture.capture.evidence.map(({ evidenceId, revisionId, completeness, content, gap, ...rest }) => completeness === 'missing'
      ? { ...rest, evidenceKey: evidenceKey(evidenceId), revisionKey, state: 'missing', gap }
      : { ...rest, evidenceKey: evidenceKey(evidenceId), revisionKey, state: 'inline', completeness, content }),
    gaps: fixture.capture.gaps ?? [],
  };
}
export const graph = graphFrom();
export const captureRequest = {
  clientMutationId: key('submitCapture').clientMutationId, graph, resourceChoice: { kind: 'create-new' },
  body: { text: 'Review the frozen file\r\n😀' }, stages: [], acceptedMissingEvidenceKeys: [], acceptedGaps: [],
};
export const draft = value(C.buildCaptureDraft(original.capture, fixtureContext([unsavedFileFixture])));
export const captureValue = {
  disposition: 'created', gaps: draft.gaps,
  capture: { resource: original.resource, revisions: [original.revision], draft,
    revisionBindings: [{ revisionKey: 'revision-1', revisionId: original.revision.revisionId }],
    evidenceBindings: original.capture.evidence.map(evidence => ({ evidenceKey: `local-${evidence.evidenceId}`, ref: { evidenceId: evidence.evidenceId, revisionId: evidence.revisionId } })),
  },
};

export const annotations = crossSourceReviewFixture.input.captures.map(f => value(C.buildCaptureDraft(f.input.capture, fixtureContext())).annotation);
export const submitted = value(C.submitReview({ review: crossSourceReviewFixture.input.review, annotations, expectedVersion: 1, submittedBy: actor, submittedAt: now, clientMutationId: 'submit-boundary-fixture' }));
export const packet = value(C.createPacket({ packetId: crossSourceReviewFixture.input.packetId, ...submitted, threads: crossSourceReviewFixture.input.threads, evidence: new Map(crossSourceReviewFixture.input.captures.flatMap(f => f.input.capture.evidence.map(e => [e.evidenceId, C.summarizeEvidence(e)]))), createdAt: now, schemaVersion: 'boundary/1', readPolicy: 'on-demand-evidence', clientMutationId: 'packet-boundary-fixture' })).packet;
