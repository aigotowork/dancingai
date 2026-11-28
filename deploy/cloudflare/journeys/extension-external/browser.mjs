/** Drive the real Chrome and Workbench controls for the extension and external CI journeys. */
import assert from 'node:assert/strict';
import {execFile, spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {expect} from '@playwright/test';
import {chromium, selectors} from 'playwright';

const exec = promisify(execFile);
const browserArgs = ['--no-sandbox', '--no-proxy-server'];
const wait = {timeout: 20_000};
const toolbar = '[data-dancingai-page-tools]';
const zipName = 'dancingai-browser-extension.zip';

export function chromeExecutable() {
  const path = process.env.CHROME_EXECUTABLE;
  assert.ok(path, 'CHROME_EXECUTABLE must name the Google Chrome used by the release gate');
  return path;
}

export async function chromeVersion() {
  return (await exec(chromeExecutable(), ['--version'], {timeout: 5000})).stdout.trim();
}

export const launchChrome = downloadsPath => chromium.launch({executablePath: chromeExecutable(), args: browserArgs, downloadsPath});

let registered;
export async function pageControls(page) {
  // Preserve shadow mode. Retain connected roots only to locate real UI controls for clicks.
  registered ??= selectors.register('external-overlay', () => ({
    query(root, selector) {return this.queryAll(root, selector)[0] ?? null;},
    queryAll(root, selector) {
      const connected = root.ownerDocument ?? root;
      return (connected.defaultView?.externalOverlayRoots ?? []).filter(shadow => shadow.host.isConnected)
        .flatMap(shadow => [...shadow.querySelectorAll(selector)]);
    },
  }), {contentScript: false});
  await registered;
  await page.addInitScript(() => {
    window.externalOverlayRoots = [];
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (options) {
      const root = attach.call(this, options);
      window.externalOverlayRoots.push(root);
      return root;
    };
  });
  return selector => page.locator('external-overlay=' + selector).filter({visible: true});
}

export async function downloadExtension(page, baseURL, assetsDir, directory) {
  assert.equal((await page.goto(new URL('ui/', baseURL).href)).status(), 200);
  const [download] = await Promise.all([
    page.waitForEvent('download', wait),
    page.getByRole('link', {name: '下载浏览器插件', exact: true}).click(wait),
  ]);
  assert.equal(download.suggestedFilename(), zipName);
  assert.equal(await download.failure(), null, 'Chrome did not complete the Workbench download');
  const bytes = await readFile(await download.path());
  assert.ok(bytes.equals(await readFile(join(assetsDir, 'tools', zipName))), 'Workbench download differs from the candidate ZIP');

  const archive = join(directory, zipName);
  await writeFile(archive, bytes);
  const unpacked = join(directory, 'dancingai-browser-extension');
  await exec('unzip', ['-q', archive, '-d', directory], {timeout: 10_000});
  const manifest = JSON.parse(await readFile(join(unpacked, 'manifest.json'), 'utf8'));
  assert.deepEqual(manifest.permissions, ['activeTab', 'scripting', 'storage', 'contextMenus']);
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.action && !manifest.action.default_popup && !manifest.content_scripts);
  assert.ok(!manifest.host_permissions && !manifest.externally_connectable && !manifest.web_accessible_resources);
  assert.equal(manifest.background.service_worker, 'background.js');
  assert.equal(manifest.options_ui.page, 'options/index.html');
  return {bytes, unpacked, version: manifest.version};
}

