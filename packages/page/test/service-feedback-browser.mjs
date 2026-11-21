/** Actual Page observer input against both neutral-service backends; reads use public clients. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startExperience} from '../../../.tools/inspection-development/examples/self-feedback/host.mjs';
const require = createRequire(new URL('../../../.tools/inspection-development/package.json', import.meta.url));
const {discoverFeedbackService, openFeedbackClient} = await import('@dancingai/api/feedback');
const {createContextClient} = await import('@dancingai/api/context');
const {chromium, expect, selectors} = require('@playwright/test');
await selectors.register('neutralObserver', () => ({query(root, selector) {return this.queryAll(root, selector)[0] ?? null;}, queryAll(_root, selector) {const root = globalThis.__roots.find(root => root.host.isConnected && root.host.matches('[data-dancingai-page-tools]')); return root ? [...root.querySelectorAll(selector)] : [];}}));
const evidence = process.env.PAGE_SERVICE_EVIDENCE ?? 'apps/inspection-page/.local/service-feedback-formal';
await mkdir(evidence, {recursive: true});
const browser = await chromium.launch({headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const reports = [];
try {
 for (const feedbackStorage of (process.env.PAGE_SERVICE_STORAGE ? [process.env.PAGE_SERVICE_STORAGE] : ['files', 'sqlite'])) {
  const temporary = await mkdtemp(join(tmpdir(), `page-neutral-${feedbackStorage}-`));
  const output = join(evidence, feedbackStorage); await mkdir(output, {recursive: true});
  let host, page;
  const errors = [], resourceFailures = [];
  let createRequests = 0, lostResponse = false;
  try {
   host = await startExperience({port: 0, live: process.env.PAGE_SERVICE_LIVE === 'true', feedbackStorage, workspace: join(temporary, 'workspace')});
   page = await browser.newPage({viewport: {width: 1440, height: 900}});
   page.on('pageerror', error => errors.push(error.message));
   page.on('request', request => {if (new URL(request.url()).pathname === '/api/v1/feedback-service/create') createRequests++;});
   page.on('requestfailed', request => resourceFailures.push({url: request.url(), error: request.failure()?.errorText}));
   await page.addInitScript(() => {globalThis.__roots = []; const attach = Element.prototype.attachShadow; Element.prototype.attachShadow = function(options) {const root = attach.call(this, options); globalThis.__roots.push(root); return root;};});
   await page.goto(host.url);
   const button = text => page.locator('neutralObserver=button').filter({hasText: new RegExp(`^${text}$`)});
   await expect(button('Inspection')).toBeVisible({timeout: 30000}); await button('Inspection').click();
   await expect(button('选择组件')).toBeEnabled(); await button('选择组件').click();
   await expect(button('取消选择')).toBeVisible();
   const target = page.locator('#subject [data-inspection-page-subject]').getByRole('textbox', {name: '反馈正文', exact: true});
   await expect(target).toBeVisible(); const rect = await target.boundingBox();
   await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2); await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
   await expect(button('选择组件')).toBeVisible();
   const detail = page.locator('neutralObserver=[aria-label="选中组件详情"]'); await expect(detail.locator('h3')).toBeVisible();
   const selectedName = await detail.locator('h3').innerText();
   await button('保存上下文').click();
   const retained = page.locator('neutralObserver=input[aria-label="上下文读取地址"]'); await expect(retained).toHaveValue(/^http:/);
   const retainedUrl = await retained.inputValue();
   await page.locator('neutralObserver=summary').filter({hasText: /^保存位置与读取信息$/}).click();
   await button('添加已保存引用到反馈').click();
   const composer = page.locator('neutralObserver=[data-harness-page-context]');
   const body = composer.getByRole('textbox', {name: '反馈正文', exact: true});
   await expect(body).toHaveValue(/\[#1\]/);
   await page.locator('neutralObserver=[data-dancingai-exploration-section]').getByRole('button', {name: 'ExampleOrder', exact: true}).click();
   await expect(detail.locator('h3')).toHaveText('ExampleOrder'); await button('添加到反馈').click();
   await expect(body).toHaveValue(/\[#2\]/);
   const prose = `Neutral ${feedbackStorage} actual Page [#1] [#2]`;
   await body.fill(prose);
   await composer.locator('.attachments-region summary').first().click();
   const png = await page.screenshot({clip: {x: 0, y: 0, width: 32, height: 32}});
   await composer.getByLabel('添加参考图片', {exact: true}).setInputFiles({name: 'neutral-reference.png', mimeType: 'image/png', buffer: png});
   await expect.poll(() => composer.locator('.attachments-region img').first().evaluate(image => image.complete && image.naturalWidth === 32)).toBe(true);
   await page.screenshot({path: join(output, 'before-submit.png')});
   if (feedbackStorage === 'sqlite') await page.route('**/api/v1/feedback-service/create', async route => {
    const committed = await route.fetch(); assert.equal(committed.status(), 200);
    lostResponse = true; await route.abort('failed');
   }, {times: 1});
   await composer.getByRole('button', {name: '提交反馈', exact: true}).click();
   if (feedbackStorage === 'sqlite') {
    await expect(button('核对原请求结果')).toBeVisible();
    await expect(composer.getByRole('button', {name: '提交反馈', exact: true})).toBeDisabled();
    await button('核对原请求结果').click();
   }
   const readAttempt = () => page.evaluate(() => Object.entries(sessionStorage).filter(([key]) => key.startsWith('harness:inspection-page:feedback-draft:1:') && key.endsWith(':attempt')).map(([key, value]) => ({key, ...JSON.parse(value)})).find(item => item.result?.state === 'saved'));
   await expect.poll(readAttempt, {timeout: 20000}).toBeTruthy();
   const attempt = await readAttempt();
   const discovery = await discoverFeedbackService({origin: host.apiOrigin, headers: {Origin: host.origin}});
   const client = await openFeedbackClient({origin: host.apiOrigin, serverId: discovery.server.id, headers: {Origin: host.origin}});
   const receipt = attempt.result;
   assert.equal(receipt.serverId, `inspection-self-feedback-${feedbackStorage}`); assert.equal(receipt.spaceId, 'inspection');
   const saved = await client.readFeedback({spaceId: receipt.spaceId, feedbackId: receipt.feedbackId});
   assert.equal(saved.record.state, 'valid'); assert.equal(saved.record.record.content.trim(), prose);
   const references = saved.record.record.metadata.feedbackService.contextRefs;
   assert.deepEqual(references.map(item => item.markerId), [1, 2]);
   assert.equal(references[0].reference.resourceAddress, new URL(retainedUrl).searchParams.get('resourceAddress'));
   const context = createContextClient({origin: host.apiOrigin, headers: {Origin: host.origin}});
   for (const item of references) {const read = await context.read({resourceAddress: item.reference.resourceAddress}); assert.equal(read.resourceAddress, item.reference.resourceAddress);}
   await writeFile(join(output, 'readback.json'), JSON.stringify(saved, null, 2));
   const resourceIds = saved.attachments.items.map(item => item.resourceId);
   assert.equal(saved.attachments.complete, true);
   assert.equal(resourceIds.length, 1, JSON.stringify(saved));
   const attachment = await client.readAttachment({spaceId: receipt.spaceId, feedbackId: receipt.feedbackId, resourceId: resourceIds[0]});
   assert.deepEqual(Buffer.from(attachment.bytesBase64, 'base64'), png);
   assert.equal((await client.lookupRequest({spaceId: receipt.spaceId, requestId: attempt.original.requestId})).state, 'found');
   await page.screenshot({path: join(output, 'saved.png')});
   await page.setViewportSize({width: 600, height: 850}); await button('Feedback').click(); await expect(body).toHaveValue(prose);
   await page.screenshot({path: join(output, 'narrow.png')});
   assert.deepEqual(errors, []);
   assert(resourceFailures.every(item => lostResponse && new URL(item.url).pathname === '/api/v1/feedback-service/create'), JSON.stringify(resourceFailures));
   assert.equal(createRequests, 1);
   const report = {feedbackStorage, build: process.env.PAGE_SERVICE_BUILD ?? 'examples/harness/.local/ui-builds/2026-10-30T18-27-29-248Z-5fa2b065/result.json', observer: host.live ? 'Page public development-source' : 'apps/inspection-page/dist', live: host.live, url: host.url, selectedName, receipt, markers: references.map(item => item.markerId), pointer: true, savedRetainedReused: true, independentFeedbackAndContextRead: true, attachmentBytesEqual: true, unknownLookup: 'found', lostResponseRecovered: lostResponse, createRequests, errors, resourceFailures};
   await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2)); reports.push(report);
  } catch (error) {
   await writeFile(join(output, 'failure.json'), JSON.stringify({error: String(error), errors, resourceFailures, roots: page && await page.evaluate(() => globalThis.__roots?.filter(root => root.host.isConnected).map(root => ({host: root.host.outerHTML.slice(0,100), text: root.textContent.slice(-4000)})))}, null, 2));
   if (page) await page.screenshot({path: join(output, 'failure.png')}); throw error;
  } finally {await page?.context().close(); await host?.close(); await rm(temporary, {recursive: true, force: true});}
 }
 await writeFile(join(evidence, 'report.json'), JSON.stringify(reports, null, 2)); console.log(JSON.stringify(reports));
} finally {await browser.close();}
