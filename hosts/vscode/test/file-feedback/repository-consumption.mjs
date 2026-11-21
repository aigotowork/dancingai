/** Capture one authorized original-scope source-build acceptance; stop on refusal and preserve existing data/cache. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {access, readFile, writeFile, mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {FileFeedbackSession} from '../../dist/file-feedback/session.js';
import {FILE_LIMITS, FILE_PROGRESS_LIMITS} from '../../dist/file-feedback/protocol.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url)).replace(/\/$/, '');
const mode = process.argv[2] ?? 'retention';
const profiles = {
  retention: {capture: 'retention', candidate: 'sourceRetentionFollowup'},
  execution: {capture: 'attempt', candidate: 'executionWorkFollowup'},
  observed: {capture: 'observed', candidate: 'independentReassessment'},
  cold: {capture: 'cold', candidate: 'independentReassessment.coldAcquisitionCorrection'},
};
assert.ok(Object.hasOwn(profiles, mode), 'Use retention, execution, observed or cold candidate.');
const profile = profiles[mode], referenceEvidence = mode === 'observed' || mode === 'cold';
const output = join(root, `products/.docs/inline-feedback-evidence/${profile.capture}-repository.json`);
await assert.rejects(access(output), error => error.code === 'ENOENT', 'Capture must be new.');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const readJson = async path => JSON.parse(await readFile(join(root, path), 'utf8'));
const prior = await readJson('products/.docs/inline-feedback-evidence/required-facts-repository.json');
assert.equal(root, prior.workspace);
const candidatePath = profile.candidate;
const integration = await readJson('capabilities/xschema/.docs/file-data-system/.controller/observation/integration-evidence.json');
const integrated = candidatePath.split('.').reduce((value, key) => value[key], integration).commonCandidate;
const candidate = referenceEvidence ? integrated.originalInvocationBasis : integrated;
const product = referenceEvidence ? candidate.product : (await readJson(`products/.docs/inline-feedback-evidence/${profile.capture}-consumer-runtime.json`)).productAfter;
const policyHashes = async () => Object.fromEntries(await Promise.all(Object.keys(candidate.policy ?? {}).map(async path => [path, hash(await readFile(join(root, path)))])));
let population;
if (referenceEvidence) {
  assert.equal(integrated.status, 'finite-integrated-accepted');
  const cleanup = (await readJson('capabilities/xschema/.docs/file-data-system/.controller/observation/independent-git-evidence.json')).cleanup;
  assert.equal(cleanup.ignored_checkouts.length, 37);
  population = {configuredScopeUnchanged: true, effectivePopulationChanged: true, ignoredCheckoutPaths: cleanup.ignored_checkouts,
    removedGitlinks: cleanup.removed_gitlinks.length, policyBefore: await policyHashes(),
    basis: 'capabilities/xschema/.docs/file-data-system/.controller/observation/independent-git-evidence.json',
    qualification: '37 local research checkouts are now ignored. Their files and history remain; no checkout was traversed for setup. This run is not a same-population speedup comparison. Concurrent repository changes may also affect membership.'};
  assert.equal(FILE_LIMITS.scanMs, 120000); assert.equal(FILE_LIMITS.closeMs, 10000);
}
async function verify() {
  for (const category of ['sourceHashes', 'buildHashes']) for (const [path, expected] of Object.entries(candidate[category])) {
    assert.equal(hash(await readFile(join(root, 'capabilities/xschema', path))), expected, path);
  }
  for (const [path, expected] of Object.entries(product)) assert.equal(hash(await readFile(join(root, path))), expected, path);
  if (referenceEvidence) assert.deepEqual(await policyHashes(), candidate.policy, 'Selected root ignore policy');
  return {checkedAt: new Date().toISOString(), equal: true, sourceLeaves: Object.keys(candidate.sourceHashes).length,
    buildLeaves: Object.keys(candidate.buildHashes).length, productLeaves: Object.keys(product).length};
}
const candidateBefore = await verify();
const sourceFiles = [prior.source, join(root, prior.record),
  join(root, 'products/.sketches/file-native-feedback/example/workspace/research/.icomments/response.md'),
  join(root, 'products/.sketches/file-native-feedback/example/workspace/.icomments/project-direction.md')];
const sourceHashes = async () => Object.fromEntries(await Promise.all(sourceFiles.map(async path => [path, hash(await readFile(path))])));
const beforeSources = await sourceHashes();
const temporary = await mkdtemp(join(tmpdir(), 'icomment-repository-consumption-'));
const report = {startedAt: new Date().toISOString(), node: process.version, mode: 'source-build-production-session',
  candidatePath: candidatePath + '.commonCandidate', command: [process.execPath, fileURLToPath(import.meta.url), mode], temporaryDirectory: temporary,
  workspace: root, source: prior.source, record: prior.record, scope: {include: ['.'], exclude: [], ignore: 'standard'},
  existingCachesPreserved: true, runner: {path: fileURLToPath(import.meta.url), sha256: hash(await readFile(fileURLToPath(import.meta.url)))},
  candidate: {capturedAt: candidate.capturedAt, sourceHashes: candidate.sourceHashes, buildHashes: candidate.buildHashes},
  ...(population ? {population, sourceIdentityNote: candidate.sourceIdentityNote} : {}),
  product, candidateBefore, beforeSources, measurements: [], lifecycle: [], logParseErrors: [], logOmissions: {events: 0, lifecycle: 0, parseErrors: 0, tailCharacters: 0, progress: 0},
  progressLimits: FILE_PROGRESS_LIMITS,
  policy: {transport: FILE_LIMITS, sourceAdmission: 'bounded-nontext', observation: 'required-facts',
    ...(referenceEvidence ? {evidence: 'reference', accounting: 'partition-payload-v1',
      defaultBudgets: {max_request_bytes: 1048576, max_file_bytes: 8388608, max_total_bytes: 67108864, max_cell_bytes: 65536, max_result_bytes: 1048576, max_sources: 256, max_diagnostics: 100, max_response_bytes: 2097152},
      defaultContextLimits: {max_sources: 10000, max_source_bytes: 67108864, max_staging_bytes: 67108864, max_projection_bytes: 134217728, max_queries: 8, max_answer_bytes: 16777216, max_hint_paths: 256, max_waiters: 64}} : {}),
    budgets: {max_total_bytes: 268435456, max_cell_bytes: 8388608, max_result_bytes: 33554432, max_response_bytes: 37748736, max_diagnostics: 1024},
    limits: {max_sources: 100000, max_source_bytes: 268435456, max_staging_bytes: 268435456, max_projection_bytes: 268435456, max_queries: 256, max_answer_bytes: 67108864},
    authority: 'apps/vscode/src/file-feedback/child.ts; omitted limits use canonical Context/query defaults',
    overrides: {}, source: await readFile(join(root, 'apps/vscode/src/file-feedback/child.ts'), 'utf8')},
  limits: ['One assigned original-scope attempt, without pre-scan or rebuild; any refusal stops the sequence.',
    'Current repository can change concurrently; no controlled historical speedup ratio or heap/RSS measurement.',
    'Receipt work is historical unless maintained=true. Ordinary Markdown hydration remains separate I/O.',
    'Complete bounded IPC responses are captured, not native UI or VSIX installation.']};
let session, failure, tail = '', events = [], progress = [], lastProgressPrint = 0;
function log(event, detail) {
  if (event === 'query.progress') {
    if (progress.length < FILE_PROGRESS_LIMITS.perRequest) progress.push(detail); else report.logOmissions.progress++;
    if (Date.now() - lastProgressPrint >= 30_000) {
      lastProgressPrint = Date.now(); console.log(JSON.stringify({event: 'progress-received', request: detail.frame.id, at: detail.receivedAt,
        attempt: detail.frame.progress.progress.attempt, stage: detail.frame.progress.progress.stage, position: detail.frame.progress.progress.position}));
    }
    return;
  }
  if (event !== 'child.stderr') {
    if (['child.start', 'child.exit', 'child.error', 'child.shutdownTimeout', 'request.start', 'request.finish', 'request.failed', 'request.timeout'].includes(event)) {
      if (report.lifecycle.length === 64) {report.lifecycle.shift(); report.logOmissions.lifecycle++;}
      report.lifecycle.push({event, ...detail});
    }
    return;
  }
  tail += detail.text;
  for (;;) {
    const end = tail.indexOf('\n'); if (end < 0) break;
    const line = tail.slice(0, end); tail = tail.slice(end + 1);
    const match = /^\[iComment\] (query\.(?:observation|maintenance|stats|progress\.closed)|read\.scope) (.*)$/.exec(line);
    if (match) {try {if (events.length < 2048) events.push({event: match[1], ...JSON.parse(match[2])}); else report.logOmissions.events++;}
      catch (error) {if (report.logParseErrors.length < 16) report.logParseErrors.push({line, error: error.message}); else report.logOmissions.parseErrors++;}}
  }
  if (tail.length > 16_384) {report.logOmissions.tailCharacters += tail.length - 16_384; tail = tail.slice(-16_384);}
}
async function measure(name, operation, input) {
  events = []; progress = []; const started = performance.now();
  console.log(JSON.stringify({event: 'start', name, at: new Date().toISOString()}));
  const sample = {name, operation, input};
  try {
    const value = await session.call(operation, input);
    const parts = operation === 'read' ? [value.record, value.embeddedResponses] : [value.result ?? value];
    Object.assign(sample, {elapsedMs: performance.now() - started, responseBytes: Buffer.byteLength(JSON.stringify(value)),
      accepted: parts.every(part => !part.error), value, events: [...events], progress: [...progress]});
    if (referenceEvidence) sample.quality = parts.map(part => part.error ? {error: part.error} : {complete: part.coverage.complete, truncated: part.coverage.truncated,
      freshness: part.coverage.freshness, relations: part.relations, evidence: part.evidence,
      observations: part.observations?.map(item => ({reference: item.inputReference, inputQuality: item.inputQuality, stale: item.stale,
        receipt: item.receipt, evidence: item.evidence}))});
    report.measurements.push(sample);
    await writeFile(join(temporary, 'checkpoint.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({event: 'result', name, elapsedMs: sample.elapsedMs, responseBytes: sample.responseBytes,
      accepted: sample.accepted, errors: parts.flatMap(part => part.error ? [part.error] : [])}));
    if (!sample.accepted) {report.refusedAt = name; throw new Error(name + ' refused; original sequence stopped.');}
    assert.ok(sample.responseBytes <= 1024 * 1024, 'Bounded presentation envelope');
    if (operation === 'all') {
      const scope = events.find(event => event.event === 'read.scope');
      assert.ok(scope, 'Actual full-scope log retained');
      assert.deepEqual({include: scope.include, exclude: scope.exclude, ignore: scope.ignore}, report.scope);
    }
    return sample;
  } catch (error) {
    if (!report.measurements.includes(sample)) report.measurements.push({...sample, elapsedMs: performance.now() - started, accepted: false, error: error.message, events: [...events], progress: [...progress]});
    throw error;
  }
}
try {
  const started = performance.now(); session = await FileFeedbackSession.open(process.execPath, root, () => ({}), log);
  report.openMs = performance.now() - started; report.connection = await session.connection;
  await measure('nearby-first', 'context', {file: prior.source});
  const first = await measure('all-first', 'all', {limit: 50});
  const repeat = await measure('all-repeat', 'all', {limit: 50});
  const generation = sample => sample.value.observations.at(-1).receipt.generation;
  assert.equal(generation(repeat), generation(first));
  assert.ok(repeat.events.filter(event => event.event === 'query.observation').every(event => !event.maintained));
  const more = await measure('all-more', 'all', {limit: 100}); assert.equal(generation(more), generation(first));
  if (referenceEvidence) assert.ok(more.events.filter(event => event.event === 'query.observation').every(event => !event.maintained));
  await measure('discussion', 'read', {file: prior.source, address: prior.record});
  report.status = 'accepted-sequence';
} catch (error) {failure = error; report.status = report.refusedAt ? 'refused' : 'failed'; report.error = error.stack;}
finally {
  const closeStarted = performance.now();
  try {await session?.close();} catch (error) {failure ??= error; report.closeError = error.message; report.status = 'failed';}
  report.closeMs = performance.now() - closeStarted;
  report.cleanup = {childExited: !session || session.hasExited, temporaryRemoved: false};
  try {report.afterSources = await sourceHashes(); report.sourceUnchanged = JSON.stringify(report.afterSources) === JSON.stringify(beforeSources);
    if (referenceEvidence) {
      report.runnerAfter = {path: report.runner.path, sha256: hash(await readFile(report.runner.path))};
      report.population.policyAfter = await policyHashes();
      assert.deepEqual(report.runnerAfter, report.runner, 'Runner unchanged during original invocation');
      assert.equal(report.sourceUnchanged, true, 'Four original source/comment files unchanged');
    }
    report.candidateAfter = await verify();} catch (error) {report.identityError = error.stack; failure ??= error;}
  report.latestAcceptedGeneration = report.measurements.flatMap(sample => sample.events ?? []).filter(event => event.event === 'query.observation').at(-1)?.receipt?.generation;
  const timeout = report.lifecycle.find(event => event.event === 'request.timeout'), last = report.measurements.at(-1);
  report.outcome = {kind: timeout ? 'host-timeout' : report.refusedAt ? 'refused' : failure ? 'failed' : 'accepted-sequence',
    originalSequenceStoppedAt: last?.name, successfulFullScopeAnswer: report.measurements.some(sample => sample.name === 'all-first' && sample.accepted),
    latestObservedAcceptedGeneration: report.latestAcceptedGeneration ?? null, lastReceivedProgress: last?.progress?.at(-1) ?? null,
    timeoutEvidence: timeout ?? null, retry: false,
    limits: 'Last received stage proves a checkpoint, not the exact stall or absence of an internal commit; absent counters remain unknown.'};
  await writeFile(join(temporary, 'checkpoint.json'), JSON.stringify(report, null, 2) + '\n');
  if (report.cleanup.childExited) {await rm(temporary, {recursive: true}); await assert.rejects(access(temporary)); report.cleanup.temporaryRemoved = true;}
  else report.cleanup.retainedTemporary = temporary;
  report.finishedAt = new Date().toISOString();
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', {flag: 'wx'});
  console.log(JSON.stringify({status: report.status, output, cleanup: report.cleanup, sourceUnchanged: report.sourceUnchanged, candidateAfter: report.candidateAfter}));
}
if (failure) process.exitCode = 1;
