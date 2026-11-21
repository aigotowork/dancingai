/** Real toolbar toggles: native close semantics, retained draft and reflected button state. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const require = createRequire(process.env.INSPECTION_BROWSER_PACKAGE ?? new URL('../../../../.tools/inspection-development/package.json', import.meta.url)); const { chromium } = require(process.env.INSPECTION_BROWSER_PACKAGE ? 'playwright' : '@playwright/test');
const output = resolve(process.env.EXPERIENCE_EVIDENCE_DIR ?? `.tools/inspection-development/examples/self-feedback/.local/evidence/panel-toggle-${Date.now()}`);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? '/usr/bin/google-chrome' }); const context = await browser.newContext({ ignoreHTTPSErrors: process.env.EXPERIENCE_IGNORE_HTTPS_ERRORS === 'true', viewport: { width: 1440, height: 1000 } });
const page = await context.newPage(), checks = [], errors = [];
page.on('pageerror', (error) => errors.push(error.message));
const result = { status: 'failed', checks, errors, scope: 'Actual Self Feedback Runtime subject; no submission or data mutation.' };
async function checkpoint(name) { checks.push(name); await page.screenshot({ path: resolve(output, `${checks.length}-${name}.png`), fullPage: true }); }
try {
  await page.goto(process.env.EXPERIENCE_URL ?? 'http://127.0.0.1:5440/?dancingai=true');
  await page.locator('#feedback:not([disabled])').waitFor({ timeout: 60000 });
  const subject = page.locator('#subject'), toolbar = subject.locator('.dv-tool-launcher'); const feedback = subject.locator('[data-surface="feedback"]'), body = subject.getByLabel('想法正文', { exact: true });
  const button = (label) => toolbar.getByRole('button', { name: label, exact: true });
  const draft = '工具栏开关验收：关闭与重开保留同一草稿，不发送。';
  if ((await button('想法').getAttribute('aria-expanded')) !== 'true') await button('想法').click();
  await body.waitFor();
  await body.fill(draft);
  for (const [label, surface] of [['想法', 'feedback'], ['HTML Inspection', 'html'], ['Runtime Inspection', 'runtime'], ['CSS', 'css']]) {
    const panel = subject.locator(`[data-surface="${surface}"]`), toggle = button(label);
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    await panel.waitFor({ state: 'visible' });
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
    await toggle.click();
    await panel.waitFor({ state: 'hidden' });
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    await toggle.focus();
    await page.keyboard.press('Enter');
    await panel.waitFor({ state: 'visible' });
    if (surface === 'feedback') assert.equal(await body.inputValue(), draft);
    await subject.getByRole('button', { name: `关闭${label}`, exact: true }).filter({ visible: true }).click();
    await panel.waitFor({ state: 'hidden' });
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
    await checkpoint(`${surface}-toggle-and-header-sync`);
  }
  await button('想法').click();
  assert.equal(await body.inputValue(), draft);
  await button('切换精简模式').click();
  const compact = button('评论与已有想法');
  assert.equal(await compact.getAttribute('aria-pressed'), 'true');
  await compact.click();
  await feedback.waitFor({ state: 'hidden' });
  assert.equal(await compact.getAttribute('aria-expanded'), 'false');
  await compact.click();
  await feedback.waitFor({ state: 'visible' });
  assert.equal(await compact.getAttribute('aria-expanded'), 'true');
  await checkpoint('lightweight-toggle');
  assert.deepEqual(errors, []);
  result.status = 'passed';
} catch (error) {
  result.failure = error.stack;
  process.exitCode = 1;
  await page.screenshot({ path: resolve(output, 'failure.png'), fullPage: true }).catch(() => {});
} finally { await writeFile(resolve(output, 'result.json'), JSON.stringify(result, null, 2)); await browser.close(); console.log(JSON.stringify({ ...result, output }, null, 2)); }
