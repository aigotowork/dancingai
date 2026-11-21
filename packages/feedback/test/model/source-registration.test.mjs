import test from 'node:test';
import assert from 'node:assert/strict';
import { parseContract, validateSourceRegistrations } from '@dancingai/feedback/history-model';
import { unsavedFileFixture, crossSourceReviewFixture } from '@dancingai/feedback/model/fixtures';

const valid = result => { assert.equal(result.ok, true, JSON.stringify(result)); return result.value; };
const rejected = (result, code, kind) => {
  assert.equal(result.ok, false);
  assert.equal(result.error.code, code);
  if (kind) assert.equal(result.error.kind, kind);
};
function values() {
  const { project, source } = structuredClone(unsavedFileFixture.input);
  const cli = { ...source, sourceType: 'cli', externalIdentity: 'workspace:cli', profile: { ...source.profile, sourceType: 'cli' } };
  const vscode = {
    ...source, sourceId: 'source-vscode-stage1', sourceType: 'vscode', externalIdentity: 'workspace:vscode',
    sourceVersion: 'runtime-7', profile: { ...source.profile, sourceType: 'vscode', version: 'profile-2' },
  };
  return { project: { ...project, sourceIds: [cli.sourceId] }, cli, vscode };
}

test('registration reuses the source shape, preserves exact values and independent versions, and freezes a copy', () => {
  const { vscode } = values();
  vscode.externalIdentity = ' Workspace:A/ ';
  const parsed = valid(parseContract('sourceRegistration', vscode));
  assert.equal(parsed.sourceVersion, 'runtime-7');
  assert.equal(parsed.profile.version, 'profile-2');
  assert.equal(parsed.externalIdentity, ' Workspace:A/ ');
  assert.equal(Object.isFrozen(parsed.profile), true);
  vscode.label = 'Changed after freezing';
  assert.notEqual(parsed.label, vscode.label);
});

test('registration rejects inactive, malformed and host-specific inputs without changing source reads', () => {
  const { vscode } = values();
  for (const status of ['offline', 'revoked']) {
    valid(parseContract('sourceConnection', { ...vscode, status }));
    rejected(parseContract('sourceRegistration', { ...vscode, status }), 'validation');
  }
  const bad = [
    { ...vscode, profile: { ...vscode.profile, sourceType: 'cli' } },
    { ...vscode, sourceVersion: '' },
    { ...vscode, externalIdentity: ' ' },
    { ...vscode, createdAt: 'invalid' },
    { ...vscode, version: 1 },
    { ...vscode, workspacePath: '/local/workspace' },
    { source: vscode },
    undefined,
  ];
  for (const input of bad) rejected(parseContract('sourceRegistration', input), 'validation');
});

test('existing CLI project yields only new sources and preserves all input Project, Review and resource facts', () => {
  const { project, cli, vscode } = values();
  const review = structuredClone(crossSourceReviewFixture.input.review);
  const before = structuredClone({ project, cli, vscode, review });
  const additions = valid(validateSourceRegistrations(project, [cli], [vscode]));
  assert.deepEqual(additions, [vscode]);
  assert.deepEqual({ project, cli, vscode, review }, before);
  assert.equal(Object.isFrozen(additions), true);
  assert.equal(Object.isFrozen(additions[0].profile), true);
  const nextProject = { ...project, sourceIds: [...project.sourceIds, ...additions.map(source => source.sourceId)] };
  assert.deepEqual(nextProject.sourceIds, [cli.sourceId, vscode.sourceId]);
  assert.deepEqual(nextProject.resourceIds, before.project.resourceIds);
  assert.deepEqual(valid(validateSourceRegistrations(nextProject, [cli, vscode], [vscode])), []);
  rejected(validateSourceRegistrations(project, [cli], [{ ...vscode, projectId: 'foreign-project' }]), 'validation');
});

test('batch duplicates append once, while same-ID and exact-tuple conflicts reject the whole pure decision', () => {
  const { project, cli, vscode } = values();
  assert.deepEqual(valid(validateSourceRegistrations(project, [cli], [vscode, structuredClone(vscode)])), [vscode]);
  for (const other of [{ ...vscode, label: 'different' }, { ...vscode, sourceId: 'second-id' }]) {
    rejected(validateSourceRegistrations(project, [cli], [vscode, other]), 'version-conflict');
  }
  assert.deepEqual(project.sourceIds, [cli.sourceId]);
});

