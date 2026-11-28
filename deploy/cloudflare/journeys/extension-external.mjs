/** Hosted release gates for the downloadable launcher and the public external source-map recipe. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {expect} from '@playwright/test';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {
  chromeVersion, connectFeedback, downloadExtension, launchChrome, openFeedback, openOriginal, pageControls,
  signInWorkbench, submitSelected, verifyHtmlMaterial, verifySourceCatalogue, verifySourceDetail,
  withNativeExtension,
} from './extension-external/browser.mjs';
import {
  buildBusinessPage, createConsumerProject, downloadProjectClient, publishBuild, readMappedFeedback, sha256,
  verifyHostedGuide, withBusinessSite,
} from './extension-external/consumer.mjs';

import {verifyLocalReferences} from './extension-external/local-references.mjs';

const toolbar = '[data-dancingai-page-tools]';
const wait = {timeout: 20_000};

async function withConsumer(prefix, run) {
  const directory = await mkdtemp(join(tmpdir(), prefix + '-'));
  try {
    return await withBusinessSite(site => run(directory, site));
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
}

async function withChrome(directory, run) {
  const browser = await launchChrome(join(directory, 'browser-downloads'));
  try {return await run(browser);} finally {await browser.close();}
}

async function lookupOriginal(project, original) {
  const client = await openFeedbackClient({endpoint: project.endpoint, headers: {authorization: 'Bearer ' + project.submit}});
  assert.equal(client.discovery.project.id, project.id);
  assert.equal(client.discovery.project.capabilities.read, false);
  const result = await client.lookupRequest({spaceId: project.id, requestId: original.requestId});
  assert.equal(result.state, 'found');
  assert.equal(result.result.state, 'returned');
  const retained = result.result.originalRequest;
  assert.equal(retained.requestId, original.requestId);
  assert.equal(retained.spaceId, project.id);
  const [comment] = retained.conversations[0].comments;
  for (const field of ['body', 'pageAnchors', 'attachmentRefs', 'sourceBuild', 'sourceCapture']) assert.deepEqual(comment[field], original.comment[field]);
  // The HTTP representation states scope on its reference; the SDK normalizes it to the admitted project.
  const refs = original.comment.contextRefs.map(({markerId, reference: {projectId, ...reference}}) => ({markerId, reference}));
  assert.deepEqual(comment.contextRefs, refs);
  assert.equal(result.result.result.value.state, 'complete');
  assert.deepEqual(result.result.result.value.steps, original.receipt.result.value.steps);
  return result;
}

async function verifyReusedToolbar(page, ui, activate) {
  const host = await page.locator(toolbar).elementHandle(wait);
  const collapse = ui('button[aria-label="收起 Inspection"]');
  await collapse.click(wait);
  await expect(ui('button[aria-label="展开 Inspection"]')).toBeVisible(wait);
  await activate(page);
  await expect(collapse).toBeVisible(wait);
  assert.ok(await page.evaluate(([original, selector]) => original === document.querySelector(selector), [host, toolbar]),
    'Native action must reveal the original toolbar');
  await expect(page.locator(toolbar)).toHaveCount(1, wait);
}

async function verifyExtension({t, fixture, candidate}) {
  await withConsumer('dancingai-hosted-extension', (directory, site) => withChrome(directory, async browser => {
    const project = await createConsumerProject(fixture, site, 'extension', 'Extension business target');
    const markup = `<!doctype html><meta charset="utf-8"><title>Extension fixture</title>
      <main><h1>Extension fixture</h1><button id="extension-target" type="button"
      onclick="this.textContent='Business action fired'">${project.targetLabel}</button></main>`;
    site.serve('/ordinary', markup);
    site.serve('/preinstalled', markup + `<script src="${project.endpoint}dancingai.js"
      data-service="false" data-open="true"></script>`);
    const downloadPage = await browser.newPage();
    const download = await downloadExtension(downloadPage, fixture.baseURL, candidate.assetsDir, directory);
    await downloadPage.close();
    const original = await withNativeExtension(directory, download.unpacked, async ({context, activate, configure}) => {
      await configure(project.endpoint);
      const page = await context.newPage();
      const ui = await pageControls(page);
      assert.equal((await page.goto(site.origin + '/ordinary')).status(), 200);
      await expect(page.locator(toolbar)).toHaveCount(0, wait);
      await activate(page);
      await verifyReusedToolbar(page, ui, activate);
      await connectFeedback(page, ui, project);
      const original = await submitSelected(page, ui, project, page.locator('#extension-target'), 'Extension release feedback ' + randomUUID());
      await lookupOriginal(project, original);
      await page.close();

      const preinstalled = await context.newPage();
      const existingUi = await pageControls(preinstalled);
      const script = preinstalled.waitForResponse(response => response.url() === project.endpoint + 'dancingai.js', wait);
      assert.equal((await preinstalled.goto(site.origin + '/preinstalled')).status(), 200);
      assert.equal((await script).status(), 200);
      await expect(preinstalled.locator(toolbar)).toHaveCount(1, wait);
      await openFeedback(existingUi);
      const draft = existingUi('textarea.feedback-body');
      const text = 'Keep existing draft ' + randomUUID();
      await draft.fill(text, wait);
      await verifyReusedToolbar(preinstalled, existingUi, activate);
      await openFeedback(existingUi);
      await expect(draft).toHaveValue(text, wait);
      return original;
    });
    const manager = await browser.newPage();
    await signInWorkbench(manager, fixture, project);
    await openOriginal(manager, project, original);
    await verifyHtmlMaterial(manager, original.comment.pageAnchors[0], project.targetLabel);
    t.diagnostic(JSON.stringify({id: 'E2', chrome: await chromeVersion(), extensionVersion: download.version,
      zipSha256: sha256(download.bytes), projectId: project.id, requestId: original.requestId, feedbackId: original.feedbackId,
      observed: ['candidate-zip', 'native-mv3-action', 'one-toolbar', 'existing-draft', 'html-selection', 'complete-original', 'browser-saved-status', 'workbench-material']}));
  }));
}

async function verifyExternalSource({t, fixture, candidate}, recovery = false) {
  await withConsumer('dancingai-hosted-external-ci', (directory, site) => withChrome(directory, async browser => {
    const project = await createConsumerProject(fixture, site, 'external-ci', 'Marked external business target');
    await verifyHostedGuide(project, candidate.assetsDir);
    const built = await buildBusinessPage(directory, site, project);
    const client = await downloadProjectClient(directory, project, candidate.assetsDir);
    let published = recovery ? undefined : await publishBuild(client, built);

    const page = await browser.newPage();
    const ui = await pageControls(page);
    const mapRequests = [];
    page.on('request', request => {if (new URL(request.url()).pathname.endsWith('.map')) mapRequests.push(request.url());});
    const publicScriptURL = project.endpoint + 'dancingai.js';
    const scripts = [publicScriptURL, built.scriptURL].map(url => page.waitForResponse(response => response.url() === url, wait));
    assert.equal((await page.goto(built.assetsBase)).status(), 200);
    const [publicScript, businessScript] = await Promise.all(scripts);
    for (const script of [publicScript, businessScript]) assert.equal(script.status(), 200);
    const publicScriptSha256 = sha256(await publicScript.body());
    assert.equal(publicScriptSha256, sha256(await readFile(join(candidate.assetsDir, 'dancingai.js'))), 'Browser library differs from staged artifact');
    assert.equal(sha256(await businessScript.body()), built.scriptDigest, 'Chrome received different JS from what CI collected');
    await connectFeedback(page, ui, project);
    const original = await submitSelected(page, ui, project, page.locator('#external-business-target'),
      'External CI source feedback ' + randomUUID());
    assert.deepEqual(mapRequests, [], 'Chrome must not request private source maps');
    assert.deepEqual(original.comment.sourceBuild, built.build);
    const [{markerId, evidence}] = original.comment.sourceCapture.positions;
    assert.equal(original.comment.sourceCapture.positions.length, 1);
    assert.equal(markerId, 1);
    assert.deepEqual(evidence.build, built.build);
    assert.ok(original.comment.body.includes(`Generated source: ${evidence.script}:${evidence.line}:${evidence.column}`));
    const position = {markerId, build: built.build, outcome: {state: 'located', basis: 'source-map', location: built.sourceLocation(evidence)}};
    const originalReceipt = await lookupOriginal(project, original);
    await page.close();

    const manager = await browser.newPage();
    await signInWorkbench(manager, fixture, project);
    const read = () => readMappedFeedback(client, original.feedbackId, built.build.buildId);
    const requireMapped = ({positions}) => {
      assert.equal(positions.feedbackId, original.feedbackId);
      assert.equal(positions.spaceId, project.id);
      assert.deepEqual(positions.positions, [position], 'I4 must locate the original feedback from the private map');
    };
    if (recovery) {
      const originalLink = await openOriginal(manager, project, original);
      const missing = await read();
      assert.deepEqual(missing.positions.positions, [{markerId, build: built.build, outcome: {state: 'missing-build'}}]);
      assert.throws(() => requireMapped(missing), {name: 'AssertionError', message: /I4 must locate/});
      await expect(manager.getByLabel('源码定位').getByText(/等待上传此构建的映射/)).toBeVisible(wait);
      t.diagnostic(JSON.stringify({id: 'I4', controlledFailure: 'missing-build', requestId: original.requestId,
        feedbackId: original.feedbackId, build: built.build, failedCondition: 'I4 must locate the original feedback from the private map'}));
      published = await publishBuild(client, built);
      await manager.reload();
      await expect(manager).toHaveURL(originalLink, wait);
      await verifySourceDetail(manager, position);
    }
    await verifySourceCatalogue(manager, project, published);
    await openOriginal(manager, project, original);
    const readback = await read();
    requireMapped(readback);
    assert.equal(readback.feedback.record.record.content, original.comment.body);
    assert.equal(readback.builds.projectId, project.id);
    const [buildRecord] = readback.builds.items;
    assert.equal(readback.builds.items.length, 1);
    assert.deepEqual({projectId: buildRecord.projectId, buildId: buildRecord.buildId, scripts: buildRecord.scripts},
      {...built.build, scripts: published.scripts});
    await verifySourceDetail(manager, position);
    assert.deepEqual(await lookupOriginal(project, original), originalReceipt, 'Original receipt changed when reading published mapping');
    t.diagnostic(JSON.stringify({id: 'I4', chrome: await chromeVersion(), node: process.version, vite: built.version,
      recovery, cliSha256: client.digest, publicScriptSha256, businessScriptSha256: built.scriptDigest, privateMapSha256: built.mapDigest,
      requestId: original.requestId, feedbackId: original.feedbackId, build: built.build, published,
      generated: evidence, position, observed: ['package-external-cli-and-sdk', 'one-vite-build', 'private-map-404', 'no-browser-map-request',
        'actual-browser-script', 'complete-original', 'workbench-catalogue', 'source-map']}));
  }));
}

export default async function run(context) {
  await context.check('E2', async () => {
    await verifyExtension(context);
    await withConsumer('dancingai-local-references', (directory, site) => withChrome(directory, async browser => {
      const page = await browser.newPage();
      const downloadArtifact = await downloadExtension(page, context.fixture.baseURL, context.candidate.assetsDir, directory);
      await page.close();
      await verifyLocalReferences({...context, site, directory, downloadArtifact});
    }));
  });
  await context.check('I4', () => verifyExternalSource(context));
}

// A local proof of the same assertion failing before upload, then passing for the same saved comment.
export const proveExternalSourceRecovery = context => verifyExternalSource(context, true);
