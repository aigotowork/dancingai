import assert from 'node:assert/strict';
import {test} from 'node:test';
import {releaseInput, verifyCoordinatorClear, verifyRelease as promote, workflow, recoveryWorkflow} from './release-policy.mjs';
import {candidateReceipt} from './journeys/candidate.mjs';
import {requiredJourneys} from './journeys/registry.mjs';
import {liveBuildId, stampProductionBuild, verifyPriorWorker} from './production-worker.mjs';

const repository = 'aigotowork/dancingai';
const [priorMain, dev, merge, tree, other] = ['a', 'b', 'c', 'd', 'e'].map(c => c.repeat(40));
const [deploymentId, versionId, newDeployment, newVersion] = [1, 2, 3, 4].map(n => '00000000-0000-4000-8000-00000000000' + n);
const mergedAt = '2026-11-25T09:30:00Z';
const pr = {number: 13, state: 'closed', merged: true, merged_at: mergedAt, merge_commit_sha: merge,
  base: {ref: 'main', sha: priorMain, repo: {full_name: repository}},
  head: {ref: 'dev', sha: dev, repo: {full_name: repository}}};
const inputs = {release_pr: '13', merge_sha: merge, prior_main_sha: priorMain,
  prior_worker_deployment: deploymentId, prior_worker_version: versionId, coordinator_clear: 'true'};
const manual = {event: 'workflow_dispatch', repository, ref: 'refs/heads/main', revision: merge,
  workflowRef: repository + '/' + recoveryWorkflow + '@refs/heads/main', workflowSha: merge, payload: {inputs}};
const normal = {...manual, event: 'pull_request_target',
  workflowRef: repository + '/' + workflow + '@refs/heads/main', payload: {action: 'closed', number: pr.number, pull_request: pr}};
const run = {id: 44, run_attempt: 1, path: workflow, event: 'push', head_branch: 'dev', head_sha: dev,
  head_repository: {full_name: repository}, status: 'completed', conclusion: 'success'};
const devJob = {name: 'Deploy Worker', run_id: 44, run_attempt: 1, head_sha: dev, status: 'completed', conclusion: 'success',
  completed_at: '2026-11-25T09:25:00Z', steps: [
    {name: 'Verify live Source Map project admission before migration', conclusion: 'success'},
    {name: 'Apply D1 migrations and deploy', conclusion: 'success'},
    {name: 'Publish the Workbench source build privately', conclusion: 'success'},
    {name: 'Verify public endpoint and project authorization', conclusion: 'success'},
    {name: 'Verify the deployed candidate in Chrome', conclusion: 'success'},
    {name: 'Retain hosted release receipt', conclusion: 'success'},
  ]};
const mergeCommit = {sha: merge, parents: [{sha: priorMain}, {sha: dev}], commit: {tree: {sha: tree}}};
const mainRef = {ref: 'refs/heads/main', object: {sha: merge, type: 'commit'}};

const buildId = dev + '-44-1';
const receiptArtifact = {name: 'hosted-release-receipt-' + buildId, id: 71, expired: false,
  digest: 'sha256:' + '4'.repeat(64), created_at: devJob.completed_at};
const digests = {worker: '1'.repeat(64), assets: '2'.repeat(64), extension: '3'.repeat(64), cli: '4'.repeat(64), browser: '5'.repeat(64),
  workbench: {entry: 'ui/assets/product-abcdef.js', js: '6'.repeat(64), private: '7'.repeat(64)}};
const releaseReceipt = {...candidateReceipt({sha: dev, tree, run: '44', attempt: '1', buildId, target: 'dev'}, digests,
  Object.fromEntries(requiredJourneys.map(id => [id, 'pass']))),
  deployed: {id: deploymentId, version: versionId, origin: 'https://dancingai-dev.aigotowork.work',
    publicReadOnly: 'pass', syntheticReadOnly: 'pass'}};
