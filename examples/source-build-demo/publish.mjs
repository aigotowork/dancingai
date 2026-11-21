/** Build this small release and publish its maps to the existing Playground service. */
import {randomBytes} from 'node:crypto';
import {cp, mkdir, mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build, loadEnv} from 'vite';
import {openFeedbackClient, sourceBuildSchema} from '@dancingai/api/feedback';
import {collectSourceBuild, publishSourceBuild} from '../../scripts/publish-source-build.mjs';

const [address, projectId = 'dancingai-development', buildId = 'demo-' + randomBytes(4).toString('hex')] = process.argv.slice(2);
if (!address) throw new Error('Usage: node examples/source-build-demo/publish.mjs ENDPOINT [PROJECT_ID] [BUILD_ID]');
sourceBuildSchema.parse({projectId, buildId});
const root = fileURLToPath(new URL('.', import.meta.url));
const playground = fileURLToPath(new URL('../../playground/', import.meta.url));
const endpoint = new URL(address);
const token = loadEnv('development', playground, 'DANCINGAI_SOURCE_BUILD_TOKEN').DANCINGAI_SOURCE_BUILD_TOKEN;
if (!token) throw new Error('Set DANCINGAI_SOURCE_BUILD_TOKEN or configure playground/.env.local.');
const client = await openFeedbackClient({endpoint: endpoint.href});
const before = await client.readSourceBuilds({spaceId: projectId, buildId});
if (before.state !== 'available' || before.projectId !== projectId) throw new Error('The selected service workspace does not have this publication registry.');

const base = '/source-build-demo/' + buildId + '/';
const assetsBase = new URL(base, endpoint).href;
const output = await mkdtemp(join(tmpdir(), 'dancingai-demo-build-'));
try {
  await build({root, configFile: false, base, publicDir: false, define: {
    __SOURCE_BUILD_DEMO__: JSON.stringify({endpoint: endpoint.href, projectId, buildId}),
  }, build: {outDir: output, emptyOutDir: false, sourcemap: 'hidden'}});
  const publication = await collectSourceBuild({projectId, buildId, assetsBase, output, sourceRoot: root});
  const receipt = await publishSourceBuild({endpoint: endpoint.href, token, publication});
  const after = await client.readSourceBuilds({spaceId: projectId, buildId});
  if (after.state !== 'available' || after.items[0]?.scripts !== receipt.scripts) throw new Error('The publication is absent from the Workbench catalogue.');
  const publicRoot = join(playground, 'public', 'source-build-demo');
  await mkdir(publicRoot, {recursive: true});
  await cp(output, join(publicRoot, buildId), {recursive: true, filter: path => !path.endsWith('.map')});
  const workbench = new URL('ui/#/source-builds?' + new URLSearchParams({space: projectId, build: buildId}), endpoint).href;
  console.log(JSON.stringify({receipt, build: after.items[0], page: assetsBase + 'index.html', workbench}, null, 2));
} finally {await rm(output, {recursive: true, force: true});}
