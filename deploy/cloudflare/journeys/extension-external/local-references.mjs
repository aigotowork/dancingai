/** Exercise the original UI and exact candidate extension across two disposable business origins. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {expect} from '@playwright/test';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {connectFeedback, openFeedback, pageControls, withNativeExtension} from './browser.mjs';
import {createConsumerProject, sha256, withBusinessSite} from './consumer.mjs';

const wait = {timeout: 20_000};
const selectButton = '[data-surface="html"] button[aria-label="选择 HTML 元素"]';
const materialButton = 'button[aria-label="添加对话材料"]';
const referenceButton = 'button[aria-label="从本机参考添加"]';
const toolbar = '[data-dancingai-page-tools]';

async function pick(page, ui, selector) {
  const html = ui('button[aria-label="HTML Inspection"]');
  if (await html.getAttribute('aria-pressed') !== 'true') await html.click(wait);
  await ui(selectButton).click(wait);
  const box = await page.locator(selector).boundingBox(wait);
  assert.ok(box, 'The reference target must be painted');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

async function chooser(context, click) {
  const [page] = await Promise.all([context.waitForEvent('page', wait), click()]);
  await expect(page).toHaveURL(/^chrome-extension:\/\/[^/]+\/reference\/index\.html#/, wait);
  await expect(page.getByRole('heading', {name: '本机参考'})).toBeVisible(wait);
  return page;
}

async function download(page, label) {
  const [item] = await Promise.all([page.waitForEvent('download', wait), page.getByRole('link', {name: label, exact: true}).click(wait)]);
  assert.equal(await item.failure(), null);
  return {name: item.suggestedFilename(), bytes: await readFile(await item.path())};
}

async function stopReferenceWorker(context, review) {
  const cdp = await context.newCDPSession(review), versions = new Map();
  cdp.on('ServiceWorker.workerVersionUpdated', event => {
    for (const version of event.versions) versions.set(version.versionId, version);
  });
  try {
    await cdp.send('ServiceWorker.enable');
    const find = () => [...versions.values()].find(version =>
      version.scriptURL === new URL('/background.js', review.url()).href && version.runningStatus === 'running');
    await expect.poll(() => !!find()).toBe(true);
    const {versionId} = find();
    await cdp.send('ServiceWorker.stopWorker', {versionId});
    await expect.poll(() => versions.get(versionId)?.runningStatus).toBe('stopped');
  } finally {await cdp.detach();}
}

async function capture(context, page, ui, id, label, inspect) {
  await pick(page, ui, '#' + id);
  await ui('button[aria-label="截图并预览"]').first().click(wait);
  const save = ui('button[aria-label="存为本机参考"]');
  await expect(save).toBeVisible(wait);
  const raster = await ui('.dv-studio-capture img').getAttribute('src', wait);
  const review = await chooser(context, () => save.click(wait));
  await expect(review.getByText(label, {exact: true})).toBeVisible(wait);
  const image = review.getByRole('img', {name: '截图 · ' + label});
  await expect(image).toBeVisible(wait);
  await expect.poll(() => image.evaluate(node => node.naturalWidth)).toBeGreaterThan(0);
  assert.ok((await image.getAttribute('src')) === raster, 'The extension must show the original screenshot bytes');
  await inspect?.(review, raster);
  await Promise.all([review.waitForEvent('close', wait), review.getByRole('button', {name: '确认保存本机参考'}).click(wait)]);
  await expect(save).toHaveCount(0, wait);
  await expect(page.locator('#' + id)).toHaveText(label, wait);
  await page.getByRole('button', {name: label}).waitFor(wait);
}

export async function verifyLocalReferences({t, fixture, site, directory, downloadArtifact}) {
  await withBusinessSite(async sourceSite => {
    const chosen = '跨站参考一', unchosen = '跨站参考二';
    const project = await createConsumerProject(fixture, site, 'local-ref', '原项目对象');
    const draftText = 'Reference fixture ' + randomUUID();
    site.serve('/target', `<!doctype html><title>原项目</title>
      <button id="target" onclick="this.textContent='Activated'">${project.targetLabel}</button>
      <script src="${project.endpoint}dancingai.js" data-endpoint="${project.endpoint}"></script>`);
    sourceSite.serve('/references', `<!doctype html><title>参考来源</title>
      <button id="ref-one" style="background:#faa;width:180px;height:65px" onclick="this.textContent='Activated'">${chosen}</button>
      <button id="ref-two" style="background:#aff;width:155px;height:70px" onclick="this.textContent='Activated'">${unchosen}</button>
      <hmebw style="position:fixed;inset:0;z-index:1000"></hmebw>`, '.html',
      {'content-security-policy': "require-trusted-types-for 'script'; trusted-types 'none'"});
    sourceSite.serve('/after', '<!doctype html><title>跨站导航后</title>');
    const sourceURL = sourceSite.origin + '/references';
    assert.notEqual(sourceSite.origin, site.origin);
    const reader = await openFeedbackClient({endpoint: project.endpoint, headers: {authorization: 'Bearer ' + project.token}});
    const existing = Buffer.from('existing draft original');
    const originals = [];
    await withNativeExtension(directory, downloadArtifact.unpacked, async ({context, activate}) => {
      const writes = [], sourceService = [];
      const discovery = new URL('api/v1/feedback-service/discovery', project.endpoint).href;
      const projectSession = new URL('project-session', project.endpoint).href;
      let watchWrites = false, writeCount = 0;
      context.on('request', request => {
        const url = request.url(), method = request.method();
        if (!watchWrites || !url.startsWith(project.endpoint) || ['GET', 'HEAD', 'OPTIONS'].includes(method) ||
            method === 'POST' && (url === discovery || url === projectSession)) return;
        writeCount++;
        // Keep evidence bounded. Playwright Request objects retain the browser graph.
        if (writes.length < 12) writes.push({method, path: new URL(url).pathname.slice(0, 240)});
      });
      const target = await context.newPage();
      const targetUI = await pageControls(target);
      await target.goto(site.origin + '/target');
      await expect(target.locator(toolbar)).toHaveCount(1, wait);
      await connectFeedback(target, targetUI, project);
      await pick(target, targetUI, '#target');
      await targetUI('[data-surface="html"] button[aria-label="加入当前面板上下文"]').first().click(wait);
      await openFeedback(targetUI);
      const editor = targetUI('textarea.feedback-body');
      await expect(editor).toHaveValue(/\[#1\]/, wait);
      await editor.fill((await editor.inputValue()) + ' ' + draftText, wait);
      await targetUI(materialButton).click(wait);
      const file = target.locator('external-overlay=input[aria-label="选择资源文件"]');
      await file.setInputFiles({name: 'existing.txt', mimeType: 'text/plain', buffer: existing}, wait);
      await expect(editor).toHaveValue(/\[#2\]/, wait);
      const originalBody = await editor.inputValue();
      if (!await targetUI(referenceButton).isVisible()) await targetUI(materialButton).click(wait);
      await targetUI(referenceButton).click(wait);
      await expect(targetUI('.composer-status')).toContainText('点击浏览器工具栏上的 DancingAI 插件图标', wait);
      assert.equal(context.pages().filter(page => page.url().startsWith('chrome-extension:')).length, 0);
      await expect(editor).toHaveValue(originalBody, wait);
      await activate(target);

      const source = await context.newPage();
      const sourceUI = await pageControls(source);
      source.on('request', request => {
        if (request.url().startsWith(fixture.baseURL) || !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) sourceService.push(request.url());
      });
      await source.goto(sourceURL);
      await expect(source.locator(toolbar)).toHaveCount(0, wait);
      watchWrites = true;
      await activate(source);
      await capture(context, source, sourceUI, 'ref-one', chosen, async (review, raster) => {
        const metadata = await download(review, '下载元素 JSON');
        const screenshot = await download(review, '下载截图');
        const parsed = JSON.parse(metadata.bytes);
        assert.equal(parsed.page.url, sourceURL);
        assert.equal(parsed.element.id, 'ref-one');
        assert.equal(parsed.element.text, chosen);
        assert.ok(Number.isFinite(Date.parse(parsed.capturedAt)));
        assert.ok(screenshot.bytes.equals(Buffer.from(raster.split(',')[1], 'base64')), 'Screenshot download differs from the capture');
        originals.push(metadata, screenshot);
        await review.getByRole('button', {name: '确认保存本机参考'}).evaluate(button => button.click());
        assert.ok(!review.isClosed(), 'An untrusted extension DOM click must not confirm');
      });
      await capture(context, source, sourceUI, 'ref-two', unchosen);
      await source.goto(sourceSite.origin + '/after');

      // Ordinary page scripts have neither a runtime port nor library commands on the Page relay.
      const attempts = await source.evaluate(async () => {
        const replies = [];
        window.addEventListener('message', event => {
          if (event.data?.direction === 'reply' && event.data?.channel === 'dancingai:local-reference/1') replies.push(event.data.state);
        });
        for (const action of ['preview', 'list', 'confirm', 'delete', 'open']) {
          window.postMessage({channel: 'dancingai:local-reference/1', direction: 'request', requestId: '0'.repeat(32), action, mode: 'import'}, location.origin);
        }
        await new Promise(resolve => setTimeout(resolve, 100));
        return {replies, runtime: typeof globalThis.chrome?.runtime?.sendMessage};
      });
      assert.deepEqual(attempts, {replies: [], runtime: 'undefined'});

      await target.bringToFront();
      await openFeedback(targetUI);
      const scripted = await target.evaluate(async () => {
        const replies = [];
        function receive(event) {
          if (event.data?.requestId === '1'.repeat(32) && event.data.direction === 'reply') replies.push(event.data);
        }
        window.addEventListener('message', receive);
        for (const action of ['preview', 'list', 'confirm', 'delete', 'open']) {
          window.postMessage({channel: 'dancingai:local-reference/1', direction: 'request', requestId: '1'.repeat(32), action, mode: 'import'}, location.origin);
        }
        await new Promise(resolve => setTimeout(resolve, 150));
        window.removeEventListener('message', receive);
        return replies;
      });
      assert.deepEqual(scripted, [], 'Script requests on the enabled project page cannot read or open the library');
      async function selectReferences() {
        if (!await targetUI(referenceButton).isVisible()) await targetUI(materialButton).click(wait);
        return chooser(context, () => targetUI(referenceButton).click(wait));
      }
      let review = await selectReferences();
      await expect(review.getByRole('checkbox', {name: unchosen})).toBeVisible(wait);
      await Promise.all([review.waitForEvent('close', wait), review.getByRole('button', {name: '取消'}).click(wait)]);
      await expect(editor).toHaveValue(originalBody, wait);
      review = await selectReferences();
      await review.getByRole('checkbox', {name: chosen}).check(wait);
      await editor.fill(originalBody + ' · 编辑冲突', wait);
      await Promise.all([review.waitForEvent('close', wait), review.getByRole('button', {name: '添加所选参考'}).click(wait)]);
      await expect(targetUI('.composer-status')).toContainText('原草稿已变化', wait);
      await editor.fill(originalBody, wait);
      review = await selectReferences();
      await review.getByRole('checkbox', {name: chosen}).check(wait);
      await stopReferenceWorker(context, review);
      await review.getByRole('button', {name: '添加所选参考'}).click(wait);
      await expect(review.getByRole('status')).toContainText('此请求已结束', wait);
      await review.getByRole('button', {name: '取消'}).click(wait);
      await expect(editor).toHaveValue(originalBody, wait);
      // Neither a worker restart nor same-document routing should require
      // another native action. A new capture of the current route is allowed.
      await target.evaluate(() => {location.hash = '#another-view';});
      await connectFeedback(target, targetUI, project);

      review = await selectReferences();
      await expect(review.getByRole('checkbox', {name: unchosen})).toBeVisible(wait);
      await Promise.all([review.waitForEvent('close', wait), target.reload()]);
      await expect(target.locator(toolbar)).toHaveCount(1, wait);
      await connectFeedback(target, targetUI, project);
      await expect(editor).toHaveValue(originalBody, wait);
      await activate(target);
      review = await selectReferences();
      await review.getByRole('checkbox', {name: chosen}).check(wait);
      await Promise.all([review.waitForEvent('close', wait), review.getByRole('button', {name: '添加所选参考'}).click(wait)]);
      await expect(editor).toHaveValue(/\[#3\]\[#4\]/, wait);
      const composedBody = await editor.inputValue();
      assert.equal(composedBody.replace('[#3][#4]', ''), originalBody);
      assert.deepEqual(sourceService, [], 'The reference source may not contact feedback or send any writes');
      assert.equal(writeCount, 0, 'Choosing references may not send materials or feedback: ' + JSON.stringify(writes));
      await target.reload();
      await expect(target.locator(toolbar)).toHaveCount(1, wait);
      await openFeedback(targetUI);
      await expect(editor).toHaveValue(composedBody, wait);
      await connectFeedback(target, targetUI, project);
      const url = new URL('api/v1/feedback-service/submit', project.endpoint).href;
      const [response] = await Promise.all([
        target.waitForResponse(res => res.url() === url && res.request().method() === 'POST', wait),
        targetUI('button[aria-label="发送反馈"]').click(wait),
        expect(targetUI('[aria-label="提交结果"]')).toHaveText('已提交', wait),
      ]);
      assert.equal(response.status(), 200);
      const {conversations} = response.request().postDataJSON();
      const [comment] = conversations[0].comments;
      assert.equal(comment.attachmentRefs.length, 4);
      assert.deepEqual(comment.pageAnchors, [{pageUrl: site.origin + '/target', domId: 'target'}]);
      assert.ok(comment.body.includes(draftText));
      assert.ok(comment.body.includes(sourceURL));
      assert.ok(!comment.body.includes(unchosen));
      assert.equal(writes.filter(request => request.path === new URL(url).pathname).length, 1);
      const receipt = await response.json();
      assert.equal(receipt.result?.value.state, 'complete');
      const saved = receipt.result.value.steps.filter(step => step.kind === 'annotation' && step.effect === 'saved');
      assert.equal(saved.length, 1);
      const feedbackId = saved[0].address;
      const retained = await reader.readFeedback({spaceId: project.id, feedbackId});
      assert.equal(retained.attachments.items.length, 4);
      for (const {name, bytes} of [...originals, {name: 'existing.txt', bytes: existing}]) {
        const matches = retained.attachments.items.filter(item => item.name.endsWith(' ' + name));
        assert.equal(matches.length, 1);
        const read = await reader.readAttachment({spaceId: project.id, feedbackId, resourceId: matches[0].resourceId});
        assert.ok(Buffer.from(read.bytesBase64, 'base64').equals(bytes), 'Saved attachment differs from original: ' + name);
      }
      const listed = await reader.listFeedback({spaceId: project.id});
      assert.equal(listed.items.length, 1, 'The isolated service must retain exactly one original feedback');
      t.diagnostic(JSON.stringify({id: 'E2', scenario: 'local-references', zipSha256: sha256(downloadArtifact.bytes), requestId: receipt.originalRequest.requestId,
        feedbackId, originals: originals.map(item => ({name: item.name, sha256: sha256(item.bytes)})),
        observed: ['same-candidate', 'two-origins', 'real-dom-and-raster', 'trusted-types', 'transparent-overlay', 'same-document-navigation', 'no-relay-fallback', 'no-writes-until-submit', 'cancel', 'stale-draft', 'worker-restart', 'navigation-revocation', 'draft-reload', 'selected-original-bytes', 'one-submit']}));
    });
  });
}