test('existing registrations never upsert configuration or reactivate occupied identities', () => {
  const { project, cli, vscode } = values();
  const current = { ...project, sourceIds: [...project.sourceIds, vscode.sourceId] };
  for (const patch of [
    { label: 'Changed label' }, { externalIdentity: 'different-identity' }, { sourceVersion: 'runtime-8' },
    { profile: { ...vscode.profile, version: 'profile-3' } }, { createdAt: '2026-09-23T00:00:00.000Z' },
  ]) rejected(validateSourceRegistrations(current, [cli, vscode], [{ ...vscode, ...patch }]), 'version-conflict');
  for (const status of ['offline', 'revoked']) {
    const occupied = { ...vscode, status };
    rejected(validateSourceRegistrations(current, [cli, occupied], [vscode]), 'version-conflict');
    rejected(validateSourceRegistrations(current, [cli, occupied], [{ ...vscode, sourceId: 'replacement-id' }]), 'version-conflict');
  }
  const foreign = { ...vscode, projectId: 'foreign-project' };
  rejected(validateSourceRegistrations(project, [cli, foreign], [vscode]), 'version-conflict');
});

test('source identity uses the exact project/type/externalIdentity tuple without normalization', () => {
  const { project, cli, vscode } = values();
  const variants = ['workspace:vscode', 'Workspace:vscode', ' workspace:vscode', 'workspace:vscode/']
    .map((externalIdentity, i) => ({ ...vscode, sourceId: `variant-${i}`, externalIdentity }));
  assert.deepEqual(valid(validateSourceRegistrations(project, [cli], variants)), variants);
  const anotherType = { ...variants[0], sourceId: 'other-type', sourceType: 'other', profile: { ...vscode.profile, sourceType: 'other' } };
  assert.equal(valid(validateSourceRegistrations(project, [cli], [variants[0], anotherType])).length, 2);
});

test('existing missing, foreign, orphaned or duplicate membership is an integrity failure, never a repair', () => {
  const { project, cli, vscode } = values();
  const cases = [
    [project, []],
    [{ ...project, sourceIds: [] }, [cli]],
    [project, [{ ...cli, projectId: 'foreign-project' }]],
    [project, [cli, structuredClone(cli)]],
    [{ ...project, sourceIds: [...project.sourceIds, 'second-cli'] }, [cli, { ...cli, sourceId: 'second-cli' }]],
    [{ ...project, sourceIds: [...project.sourceIds, vscode.sourceId] }, [cli]],
    [project, [cli, vscode]],
    [project, [{ ...cli, label: undefined }]],
    [{ ...project, sourceIds: [cli.sourceId, cli.sourceId] }, [cli]],
  ];
  for (const [state, sources] of cases) {
    const before = structuredClone({ state, sources });
    rejected(validateSourceRegistrations(state, sources, [vscode]), 'integrity', 'provider');
    assert.deepEqual({ state, sources }, before);
  }
});

test('registration validates batch shape and each active source before yielding any write values', () => {
  const { project, cli, vscode } = values();
  rejected(validateSourceRegistrations(project, [cli], undefined), 'validation');
  rejected(validateSourceRegistrations(project, undefined, [vscode]), 'integrity', 'provider');
  rejected(validateSourceRegistrations(project, [cli], [vscode, { ...vscode, sourceId: 'offline', status: 'offline' }]), 'validation');
  assert.deepEqual(valid(validateSourceRegistrations(project, [cli], [])), []);
});

test('pure sequential vectors preserve source and resource additions when reevaluated against the latest state', () => {
  const { project, cli, vscode } = values();
  const another = { ...vscode, sourceId: 'independent-source', externalIdentity: 'independent-workspace' };
  const first = valid(validateSourceRegistrations(project, [cli], [vscode]));
  const latest = {
    ...project, sourceIds: [...project.sourceIds, ...first.map(source => source.sourceId)],
    resourceIds: [...project.resourceIds, 'concurrent-resource'],
  };
  const second = valid(validateSourceRegistrations(latest, [cli, ...first], [another]));
  const result = { ...latest, sourceIds: [...latest.sourceIds, ...second.map(source => source.sourceId)] };
  assert.deepEqual(result.sourceIds, [cli.sourceId, vscode.sourceId, another.sourceId]);
  assert.deepEqual(result.resourceIds, [...project.resourceIds, 'concurrent-resource']);
  // This is a pure latest-state vector, not a two-process or crash/atomicity witness.
});
