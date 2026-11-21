/** Live subject-mode regression: reachable controls and one draft through mode and disclosure changes. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const require = createRequire(process.env.INSPECTION_BROWSER_PACKAGE ?? new URL('../../../../.tools/inspection-development/package.json', import.meta.url)); const { chromium } = require(process.env.INSPECTION_BROWSER_PACKAGE ? 'playwright' : '@playwright/test'); const url = process.env.EXPERIENCE_URL ?? 'http://127.0.0.1:5440/?dancingai=true';
const output = resolve(process.env.EXPERIENCE_EVIDENCE_DIR ?? `.tools/inspection-development/examples/self-feedback/.local/evidence/mode-switch-${new Date().toISOString().replaceAll(':', '-')}`);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? '/usr/bin/google-chrome' }); const errors = [], checks = []; const result = { url, checks, errors, status: 'failed', scope: 'Real browser input; no feedback submission. Subject layout and draft continuity, not full Runtime acceptance.' };
const context = await browser.newContext({ ignoreHTTPSErrors: process.env.EXPERIENCE_IGNORE_HTTPS_ERRORS === 'true', viewport: { width: 1440, height: 1000 } }); const page = await context.newPage();
page.on('pageerror', (error) => errors.push(error.message));
const subject = page.locator('[data-inspection-page-subject]');
async function checkpoint(name) {
  const geometry = await subject.evaluate((host) => {
    const rect = (e) => e.getBoundingClientRect().toJSON();
    const launcher = host.shadowRoot.querySelector('.dv-tool-launcher'); const controls = [...launcher.querySelectorAll('button')];
    return { host: rect(host), launcher: rect(launcher), controls: controls.map((e) => ({ label: e.getAttribute('aria-label'), rect: rect(e) })), viewport: { width: innerWidth, height: innerHeight }, scrollWidth: host.scrollWidth, clientWidth: host.clientWidth };
  });
  assert(geometry.controls.length > 0, `${name}: launcher has controls`);
  for (const { label, rect } of geometry.controls) {
    assert(rect.width > 0 && rect.height > 0, `${name}: ${label} has area`);
    assert(rect.left >= geometry.host.left - 1 && rect.right <= geometry.host.right + 1, `${name}: ${label} stays within subject width`);
    assert(rect.top >= geometry.host.top - 1 && rect.bottom <= geometry.host.bottom + 1, `${name}: ${label} stays within subject height`);
    assert(rect.top < geometry.viewport.height && rect.bottom > 0, `${name}: ${label} is in the visible viewport`);
  }
  assert(geometry.scrollWidth <= geometry.clientWidth + 1, `${name}: no horizontal overflow`);
  checks.push({ name, geometry });
  await page.screenshot({ path: resolve(output, `${name}.png`), fullPage: true });
}
try {
  await page.goto(url);
  await page.locator('#feedback:not([disabled])').waitFor({ timeout: 60000 });
  for (const [viewport, width, height] of [[{ width: 1440, height: 1000 }, '480', '800'], [{ width: 1440, height: 1000 }, '320', '600'], [{ width: 390, height: 844 }, '320', '600']]) {
    await page.setViewportSize(viewport);
    await page.selectOption('#width', width);
    await page.selectOption('#height', height);
    const prefix = `${viewport.width}-${width}-${height}`;
    await subject.getByRole('button', { name: '想法', exact: true }).click();
    const editor = subject.locator('textarea[aria-label="想法正文"]:visible'); const draft = `Mode-switch regression ${prefix}`;
    await editor.fill(draft);
    await subject.getByRole('button', { name: '切换精简模式', exact: true }).click();
    await checkpoint(`${prefix}-lightweight`);
    assert.equal(await editor.inputValue(), draft);
    await subject.getByRole('button', { name: '收起 Inspection', exact: true }).click();
    await checkpoint(`${prefix}-collapsed`);
    await subject.getByRole('button', { name: '展开 Inspection', exact: true }).click();
    await checkpoint(`${prefix}-reopened`);
    assert.equal(await editor.inputValue(), draft);
    await subject.getByRole('button', { name: '切换标准模式', exact: true }).click();
    await checkpoint(`${prefix}-standard`);
    assert.equal(await editor.inputValue(), draft);
    // Switching with the comment closed must still leave the launcher usable.
    await subject.getByRole('button', { name: '关闭想法', exact: true }).filter({ visible: true }).first().click();
    await subject.getByRole('button', { name: '切换精简模式', exact: true }).click();
    await checkpoint(`${prefix}-no-comment`);
    await subject.getByRole('button', { name: '切换标准模式', exact: true }).click();
  }
  assert.deepEqual(errors, []);
  result.status = 'passed';
} catch (error) {
  result.failure = error.stack;
  await page.screenshot({ path: resolve(output, 'failure.png'), fullPage: true }).catch(() => {});
  process.exitCode = 1;
} finally { await writeFile(resolve(output, 'result.json'), JSON.stringify(result, null, 2)); await browser.close(); console.log(JSON.stringify({ status: result.status, checkpoints: checks.length, errors, failure: result.failure, output }, null, 2)); }
