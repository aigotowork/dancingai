import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {assertFullReceipt} from './candidate.mjs';
import {assertLivePublic} from './live-evidence.mjs';

const runCommand = promisify(execFile);
const devOrigin = 'https://dancingai-dev.aigotowork.work';

export async function readHostedArchive(repository, artifact) {
  const directory = await mkdtemp(join(tmpdir(), 'dancingai-verified-receipt-'));
  try {
    const {stdout: bytes} = await runCommand('gh', ['api', 'repos/' + repository + '/actions/artifacts/' + artifact.id + '/zip'],
      {encoding: 'buffer', timeout: 25_000, maxBuffer: 64 * 1024});
    assert.equal('sha256:' + createHash('sha256').update(bytes).digest('hex'), artifact.digest, 'Hosted receipt archive digest differs');
    const file = join(directory, 'receipt.zip');
    await writeFile(file, bytes, {flag: 'wx', mode: 0o600});
    const options = {encoding: 'utf8', timeout: 5000, maxBuffer: 64 * 1024};
    const {stdout: contents} = await runCommand('unzip', ['-Z1', file], options);
    assert.equal(contents.trim(), 'hosted-release-receipt.json', 'Hosted proof archive has unexpected files');
    const {stdout: receipt} = await runCommand('unzip', ['-p', file, 'hosted-release-receipt.json'], options);
    return JSON.parse(receipt);
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
}

export async function verifyHostedDevProof({api, repository, sha, tree, run, attempt, mergedAt},
  {readArchive = readHostedArchive, assertPublic = assertLivePublic} = {}) {
  const buildId = sha + '-' + run + '-' + attempt;
  const artifacts = await api('actions/runs/' + run + '/artifacts', {}, 'artifacts');
  const matching = artifacts.filter(item => item.name === 'hosted-release-receipt-' + buildId);
  assert.equal(matching.length, 1, 'Missing or ambiguous receipt for the successful dev run attempt');
  const [artifact] = matching;
  assert.ok(Number.isSafeInteger(artifact.id) && artifact.id > 0 && artifact.expired === false &&
    /^sha256:[a-f0-9]{64}$/.test(artifact.digest) &&
    Number.isFinite(Date.parse(artifact.created_at)) &&
    (!mergedAt || Date.parse(artifact.created_at) <= Date.parse(mergedAt)),
  'Hosted receipt is expired, incomplete or did not predate the merge');
  const receipt = assertFullReceipt(await readArchive(repository, artifact), {
    sha, tree, run: String(run), attempt: String(attempt), buildId, target: 'dev', requireDevProbe: true,
  });
  await assertPublic(receipt, devOrigin + '/');
  return receipt;
}
