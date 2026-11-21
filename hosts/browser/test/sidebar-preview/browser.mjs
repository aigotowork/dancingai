/** Read-only live Sidebar check: real inputs, narrow widths and outer observer source capture. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';

const require = createRequire(new URL('../../package.json', import.meta.url));
const {chromium, expect, selectors} = require('@playwright/test');
const url = process.env.SIDEBAR_PREVIEW_URL ?? 'http://127.0.0.1:5440/?dancingai=true&surface=sidebar';
const evidence = resolve(process.env.SIDEBAR_PREVIEW_EVIDENCE ?? `apps/browser/.local/sidebar-preview-${new Date().toISOString().replaceAll(':', '-')}`);
await mkdir(evidence, {recursive: true});
await selectors.register('sidebar-observer', () => ({
  query(_root, selector) {return globalThis.__sidebarObserverRoots?.find(root => root.host.matches('[data-dancingai-page-tools]'))?.querySelector(selector) ?? null;},
  queryAll(_root, selector) {return [...(globalThis.__sidebarObserverRoots?.find(root => root.host.matches('[data-dancingai-page-tools]'))?.querySelectorAll(selector) ?? [])];},
}));
const browser = await chromium.launch({headless: true, executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const context = await browser.newContext({viewport: {width: 1440, height: 1100}, permissions: ['clipboard-read', 'clipboard-write']});
const errors = [], effects = [], checkpoints = [];
let page;
try {
  // Observe the original closed observer root; do not alter its mode or tool exclusion.
  await context.addInitScript(() => {
    globalThis.__sidebarObserverRoots = [];
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function(options) {const root = attach.call(this, options); if (options.mode === 'closed') globalThis.__sidebarObserverRoots.push(root); return root;};
  });
  page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/v1/local-feedback/rpc', async route => {
    const request = route.request(), method = request.postDataJSON()?.method;
    if (['save', 'reply', 'setStatus', 'importResource', 'attachResource'].includes(method)) {
      effects.push(method); await route.abort();
    } else await route.continue();
  });
  await page.goto(url);
  await expect(page.locator('#feedback')).toBeEnabled({timeout: 60000});
  const environment = await page.evaluate(() => ({chromeRuntime: typeof globalThis.chrome?.runtime, chromeStorage: typeof globalThis.chrome?.storage, userAgent: navigator.userAgent}));
  assert.equal(environment.chromeRuntime, 'undefined'); assert.equal(environment.chromeStorage, 'undefined');
  await page.locator('#scenario').selectOption('draft');
  const input = page.locator('#subject #file-feedback-body');
  const body = '实际浏览器 Sidebar 草稿：窄栏切换时保留输入，不提交。';
  await input.fill(body);
  for (const width of ['320', '384']) {
    await page.locator('#width').selectOption(width);
    for (const tab of ['opinions', 'inspect', 'feedback']) {
      await page.locator(`#subject #v2-tab-${tab}`).click();
      await expect(page.locator(`#subject #v2-tab-${tab}`)).toHaveAttribute('aria-selected', 'true');
    }
    await expect(input).toHaveValue(body);
    await page.locator('#subject #v2-settings-trigger').click();
    await expect(page.locator('#subject .file-settings')).toBeVisible();
    await page.locator('#subject #v2-settings-trigger').click();
    await expect(input).toBeVisible(); await expect(input).toHaveValue(body);
    const geometry = await page.locator('#subject').evaluate(node => {
      const rect = node.getBoundingClientRect(), workspace = node.querySelector('.v2-content'), text = node.querySelector('#file-feedback-body');
      return {width: rect.width, clientWidth: node.clientWidth, scrollWidth: node.scrollWidth, workspaceWidth: workspace.clientWidth, workspaceScrollWidth: workspace.scrollWidth, inputWidth: text.getBoundingClientRect().width, contentPadding: getComputedStyle(workspace).paddingLeft, brandDisplay: getComputedStyle(node.querySelector(".v2-brand")).display, draft: text.value};
    });
    assert.equal(geometry.width, Number(width)); assert(geometry.scrollWidth <= geometry.clientWidth + 1); assert(geometry.workspaceScrollWidth <= geometry.workspaceWidth + 1);
    if (width === "320") {assert.equal(geometry.contentPadding, "12px"); assert.equal(geometry.brandDisplay, "none");}
    checkpoints.push({state: 'draft', width, geometry});
    await page.screenshot({path: join(evidence, `draft-${width}.png`), fullPage: true});
  }
  const scrolling = [];
  for (const height of [500, 700]) {
    await page.locator('#subject').evaluate((node, value) => {node.style.height = `${value}px`; node.style.minHeight = '0';}, height);
    const area = page.locator('#subject .v2-content');
    await area.hover(); await page.mouse.wheel(0, 600);
    await expect.poll(() => area.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
    await input.scrollIntoViewIfNeeded(); await expect(input).toHaveValue(body);
    const geometry = await page.locator('#subject').evaluate(node => {
      const area = node.querySelector('.v2-content'), footer = node.querySelector('.v2-tray');
      return {height: node.getBoundingClientRect().height, viewportHeight: area.clientHeight, contentHeight: area.scrollHeight, scrollTop: area.scrollTop, footerBottom: footer.getBoundingClientRect().bottom, subjectBottom: node.getBoundingClientRect().bottom};
    });
    assert.equal(geometry.height, height); assert(geometry.viewportHeight > 100); assert(geometry.contentHeight > geometry.viewportHeight); assert(geometry.footerBottom <= geometry.subjectBottom);
    scrolling.push(geometry);
    await page.screenshot({path: join(evidence, `scroll-${height}.png`), fullPage: true});
  }
  await page.locator('#feedback').click();
  const snapshot = () => page.evaluate(async () => (await (await import('/src/observer.ts')).observerReady).mount.controller.getSnapshot());
  await expect.poll(async () => (await snapshot()).task).toBe('review-selecting');
  await input.click();
  await expect.poll(async () => (await snapshot()).component).toBeTruthy();
  const selected = await snapshot();
  await writeFile(join(evidence, 'selected-source.json'), JSON.stringify(selected, null, 2));
  const observer = selector => page.locator(`sidebar-observer=${selector}`);
  await observer('textarea[aria-label="反馈正文"]').fill('只读验收：请核对 Sidebar 反馈输入的源码身份。');
  await observer('button').filter({visible: true}).filter({hasText: /^采集现场并复制给 Agent$/}).click();
  const agentContext = observer('textarea[aria-label="Agent 上下文"]');
  await expect(agentContext).toBeVisible({timeout: 45000});
  const source = await agentContext.inputValue();
  assert.match(source, /apps\/browser\/src\/v2\//);
  await writeFile(join(evidence, 'agent-context.txt'), source);
  await page.screenshot({path: join(evidence, 'source-context.png'), fullPage: true});
  const images = await observer('[aria-label="单独附加图片"] a').count();
  assert(images > 0);
  await page.evaluate(async () => (await (await import('/src/observer.ts')).observerReady).mount.dispose());
  for (const scenario of ['empty', 'disconnected', 'error']) {
    await page.locator('#scenario').selectOption(scenario);
    await expect(page.locator('#subject .sidebar-preview-notice')).toContainText(scenario);
    await expect(input).toHaveValue('');
  }
  await page.locator('#width').selectOption('320');
  await expect(page.locator('#subject .file-feedback .v2-error')).toContainText('目录服务不可用');
  await page.locator('#subject .file-feedback .v2-error').scrollIntoViewIfNeeded();
  await page.screenshot({path: join(evidence, 'error-320.png'), fullPage: true});
  assert.deepEqual(errors, []); assert.deepEqual(effects, []);
  await writeFile(join(evidence, 'result.json'), JSON.stringify({passed: true, url, environment, errors, blockedPersistenceAttempts: effects, checkpoints, scrolling, selectedComponent: selected.component, images, sourceFile: 'agent-context.txt'}, null, 2));
  console.log(JSON.stringify({passed: true, evidence, component: selected.component, images}, null, 2));
} catch (error) {
  await page?.screenshot({path: join(evidence, 'failure.png'), fullPage: true}).catch(() => {});
  await writeFile(join(evidence, 'failure.json'), JSON.stringify({error: String(error), errors, blockedPersistenceAttempts: effects, checkpoints}, null, 2));
  console.error({evidence}); throw error;
} finally {await context.close(); await browser.close();}
