/** Cloudflare and the live Workbench must agree before production mutation. */
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {currentRelease, requireProof, sha, uuid} from './release-policy.mjs';

const stampName = 'dancingai-workbench-build';
const buildIdPattern = /^[0-9a-f]{40}-[1-9][0-9]*-[1-9][0-9]*$/;
const releaseMessagePattern = /^GitHub ([0-9a-f]{40})(?:-([1-9][0-9]*-[1-9][0-9]*))?$/;

export function stampProductionBuild(html, releaseSha, buildId) {
  requireProof(sha(releaseSha) && buildIdPattern.test(buildId) && buildId.startsWith(releaseSha + '-'),
    'Cannot stage the Workbench without its original production build identity.');
  requireProof(html.includes('</head>') && !html.includes(stampName), 'Unexpected Workbench index when staging production.');
  return html.replace('</head>', '<meta name="' + stampName + '" content="' + buildId + '"></head>');
}

export function liveBuildId(html, {serverId, endpoint}) {
  const bootstrap = html.match(/<script type="application\/json" id="inspection-service-bootstrap">([^<]+)<\/script>/);
  requireProof(bootstrap, 'The live Workbench bootstrap is missing.');
  let data;
  try {data = JSON.parse(bootstrap[1]);} catch {throw new Error('The live Workbench bootstrap is invalid.');}
  requireProof(data?.server?.id === serverId && data.endpoint === endpoint, 'The live Workbench is not the configured service.');

  const stamps = [...html.matchAll(/<meta name="dancingai-workbench-build" content="([^"]+)">/g)];
  requireProof((stamps.length === 0 && !html.includes(stampName)) ||
    (stamps.length === 1 && buildIdPattern.test(stamps[0][1])), 'The live Workbench build identity is ambiguous.');
  return stamps[0]?.[1];
}

export function singleLiveVersion(deployment) {
  const versions = deployment?.versions;
  requireProof(uuid(deployment?.id) && Array.isArray(versions) && versions.length === 1 &&
    versions[0]?.percentage === 100 && uuid(versions[0].version_id),
  'Production traffic is unknown or mixed; expected exactly one Worker version at 100%.');
  return {deployment: deployment.id, version: versions[0].version_id};
}

export function verifyPriorWorker({input, deployment, version, build, bootstrapVersion}) {
  const live = singleLiveVersion(deployment);
  requireProof(version?.id === live.version, 'Cloudflare version details do not match the active deployment.');
  const annotation = version.annotations?.['workers/message'];
  const message = releaseMessagePattern.exec(annotation);
  requireProof(!annotation?.startsWith('GitHub ') || message, 'The active Worker has an unrecognized GitHub release annotation.');
  const recordedSha = message?.[1], recordedBuild = message?.[2] && recordedSha + '-' + message[2];
  if (recordedSha === input.merge || build?.startsWith(input.merge + '-')) {
    requireProof(recordedBuild && build === recordedBuild && recordedSha === input.merge,
      'The intended merge may already be serving, but its original build identity does not match. Stop and reconcile the original run.');
    throw new Error('The intended merge already serves as Worker ' + live.version + ' (original Workbench ' +
      build + '). Stop deployment; use only that run’s original artifact to recover any missing maps or receipt.');
  }
  requireProof(recordedSha === input.priorMain || (!recordedSha && uuid(bootstrapVersion) && live.version === bootstrapVersion),
    'The active Worker cannot be tied to prior main or to the approved legacy version.');
  requireProof(build === recordedBuild,
    'The active Worker version and the served Workbench do not agree on the prior build.');
  if (input.priorWorker) requireProof(live.deployment === input.priorWorker.deployment && live.version === input.priorWorker.version,
    'The live Worker deployment or version differs from the coordinator’s prior-state proof.');
  return live;
}

function wranglerJson(args, config) {
  try {
    return JSON.parse(execFileSync('pnpm', ['exec', 'wrangler', ...args, '--config', config, '--env=', '--json'],
      {encoding: 'utf8', timeout: 30_000, stdio: ['ignore', 'pipe', 'pipe']}));
  } catch {
    throw new Error('Wrangler could not prove the production Worker state.');
  }
}

async function proveLiveWorker(input, env) {
  const {WRANGLER_CONFIG: config, WRANGLER_ENV: environment, CLOUDFLARE_API_TOKEN: token,
    DANCINGAI_WORKER_ENDPOINT: endpoint, SERVER_ID: serverId,
    DANCINGAI_SOURCE_MAP_BOOTSTRAP_VERSION: bootstrapVersion} = env;
  requireProof(environment === '' && config && token?.trim(), 'Production Worker proof requires the configured production target and token.');
  const deployment = wranglerJson(['deployments', 'status'], config);
  const live = singleLiveVersion(deployment);
  const version = wranglerJson(['versions', 'view', live.version], config);
  const ui = new URL('ui/', endpoint);
  requireProof(ui.protocol === 'https:', 'The live Workbench proof requires HTTPS.');
  ui.searchParams.set('release-proof', randomUUID());
  const response = await fetch(ui, {redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(12_000)})
    .catch(() => {throw new Error('Could not read the live Workbench.');});
  requireProof(response.ok && response.headers.get('content-type')?.startsWith('text/html'), 'Could not read the live Workbench.');
  const build = liveBuildId(await response.text(), {serverId, endpoint});
  return verifyPriorWorker({input, deployment, version, build, bootstrapVersion});
}

if (import.meta.main) {
  try {
    const [phase, receiptFile] = process.argv.slice(2);
    requireProof(receiptFile && ['observe', 'confirm'].includes(phase), 'Specify the production proof phase and receipt path.');
    const {input} = currentRelease();
    requireProof(input.mode !== 'review', 'The production Worker proof requires a merged release PR.');
    const receipt = await proveLiveWorker(input, process.env);
    if (phase === 'observe') writeFileSync(receiptFile, JSON.stringify(receipt), {flag: 'wx'});
    else {
      const prior = JSON.parse(readFileSync(receiptFile, 'utf8'));
      requireProof(receipt.deployment === prior.deployment && receipt.version === prior.version,
        'The live Worker changed during production admission. Stop and reconcile before retrying.');
    }
    console.log(JSON.stringify({phase, ...receipt}));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