const proof = {async readArchive(_repository, artifact) {
  assert.equal(artifact.id, receiptArtifact.id);
  return releaseReceipt;
}, async assertPublic(receipt, endpoint) {
  assert.equal(receipt.buildId, buildId);
  assert.equal(endpoint, releaseReceipt.deployed.origin + '/');
}};
const verifyRelease = (input, api, repository, runId, options = proof) => promote(input, api, repository, runId, options);


function github(overrides = {}) {
  return async (path, query = {}) => {
    if (path === 'actions/workflows/cloudflare.yml/runs' && query.branch === 'dev') {
      assert.equal(query.head_sha, dev, 'query the historical PR head even if dev advances');
      return overrides.runs ?? [run];
    }
    if (path.startsWith('actions/workflows/') && path.endsWith('/runs')) return [];
    const response = {
      'pulls/13': pr, 'git/ref/heads/main': mainRef, ['commits/' + merge]: mergeCommit,
      ['commits/' + dev]: {sha: dev, commit: {tree: {sha: tree}}},
      'actions/runs/44/jobs': [devJob],
      'actions/runs/44/artifacts': [receiptArtifact],
      ...overrides,
    }[path];
    assert.notEqual(response, undefined, 'unexpected evidence request: ' + path);
    return response;
  };
}

test('a merged release admits either closed or explicit recovery using the same historical dev deployment', async () => {
  const expected = {pr: 13, dev, run: 44, attempt: 1, merge, priorMain};
  for (const event of [normal, {...normal, revision: priorMain, workflowSha: priorMain}, manual])
    assert.deepEqual(await verifyRelease(releaseInput(event), github(), repository, 99), expected);
  const review = releaseInput({...normal, event: 'pull_request'});
  const reply = await verifyRelease(review, github({'pulls/13': {...pr, state: 'open', merged: false}}), repository, 99);
  assert.equal(reply.dev, dev);
  assert.equal(reply.merge, undefined);
});

test('manual recovery requires the new main workflow itself, complete input and coordinator clearance', () => {
  for (const change of [{ref: 'refs/heads/dev'}, {ref: 'refs/tags/main'}, {revision: priorMain},
    {workflowSha: priorMain}, {workflowRef: normal.workflowRef}, {workflowRef: manual.workflowRef.replace('heads/main', 'heads/dev')}])
    assert.throws(() => releaseInput({...manual, ...change}), /workflow from the new main/);
  for (const change of [{release_pr: '13/14'}, {merge_sha: 'ccc'}, {prior_main_sha: ''},
    {prior_worker_deployment: ''}, {prior_worker_version: 'unknown'}, {coordinator_clear: 'false'}])
    assert.throws(() => releaseInput({...manual, payload: {inputs: {...inputs, ...change}}}));
  assert.throws(() => releaseInput({...normal, payload: {...normal.payload, action: 'opened'}}), /closed event/);
  assert.throws(() => releaseInput({...normal, event: 'push'}), /Unexpected production event/);
});

test('forks, wrong refs, open or superseded PRs cannot promote', async () => {
  for (const change of [{head: {...pr.head, repo: {full_name: 'elsewhere/dancingai'}}},
    {base: {...pr.base, repo: {full_name: 'elsewhere/dancingai'}}}, {head: {...pr.head, ref: 'another-dev'}},
    {base: {...pr.base, ref: 'dev'}}, {merged: false}, {merge_commit_sha: other}, {base: {...pr.base, sha: other}}])
    await assert.rejects(verifyRelease(releaseInput(manual), github({'pulls/13': {...pr, ...change}}), repository, 99), /Release PR/);
  await assert.rejects(verifyRelease(releaseInput(manual), github({'git/ref/heads/main': {
    ...mainRef, object: {...mainRef.object, sha: other},
  }}), repository, 99), /tip of main/);
});

