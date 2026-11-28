import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFile, readdir, mkdir, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {requiredJourneys} from './registry.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const git = (...args) => execFileSync('git', args, {cwd: root, encoding: 'utf8'}).trim();
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const format = 'dancingai-hosted-release-v1';
const isSha = /^[a-f0-9]{40}$/;
const isDigest = /^[a-f0-9]{64}$/;
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const buildIdFor = ({sha, run, attempt}) => sha + '-' + run + '-' + attempt;

async function inventory(root, prefix = '') {
  let files = [];
  for (const entry of await readdir(join(root, prefix), {withFileTypes: true})) {
    const path = prefix ? prefix + '/' + entry.name : entry.name;
    if (entry.isDirectory()) files = files.concat(await inventory(root, path));
    else {
      assert.ok(entry.isFile(), 'Candidate contains nonregular file: ' + path);
      files.push([path, hash(await readFile(join(root, path)))]);
    }
  }
  return files.sort(([a], [b]) => a < b ? -1 : a === b ? 0 : 1);
}

export function loadCandidate(env = process.env) {
  const sha = git('rev-parse', 'HEAD'), tree = git('rev-parse', 'HEAD^{tree}');
  assert.equal(env.DANCINGAI_RELEASE_SHA, sha, 'Candidate must use the checked-out SHA');
  const run = env.GITHUB_RUN_ID ?? 'local', attempt = env.GITHUB_RUN_ATTEMPT ?? '1';
  const buildId = env.DANCINGAI_WORKBENCH_BUILD_ID;
  assert.equal(buildId, buildIdFor({sha, run, attempt}));
  assert.ok(env.DANCINGAI_FROZEN_WORKER, 'Point DANCINGAI_FROZEN_WORKER to the Wrangler dry-run worker.js');
  const workerEntry = resolve(env.DANCINGAI_FROZEN_WORKER);
  const assetsDir = resolve(env.DANCINGAI_WORKER_ASSETS ?? join(root, 'deploy/cloudflare/dist/assets'));
  const privateWorkbenchDir = resolve(env.DANCINGAI_WORKBENCH_OUTPUT ?? join(root, 'packages/api/assets/workbench/bundled'));
  return Object.freeze({sha, tree, run, attempt, buildId, workerEntry, assetsDir, privateWorkbenchDir,
    target: env.DANCINGAI_HOSTED_TARGET ?? 'local'});
}

export async function fingerprint(candidate) {
  const assets = await inventory(candidate.assetsDir);
  const asset = name => {
    const found = assets.find(([path]) => path === name);
    assert.ok(found, 'Missing staged asset: ' + name);
    return found[1];
  };
  assert.ok(!assets.some(([name]) => name.endsWith('.map')), 'Maps must not be staged');
  const index = (await readFile(join(candidate.assetsDir, 'ui/index.html'), 'utf8'));
  const entry = index.match(/<script\b[^>]*\btype="module"[^>]*\bsrc="(?:\.\/|\/ui\/)?(assets\/[^"]+)"/)?.[1];
  assert.ok(entry, 'Missing staged Workbench entry');
  const workbench = (await inventory(candidate.privateWorkbenchDir)).filter(([name]) => name.startsWith('assets/') && /\.(?:js|js\.map)$/.test(name));
  assert.ok(workbench.some(([name]) => name.endsWith('.map')), 'Missing private maps');
  for (const [name, digest] of workbench.filter(([name]) => name.endsWith('.js'))) assert.equal(asset('ui/' + name), digest);
  assert.ok((await readFile(join(candidate.assetsDir, 'ui', entry))).includes(candidate.buildId), 'Staged Workbench build stamp differs');
  return {worker: hash(await readFile(candidate.workerEntry)), assets: hash(JSON.stringify(assets)),
    workbench: {entry: 'ui/' + entry, js: asset('ui/' + entry), private: hash(JSON.stringify(workbench))},
    extension: asset('tools/dancingai-browser-extension.zip'), cli: asset('tools/dancingai-v5.mjs'), reactVite: asset('tools/dancingai-react-vite.zip'), browser: asset('dancingai.js')};
}

export function candidateReceipt(candidate, digests, checks) {
  const {sha, tree, run, attempt, buildId, target} = candidate;
  return {format, sha, tree, run, attempt, buildId, target, digests, checks};
}

export function assertFullReceipt(receipt, expected) {
  assert.equal(receipt.format, format);
  for (const key of ['sha', 'tree', 'run', 'attempt', 'buildId', 'target']) {
    if (key in expected) assert.equal(receipt[key], expected[key], 'Wrong receipt ' + key);
  }
  assert.ok(isSha.test(receipt.sha) && isSha.test(receipt.tree));
  assert.equal(receipt.buildId, buildIdFor(receipt));
  const {digests} = receipt;
  for (const key of ['worker', 'assets', 'extension', 'cli', 'browser']) assert.match(digests[key], isDigest);
  // Older recovery receipts predate the kit; every new fingerprint includes it.
  if (digests.reactVite !== undefined) assert.match(digests.reactVite, isDigest);
  for (const key of ['js', 'private']) assert.match(digests.workbench[key], isDigest);
  assert.match(digests.workbench.entry, /^ui\/assets\/[\w.-]+\.js$/);
  assert.deepEqual(Object.keys(receipt.checks).sort(), requiredJourneys, 'Required journey receipt set is incomplete');
  for (const id of requiredJourneys) assert.equal(receipt.checks[id], 'pass', 'Required user journey did not pass: ' + id);
  if (expected.requireDevProbe) {
    const deployed = receipt.deployed;
    assert.ok(deployed, 'Missing live deployment and authorized synthetic review');
    assert.match(deployed.id, uuid);
    assert.match(deployed.version, uuid);
    assert.equal(deployed.origin, 'https://dancingai-dev.aigotowork.work');
    assert.equal(deployed.publicReadOnly, 'pass');
    assert.equal(deployed.syntheticReadOnly, 'pass', 'An authorized synthetic dev read is required to promote');
  }
  return receipt;
}

export async function writeReceipt(file, receipt) {
  await mkdir(resolve(file, '..'), {recursive: true});
  await writeFile(file, JSON.stringify(receipt, null, 2) + '\n', {mode: 0o600});
}

if (import.meta.main) {
  const candidate = loadCandidate();
  const file = process.argv[2];
  assert.ok(file, 'Usage: node deploy/cloudflare/journeys/candidate.mjs RECEIPT');
  const receipt = assertFullReceipt(JSON.parse(await readFile(file, 'utf8')), candidate);
  assert.deepEqual(await fingerprint(candidate), receipt.digests, 'Frozen candidate changed after journey verification');
}
