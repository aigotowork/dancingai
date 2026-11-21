/** Real Runtime selection paint must end on Escape, panel close and tool close. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const require = createRequire(process.env.INSPECTION_BROWSER_PACKAGE ?? new URL('../../../../.tools/inspection-development/package.json', import.meta.url)); const { chromium, selectors } = require(process.env.INSPECTION_BROWSER_PACKAGE ? 'playwright' : '@playwright/test');
const output = resolve(process.env.EXPERIENCE_EVIDENCE_DIR ?? `.tools/inspection-development/examples/self-feedback/.local/evidence/runtime-highlight-${Date.now()}`);
await mkdir(output, { recursive: true });
await selectors.register('runtime-highlight', () => ({
  query(root, selector) { return this.queryAll(root, selector)[0] ?? null; },
  queryAll(root, selector) {
    const subject = selector.startsWith('subject|');
    if (subject) selector = selector.slice('subject|'.length);
    const boundary = root === document ? document.querySelector(subject ? '#subject' : '[data-dancingai-review-control-host]') : root;
    if (!boundary) return [];
    const within = (element) => {
      let node = element;
      while (node) { if (node === boundary || boundary.contains(node)) return true; const scope = node.getRootNode(); node = scope instanceof ShadowRoot ? scope.host : null; }
      return false;
    };
    return [...new Set([boundary, ...(globalThis.__highlightRoots ?? []).filter((scope) => scope.host.isConnected && within(scope.host))].flatMap((scope) => [...scope.querySelectorAll(selector)]))];
  },
}));
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? '/usr/bin/google-chrome' }); const context = await browser.newContext({ ignoreHTTPSErrors: process.env.EXPERIENCE_IGNORE_HTTPS_ERRORS === 'true', viewport: { width: 1600, height: 1100 } });
await context.addInitScript(() => { globalThis.__highlightRoots = []; const attach = Element.prototype.attachShadow; Element.prototype.attachShadow = function (options) { const root = attach.call(this, options); globalThis.__highlightRoots.push(root); return root; }; });
const page = await context.newPage(), errors = [], checks = [], writes = [], sources = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('request', (request) => { if (request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/feedback-service/create')) writes.push(request.url()); });
page.on('response', (response) => { if (/\/inspection\/(client|overlay-agent)\/(src|dist)\//.test(response.url())) sources.push(response.url()); });
const ui = (selector) => page.locator(`runtime-highlight=${selector}`).filter({ visible: true });
const action = (label) => ui(`button[aria-label="${label}"]`);
const target = process.env.EXPERIENCE_HIGHLIGHT_TARGET === 'subject' ? 'IconButton' : 'ExampleOrder';
const selectedHeading = () => ui('[aria-label="选中组件详情"] h3').filter({ hasText: new RegExp(`^${target}$`) }).first();
const boxCount = () => page.evaluate(() => [...document.querySelectorAll('[data-dancingai-overlay-root]')].reduce((count, root) => count + (root.shadowRoot?.querySelectorAll('[data-dancingai-overlay-box="component"]').length ?? 0), 0));
const result = { status: 'failed', target, checks, errors, writes, sources };
async function waitForBoxes(expected, timeout = 8000) { await page.waitForFunction((expected) => [...document.querySelectorAll('[data-dancingai-overlay-root]')].reduce((count, root) => count + (root.shadowRoot?.querySelectorAll('[data-dancingai-overlay-box="component"]').length ?? 0), 0) === expected, expected, { timeout }); }
async function checkpoint(name, expected = 0) {
  let failure;
  try { await waitForBoxes(expected); } catch (error) { failure = error.message; }
  const boxes = await boxCount();
  checks.push({ name, expected, boxes, passed: !failure, ...(failure ? { failure } : {}) });
  await page.screenshot({ path: resolve(output, `${checks.length}-${name}.png`), fullPage: true });
}
async function pick() {
  await action('选择 Runtime 组件').click();
  await ui('button').filter({ hasText: /^取消选择$/ }).waitFor();
  if (target === 'IconButton') await page.locator('runtime-highlight=subject|button[aria-label="想法"]').filter({ visible: true }).first().click({ position: { x: 4, y: 4 } }); else await page.locator('#sample').getByRole('button', { name: '处理示例订单 0', exact: true }).click();
  await selectedHeading().waitFor({ timeout: 30000 });
  await waitForBoxes(1);
}
try {
  await page.goto(process.env.EXPERIENCE_URL ?? 'https://192.168.2.178:5440/?dancingai=true');
  await page.locator('#feedback:not([disabled])').waitFor({ timeout: 60000 });
  await page.locator('#feedback').click();
  if (await action('切换标准模式').count()) await action('切换标准模式').click();
  // Inspect without an open Feedback panel, matching the standalone Runtime flow.
  if ((await action('想法').getAttribute('aria-pressed')) === 'true') await action('想法').click();
  await action('Runtime Inspection').click();
  await pick();
  await checkpoint('selected', 1);
  await page.keyboard.press('Escape');
  await checkpoint('escape-clears-paint');
  await selectedHeading().waitFor();
  await page.setViewportSize({ width: 1599, height: 1100 });
  await page.setViewportSize({ width: 1600, height: 1100 });
  await checkpoint('resize-does-not-repaint');
  await pick();
  await action('Runtime Inspection').click();
  await checkpoint('runtime-panel-close-clears-paint');
  await action('Runtime Inspection').click();
  await checkpoint('reopen-keeps-details-without-paint');
  await selectedHeading().waitFor();
  await pick();
  await action('关闭页面工具').click();
  await checkpoint('close-all-tools-clears-paint');
  assert.deepEqual(errors, []);
  assert.deepEqual(writes, []);
  assert.ok( checks.every((check) => check.passed), 'Some highlight lifecycle transitions failed' );
  result.status = 'passed';
} catch (error) {
  result.failure = error.stack;
  result.pageStatus = await page.locator('body').innerText();
  process.exitCode = 1;
  await page.screenshot({ path: resolve(output, 'failure.png'), fullPage: true }).catch(() => {});
} finally { await writeFile(resolve(output, 'result.json'), JSON.stringify(result, null, 2)); await browser.close(); console.log(JSON.stringify({ ...result, output }, null, 2)); }
