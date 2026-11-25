/** GitHub evidence for promoting the exact dev build, independent of deployment credentials. */
import {execFile, execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {promisify} from 'node:util';
import {verifyHostedDevProof} from './journeys/promotion.mjs';

export const workflow = '.github/workflows/cloudflare.yml';
export const recoveryWorkflow = '.github/workflows/cloudflare-production-recovery.yml';
const gh = promisify(execFile);
export const sha = value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);
export const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
const positive = value => Number.isSafeInteger(value) && value > 0;
export function requireProof(condition, message) {
  if (!condition) throw new Error(message);
}

export function releaseInput({repository, event, payload, ref, revision, workflowRef, workflowSha}) {
  const pr = payload.pull_request;
  if (event === 'pull_request' || event === 'pull_request_target') {
    requireProof(positive(payload.number) && pr?.number === payload.number, 'Missing release PR identity.');
    if (event === 'pull_request')
      return {mode: 'review', number: payload.number, dev: pr.head?.sha};
    requireProof(payload.action === 'closed' && pr.merged === true, 'Production requires a merged PR closed event.');
  } else {
    requireProof(event === 'workflow_dispatch', 'Unexpected production event.');
  }

  const recovery = event === 'workflow_dispatch';
  const inputs = payload.inputs ?? {};
  const number = recovery ? Number(inputs.release_pr) : pr.number;
  const merge = recovery ? inputs.merge_sha : pr.merge_commit_sha;
  const priorMain = recovery ? inputs.prior_main_sha : pr.base?.sha;
  requireProof(positive(number) && (!recovery || String(number) === inputs.release_pr) && sha(merge) && sha(priorMain),
    'Provide a release PR and full merge and prior main SHAs.');
  const workflowPath = repository + '/' + (recovery ? recoveryWorkflow : workflow) + '@refs/heads/main';
  requireProof(ref === 'refs/heads/main' && workflowRef === workflowPath, 'Production must run the workflow from the new main branch.');
  if (recovery) requireProof(revision === merge && workflowSha === merge,
    'Recovery must run the workflow from the new main merge commit.');
  else requireProof([merge, priorMain].includes(revision) && [merge, priorMain].includes(workflowSha),
    'The closed event is not from the release PR’s main revisions.');
  if (recovery) {
    requireProof(inputs.coordinator_clear === true || inputs.coordinator_clear === 'true',
      'The release coordinator must confirm no other production job is pending.');
    requireProof(uuid(inputs.prior_worker_deployment) && uuid(inputs.prior_worker_version),
      'Recovery requires the observed prior Worker deployment and version IDs.');
  }
  return {mode: recovery ? 'recovery' : 'closed', number, merge, priorMain, dev: pr?.head?.sha,
    priorWorker: recovery ? {deployment: inputs.prior_worker_deployment, version: inputs.prior_worker_version} : undefined};
}

export function verifyPullRequest(input, pr, repository) {
  requireProof(pr?.number === input.number && pr.base?.repo?.full_name === repository &&
    pr.head?.repo?.full_name === repository && pr.base.ref === 'main' && pr.head.ref === 'dev',
  'Release PR must be dev → main within this repository.');
  requireProof(sha(pr.head.sha) && (input.mode === 'recovery' || pr.head.sha === input.dev),
    'Release PR does not match the expected dev revision.');
  if (input.mode !== 'review')
    requireProof(pr.state === 'closed' && pr.merged === true && Number.isFinite(Date.parse(pr.merged_at)) &&
      pr.merge_commit_sha === input.merge && pr.base.sha === input.priorMain,
    'Release PR must be merged with the expected merge and prior main revisions.');
  return pr.head.sha;
}

export function verifyMerge(input, main, merge, dev) {
  requireProof(main?.ref === 'refs/heads/main' && main.object?.type === 'commit' && main.object.sha === input.merge,
    'The release merge is no longer the tip of main.');
  requireProof(merge.sha === input.merge && merge.parents?.length === 2 && merge.parents[0]?.sha === input.priorMain &&
    merge.parents[1]?.sha === dev.sha && dev.sha !== input.priorMain,
  'Use Create a merge commit with prior main and the admitted dev revision as its ordered parents.');
  requireProof(sha(dev.commit?.tree?.sha) && merge.commit?.tree?.sha === dev.commit.tree.sha,
    'The merge tree must match the exact deployed dev tree.');
}

const deploymentSteps = [
  'Verify live Source Map project admission before migration', 'Apply D1 migrations and deploy',
  'Publish the Workbench source build privately', 'Verify public endpoint and project authorization',
  'Verify the deployed candidate in Chrome', 'Retain hosted release receipt',
];

