import { observeSharedShell } from './shared-shell.mjs';
/** Real MV3 Worker + production page injection; CDP observes the original closed root. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';

const require = createRequire(process.env.INSPECTION_BROWSER_PACKAGE ?? new URL('../../package.json', import.meta.url)); const { chromium } = require('playwright'); const extension = resolve(process.env.INSPECTION_EXTENSION_DIRECTORY ?? 'apps/browser/dist');
const output = resolve(process.env.EXPERIENCE_EVIDENCE_DIR ?? `apps/browser/.local/page-tools-${Date.now()}`); const temporary = await mkdtemp(join(tmpdir(), 'inspection-page-tools-'));
await mkdir(output, { recursive: true });
const server = createServer((_request, response) => {
  response.setHeader('content-type', 'text/html; charset=utf-8');
  response.end('<!doctype html><html lang="zh-CN"><title>插件注入用户流程</title><style>body{font:16px system-ui;padding:48px;background:#f4f5f3}main{max-width:440px}button{padding:12px}</style><main><h1>账户设置</h1><p>在真实业务页面检查元素并记录意见。</p><button id="subject">保存设置</button></main></html>');
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const url = `http://127.0.0.1:${server.address().port}/`;
let context;
const checks = [], errors = [], result = { status: 'failed', extension, checks, errors, scope: 'Production extension injection in a disposable profile; local draft only, no service write or Runtime admission manufactured.' };
try {
  context = await chromium.launchPersistentContext(join(temporary, 'profile'), {
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROME_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE } : {}),
    viewport: { width: 1440, height: 1000 },
    args: ['--no-sandbox', '--enable-unsafe-extension-debugging', `--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 20000 })); const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url);
  const tabId = await worker.evaluate(async (url) => (await chrome.tabs.query({})).find((tab) => tab.url === url)?.id, url);
  assert.equal(typeof tabId, 'number');
  await worker.evaluate((tabId) => chrome.scripting.executeScript({ target: { tabId }, files: ['page-context.js'] }), tabId);
  await page.locator('[data-dancingai-page-tools="extension"]').waitFor();
  const cdp = await context.newCDPSession(page); const { query, wait, button, click } = await observeSharedShell(page, cdp);
  async function checkpoint(name) { checks.push(name); await page.screenshot({ path: join(output, `${checks.length}-${name}.png`), fullPage: true }); }
  await wait('.dv-tool-launcher button');
  if ((await query(button('展开 Inspection')))?.visible) await click('展开 Inspection');
  if ((await query(button('切换标准模式')))?.visible) await click('切换标准模式');
  await wait(button('想法'));
  assert.equal(await query(button('Runtime Inspection')), null, 'Plain HTML must not acquire Runtime authority');
  if ((await query(button('想法'))).expanded !== 'true') await click('想法');
  const body = page.getByLabel('想法正文', { exact: true });
  await body.waitFor();
  const draft = '插件统一界面：关闭、模式切换和重新打开保留这条草稿。';
  await body.fill(draft);
  await click('想法');
  await wait('[data-surface="feedback"]', false);
  assert.equal((await query(button('想法'))).expanded, 'false');
  await click('想法');
  await body.waitFor();
  assert.equal(await body.inputValue(), draft);
  await click('关闭想法');
  await wait('[data-surface="feedback"]', false);
  assert.equal((await query(button('想法'))).pressed, 'false');
  await checkpoint('feedback-toggle-and-header-sync');
  for (const [label, surface, marker] of [['HTML Inspection', 'html', '[data-harness-inspection-panel="html"]'], ['CSS', 'css', '[data-harness-inspection-panel="css"]']]) {
    await click(label);
    await wait(`[data-surface="${surface}"]`);
    assert.equal(await page.locator(marker).count(), 1);
    assert.equal(await page.locator(marker).locator('.inspection-shell > header, .css-panel > header').count(), 0, 'Only the shared shell owns a panel header');
    await click(`收起${label}`);
    assert.equal((await query(`[data-surface="${surface}"]`)).compact, 'true');
    await click(`展开${label}`);
    await click(label);
    await wait(`[data-surface="${surface}"]`, false);
    await click(label);
    await wait(`[data-surface="${surface}"]`);
    await click(`关闭${label}`);
    await wait(`[data-surface="${surface}"]`, false);
    await checkpoint(`${surface}-shared-shell-toggle-and-compact`);
  }
  await click('HTML Inspection');
  const nativeHtml = page.locator('[data-harness-inspection-panel="html"]');
  await nativeHtml.getByRole('button', { name: '选择元素', exact: true }).click();
  await page.locator('[data-file-feedback-picker="element"]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('[data-file-feedback-picker]').waitFor({ state: 'detached' });
  await nativeHtml.getByRole('button', { name: '选择元素', exact: true }).waitFor();
  await nativeHtml.getByRole('button', { name: '选择元素', exact: true }).click();
  await page.locator('#subject').click();
  await page.locator('[data-file-feedback-picker]').waitFor({ state: 'detached' });
  await nativeHtml.locator('[aria-label="节点详情"]').filter({ hasText: '保存设置' }).waitFor();
  await click('关闭HTML Inspection');
  assert.equal(await page.locator('[data-file-feedback-picker]').count(), 0);
  await checkpoint('native-element-pick-and-escape-state');
  await click('想法');
  await click('切换精简模式');
  await wait(button('评论与已有想法'));
  assert.equal(await body.inputValue(), draft);
  await click('评论与已有想法');
  await wait('[data-surface="feedback"]', false);
  await click('评论与已有想法');
  await wait('[data-surface="feedback"]');
  await click('收起 Inspection');
  await wait(button('展开 Inspection'));
  await click('展开 Inspection');
  await wait('[data-surface="feedback"]');
  await page.getByRole('tab', { name: '写想法', exact: true }).click();
  await body.waitFor();
  await click('切换标准模式');
  assert.equal(await body.inputValue(), draft);
  await checkpoint('mode-collapse-reopen-retains-draft');
  await page.setViewportSize({ width: 390, height: 844 });
  await click('切换精简模式');
  await click('收起 Inspection');
  const ring = await wait(button('展开 Inspection'));
  assert.ok(ring.x > 0 && ring.x < 390 && ring.y > 0 && ring.y < 844, 'Collapsed launcher remains reachable');
  await click('展开 Inspection');
  await wait('[data-surface="feedback"]');
  assert.equal(await body.inputValue(), draft);
  await checkpoint('mobile-mode-remains-reachable');
  await click('切换标准模式');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await click('关闭页面工具');
  await page.locator('[data-dancingai-page-tools="extension"]').waitFor({ state: 'hidden' });
  await worker.evaluate((tabId) => chrome.scripting.executeScript({ target: { tabId }, files: ['page-context.js'] }), tabId);
  await wait(button('想法'));
  assert.equal(await page.locator('[data-dancingai-page-tools="extension"]').count(), 1);
  if ((await query(button('想法'))).expanded !== 'true') await click('想法');
  await body.waitFor();
  assert.equal(await body.inputValue(), draft);
  await checkpoint('native-reinjection-retains-one-host-and-draft');
  assert.deepEqual(errors, []);
  result.status = 'passed';
  result.browser = context.browser()?.version();
} catch (error) {
  result.failure = error.stack;
  process.exitCode = 1;
  await context
    ?.pages()
    .at(-1)
    ?.screenshot({ path: join(output, 'failure.png'), fullPage: true })
    .catch(() => {});
} finally { await context?.close(); await new Promise((done) => server.close(done)); await rm(temporary, { recursive: true, force: true }); await writeFile(join(output, 'result.json'), JSON.stringify(result, null, 2)); console.log(JSON.stringify({ ...result, output }, null, 2)); }
