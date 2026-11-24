/** Publish the exact Workbench candidate after its scripts are live at the canonical URLs. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout} from 'node:timers/promises';
import {bundledWorkbenchDirectory} from '@dancingai/api/workbench/assets';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {createServiceLayout, projectEndpoint} from '@dancingai/api/service/fetch';
import {collectSourceBuild, publishSourceBuild} from '../../scripts/publish-source-build.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// Rolldown can emit runtime helpers and import-only facades with no source positions to map.
function isGeneratedOnlyScript(name, code) {
  return /^(?:preload-helper|rolldown-runtime)-[\w-]+\.js$/.test(name) ||
    /^(?:\s*import\s*["']\.\/[\w.-]+\.js["'];\s*)+$/.test(code);
}

export async function readWorkbenchSourceCandidate({endpoint, projectId, buildId, output = bundledWorkbenchDirectory(), commit}) {
  const layout = createServiceLayout(endpoint);
  const assetsBase = layout.origin + layout.uiAssetsPath, assets = join(output, 'assets');
  const entries = await readdir(assets, {withFileTypes: true});
  const names = new Set(entries.filter(entry => entry.isFile()).map(entry => entry.name));
  const files = [...names].filter(name => name.endsWith('.js')).sort();
  assert.ok(files.length, 'Missing Workbench JavaScript candidate: ' + assets);
  for (const name of names) {
    if (name.endsWith('.js.map')) assert.ok(names.has(name.slice(0, -4)), 'Missing JavaScript for Workbench map: ' + name);
  }
  const scripts = [];
  let foundBuildId = false;
  for (const name of files) {
    const bytes = await readFile(join(assets, name));
    const code = bytes.toString('utf8');
    assert.ok(bytes.length, 'Empty Workbench script: ' + name);
    assert.ok(names.has(name + '.map') || isGeneratedOnlyScript(name, code), 'Missing hidden Workbench map: ' + name + '.map');
    assert.doesNotMatch(code, /^\s*\/\/[#@]\s*sourceMappingURL=|\/\*[#@]\s*sourceMappingURL=/m, 'Workbench map must be hidden: ' + name);
    foundBuildId ||= ['"', "'", '`'].some(quote => code.includes(quote + buildId + quote));
    scripts.push({url: new URL(encodeURIComponent(name), assetsBase).href, sha256: sha256(bytes)});
  }
  assert.ok(foundBuildId, 'Workbench JavaScript does not contain build ID ' + buildId);
  const publication = await collectSourceBuild({projectId, buildId, commit, assetsBase,
    output: assets, sourceRoot: fileURLToPath(new URL('../../', import.meta.url)), sourcePaths: 'project-relative'});
  const expected = new Map(scripts.map(script => [script.url, script.sha256]));
  for (const script of publication.scripts) assert.equal(script.sha256, expected.get(script.url), 'Workbench map/script candidate changed: ' + script.url);
  return {publication, scripts};
}

export async function verifyWorkbenchScripts(scripts) {
  const request = url => fetch(url, {redirect: 'error', signal: AbortSignal.timeout(10_000)});
  for (let index = 0; index < scripts.length; index += 8) {
    await Promise.all(scripts.slice(index, index + 8).map(async script => {
      const [response, map] = await Promise.all([request(script.url), request(script.url + '.map')]);
      assert.equal(response.status, 200, script.url);
      assert.equal(sha256(Buffer.from(await response.arrayBuffer())), script.sha256, 'Served Workbench bytes differ: ' + script.url);
      await map.body?.cancel();
      assert.equal(map.status, 404, 'Workbench map must be private: ' + script.url + '.map');
    }));
  }
}

export async function publishWorkbenchSource({endpoint, projectId, buildId, commit, output, token}) {
  assert.ok(endpoint && projectId && buildId && token, 'Set the release endpoint, project, build ID and project manage credential');
  const project = projectEndpoint(endpoint, projectId);
  const {publication, scripts} = await readWorkbenchSourceCandidate({endpoint, projectId, buildId, commit, output});
  for (let attempt = 1; ; attempt++) {
    try {await verifyWorkbenchScripts(scripts); break;}
    catch (error) {if (attempt === 12) throw error; await setTimeout(5000);}
  }
  const receipt = await publishSourceBuild({endpoint: project, token, publication});
  const client = await openFeedbackClient({endpoint: project, headers: {authorization: 'Bearer ' + token}});
  const catalogue = await client.readSourceBuilds({buildId});
  assert.equal(catalogue.state, 'available', 'Published build catalogue unavailable');
  assert.equal(catalogue.items.length, 1, 'Expected one published build');
  const {publishedAt, ...entry} = catalogue.items[0];
  assert.deepEqual(entry, {projectId, buildId, ...(commit ? {commit} : {}), scripts: receipt.scripts});
  return receipt;
}

if (import.meta.main) {
  const {DANCINGAI_WORKER_ENDPOINT: endpoint, DANCINGAI_VERIFY_SELF_PROJECT: projectId, DANCINGAI_WORKBENCH_OUTPUT: output,
    DANCINGAI_WORKBENCH_BUILD_ID: buildId, DANCINGAI_RELEASE_SHA: commit = process.env.GITHUB_SHA, DANCINGAI_SOURCE_BUILD_TOKEN: token} = process.env;
  console.log(JSON.stringify(await publishWorkbenchSource({endpoint, projectId, buildId, commit, output, token})));
}