test('squash, octopus, wrong ordered parents and untested merge trees fail', async () => {
  for (const parents of [[{sha: dev}], [{sha: other}, {sha: dev}], [{sha: priorMain}, {sha: other}],
    [{sha: dev}, {sha: priorMain}], [...mergeCommit.parents, {sha: other}]])
    await assert.rejects(verifyRelease(releaseInput(manual), github({['commits/' + merge]: {...mergeCommit, parents}}),
      repository, 99), /ordered parents/);
  await assert.rejects(verifyRelease(releaseInput(manual),
    github({['commits/' + merge]: {...mergeCommit, commit: {tree: {sha: other}}}}), repository, 99), /merge tree/);
});

test('a green run without the successful premerge deployment and publication is insufficient', async () => {
  for (const job of [{...devJob, name: 'Validate Worker'}, {...devJob, conclusion: 'skipped'},
    {...devJob, head_sha: other}, {...devJob, completed_at: '2026-11-25T09:31:00Z'},
    {...devJob, steps: devJob.steps.filter(step => !step.name.startsWith('Publish'))}])
    await assert.rejects(verifyRelease(releaseInput(manual), github({'actions/runs/44/jobs': [job]}), repository, 99),
      /No successful Deploy Worker/);
  for (const change of [{event: 'pull_request'}, {head_branch: 'main'}, {head_sha: other},
    {head_repository: {full_name: 'elsewhere/dancingai'}}])
    await assert.rejects(verifyRelease(releaseInput(manual), github({runs: [{...run, ...change}]}), repository, 99),
      /No successful Deploy Worker/);
});

test('promotion refuses a missing, foreign, delayed, or incomplete hosted proof and stale live assets', async () => {
  const review = releaseInput({...normal, event: 'pull_request'});
  const closed = releaseInput(normal);
  const missingApprovals = github({'actions/runs/44/artifacts': []});
  await assert.rejects(verifyRelease(review, missingApprovals, repository, 99), /Missing or ambiguous receipt/);
  const tooLate = github({'actions/runs/44/artifacts': [{...receiptArtifact, created_at: '2026-11-25T09:31:00Z'}]});
  await assert.rejects(verifyRelease(closed, tooLate, repository, 99), /did not predate the merge/);
  const missing = {...releaseReceipt.checks};
  delete missing.F3;
  for (const [changes, error] of [
    [{tree: other}, /Wrong receipt tree/],
    [{attempt: '2'}, /Wrong receipt attempt/],
    [{checks: missing}, /set is incomplete/],
    [{checks: {...releaseReceipt.checks, F5: 'skipped'}}, /did not pass: F5/],
    [{deployed: {...releaseReceipt.deployed, syntheticReadOnly: 'unavailable'}}, /authorized synthetic dev read/],
  ]) await assert.rejects(verifyRelease(closed, github(), repository, 99,
    {...proof, async readArchive() { return {...releaseReceipt, ...changes}; }}), error);
  await assert.rejects(verifyRelease(closed, github(), repository, 99,
    {...proof, async assertPublic() { throw new Error('Live public asset has a different digest'); }}), /different digest/);
});

test('a postmerge rerun does not erase the original successful dev attempt', async () => {
  const afterMerge = {...devJob, run_attempt: 2, completed_at: '2026-11-25T09:31:00Z'};
  const api = github({runs: [{...run, run_attempt: 2, conclusion: 'failure'}],
    'actions/runs/44/jobs': [afterMerge, devJob]});
  assert.equal((await verifyRelease(releaseInput(manual), api, repository, 99)).attempt, 1);
});

test('coordinator guard excludes its own run; it detects a late closed event and a legacy main run', async () => {
  await verifyCoordinatorClear(async (_path, query) => query.status === 'in_progress' ? [{id: 99}] : [], 99);
  for (const scope of [{event: 'pull_request_target', status: 'queued'}, {branch: 'main', status: 'waiting'}]) {
    const api = async (_path, query) => Object.entries(scope).every(([key, value]) => query[key] === value) ? [{id: 98}] : [];
    await assert.rejects(verifyCoordinatorClear(api, 99), /pending or active: 98/);
  }
  await assert.rejects(verifyCoordinatorClear(async () => {throw Error('GitHub unavailable');}, 99), /GitHub unavailable/);
});

