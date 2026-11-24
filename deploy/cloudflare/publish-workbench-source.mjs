/** Publish the exact Workbench candidate after its scripts are live at the canonical URLs. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout} from 'node:timers/promises';
import {bundledWorkbenchDirectory} from '@dancingai/api/workbench/assets';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {createServiceLayout, projectEndpoint} from '@dancingai/api/service/fetch';
import {collectSourceBuild, publishSourceBuild} from '../../scripts/publish-source-build.mjs';

export function collectWorkbenchSource({endpoint, projectId, buildId, output = bundledWorkbenchDirectory(), commit}) {
  const layout = createServiceLayout(endpoint);
  return collectSourceBuild({projectId, buildId, commit, assetsBase: layout.origin + layout.uiAssetsPath,
    output: join(output, 'assets'), sourceRoot: fileURLToPath(new URL('../../', import.meta.url)), sourcePaths: 'project-relative'});
}

async function verifyScripts(publication) {
  const request = url => fetch(url, {redirect: 'error', signal: AbortSignal.timeout(10_000)});
  const scripts = publication.scripts;
  for (let index = 0; index < scripts.length; index += 8) {
    await Promise.all(scripts.slice(index, index + 8).map(async script => {
      const response = await request(script.url);
      assert.equal(response.status, 200, script.url);
      assert.equal(createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex'), script.sha256, script.url);
    }));
  }
  assert.equal((await request(scripts[0].url + '.map')).status, 404, 'The deployed Workbench must keep maps private');
}

export async function publishWorkbenchSource({endpoint, projectId, buildId, commit, output, token}) {
  assert.ok(endpoint && projectId && buildId && token, 'Set the release endpoint, project, build ID and project manage credential');
  const project = projectEndpoint(endpoint, projectId);
  const publication = await collectWorkbenchSource({endpoint, projectId, buildId, commit, output});
  for (let attempt = 1; ; attempt++) {
    try {await verifyScripts(publication); break;}
    catch (error) {if (attempt === 12) throw error; await setTimeout(5000);}
  }
  const receipt = await publishSourceBuild({endpoint: project, token, publication});
  const client = await openFeedbackClient({endpoint: project, headers: {authorization: 'Bearer ' + token}});
  const catalogue = await client.readSourceBuilds({buildId});
  assert.ok(catalogue.state === 'available' && catalogue.items.length === 1 && catalogue.items[0].scripts === receipt.scripts,
    'Published build is missing from the project catalogue');
  return receipt;
}

if (import.meta.main) {
  const {DANCINGAI_WORKER_ENDPOINT: endpoint, DANCINGAI_VERIFY_SELF_PROJECT: projectId, DANCINGAI_WORKBENCH_OUTPUT: output,
    DANCINGAI_WORKBENCH_BUILD_ID: buildId, DANCINGAI_RELEASE_SHA: commit = process.env.GITHUB_SHA, DANCINGAI_SOURCE_BUILD_TOKEN: token} = process.env;
  console.log(JSON.stringify(await publishWorkbenchSource({endpoint, projectId, buildId, commit, output, token})));
}