export async function withNativeExtension(directory, unpacked, run) {
  const xvfb = spawn('Xvfb', ['-displayfd', '3', '-screen', '0', '1440x1000x24', '-nolisten', 'tcp'],
    {stdio: ['ignore', 'ignore', 'ignore', 'pipe']});
  const closed = once(xvfb, 'close');
  void closed.catch(() => {});
  let context;
  try {
    const display = await Promise.race([
      once(xvfb.stdio[3], 'data', {signal: AbortSignal.timeout(10_000)}).then(([bytes]) => String(bytes).trim()),
      closed.then(([code]) => {throw Error('Xvfb exited before allocating a display: ' + code);}),
    ]);
    assert.match(display, /^\d+$/);
    context = await chromium.launchPersistentContext(join(directory, 'chrome-profile'), {
      executablePath: chromeExecutable(), headless: false, env: {...process.env, DISPLAY: ':' + display},
      viewport: {width: 1280, height: 900}, args: [...browserArgs, '--enable-unsafe-extension-debugging'],
      ignoreDefaultArgs: ['--disable-extensions'],
    });
    const cdp = await context.browser().newBrowserCDPSession();
    const {id} = await cdp.send('Extensions.loadUnpacked', {path: unpacked});
    assert.match(id, /^[a-p]{32}$/);
    async function activate(page) {
      await page.bringToFront();
      const {targetInfos} = await cdp.send('Target.getTargets', {filter: [{type: 'tab'}, {exclude: true}]});
      const matches = targetInfos.filter(target => target.url === page.url());
      assert.equal(matches.length, 1, 'Native action must target the actual front tab');
      await cdp.send('Extensions.triggerAction', {id, targetId: matches[0].targetId});
      await expect(page.locator(toolbar)).toHaveCount(1, wait);
    }
    async function configure(endpoint) {
      const options = await context.newPage();
      try {
        await options.goto('chrome-extension://' + id + '/options/index.html');
        await options.getByLabel('服务地址').fill(endpoint, wait);
        await options.getByRole('button', {name: '保存设置', exact: true}).click(wait);
        await expect(options.locator('#status')).toHaveText('已保存服务地址', wait);
      } finally {await options.close();}
    }
    return await run({context, activate, configure});
  } finally {
    try {await context?.close();} finally {
      if (xvfb.exitCode === null && xvfb.signalCode === null) xvfb.kill();
      await closed.catch(() => {});
    }
  }
}

export async function openFeedback(ui) {
  await ui('button[aria-label="展开 Inspection"],button[aria-label="反馈"]').first().waitFor(wait);
  if (await ui('button[aria-label="展开 Inspection"]').count()) await ui('button[aria-label="展开 Inspection"]').click(wait);
  if (!await ui('textarea.feedback-body').count()) await ui('button[aria-label="反馈"]').click(wait);
  await ui('textarea.feedback-body').waitFor(wait);
}

export async function connectFeedback(page, ui, {endpoint, token}) {
  await openFeedback(ui);
  const address = ui('#page-feedback-endpoint');
  await address.or(ui('button[aria-label="反馈连接"]')).first().waitFor(wait);
  if (!await address.isVisible()) await ui('button[aria-label="反馈连接"]').click(wait);
  await expect(address).toHaveValue(endpoint, wait);
  await ui('#page-feedback-project-token').fill(token, wait);
  await Promise.all([
    page.waitForResponse(res => res.url() === new URL('api/v1/feedback-service/discovery', endpoint).href && res.ok()),
    ui('#page-feedback-connect').click(wait),
  ]);
  if (await address.isVisible()) await page.keyboard.press('Escape');

}