const oldWorker = {deployment: {id: deploymentId, versions: [{version_id: versionId, percentage: 100}]},
  version: {id: versionId, annotations: {'workers/message': 'GitHub ' + priorMain}}};
const priorProof = {deployment: deploymentId, version: versionId};
const currentBuild = merge + '-52-2', priorBuild = priorMain + '-43-1';
const target = {endpoint: 'https://dancingai.aigotowork.work/', serverId: 'dancingai'};
const index = '<html><head></head><body><script type="application/json" id="inspection-service-bootstrap">' +
  JSON.stringify({endpoint: target.endpoint, server: {id: target.serverId}}) + '</script></body></html>';

test('the staged build identity is read from the exact live service and malformed identity fails closed', () => {
  assert.equal(liveBuildId(index, target), undefined, 'legacy HTML has no build marker');
  const stamped = stampProductionBuild(index, merge, currentBuild);
  assert.equal(liveBuildId(stamped, target), currentBuild);
  assert.throws(() => stampProductionBuild(index, priorMain, currentBuild), /original production build identity/);
  assert.throws(() => liveBuildId(stamped, {...target, serverId: 'dev'}), /not the configured service/);
  assert.throws(() => liveBuildId(stamped.replace(currentBuild, 'unknown'), target), /ambiguous/);
  assert.throws(() => liveBuildId(stamped.replace('</head>', stamped.match(/<meta[^>]+>/)[0] + '</head>'), target), /ambiguous/);
});

test('prior production requires 100% live traffic and the exact coordinator deployment and version', () => {
  const input = releaseInput(manual);
  assert.deepEqual(verifyPriorWorker({input, ...oldWorker}), priorProof);
  const prior = {...oldWorker, version: {id: versionId, annotations: {'workers/message': 'GitHub ' + priorBuild}}};
  assert.deepEqual(verifyPriorWorker({input, ...prior, build: priorBuild}), priorProof);
  assert.throws(() => verifyPriorWorker({input, ...prior}), /do not agree/);
  assert.throws(() => verifyPriorWorker({input, ...oldWorker, deployment: {...oldWorker.deployment, id: newDeployment}}), /coordinator/);
  assert.throws(() => verifyPriorWorker({input, ...oldWorker, deployment: {id: deploymentId, versions: [
    {version_id: versionId, percentage: 95}, {version_id: newVersion, percentage: 5},
  ]}}), /unknown or mixed/);
  assert.throws(() => verifyPriorWorker({input, ...oldWorker, version: {id: newVersion}}), /details do not match/);
  const legacy = {...oldWorker, version: {id: versionId}};
  assert.throws(() => verifyPriorWorker({input, ...legacy}), /approved legacy/);
  assert.deepEqual(verifyPriorWorker({input, ...legacy, bootstrapVersion: versionId}), priorProof);
  const stale = {...oldWorker, version: {id: versionId, annotations: {'workers/message': 'GitHub ' + other}}};
  assert.throws(() => verifyPriorWorker({input, ...stale, bootstrapVersion: versionId}), /prior main/);
});

test('a winning deployment blocks both events and identifies the original build even when receipts are absent', () => {
  const active = {deployment: {id: newDeployment, versions: [{version_id: newVersion, percentage: 100}]},
    version: {id: newVersion, annotations: {'workers/message': 'GitHub ' + currentBuild}}};
  for (const event of [normal, manual]) {
    const input = releaseInput(event);
    assert.throws(() => verifyPriorWorker({input, ...active, build: currentBuild}),
      new RegExp('already serves.*' + currentBuild + '.*original artifact'));
    assert.throws(() => verifyPriorWorker({input, ...active, build: priorBuild}), /original build identity does not match/);
    assert.throws(() => verifyPriorWorker({input, ...oldWorker, build: currentBuild}), /original build identity does not match/);
  }
});