export async function verifiedDevRun({api, repository, dev, tree, mergedAt}, proofOptions) {
  let evidenceFailure;
  const runs = await api('actions/workflows/cloudflare.yml/runs', {branch: 'dev', head_sha: dev}, 'workflow_runs');
  for (const run of runs) {
    if (run.path !== workflow || run.head_branch !== 'dev' || run.head_sha !== dev ||
        run.head_repository?.full_name !== repository || !['push', 'workflow_dispatch'].includes(run.event) ||
        !positive(run.id) || !positive(run.run_attempt)) continue;
    // A later rerun must neither erase an admitted deployment nor manufacture
    // the premerge evidence from a successful attempt that finished after it.
    const jobs = await api('actions/runs/' + run.id + '/jobs', {filter: 'all'}, 'jobs');
    const deployments = jobs.filter(job => job.name === 'Deploy Worker' && job.head_sha === dev &&
      job.run_id === run.id && positive(job.run_attempt) && job.run_attempt <= run.run_attempt &&
      job.status === 'completed' && job.conclusion === 'success' &&
      Number.isFinite(Date.parse(job.completed_at)) && (!mergedAt || Date.parse(job.completed_at) <= Date.parse(mergedAt)) &&
      deploymentSteps.every(name => job.steps?.some(step => step.name === name && step.conclusion === 'success')));
    for (const deployment of deployments) {
      try {
        await verifyHostedDevProof({api, repository, sha: dev, tree, run: run.id,
          attempt: deployment.run_attempt, mergedAt}, proofOptions);
        return {run: run.id, attempt: deployment.run_attempt};
      } catch (error) {
        evidenceFailure = error;
      }
    }
  }
  throw new Error('No successful Deploy Worker job with qualified hosted evidence for this exact dev revision before promotion.' +
    (evidenceFailure ? ' ' + evidenceFailure.message : ''));
}

export async function verifyCoordinatorClear(api, runId) {
  requireProof(positive(runId), 'Unknown GitHub run ID.');
  // The legacy main workflow can be a push or dispatch; closed events may not
  // be indexed under main. Query both scopes without a head SHA filter.
  const scopes = [[workflow, {branch: 'main'}], [workflow, {event: 'pull_request_target'}],
    [recoveryWorkflow, {branch: 'main'}]];
  const statuses = ['requested', 'waiting', 'pending', 'queued', 'in_progress'];
  const lists = await Promise.all(scopes.flatMap(([file, scope]) => statuses.map(status =>
    api('actions/workflows/' + file.split('/').at(-1) + '/runs', {...scope, status}, 'workflow_runs'))));
  const other = lists.flat().find(run => run.id !== runId);
  requireProof(!other, 'Another production-capable workflow run is pending or active' +
    (positive(other?.id) ? ': ' + other.id : '') + '. Let the closed event finish and recheck live state.');
}

export async function verifyRelease(input, api, repository, runId, proofOptions) {
  const pr = await api('pulls/' + input.number);
  const dev = verifyPullRequest(input, pr, repository);
  const source = await api('commits/' + dev);
  requireProof(source.sha === dev && sha(source.commit?.tree?.sha), 'The dev commit does not match the release PR.');
  if (input.mode !== 'review') {
    const [main, merge] = await Promise.all([api('git/ref/heads/main'), api('commits/' + input.merge)]);
    verifyMerge(input, main, merge, source);
  }
  const evidence = await verifiedDevRun({api, repository, dev, tree: source.commit.tree.sha,
    mergedAt: input.mode !== 'review' ? pr.merged_at : undefined}, proofOptions);
  if (input.mode === 'recovery') await verifyCoordinatorClear(api, runId);
  return {pr: input.number, dev, ...evidence, merge: input.merge, priorMain: input.priorMain};
}

export function githubApi(repository) {
  requireProof(/^[\w.-]+\/[\w.-]+$/.test(repository ?? ''), 'Unknown GitHub repository.');
  return async (path, query = {}, collection) => {
    try {
      const url = 'repos/' + repository + '/' + path;
      const flags = Object.entries(query).flatMap(([key, value]) => ['-f', key + '=' + value]);
      // Separate CLI processes let the read-only checks run concurrently.
      const {stdout} = await gh('gh', ['api', '--method', 'GET', url,
        ...(collection ? ['--paginate', '--slurp', '-f', 'per_page=100'] : []), ...flags],
      {timeout: 25_000, maxBuffer: 8 * 1024 * 1024});
      const response = JSON.parse(stdout);
      if (!collection) return response;
      requireProof(response.length > 0 && response.every(page => Array.isArray(page[collection])), 'Invalid GitHub listing.');
      return response.flatMap(page => page[collection]);
    } catch {
      throw new Error('GitHub could not prove release admission at ' + path + '.');
    }
  };
}

export function currentRelease(env = process.env) {
  const {GITHUB_REPOSITORY: repository, GITHUB_EVENT_NAME: event, GITHUB_EVENT_PATH: eventPath,
    GITHUB_REF: ref, GITHUB_SHA: revision, GITHUB_WORKFLOW_REF: workflowRef, GITHUB_WORKFLOW_SHA: workflowSha,
    GITHUB_RUN_ID: runId} = env;
  const payload = JSON.parse(readFileSync(eventPath, 'utf8'));
  return {repository, runId: Number(runId), input: releaseInput({repository, event, payload, ref, revision, workflowRef, workflowSha})};
}

if (import.meta.main) {
  try {
    const {repository, runId, input} = currentRelease();
    const api = githubApi(repository);
    if (process.argv[2] === '--verify-checkout') {
      requireProof(input.merge && execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim() === input.merge,
        'Checkout does not match the release merge.');
      const definition = await api('contents/' + workflow, {ref: process.env.GITHUB_WORKFLOW_SHA});
      requireProof(definition.encoding === 'base64' &&
        Buffer.from(definition.content, 'base64').toString('utf8').includes('wrangler deploy "$DANCINGAI_FROZEN_WORKER" --no-bundle'),
        'Legacy production workflow is active. Stop before mutation and use normal recovery from the new main after the closed run stops.');
    }
    console.log(JSON.stringify(await verifyRelease(input, api, repository, runId)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
