import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, readFile, readdir, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { canonicalJson } from '@dancingai/feedback/history-model';
import { SOURCE_SDK_CONTRACT_VERSION } from '@icomment/sources';
import { runSourceCli, NATIVE_SCHEMA_VERSION } from '@icomment/sources/cli';
import { contextFor, hash, ok, failed } from './import-support.mjs';

const TEXT = '\uFEFFFirst line\r\nSecond line😀\r\n';
const json = async file => JSON.parse(await readFile(file, 'utf8'));
async function rewriteEnvelope(file, mutate) {
  const data = await json(file); mutate(data.value);
  data.digest = hash(Buffer.from(canonicalJson(data.value)));
  await writeFile(file, JSON.stringify(data));
}
async function setup(t, count = 1) {
  const root = await mkdtemp(join(tmpdir(), 'icomment-cli-c02-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const manifest = { schemaVersion: NATIVE_SCHEMA_VERSION, provider: 'native.notes', collection: 'c02-test', records: [] };
  for (let index = 0; index < count; index++) {
    const bytes = Buffer.from(TEXT + index), path = `text-${index}.txt`;
    await writeFile(join(root, path), bytes);
    manifest.records.push({ externalRecordId: `record-${index}`, resource: { externalId: `resource-${index}`, label: `Test ${index}` }, revision: { externalId: 'revision-1', capturedAt: null }, text: { path, digest: hash(bytes), byteLength: bytes.length }, selection: { start: 1, end: 11 }, body: `Comment ${index}` });
  }
  const manifestPath = join(root, 'manifest.json'), directory = join(root, 'plan');
  await writeFile(manifestPath, JSON.stringify(manifest));
  const host = contextFor(root);
  const prepare = (extra = [], overrides = {}) => runSourceCli(['import', '--prepare', '--input', manifestPath, '--plan', directory, ...extra], { ...host.context, ...overrides });
  const apply = (digest, overrides = {}) => runSourceCli(['import', '--apply-plan', directory, '--confirm', digest], { ...host.context, ...overrides });
  const resume = (overrides = {}) => runSourceCli(['import', '--resume', directory], { ...host.context, ...overrides });
  return { root, directory, manifestPath, manifest, ...host, prepare, apply, resume };
}
async function prepared(env, extra = ['--resource-choice', 'create-new'], override = {}) {
  const report = await env.prepare(extra, override);
  assert.equal(report.exitCode, 0, JSON.stringify(report));
  assert.equal(report.domainWrites, 0);
  return report;
}
async function unknown(env) {
  const plan = await prepared(env);
  const submit = env.client.submitCapture;
  env.client.submitCapture = async request => { await submit(request); throw new Error('Response lost after controlled commit'); };
  const result = await env.apply(plan.planDigest);
  assert.equal(result.exitCode, 3, JSON.stringify(result));
  env.client.submitCapture = submit;
  return { plan, result };
}

const childImports = `import {runSourceCli} from '@icomment/sources/cli'; import {contextFor} from ${JSON.stringify(new URL('./import-support.mjs', import.meta.url).href)}; import {readFile,writeFile} from 'node:fs/promises'; import {join} from 'node:path';`;
function childResume(root, saved = []) {
  const source = `${childImports} const env=contextFor(process.argv[1],JSON.parse(process.argv[2])); console.log(JSON.stringify(await runSourceCli(['import','--resume',join(process.argv[1],'plan')],env.context)));`;
  const processResult = spawnSync(process.execPath, ['--input-type=module', '-e', source, root, JSON.stringify(saved)], { encoding: 'utf8', timeout: 5000 });
  assert.equal(processResult.status, 0, processResult.stderr);
  return JSON.parse(processResult.stdout.trim());
}

test('current SDK plan applies with its original prepared digest and immutable request', async t => {
  const env = await setup(t), plan = await prepared(env);
  const path = join(env.directory, 'plan.json'), original = await readFile(path, 'utf8');
  const saved = JSON.parse(original), fixed = saved.value.items[0];
  assert.equal(saved.value.descriptor.sdkContractVersion, SOURCE_SDK_CONTRACT_VERSION);
  assert.equal(saved.digest, plan.planDigest);
  const report = await env.apply(plan.planDigest);
  assert.equal(report.exitCode, 0, JSON.stringify(report));
  assert.equal(report.items[0].status, 'committed');
  assert.equal(report.items[0].clientMutationId, fixed.key.clientMutationId);
  assert.equal(env.calls.submit.length, 1);
  assert.deepEqual({ ...env.calls.submit[0], stages: [] }, fixed.request);
  assert.equal(await readFile(path, 'utf8'), original);
  assert.equal((await json(join(env.directory, 'delivery.json'))).value.planDigest, plan.planDigest);
});

test('supported SDK 1 plan recovers the original receipt without rewriting its intent', async t => {
  const env = await setup(t), source = env.context.source;
  // A legacy descriptor is test-only; the production current-plan case above is untouched.
  const legacySource = { ...source, profile: async () => ({ ...await source.profile(), sdkContractVersion: '1' }) };
  const plan = await prepared(env, ['--resource-choice', 'create-new'], { source: legacySource });
  const path = join(env.directory, 'plan.json'), original = await readFile(path, 'utf8');
  const saved = JSON.parse(original), fixed = saved.value.items[0];
  assert.equal(saved.value.descriptor.sdkContractVersion, '1');
  assert.equal(saved.digest, plan.planDigest);
  const submit = env.client.submitCapture;
  env.client.submitCapture = async request => { await submit(request); throw new Error('Response lost after controlled legacy commit'); };
  const applied = await env.apply(plan.planDigest);
  assert.equal(applied.exitCode, 3, JSON.stringify(applied));
  assert.equal(applied.items[0].status, 'unknown');
  env.client.submitCapture = submit;
  const resumed = await env.resume();
  assert.equal(resumed.exitCode, 0, JSON.stringify(resumed));
  assert.equal(resumed.domainWrites, 0);
  assert.equal(resumed.items[0].status, 'committed');
  assert.equal(resumed.items[0].clientMutationId, fixed.key.clientMutationId);
  assert.deepEqual(env.calls.lookup.at(-1), fixed.key);
  assert.equal(env.calls.submit.length, 1);
  assert.deepEqual({ ...env.calls.submit[0], stages: [] }, fixed.request);
  assert.equal(await readFile(path, 'utf8'), original);
  assert.equal((await json(join(env.directory, 'delivery.json'))).value.planDigest, plan.planDigest);
});

test('unsupported SDK plan rejects apply and resume before any domain call', async t => {
  const env = await setup(t);
  await prepared(env);
  const planPath = join(env.directory, 'plan.json'), statePath = join(env.directory, 'delivery.json');
  await rewriteEnvelope(planPath, plan => { plan.descriptor.sdkContractVersion = '1.999'; });
  const unsupported = await json(planPath);
  await rewriteEnvelope(statePath, state => { state.planDigest = unsupported.digest; });
  const originalPlan = await readFile(planPath, 'utf8'), originalState = await readFile(statePath, 'utf8');
  const domainCalls = [], client = { ...env.client };
  for (const name of Object.keys(client)) if (typeof client[name] === 'function') client[name] = async () => { domainCalls.push(name); throw new Error(`Unexpected domain call: ${name}`); };
  for (const report of [await env.apply(unsupported.digest, { client }), await env.resume({ client })]) {
    assert.equal(report.exitCode, 1, JSON.stringify(report));
    assert.equal(report.error.code, 'invalid-plan');
    assert.equal(report.domainWrites, 0);
  }
  assert.deepEqual(domainCalls, []);
  assert.equal(env.calls.stage.length + env.calls.submit.length, 0);
  assert.equal(await readFile(planPath, 'utf8'), originalPlan);
  assert.equal(await readFile(statePath, 'utf8'), originalState);
});

test('prepare freezes actual bytes; unapproved resume and wrong confirmation send zero writes', async t => {
  const env = await setup(t), plan = await prepared(env);
  assert.equal((await json(join(env.directory, 'delivery.json'))).value.approved, false);
  assert.equal((await env.resume()).error.code, 'confirmation-required');
  assert.equal((await env.apply('wrong')).error.code, 'confirmation-required');
  assert.equal(env.calls.stage.length + env.calls.submit.length, 0);
  const fixed = (await json(join(env.directory, 'plan.json'))).value;
  const bytes = await readFile(join(env.root, 'text-0.txt'));
  await writeFile(join(env.root, 'text-0.txt'), 'Changed source must never be read on apply');
  const source = { profile() { throw new Error('No recapture'); }, capture() { throw new Error('No recapture'); } };
  const report = await env.apply(plan.planDigest, { source });
  assert.equal(report.exitCode, 0, JSON.stringify(report));
  assert.equal(report.items[0].status, 'committed');
  assert.equal(report.items[0].clientMutationId, fixed.items[0].request.clientMutationId);
  assert.deepEqual(Buffer.from(env.calls.stage[0].bytes), bytes);
  assert.equal((await json(join(env.directory, 'delivery.json'))).value.approved, true);
  assert.equal((await env.resume()).domainWrites, 0);
  assert.equal(env.calls.submit.length, 1);
});

test('explicit resource/source binding and original actor/project are enforced before stage', async t => {
  const env = await setup(t), sourceBinding = { ...env.context.sourceBinding, knownResourceId: 'canonical-resource' };
  assert.equal((await env.prepare(['--resource-choice', 'create-new'], { sourceBinding })).error.code, 'scope-conflict');
  const plan = await prepared(env, ['--resource-id', 'canonical-resource'], { sourceBinding });
  assert.equal(plan.items[0].resourceChoice.resourceId, 'canonical-resource');
  assert.equal(env.calls.preview.at(-1).resourceHint.knownResourceId, 'canonical-resource');
  assert.equal((await env.apply(plan.planDigest)).error.code, 'scope-conflict');
  assert.equal((await env.apply(plan.planDigest, { sourceBinding, client: { ...env.client, actor: { ...env.client.actor, actorId: 'other' } } })).error.code, 'scope-conflict');
  assert.equal((await env.apply(plan.planDigest, { sourceBinding, client: { ...env.client, projectId: 'other' } })).error.code, 'scope-conflict');
  assert.equal(env.calls.stage.length, 0);
  assert.equal((await env.apply(plan.planDigest, { sourceBinding })).exitCode, 0);
});

test('real selection gap requires explicit acceptance; blocking or changed gaps stop dispatch', async t => {
  const env = await setup(t), policy = { context: 'selection', maxInlineBytes: 262144, maxCaptureBytes: 16777216 };
  const rejected = await env.prepare(['--resource-choice', 'create-new'], { policy });
  assert.equal(rejected.error.code, 'gap-acceptance-required');
  assert.equal((await env.prepare(['--resource-choice', 'create-new', '--accept-gaps'], { policy })).error.code, 'gap-acceptance-required');
  const plan = await prepared(env, ['--resource-choice', 'create-new', '--accept-gaps', '--accept-missing'], { policy });
  assert.ok(plan.items[0].gaps.some(gap => gap.code === 'full-revision-unavailable'));
  assert.ok(plan.items[0].acceptedMissingEvidenceKeys.length > 0);
  env.client.previewCapture = async () => ok({ resource: { status: 'unmatched' }, gaps: [{ code: 'missing-evidence', severity: 'blocking', description: 'Controlled new blocker', canContinue: false }] });
  assert.equal((await env.apply(plan.planDigest)).exitCode, 2);
  assert.equal(env.calls.stage.length + env.calls.submit.length, 0);
});

test('missing verifier, unavailable project and conflicting CLI flags never write', async t => {
  const env = await setup(t);
  assert.equal((await env.prepare(['--resource-choice', 'create-new'], { verifyCaptureReceipt: undefined })).error.code, 'application-required');
  assert.equal((await env.prepare(['--resource-choice', 'create-new'], { client: { ...env.client, getProject: async () => failed() } })).error.code, 'scope-unconfirmed');
  assert.equal((await env.prepare(['--resource-choice', 'create-new', '--dry-run'])).error.code, 'invalid-arguments');
  assert.equal((await runSourceCli(['import', '--resume', env.directory, '--accept-gaps'], env.context)).error.code, 'invalid-arguments');
  assert.equal(env.calls.stage.length + env.calls.submit.length, 0);
});

test('initial local persistence failure preserves existing files and sends no writes', async t => {
  const env = await setup(t);
  await mkdir(env.directory); await writeFile(join(env.directory, 'sentinel'), 'existing original');
  assert.equal((await env.prepare(['--resource-choice', 'create-new'])).exitCode, 1);
  assert.equal(await readFile(join(env.directory, 'sentinel'), 'utf8'), 'existing original');
  assert.equal(env.calls.stage.length + env.calls.submit.length, 0);
});

test('truncated journal, changed frozen bytes and changed semantic state block original plan', async t => {
  for (const defect of ['truncated', 'bytes', 'request']) {
    const env = await setup(t), plan = await prepared(env);
    if (defect === 'truncated') await writeFile(join(env.directory, 'delivery.json'), '{');
    if (defect === 'bytes') await writeFile(join(env.directory, 'bytes-0-0.bin'), 'wrong bytes');
    if (defect === 'request') await rewriteEnvelope(join(env.directory, 'delivery.json'), state => { state.approved = true; state.items[0] = { phase: 'dispatching', request: { ...JSON.parse(JSON.stringify(plan)), clientMutationId: 'replacement' } }; });
    const report = await env.apply(plan.planDigest);
    assert.equal(report.exitCode, 1, JSON.stringify(report));
    assert.equal(env.calls.stage.length + env.calls.submit.length, 0);
    assert.ok((await readFile(join(env.directory, 'plan.json'), 'utf8')).includes(plan.items[0].clientMutationId));
  }
});

test('single journal writer refuses another process without changing the lock or plan', async t => {
  const env = await setup(t), plan = await prepared(env);
  let entered, finish;
  const waiting = new Promise(resolve => { entered = resolve; }), gate = new Promise(resolve => { finish = resolve; });
  const submit = env.client.submitCapture;
  env.client.submitCapture = async request => { entered(); await gate; return submit(request); };
  const applying = env.apply(plan.planDigest);
  await waiting;
  const originalLock = await readFile(join(env.directory, 'writer.lock'), 'utf8');
  const child = childResume(env.root);
  assert.equal(child.error.code, 'journal-locked');
  assert.equal(child.domainWrites, 0);
  assert.equal(await readFile(join(env.directory, 'writer.lock'), 'utf8'), originalLock);
  finish(); assert.equal((await applying).exitCode, 0);
});

test('required stage failure, expired lease or wrong authoritative manifest never submit', async t => {
  for (const defect of ['failure', 'expiry', 'manifest', 'actor']) {
    const env = await setup(t), plan = await prepared(env), stage = env.client.stageAttachment;
    env.client.stageAttachment = async input => {
      if (defect === 'failure') return failed();
      const result = await stage(input);
      if (defect === 'expiry') result.value.receipt.expiresAt = '2000-01-01T00:00:00.000Z';
      if (defect === 'manifest') result.value.receipt.manifest.digest = `sha256:${'0'.repeat(64)}`;
      if (defect === 'actor') result.value.receipt.stageKey.mutation.actorId = 'foreign';
      return result;
    };
    assert.equal((await env.apply(plan.planDigest)).exitCode, 1);
    assert.equal(env.calls.submit.length, 0);
    const fixed = (await json(join(env.directory, 'plan.json'))).value.items[0];
    assert.ok(fixed.request.graph.evidence.some(fact => fact.state === 'acquired'));
    assert.deepEqual(fixed.request.acceptedMissingEvidenceKeys, []);
  }
});

test('response loss stops later rows; new process resolves original receipt and then continues', async t => {
  const env = await setup(t, 2), { result } = await unknown(env);
  assert.deepEqual(result.items.map(item => item.status), ['unknown', 'ready']);
  assert.equal(env.calls.submit.length, 1);
  const resumed = childResume(env.root, [...env.receipts.values()]);
  assert.equal(resumed.exitCode, 0, JSON.stringify(resumed));
  assert.deepEqual(resumed.items.map(item => item.clientMutationId), result.items.map(item => item.clientMutationId));
  assert.deepEqual(resumed.items.map(item => item.status), ['committed', 'committed']);
});

test('receipt absence/expiry/unavailability and external match remain unknown without replay', async t => {
  for (const status of ['not-found', 'expired', 'unavailable', 'found-wrong-signature']) {
    const env = await setup(t), { result } = await unknown(env);
    env.client.lookupReceipt = async key => ok(status === 'found-wrong-signature' ? { status: 'found', receipt: { ...env.receipts.get(key.clientMutationId), requestSignature: 'bad' } } : { status, key, ...(status === 'unavailable' ? { reason: 'offline' } : {}) });
    env.client.lookupExternalRecord = async key => ok({ status: 'found', key, annotationId: 'exists', importedVersion: 1, state: 'active', fingerprint: 'opaque', signatureVersion: 'external-import/1' });
    const report = await env.resume();
    assert.equal(report.exitCode, 3);
    assert.equal(report.domainWrites, 0);
    assert.match(report.items[0].reason, /Product semantic reconciliation/);
    assert.equal(report.items[0].clientMutationId, result.items[0].clientMutationId);
    assert.equal(env.calls.submit.length, 1);
  }
});

test('authoritative safe replay preserves original key/body/bytes while refreshing stage handles', async t => {
  const env = await setup(t), { result } = await unknown(env), first = env.calls.submit[0];
  env.stages.clear();
  env.client.lookupReceipt = async key => ok({ status: 'not-found', key, replaySafeUntil: '2099-01-01T00:00:00.000Z' });
  const report = await env.resume();
  assert.equal(report.exitCode, 0, JSON.stringify(report));
  assert.equal(report.items[0].clientMutationId, result.items[0].clientMutationId);
  assert.equal(env.calls.submit.length, 2);
  assert.deepEqual({ ...env.calls.submit[1], stages: [] }, { ...first, stages: [] });
  assert.notEqual(env.calls.submit[1].stages[0].stageId, first.stages[0].stageId);
  assert.deepEqual(env.calls.stage[0].bytes, env.calls.stage[1].bytes);
});

test('safe replay lease expiration before dispatch and rejection of a retry preserve unknown', async t => {
  for (const defect of ['expired-during-stage', 'rejected']) {
    const env = await setup(t); await unknown(env);
    let now = Date.now(); const clock = t.mock.method(Date, 'now', () => now);
    env.client.lookupReceipt = async key => ok({ status: 'not-found', key, replaySafeUntil: new Date(now + 1000).toISOString() });
    if (defect === 'expired-during-stage') { env.stages.clear(); const stage = env.client.stageAttachment; env.client.stageAttachment = async input => { const result = await stage(input); now += 2000; return result; }; }
    else env.client.submitCapture = async () => ({ status: 'rejected', error: { kind: 'application', code: 'resource-conflict', message: 'Controlled conflict', retryable: false } });
    const report = await env.resume();
    assert.equal(report.exitCode, 3, JSON.stringify(report));
    assert.equal(report.items[0].status, 'unknown');
    clock.mock.restore();
  }
});

test('unverifiable returned or stored receipt never emits committed or exposes its receipt', async t => {
  for (const defect of ['wrong-signature', 'throw', 'wrong-success-value', 'wrong-key', 'stored']) {
    const env = await setup(t), plan = await prepared(env);
    if (defect === 'stored') {
      assert.equal((await env.apply(plan.planDigest)).exitCode, 0);
      await rewriteEnvelope(join(env.directory, 'delivery.json'), state => { state.items[0].receipt.requestSignature = 'bad'; });
    } else if (defect === 'wrong-key') {
      const submit = env.client.submitCapture; env.client.submitCapture = async request => { const result = await submit(request); result.receipt.key.actorId = 'other'; return result; };
    } else env.context.verifyCaptureReceipt = () => { if (defect === 'throw') throw new Error('broken verifier'); return defect === 'wrong-success-value' ? ok(true) : { ok: false }; };
    const report = defect === 'stored' ? await env.resume() : await env.apply(plan.planDigest);
    assert.equal(report.exitCode, 3, JSON.stringify(report));
    assert.equal(report.items[0].status, 'unknown');
    assert.equal(report.items[0].receipt, undefined);
  }
});

test('local confirmation persistence failure after response stays unknown and recovers by original receipt', async t => {
  const env = await setup(t), plan = await prepared(env), submit = env.client.submitCapture;
  env.client.submitCapture = async request => {
    const result = await submit(request);
    await rename(join(env.directory, 'delivery.json'), join(env.directory, 'delivery-original.json'));
    await mkdir(join(env.directory, 'delivery.json'));
    return result;
  };
  const report = await env.apply(plan.planDigest);
  assert.equal(report.exitCode, 3);
  assert.equal(report.items[0].status, 'unknown');
  assert.equal(report.items[0].receipt, undefined);
  await rm(join(env.directory, 'delivery.json'), { recursive: true });
  await rename(join(env.directory, 'delivery-original.json'), join(env.directory, 'delivery.json'));
  assert.equal((await env.resume()).exitCode, 0);
  assert.equal(env.calls.submit.length, 1);
});

test('cancellation before dispatch writes nothing; cancellation after dispatch stops batch as unknown', async t => {
  const env = await setup(t, 2), plan = await prepared(env), cancelled = new AbortController();
  cancelled.abort();
  const before = await env.apply(plan.planDigest, { signal: cancelled.signal });
  assert.equal(before.exitCode, 130);
  assert.equal(before.domainWrites, 0);
  const abort = new AbortController();
  env.client.submitCapture = async request => { env.calls.submit.push(request); abort.abort(); return new Promise(() => {}); };
  const after = await env.apply(plan.planDigest, { signal: abort.signal });
  assert.equal(after.exitCode, 3);
  assert.deepEqual(after.items.map(item => item.status), ['unknown', 'ready']);
  assert.equal(env.calls.submit.length, 1);
});

test('SIGKILL after dispatch preserves request; explicit dead-owner unlock then restart recovers', async t => {
  const env = await setup(t), plan = await prepared(env);
  const source = `${childImports} const env=contextFor(process.argv[1]); const submit=env.client.submitCapture; env.client.submitCapture=async request=>{const result=await submit(request); await writeFile(join(process.argv[1],'controlled-receipt.json'),JSON.stringify(result.receipt)); console.log('DISPATCHED'); await new Promise(()=>{setInterval(()=>{},1000);});}; await runSourceCli(['import','--apply-plan',join(process.argv[1],'plan'),'--confirm',process.argv[2]],env.context);`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', source, env.root, plan.planDigest], { stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); });
  const checkpoint = await once(child.stdout, 'data');
  assert.match(checkpoint[0].toString(), /DISPATCHED/);
  child.kill('SIGKILL'); await once(child, 'exit');
  const retained = (await json(join(env.directory, 'delivery.json'))).value;
  assert.equal(retained.items[0].phase, 'dispatching');
  assert.equal((await env.resume()).error.code, 'journal-locked');
  assert.equal((await json(join(env.directory, 'writer.lock'))).pid, child.pid);
  await unlink(join(env.directory, 'writer.lock')); // Explicit test operator action after observing exit.
  const recovered = childResume(env.root, [await json(join(env.root, 'controlled-receipt.json'))]);
  assert.equal(recovered.exitCode, 0, JSON.stringify(recovered));
  assert.equal(recovered.domainWrites, 0);
  assert.equal(recovered.items[0].clientMutationId, plan.items[0].clientMutationId);
  assert.ok(!(await readdir(env.directory)).some(name => name.endsWith('.tmp') || name === 'writer.lock'));
});


test('deterministic rejection retains reason/key and ordered batch continues, without retrying rejected rows', async t => {
  const env = await setup(t, 2), plan = await prepared(env), submit = env.client.submitCapture;
  env.client.submitCapture = async request => request.clientMutationId === plan.items[0].clientMutationId
    ? { status: 'rejected', error: { kind: 'application', code: 'resource-conflict', message: 'Explicit resource conflict', retryable: false } }
    : submit(request);
  const applied = await env.apply(plan.planDigest);
  assert.equal(applied.exitCode, 2, JSON.stringify(applied));
  assert.deepEqual(applied.items.map(item => item.status), ['rejected', 'committed']);
  assert.match(applied.items[0].reason, /resource-conflict/);
  const resumed = await env.resume();
  assert.equal(resumed.exitCode, 2);
  assert.equal(resumed.domainWrites, 0);
  assert.equal(resumed.items[0].clientMutationId, plan.items[0].clientMutationId);
});

test('literal input values resembling control flags stay literal in preview and prepare', async t => {
  const env = await setup(t);
  const input = ['--format', 'text', '--input', join(env.root, 'text-0.txt'), '--provider', 'native.notes', '--collection', 'test', '--record-id', 'literal', '--resource-key', 'doc', '--revision-key', 'rev', '--label', 'Label', '--body', '--prepare'];
  const preview = await runSourceCli(['import', '--dry-run', ...input], env.context);
  assert.equal(preview.reportVersion, 'icomment.cli-preview/1');
  assert.equal(preview.items[0].body, '--prepare');
  const report = await runSourceCli(['import', '--prepare', ...input, '--plan', env.directory, '--resource-choice', 'create-new'], env.context);
  assert.equal(report.exitCode, 0, JSON.stringify(report));
  assert.equal(report.items[0].body, '--prepare');
});
