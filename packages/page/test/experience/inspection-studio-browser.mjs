/** Real Studio → original Notes → Feedback API, using an isolated playground service. */
import assert from 'node:assert/strict';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium, expect as baseExpect, selectors} from '@playwright/test';
import {openFeedbackClient} from '@dancingai/api/feedback';

// Start scripts/dev.mjs with DANCINGAI_PLAYGROUND_DATA pointing to a test directory.
const origin = process.env.STUDIO_TEST_ORIGIN;
if (!origin || process.env.STUDIO_TEST_ISOLATED !== '1') throw Error('Supply STUDIO_TEST_ORIGIN and STUDIO_TEST_ISOLATED=1 for an isolated test service.');
const evidence = resolve(process.env.STUDIO_TEST_EVIDENCE ?? '.local/inspection-studio-integration/evidence');
const expect = baseExpect.configure({timeout: 30000});
await mkdir(evidence, {recursive: true});
await selectors.register('studio', () => ({
  query(root, selector) {return this.queryAll(root, selector)[0] ?? null;},
  queryAll(_root, selector) {
    return window.__studioRoots.filter(root => {
      let host = root.host;
      while (host) {if (host.matches('[data-dancingai-page-tools]')) return host.isConnected; host = host.getRootNode().host;}
      return false;
    }).flatMap(root => [...root.querySelectorAll(selector)]);
  },
}));
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome'});
const context = await browser.newContext({viewport: {width: 1440, height: 1000}, permissions: ['clipboard-read', 'clipboard-write']});
await context.addInitScript(() => {
  window.__studioRoots = [];
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function(options) {const root = attach.call(this, options); window.__studioRoots.push(root); return root;};
});
const page = await context.newPage(), errors = [], writes = [], checks = [], report = {status: 'failed', checks, errors, writes};
page.on('pageerror', error => errors.push(error.message));
page.on('crash', () => errors.push('Browser page crashed'));
page.on('request', request => {if (request.method() === 'POST' && /\/feedback-service\/(?:create|submit)$/.test(request.url())) writes.push(request.postDataJSON());});
page.setDefaultTimeout(20000);
const ui = selector => page.locator('studio=' + selector).filter({visible: true}).first();
const action = label => ui(`[aria-label="${label}"]`);
const tab = view => ui(`#dancingai-runtime-tab-${view}`);
const editor = () => action('反馈正文');
async function materialCount() {return page.locator('studio=.reference-row').filter({visible: true}).count();}
async function screenshot(name) {await page.screenshot({path: resolve(evidence, name + '.png')});}
async function geometry() {
  return ui('.dv-tool-panels').evaluate(element => {
    const panel = element.getBoundingClientRect();
    const actions = window.__studioRoots.flatMap(root => [...root.querySelectorAll('.composer-actions')]).filter(node => node.getBoundingClientRect().height > 0).at(-1)?.getBoundingClientRect();
    return {panel: {x: panel.x, y: panel.y, right: panel.right, bottom: panel.bottom}, actions: actions && {y: actions.y, bottom: actions.bottom}};
  });
}
try {
  await page.goto(origin);
  await expect(page.locator('.playground-scene-status')).toHaveText('就绪', {timeout: 60000});
  await ui('nav [aria-label="展开 Inspection"]').click();
  await ui('nav [aria-label="React / Runtime Inspection"]').click();
  const grip = await ui('[data-surface="runtime"] .dv-tool-heading .panel-name').boundingBox();
  await page.mouse.move(grip.x + 60, grip.y + grip.height / 2); await page.mouse.down();
  await page.mouse.move(720, 70, {steps: 5}); await page.mouse.up();
  await action('浏览页面结构').click();
  await page.locator('studio=[data-surface="runtime"] .dv-studio-navigation .dv-studio-tree button').filter({hasText: /^ComponentSample$/}).first().click();
  await expect(ui('[data-surface="runtime"] .dv-studio-subject strong')).toHaveText('ComponentSample');
  await expect(tab('state')).toHaveAttribute('aria-selected', 'true');
  const count = page.locator('studio=#dancingai-runtime-reader [aria-label="Hook 值"] .dv-runtime-value-row').filter({hasText: /^count\s*\d+$/}).locator('dd');
  await expect(count).toHaveText('0');
  await page.locator('#playground-counter').click();
  await expect(count).toHaveText('1');
  await action('加入当前面板上下文').click();
  await expect(editor()).toHaveValue(/\[#1\]/);
  await tab('overview').click(); await action('加入当前面板上下文').click();
  await expect(editor()).toHaveValue(/\[#2\]/);
  await tab('structure').click(); await action('向下展示层数').fill('5');
  await action('显示结构边界').click();
  await action('显示外部名称标签').click();
  await expect(page.locator('[data-dancingai-component-overview] .box').first()).toBeVisible();
  report.outlines = await page.locator('[data-dancingai-component-overview]').evaluate(host => [...host.shadowRoot.querySelectorAll('.box')].map(box => {
    const label = box.querySelector('.exploration-boundary'), a = box.getBoundingClientRect(), b = label.getBoundingClientRect();
    return {id: box.dataset.nodeId, visible: !!b.width && !!b.height && getComputedStyle(label).visibility !== 'hidden', outside: b.bottom <= a.top + 1 || b.top >= a.bottom - 1 || b.right <= a.left + 1 || b.left >= a.right - 1};
  }));
  assert(report.outlines.some(item => item.visible));
  assert(report.outlines.filter(item => item.visible).every(item => item.outside));
  await action('复制当前面板内容').click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/ComponentSample/);
  await action('加入当前面板上下文').click();
  await expect(editor()).toHaveValue(/\[#3\]/);
  checks.push('real component, named Hooks, distinct panel materials, depth5, exterior structure labels and copy');
  await screenshot('studio-structure');
  await action('显示结构边界').click();

  await action('截图并预览').click();
  await expect(ui('.dv-studio-capture img')).toHaveAttribute('alt', '当前对象截图');
  const selectedImage = await ui('.dv-studio-capture img').getAttribute('src');
  assert(selectedImage.startsWith('data:image/png;base64,'));
  await writeFile(resolve(evidence, 'studio-selected.png'), Buffer.from(selectedImage.split(',')[1], 'base64'));
  await action('复制截图').click();
  await expect.poll(() => page.evaluate(async () => (await navigator.clipboard.read()).flatMap(item => item.types))).toContain('image/png');
  const downloadEvent = page.waitForEvent('download'); await action('下载截图').click(); const download = await downloadEvent;
  assert.deepEqual(await readFile(await download.path()), Buffer.from(selectedImage.split(',')[1], 'base64'));
  await action('父级').click();
  await expect(ui('.dv-studio-capture img')).toHaveAttribute('alt', '父级截图');
  await action('页面').click();
  await expect(ui('.dv-studio-capture img')).toHaveAttribute('alt', '页面截图');
  await action('当前对象').click();
  await expect(ui('.dv-studio-capture img')).toHaveAttribute('alt', '当前对象截图');
  const beforeImage = await materialCount();
  await action('加入反馈').click();
  await expect.poll(materialCount).toBe(beforeImage + 1);
  const beforeQuick = await materialCount();
  await action('添加对话材料').click(); await action('添加当前组件截图').click();
  await expect.poll(materialCount).toBe(beforeQuick + 1);
  const beforePaste = await materialCount();
  await editor().focus(); await editor().press('ControlOrMeta+V');
  await expect.poll(materialCount).toBe(beforePaste + 1);
  checks.push('selected, parent and page real PNG; frozen image copy/download; plus directly collects; clipboard pastes image resource');

  await page.evaluate(() => {
    const style = document.createElement('style'); style.id = 'studio-test-style'; style.textContent = ':root{--studio-test-color:#6552cb}.studio-token-subject{color:var(--studio-test-color)}'; document.head.append(style);
    const sample = document.createElement('div'); sample.id = 'studio-test-subject'; sample.className = 'studio-token-subject'; sample.textContent = 'Token preview'; sample.style.cssText = 'position:fixed;left:510px;top:210px;padding:10px'; document.body.append(sample);
  });
  await ui('nav [aria-label="CSS"]').click(); await action('搜索 CSS').fill('--studio-test-color');
  const color = action('选择 --studio-test-color'); await expect(color).toBeVisible();
  await color.hover(); await expect(page.locator('[data-dancingai-overlay-root="css-impact"]').first()).toBeVisible();
  await color.fill('#285aaa');
  await expect(page.locator('#studio-test-subject')).toHaveCSS('color', 'rgb(40, 90, 170)');
  const beforeCss = await materialCount(); await action('将当前 CSS 加入上下文').click();
  await expect.poll(materialCount).toBe(beforeCss + 1);
  await screenshot('studio-css');
  await ui('nav [aria-label="React / Runtime Inspection"]').click();
  await expect(page.locator('#studio-test-subject')).toHaveCSS('color', 'rgb(101, 82, 203)');
  assert.equal(await page.locator('[data-dancingai-overlay-root="css-impact"]').count(), 0);
  await page.evaluate(() => {document.querySelector('#studio-test-subject').remove(); document.querySelector('#studio-test-style').remove();});
  checks.push('native CSS color selector, real impact regions, filtered-view material and preview rollback');

  await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = 24; const paint = canvas.getContext('2d'); paint.fillStyle = '#6552cb'; paint.fillRect(0, 0, 32, 24);
    window.__studioBusinessData = {amount: 10, currency: 'CNY'};
    window.__studioRegistration = window.dancingai.inspection.register({id: 'studio-test', label: 'Studio test objects', isCurrent: () => true,
      list: () => ({items: [{id: 'order', label: 'Order #42', type: 'Order'}, {id: 'customer', label: 'Customer', type: 'Customer'}], truncated: false}),
      inspect: id => id === 'order' ? {id, label: 'Order #42', type: 'Order', data: window.__studioBusinessData, relations: [{type: 'purchased-by', target: {source: 'studio-test', id: 'customer'}}], gaps: [], capabilities: {capture: () => ({dataUrl: canvas.toDataURL(), scope: 'scene', capturedAt: new Date().toISOString(), gaps: []})}} : id === 'customer' ? {id, label: 'Customer', type: 'Customer', data: {name: 'Lin'}, relations: [], gaps: []} : undefined});
  });
  await ui('nav [aria-label="对象与数据"]').click(); await action('对象来源').selectOption('studio-test');
  await ui('[data-ui-block="object-data-workspace"] .dv-studio-tree button').filter({hasText: 'Order #42'}).click();
  await action('对象与数据详情').locator('#dancingai-objects-tab-data').click();
  await expect(ui('#dancingai-objects-reader')).toContainText('10');
  await page.evaluate(() => {window.__studioBusinessData.amount = 12;});
  await action('加入当前对象面板上下文').click();
  await action('刷新对象数据').click(); await expect(ui('#dancingai-objects-reader')).toContainText('12');
  await action('对象图像').click(); await expect(ui('.dv-studio-capture img')).toHaveAttribute('alt', '整个场景图像');
  await expect(ui('.dv-studio-capture footer')).toContainText('实际范围：整个场景');
  await page.keyboard.press('Escape');
  await ui('#dancingai-objects-tab-relations').click(); await expect(ui('#dancingai-objects-reader')).toContainText('purchased-by');
  await ui('.dv-object-relations button').click(); await expect(ui('.dv-object-path strong')).toContainText('Customer');
  await ui('#dancingai-objects-tab-data').click(); await expect(ui('#dancingai-objects-reader')).toContainText('Lin');
  assert.equal(await page.locator('studio=[aria-label="对象图像"]').filter({visible: true}).count(), 0);
  checks.push('published object provider, frozen viewed data, explicit refresh, general relation and nonvisual object; actual image scope preserved');
  await screenshot('studio-objects');
  await page.evaluate(() => window.__studioRegistration.dispose());

  await ui('nav [aria-label="React / Runtime Inspection"]').click();
  await expect(editor()).toBeVisible();
  const body = `[Inspection Studio integration] ${new Date().toISOString()}\n` + await editor().inputValue();
  await editor().fill(body);
  const bounds = await geometry(); report.geometry = bounds;
  assert(bounds.actions && bounds.actions.bottom <= bounds.panel.bottom + 1 && bounds.actions.y >= bounds.panel.y);
  await screenshot('studio-feedback');
  const submitted = page.waitForResponse(response => response.url().endsWith('/feedback-service/submit') && response.request().method() === 'POST');
  await action('提交反馈').click();
  const response = await submitted; assert.equal(response.status(), 200);
  const receipt = await response.json(); assert.equal(receipt.state, 'returned'); assert.equal(receipt.result.ok, true); assert.equal(receipt.result.value.state, 'complete');
  const feedbackId = receipt.result.value.steps.find(step => step.kind === 'annotation' && step.effect === 'saved')?.address; assert(feedbackId);
  report.receipt = {state: 'saved', serverId: receipt.serverId, spaceId: receipt.spaceId, feedbackId, requestId: receipt.originalRequest.requestId};
  const client = await openFeedbackClient({endpoint: origin + '/dancingai/'});
  const saved = await client.readFeedback({spaceId: receipt.spaceId, feedbackId});
  assert.equal(saved.record.state, 'valid'); assert(saved.record.record.content.includes(body));
  const attachments = [];
  for (const resource of saved.attachments.items) {
    assert(resource.resourceId);
    attachments.push(await client.readAttachment({spaceId: receipt.spaceId, feedbackId, resourceId: resource.resourceId}));
  }
  const materials = attachments.filter(item => item.mediaType === 'application/json').map(item => JSON.parse(Buffer.from(item.bytesBase64, 'base64').toString('utf8')));
  assert(materials.some(item => item.origin?.view === 'state' && item.capture.snapshot.state));
  // Overview labels the originating tab and retains the same core context as the state tab.
  assert(materials.some(item => item.origin?.view === 'overview' && item.capture.snapshot.component.displayName === 'ComponentSample' && item.capture.snapshot.state?.status === 'found'));
  assert(materials.some(item => item.origin?.view === 'structure' && item.origin.depth === 5 && item.capture.structure.nodes.length));
  assert(materials.some(item => item.kind === 'object-inspection' && item.view === 'data' && item.object.data.amount === 10));
  assert(attachments.some(item => item.name.includes('inspection-css') && Buffer.from(item.bytesBase64, 'base64').toString('utf8').includes('--studio-test-color: #285aaa')));
  const images = attachments.filter(item => item.mediaType === 'image/png'); assert(images.length >= 2);
  assert(images.some(item => item.bytesBase64 === selectedImage.split(',')[1]));
  report.readback = {attachmentCount: attachments.length, imageCount: images.length, materials};
  await writeFile(resolve(evidence, 'studio-readback.json'), JSON.stringify(saved, null, 2));
  assert.equal(writes.length, 1);
  checks.push('one original Feedback API write, exact body, distinct panel JSON and original PNG bytes read back by SDK');

  for (const width of [390, 320]) {
    await page.setViewportSize({width, height: 800});
    const bounds = await geometry(); assert(bounds.panel.x >= -1 && bounds.panel.right <= width + 1 && bounds.panel.bottom <= 801);
    assert(bounds.actions && bounds.actions.bottom <= bounds.panel.bottom + 1);
    await screenshot('studio-' + width);
  }
  checks.push('320/390px workspace bounds and persistent feedback actions');
  assert.deepEqual(errors, []); report.status = 'passed';
} catch (error) {
  report.failure = error.stack; process.exitCode = 1;
  report.alerts = await page.locator('studio=[role="alert"]').allTextContents().catch(() => []);
  await screenshot('studio-failure').catch(() => {});
} finally {
  await writeFile(resolve(evidence, 'studio-report.json'), JSON.stringify(report, null, 2));
  await browser.close(); console.log(JSON.stringify({status: report.status, checks, errors, failure: report.failure, alerts: report.alerts, receipt: report.receipt, geometry: report.geometry, attachmentCount: report.readback?.attachmentCount, evidence}, null, 2));
}
