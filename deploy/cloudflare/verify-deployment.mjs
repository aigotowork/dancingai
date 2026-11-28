import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout} from 'node:timers/promises';
import {liveBuildId} from './production-worker.mjs';
import {BROWSER_EXTENSION_FILENAME, BROWSER_EXTENSION_SUFFIX, createServiceLayout, projectEndpoint, PROJECT_CLI_FILENAME, PROJECT_CLI_SUFFIX, PROJECT_CLI_INSTALLER_SUFFIX, PROJECT_SDK_PREVIEW_SUFFIX, REACT_VITE_FILENAME, REACT_VITE_SUFFIX, SERVICE_PROTOCOL} from '@dancingai/api/service/fetch';

export async function verifyDeployment({origin, endpoint = origin + '/', serverId, expectedProjectId, selfFeedbackProject, stagedAssets, productionBuild}) {
  const layout = createServiceLayout(endpoint);
  origin = layout.origin;
  async function request(path, status = 200, method = 'GET', headers) {
    const response = await fetch(origin + path, {method, headers, redirect: 'manual', signal: AbortSignal.timeout(10000)});
    assert.equal(response.status, status, path);
    return response;
  }
  const projectPath = projectId => new URL(projectEndpoint(layout.endpoint, projectId)).pathname;
  async function verifyProject(projectId) {
    const path = projectPath(projectId);
    await request(path + 'service.json', 401);
    const files = ['dancingai.js', PROJECT_CLI_SUFFIX, PROJECT_CLI_INSTALLER_SUFFIX, PROJECT_SDK_PREVIEW_SUFFIX, REACT_VITE_SUFFIX,
      'llms.txt', 'docs/guides/agent-onboarding.md', 'docs/guides/project-quickstart.md', 'docs/guides/project-cli.md', 'docs/guides/react-vite.md'];
    const digest = bytes => createHash('sha256').update(bytes).digest('hex');
    for (const file of files) {
      const response = await request(path + file);
      if (file === 'dancingai.js' || file === PROJECT_CLI_SUFFIX) assert.match(response.headers.get('content-type') ?? '', /javascript/);
      if (file === PROJECT_CLI_SUFFIX) assert.equal(response.headers.get('content-disposition'), `attachment; filename="${PROJECT_CLI_FILENAME}"`);
      const body = Buffer.from(await response.arrayBuffer());
      if (file === REACT_VITE_SUFFIX) {
        assert.equal(response.headers.get('content-type'), 'application/zip');
        assert.equal(response.headers.get('content-disposition'), 'attachment; filename="' + REACT_VITE_FILENAME + '"');
        assert.equal(body.readUInt32LE(0), 0x04034b50);
      }
      assert.ok(body.length, `Empty project asset: ${file}`);
      if (stagedAssets) assert.equal(digest(body), digest(await readFile(join(stagedAssets, file))), `Deployed asset differs from this build: ${file}`);
    }
  }
  const zip = await request(layout.basePath + BROWSER_EXTENSION_SUFFIX);
  assert.equal(zip.headers.get('content-type'), 'application/zip');
  assert.equal(zip.headers.get('content-disposition'), 'attachment; filename="' + BROWSER_EXTENSION_FILENAME + '"');
  const bytes = Buffer.from(await zip.arrayBuffer());
  assert.equal(bytes.readUInt32LE(0), 0x04034b50);
  if (stagedAssets) assert.deepEqual(bytes, await readFile(join(stagedAssets, BROWSER_EXTENSION_SUFFIX)));
  const descriptor = await (await request(layout.descriptorPath)).json();
  assert.equal(descriptor.protocol, SERVICE_PROTOCOL);
  assert.equal(descriptor.mode, 'managed');
  assert.equal(descriptor.endpoint, layout.endpoint);
  assert.equal(descriptor.server.id, serverId);

  const ui = await (await request(layout.uiPath)).text();
  if (productionBuild) assert.equal(liveBuildId(ui, {serverId, endpoint: layout.endpoint}), productionBuild,
    'The production Workbench build differs from the deployed candidate');
  const bootstrap = ui.match(/<script type="application\/json" id="inspection-service-bootstrap">([^<]+)<\/script>/);
  assert.ok(bootstrap, 'Missing Workbench bootstrap');
  const data = JSON.parse(bootstrap[1]);
  assert.equal(data.server.id, serverId);
  assert.equal(data.endpoint, descriptor.endpoint);
  assert.equal(data.protocol, SERVICE_PROTOCOL);

  if (selfFeedbackProject !== undefined) assert.equal(data.selfFeedbackEndpoint,
    selfFeedbackProject ? projectEndpoint(layout.endpoint, selfFeedbackProject) : undefined, 'Workbench feedback destination differs from this environment');
  if (selfFeedbackProject && selfFeedbackProject !== expectedProjectId) await verifyProject(selfFeedbackProject);

  const moduleEntry = ui.match(/<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"/);
  assert.ok(moduleEntry, 'Missing Workbench module');
  const moduleUrl = new URL(moduleEntry[1], origin + layout.uiPath);
  assert.equal(moduleUrl.origin, origin);
  assert.ok(moduleUrl.pathname.startsWith(layout.uiAssetsPath));
  const moduleResponse = await request(moduleUrl.pathname, 200, 'HEAD');
  assert.match(moduleResponse.headers.get('content-type') ?? '', /javascript/);

  // Account admins can disable projects or change their origins; CI checks the account boundary.
  if (data.accounts === true) {
    assert.equal(data.access.mode, 'session');
    await request(layout.basePath + 'account/me', 401);
    await request(layout.basePath + 'account/projects', 401);
    if (expectedProjectId) await verifyProject(expectedProjectId);
    return expectedProjectId || selfFeedbackProject || undefined;
  }

  const callerOrigin = 'https://deployment-check.example';
  const projectId = expectedProjectId ?? 'reading-room';
  const project = projectPath(projectId);
  const restricted = await request(project + 'service.json', 401, 'GET', {origin: callerOrigin});
  assert.equal(restricted.headers.get('access-control-allow-origin'), callerOrigin);
  const preflight = await request(project + 'api/v1/feedback-service/attachment-upload', 204, 'OPTIONS', {
    origin: callerOrigin,
    'access-control-request-method': 'POST',
    'access-control-request-headers': 'authorization,x-feedback-upload',
  });
  assert.equal(preflight.headers.get('access-control-allow-origin'), callerOrigin);
  await verifyProject(projectId);
  return projectId;
}

if (import.meta.main) {
  const [address, serverId] = process.argv.slice(2);
  assert.ok(address && serverId, 'Usage: node deploy/cloudflare/verify-deployment.mjs HTTPS_ENDPOINT SERVER_ID');
  const layout = createServiceLayout(address.endsWith('/') ? address : address + '/');
  assert.ok(layout.origin.startsWith('https://'));
  const expectedProjectId = process.env.DANCINGAI_EXPECTED_PROJECT_ID || undefined;
  const productionBuild = process.env.DANCINGAI_STAMP_PRODUCTION_BUILD === '1' ? process.env.DANCINGAI_WORKBENCH_BUILD_ID : undefined;
  if (expectedProjectId) projectEndpoint(layout.endpoint, expectedProjectId);
  for (let attempt = 1; ; attempt++) {
    try {
      const projectId = await verifyDeployment({endpoint: layout.endpoint, serverId, expectedProjectId, selfFeedbackProject: process.env.DANCINGAI_VERIFY_SELF_PROJECT, stagedAssets: process.env.DANCINGAI_VERIFY_ASSETS, productionBuild});
      console.log(`Verified ${serverId} at ${layout.origin}${layout.uiPath}` + (projectId ? ` and public onboarding assets for ${projectId}` : ' (account health; no project selected)'));
      break;
    } catch (error) {
      if (attempt === 12) throw error;
      console.log(`Attempt ${attempt}: ${error.message}; waiting for the deployment to propagate`);
      await setTimeout(5000);
    }
  }
}
