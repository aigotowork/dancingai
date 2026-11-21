/** Runtime preview check, read-only unless fixtures are explicitly enabled on an isolated service. */
import assert from 'node:assert/strict';
import {mkdir, mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium, expect, selectors} from '@playwright/test';

const origin = process.env.STUDIO_ORIGIN;
if (!origin) throw Error('Set STUDIO_ORIGIN to the running Runtime Playground.');
const fixture = process.env.STUDIO_SEED_ISOLATED === '1';
const checkWorkspaceClose = !fixture && process.env.STUDIO_LOCATOR_ONLY !== '1';
const sceneUrl = new URL('/?scene=feedback' + (fixture ? `&fixture=${Date.now()}` : ''), origin).href;
const body = '计数按钮在窄屏里不容易找到。\n\n建议保留清晰的按钮边界，并让计数结果紧贴按钮。';
if (fixture) {
  assert.equal(new URL(origin).hostname, '127.0.0.1', 'Only seed a loopback fixture service');
  const {openFeedbackClient} = await import('@dancingai/api/feedback');
  const client = await openFeedbackClient({endpoint: new URL('/dancingai/', origin).href});
  const receipt = await client.submitFeedback({spaceId: client.discovery.spaces[0].id, requestId: `embedded-feedback-${Date.now()}`,
    conversations: [{comments: [{title: '调整计数按钮在窄屏上的布局', body, contextRefs: [],
      pageAnchors: [{pageUrl: sceneUrl, domId: 'playground-counter'}],
      attachments: [{name: '计数按钮复现步骤.txt', mediaType: 'text/plain', bytesBase64: Buffer.from('缩窄窗口后检查计数按钮。').toString('base64')}],
    }]}]});
  assert.equal(receipt.state, 'returned', JSON.stringify(receipt));
  assert.equal(receipt.result.value.state, 'complete', JSON.stringify(receipt));
}
const evidence = process.env.STUDIO_EVIDENCE ?? await mkdtemp(join(tmpdir(), 'dancingai-studio-controls-'));
await mkdir(evidence, {recursive: true});
await selectors.register('studio', () => ({
  query(root, selector) {return this.queryAll(root, selector)[0] ?? null;},
  queryAll(_root, selector) {
    return window.studioRoots.filter(root => {
      for (let host = root.host; host; host = host.getRootNode().host) {
        if (host.matches('[data-dancingai-page-tools]')) return host.isConnected;
      }
      return false;
    }).flatMap(root => [...root.querySelectorAll(selector)]);
  },
}));
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome'});
try {
  for (const [width, height] of [[1440, 1000], [390, 844]]) {
    const page = await browser.newPage({viewport: {width, height}});
    const errors = [], queries = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {if (request.url().endsWith('/page-feedback')) queries.push(request);});
    await page.addInitScript(() => {
      window.studioRoots = [];
      const attach = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function(options) {const root = attach.call(this, options); window.studioRoots.push(root); return root;};
    });
    const ui = selector => page.locator('studio=' + selector);
    const ring = ui('[aria-label="展开 Inspection"]');
    const launcher = ui('.dv-tool-launcher');
    const runtime = ui('.dv-tool-launcher [aria-label="React / Runtime Inspection"]');
    const feedback = ui('.dv-tool-launcher [aria-label="反馈"]');
    const inspectorPanel = ui('[data-surface="runtime"]');
    const feedbackPanel = ui('[data-surface="feedback"]');
    const locate = ui('.composer-actions [aria-label="定位本页反馈"]');
    if (checkWorkspaceClose) {
      await page.goto(origin, {waitUntil: 'domcontentloaded', timeout: 45000});
      await expect(page.locator('.playground-scene-status')).toHaveText('就绪', {timeout: 45000});
      if (await ring.isVisible()) await ring.click();
      if (!(await inspectorPanel.isVisible())) await runtime.click();
      await expect(inspectorPanel).toBeVisible();
      if (!(await feedbackPanel.isVisible())) await feedback.click();
      await expect(inspectorPanel).toBeVisible();
      await expect(feedbackPanel).toBeVisible();
      await expect(locate).toBeVisible();
      await expect(locate).toHaveAttribute('aria-pressed', 'false');
      await expect(ui('.dv-tool-launcher [aria-label*="本页反馈"]')).toHaveCount(0);
      const editor = ui('textarea.feedback-body');
      await expect(editor).toBeEditable();
      await editor.fill('关闭工作区后保留的草稿');
      const original = await editor.elementHandle();
      assert.equal(queries.length, 0, 'Opening feedback does not query page markers');
      const bar = await launcher.boundingBox();
      await locate.click();
      await expect(locate).toHaveAttribute('aria-pressed', 'true');
      assert.deepEqual(await launcher.boundingBox(), bar, 'Enabling markers leaves the global toolbar geometry unchanged');
      await page.mouse.move(0, height - 1);
      await page.screenshot({path: join(evidence, `studio-${width}.png`)});
      await ui('[data-surface="runtime"] .dv-tool-heading [aria-label="关闭React / Runtime Inspection"]').click();
      await expect(inspectorPanel).toBeHidden();
      await expect(feedbackPanel).toBeHidden();
      await expect(ui('.dv-tool-panels')).toBeHidden();
      await expect(feedback).toBeFocused();
      await feedback.click();
      await expect(editor).toHaveValue('关闭工作区后保留的草稿');
      assert.ok(await original.evaluate(element => element.isConnected));
      await expect(locate).toHaveAttribute('aria-pressed', 'false');
    }
    await page.goto(sceneUrl, {waitUntil: 'domcontentloaded', timeout: 45000});
    await expect(page.locator('.playground-scene-status')).toHaveText('就绪', {timeout: 45000});
    await expect(launcher).toBeVisible();
    if (await feedbackPanel.isVisible()) await ui('[data-surface="feedback"] .dv-tool-heading [aria-label="关闭反馈"]').click();
    await expect(feedbackPanel).toBeHidden();
    const embedded = page.locator('.playground-subject');
    const inlineLocate = embedded.locator('.composer-actions [aria-label="定位本页反馈"]');
    const layer = page.locator('body > .dv-page-feedback-viewport[data-dancingai-overlay-root="page-feedback"]');
    await expect(inlineLocate).toBeInViewport();
    await expect(inlineLocate).toHaveAttribute('aria-pressed', 'false');
    await expect(embedded.locator('.dv-tool-launcher [aria-label*="本页反馈"]')).toHaveCount(0);
    await page.screenshot({path: join(evidence, `embedded-${width}.png`)});
    const pageQuery = () => page.waitForResponse(response => response.url().endsWith('/page-feedback') &&
      response.request().postDataJSON()?.pageUrl === sceneUrl);
    const [embeddedResponse] = await Promise.all([pageQuery(), inlineLocate.click()]);
    assert.ok(embeddedResponse.ok());
    await expect(inlineLocate).toHaveAttribute('aria-pressed', 'true');
    await expect(layer).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    if (fixture) {
      const target = page.locator('#playground-counter');
      await target.evaluate(element => element.scrollIntoView({block: 'center'}));
      const marker = layer.getByRole('button', {name: /本页反馈：playground-counter/});
      await expect(marker).toBeVisible();
      await expect.poll(() => marker.evaluate(element => {
        const target = document.getElementById('playground-counter').getBoundingClientRect();
        const dot = element.getBoundingClientRect();
        return Math.abs(Math.min(innerWidth - 24, target.right) - (dot.left + dot.width / 2)) < 3 &&
          Math.abs(Math.max(14, target.top) - (dot.top + dot.height / 2)) < 3;
      }), {message: 'The marker follows the counter outside the embedded Studio'}).toBe(true);
      await page.screenshot({path: join(evidence, `embedded-marker-${width}.png`)});
      await marker.click();
      const dialog = embedded.getByRole('dialog', {name: '调整计数按钮在窄屏上的布局'});
      await expect(dialog.locator('.dv-page-feedback-body')).toHaveText(body);
      await expect(dialog.getByRole('region', {name: '附件'}).getByRole('link', {name: '计数按钮复现步骤.txt'})).toBeVisible();
      await expect(dialog.locator('footer').getByRole('link', {name: '打开反馈管理页'})).toHaveAttribute('href', /feedback=/);
      await page.screenshot({path: join(evidence, `page-feedback-detail-${width}.png`)});
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(marker).toBeFocused();
    }
    if (await ring.isVisible()) await ring.click();
    if (!(await feedbackPanel.isVisible())) await feedback.click();
    await expect(locate).toBeVisible();
    const [floatingResponse] = await Promise.all([pageQuery(), locate.click()]);
    assert.ok(floatingResponse.ok());
    await expect(inlineLocate).toHaveAttribute('aria-pressed', 'false');
    await expect(layer).toHaveCount(0);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`${width}px: both Studio footer icons, exclusive markers${fixture ? ', embedded anchor detail, attachment and focus return' : ''}${checkWorkspaceClose ? ', stable global toolbar, single close and draft return' : ''}`);
  }
} finally {await browser.close();}
