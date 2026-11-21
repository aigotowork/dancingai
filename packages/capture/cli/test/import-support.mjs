import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { buildCaptureDraft } from '@dancingai/feedback/history-model';
import { unsavedFileFixture as fixture, fixtureContext } from '@dancingai/feedback/model/fixtures';
import { createCliSource } from '@icomment/sources/cli';

// Controlled Client responses only. This fixture does not implement Product signatures,
// normalize Source graphs, or claim provider persistence.
export const hash = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
export const ok = value => ({ ok: true, value });
export const failed = () => ({ ok: false, error: { kind: 'client', code: 'transport-unavailable', message: 'Controlled failure' } });
const originalDraft = buildCaptureDraft(fixture.input.capture, fixtureContext([fixture]));
assert.equal(originalDraft.ok, true);

export function contextFor(root, saved = []) {
  const receipts = new Map(saved.map(receipt => [receipt.key.clientMutationId, receipt]));
  const stages = new Map(), calls = { submit: [], stage: [], lookup: [], preview: [] };
  const client = {
    projectId: fixture.input.project.projectId,
    actor: fixture.input.project.createdBy,
    getProject: async () => ok(fixture.input.project),
    previewCapture: async graph => { calls.preview.push(structuredClone(graph)); return ok({ resource: { status: 'unmatched' }, gaps: [] }); },
    lookupExternalRecord: async key => ok({ status: 'not-found', key }),
    getAttachmentStage: async key => ok(stages.has(JSON.stringify(key)) ? { status: 'staged', receipt: stages.get(JSON.stringify(key)) } : { status: 'unavailable', stageKey: key, reason: 'Not staged in this test double' }),
    stageAttachment: async input => {
      calls.stage.push(structuredClone(input));
      const receipt = { stageKey: input.stageKey, projectId: input.stageKey.mutation.projectId, captureId: input.stageKey.captureId, evidenceKey: input.stageKey.evidenceKey, stageId: `stage-${calls.stage.length}`, expiresAt: '2099-01-01T00:00:00.000Z', manifest: { digest: hash(input.bytes), mediaType: input.mediaType, byteLength: input.bytes.length, representation: input.representation.representation } };
      stages.set(JSON.stringify(input.stageKey), receipt);
      return ok({ status: 'staged', receipt });
    },
    submitCapture: async request => {
      calls.submit.push(structuredClone(request));
      const draft = structuredClone(originalDraft.value);
      draft.clientMutationId = request.clientMutationId;
      const receipt = { key: { projectId: client.projectId, actorId: client.actor.actorId, operation: 'submitCapture', clientMutationId: request.clientMutationId }, requestSignature: `test-proof:${request.clientMutationId}`, expiresAt: '2099-01-01T00:00:00.000Z', replayed: false, value: { disposition: 'created', capture: { resource: fixture.input.resource, revisions: [fixture.input.revision], draft, revisionBindings: [{ revisionKey: 'fixture-revision', revisionId: fixture.input.revision.revisionId }], evidenceBindings: [{ evidenceKey: 'fixture-evidence', ref: { evidenceId: draft.evidence[0].evidenceId, revisionId: draft.evidence[0].revisionId } }] }, gaps: [] } };
      receipts.set(request.clientMutationId, receipt);
      return { status: 'committed', receipt };
    },
    lookupReceipt: async key => { calls.lookup.push(structuredClone(key)); return ok(receipts.has(key.clientMutationId) ? { status: 'found', receipt: receipts.get(key.clientMutationId) } : { status: 'not-found', key }); },
  };
  const context = {
    source: createCliSource({ externalIdentity: 'native:cli-c02-test', rootDirectory: root }),
    input: { rootDirectory: root }, sourceBinding: { sourceId: fixture.input.source.sourceId }, client,
    verifyCaptureReceipt: (request, receipt) => receipt.requestSignature === `test-proof:${request.clientMutationId}` ? ok(undefined) : { ok: false, error: { code: 'validation', message: 'Test verifier rejected receipt', retryable: false } },
  };
  return { context, client, calls, receipts, stages };
}