export async function submitSelected(page, ui, project, target, text) {
  const html = ui('button[aria-label="HTML Inspection"]');
  if (await html.getAttribute('aria-pressed') !== 'true') await html.click(wait);
  await ui('[data-surface="html"] button[aria-label="选择 HTML 元素"]').click(wait);
  await target.click(wait);
  const domId = await target.getAttribute('id');
  await ui('[data-surface="html"] button[aria-label="加入当前面板上下文"]').first().click(wait);
  await openFeedback(ui);
  const editor = ui('textarea.feedback-body');
  await expect(editor, 'Selected HTML must be added to the feedback draft').toHaveValue(/\[#1\]/, wait);
  const draft = await editor.inputValue(wait);
  const body = draft + ' ' + text;
  await editor.fill(body, wait);
  const url = new URL('api/v1/feedback-service/submit', project.endpoint).href;
  const observed = [];
  const onSubmit = request => {if (request.url() === url && request.method() === 'POST') observed.push(request);};
  page.on('request', onSubmit);
  try {
    const [response] = await Promise.all([
      page.waitForResponse(res => res.url() === url && res.request().method() === 'POST', wait),
      ui('button[aria-label="发送反馈"]').click(wait),
      expect(ui('[aria-label="提交结果"]')).toHaveText('已提交', wait),
    ]);
    assert.equal(response.status(), 200, 'Browser submission must succeed');
    assert.equal((await response.request().allHeaders()).cookie, undefined, 'Browser must use the project token');
    const {requestId, conversations} = response.request().postDataJSON();
    assert.ok(requestId);
    assert.equal(conversations.length, 1);
    const [comment] = conversations[0].comments;
    assert.equal(conversations[0].comments.length, 1);
    assert.ok(comment.body.includes(text), 'Submitted body must contain the real draft text');
    assert.deepEqual(comment.pageAnchors, [{pageUrl: page.url(), domId}]);
    assert.match(comment.body, /\[#1\] HTML <button>/, 'The saved body must describe the selected HTML material');
    assert.ok(comment.body.includes(project.targetLabel));
    assert.equal(comment.attachmentRefs.length, 1, 'The original HTML capture must have one saved attachment');
    // The business click would change the target if Inspection had not consumed it.
    await expect(target).toHaveText(project.targetLabel, wait);
    const receipt = await response.json();
    assert.equal(receipt.projectId, project.id);
    assert.equal(receipt.originalRequest.requestId, requestId);
    assert.equal(receipt.state, 'returned');
    assert.equal(receipt.result?.ok, true);
    const saved = receipt.result.value;
    assert.equal(saved?.state, 'complete', 'Submit response must record a complete original request');
    const address = saved.steps.filter(step => step.kind === 'annotation' && step.effect === 'saved');
    assert.equal(address.length, 1);
    const feedbackId = address[0].address;
    assert.ok(feedbackId);
    assert.equal(observed.length, 1, 'One UI submission should dispatch one original request');
    return {requestId, feedbackId, comment, text, receipt};
  } finally {page.off('request', onSubmit);}
}

export async function signInWorkbench(page, fixture, project) {
  assert.equal((await page.goto(new URL('ui/', fixture.baseURL).href)).status(), 200);
  await page.getByRole('textbox', {name: '用户名'}).fill(fixture.admin.username, wait);
  const password = page.getByLabel('密码', {exact: true});
  await password.waitFor(wait);
  await password.fill(fixture.admin.password, wait);
  await page.getByRole('button', {name: '登录', exact: true}).click(wait);
  await page.getByText(project.name, {exact: true}).first().waitFor(wait);
}

export async function openOriginal(page, project, {feedbackId, text}) {
  const query = new URLSearchParams({space: project.id, collection: 'annotations', feedback: feedbackId});
  const location = new URL('ui/#/feedback?' + query, project.endpoint).href;
  const before = page.url().split('#')[0];
  const response = await page.goto(location);
  if (response) assert.equal(response.status(), 200);
  else assert.equal(location.split('#')[0], before, 'Only a same-document detail navigation can omit the HTTP response');
  await expect(page).toHaveURL(location, wait);
  await expect(page.locator('.feedback-detail').getByText(text, {exact: false}).first()).toBeVisible(wait);
  return location;
}

export async function verifyHtmlMaterial(page, anchor, targetLabel) {
  await page.getByRole('button', {name: '现场与关联', exact: true}).click(wait);
  await page.getByRole('heading', {name: '[#1] inspection-html-overview.json', exact: true}).waitFor(wait);
  const material = page.getByRole('region', {name: '附件文本', exact: true}).locator('pre');
  await expect(material).toContainText(targetLabel, wait);
  const {kind, capture: {snapshot}} = JSON.parse(await material.textContent(wait));
  assert.equal(kind, 'inspection-panel');
  assert.equal(snapshot.kind, 'element');
  assert.equal(snapshot.element.tag, 'button');
  assert.deepEqual(snapshot.feedbackAnchor, anchor);
}

export async function verifySourceCatalogue(page, project, {buildId, scripts}) {
  assert.equal((await page.goto(new URL('ui/', project.endpoint).href)).status(), 200);
  await page.getByRole('link', {name: '源码版本', exact: true}).click(wait);
  const catalogue = page.getByLabel('Source Map 发布记录', {exact: true});
  await expect(catalogue.getByText(project.id, {exact: true})).toBeVisible(wait);
  const version = catalogue.getByRole('row').filter({has: page.getByRole('rowheader', {name: buildId, exact: true})});
  await expect(version.getByText('已发布', {exact: true})).toBeVisible(wait);
  await expect(version.getByRole('cell', {name: String(scripts), exact: true})).toBeVisible(wait);
}

export async function verifySourceDetail(page, {markerId, build, outcome}) {
  const {file, line, column} = outcome.location;
  const rendered = `[#${markerId}] ${file}:${line}:${column + 1} (${build.projectId} / ${build.buildId})`;
  await expect(page.getByLabel('源码定位').getByText(rendered, {exact: true})).toBeVisible(wait);
}
