import test from 'node:test';
import assert from 'node:assert/strict';
import { parseContract } from '@dancingai/feedback/history-model';
import { crossSourceReviewFixture, unsavedFileFixture } from '@dancingai/feedback/model/fixtures';

function plan() {
  const { project, source } = structuredClone(unsavedFileFixture.input);
  return {
    project: { ...project, sourceIds: [source.sourceId], resourceIds: [] },
    source,
    review: { ...structuredClone(crossSourceReviewFixture.input.review), projectId: project.projectId, status: 'draft', version: 1, annotationIds: [], createdAt: project.createdAt, createdBy: project.createdBy },
  };
}
const keyFor = initialization => ({ projectId: initialization.project.projectId, actorId: initialization.project.createdBy.actorId, operation: 'initializeProject', clientMutationId: 'initialize-once' });
const valid = result => { assert.equal(result.ok, true, JSON.stringify(result)); return result.value; };
const invalid = result => { assert.equal(result.ok, false); assert.equal(result.error.code, 'validation'); };

test('initialization parses one immutable explicit plan without creating entities or granting access', () => {
  const initialization = plan();
  initialization.project.members = []; // Membership is explicit policy input, not a fabricated access grant.
  initialization.source.sourceVersion = 'producer-7';
  initialization.source.profile.version = 'profile-2'; // These versions describe different facts.
  const parsed = valid(parseContract('projectInitialization', initialization));
  const input = valid(parseContract('initializeProjectInput', { key: keyFor(initialization), initialization }));
  assert.deepEqual(input.initialization, parsed);
  assert.deepEqual(parsed.project.members, []);
  assert.equal(parsed.review.version, 1);
  assert.deepEqual(parsed.review.annotationIds, []);
  initialization.project.name = 'Changed outside Core';
  assert.notEqual(parsed.project.name, initialization.project.name);
  assert.equal(Object.isFrozen(parsed.source.profile), true);
});

test('initialization rejects foreign project/creator scopes and incomplete source membership', () => {
  const changes = [
    p => { p.source.projectId = 'foreign'; },
    p => { p.review.projectId = 'foreign'; },
    p => { p.review.createdBy = { ...p.review.createdBy, actorId: 'foreign' }; },
    p => { p.review.createdBy = { ...p.review.createdBy, kind: 'agent' }; },
    p => { p.project.sourceIds = []; },
    p => { p.project.sourceIds = ['other-source']; },
    p => { p.project.sourceIds.push('additional-source'); },
    p => { p.project.resourceIds = ['existing-resource']; },
  ];
  for (const change of changes) {
    const initialization = plan(); change(initialization);
    invalid(parseContract('projectInitialization', initialization));
  }
  const initialization = plan();
  for (const patch of [{ projectId: 'foreign' }, { actorId: 'foreign' }, { operation: 'submitCapture' }, { clientMutationId: '' }, { unknownField: true }]) {
    invalid(parseContract('initializeProjectInput', { key: { ...keyFor(initialization), ...patch }, initialization }));
  }
});

test('initialization rejects noninitial source/Review values and invented versions', () => {
  const changes = [
    p => { p.source.status = 'offline'; },
    p => { p.source.status = 'revoked'; },
    p => { p.source.profile.sourceType = 'different-source'; },
    p => { p.source.version = 1; },
    p => { p.project.version = 1; },
    p => { p.review.status = 'archived'; },
    p => { p.review.version = 2; },
    p => { p.review.annotationIds = ['already-populated']; },
    p => { p.review.submittedSnapshot = []; },
    p => { p.review.submittedAt = p.project.createdAt; },
    p => { p.review.submittedBy = p.project.createdBy; },
  ];
  for (const change of changes) {
    const initialization = plan(); change(initialization);
    invalid(parseContract('projectInitialization', initialization));
  }
});

test('initialization keeps one fixed timestamp and closed JSON-safe configuration', () => {
  for (const object of ['source', 'review']) {
    const initialization = plan();
    initialization[object].createdAt = '2026-09-22T02:00:00.000Z';
    invalid(parseContract('projectInitialization', initialization));
  }
  const initialization = plan();
  invalid(parseContract('projectInitialization', { ...initialization, source: undefined }));
  invalid(parseContract('projectInitialization', { ...initialization, transportState: 'local' }));
  invalid(parseContract('initializeProjectInput', { key: keyFor(initialization), initialization, retry: 1 }));
  invalid(parseContract('projectInitialization', { ...initialization, project: { ...initialization.project, description: undefined } }));
});
