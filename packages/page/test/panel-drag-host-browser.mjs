/** Actual injected Page tools at an explicitly selected development host, without saving records. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir, writeFile} from 'node:fs/promises';
const require = createRequire(new URL('../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium, expect, selectors} = require('@playwright/test');
await selectors.register('observer', () => ({query(root, selector) {return this.queryAll(root, selector)[0] ?? null;}, queryAll(_root, selector) {const root = globalThis.__panelRoots.find(root => root.host.isConnected && root.host.matches('[data-dancingai-page-tools]')); return root ? [...root.querySelectorAll(selector)] : [];}}));
const evidence = process.env.PAGE_PANEL_EVIDENCE ?? 'apps/inspection-page/.local/panel-drag-host-' + Date.now();
await mkdir(evidence, {recursive: true});
const browser = await chromium.launch({headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const page = await browser.newPage({viewport: {width: 1440, height: 1000}}), checks = [], errors = [];
page.on('pageerror', error => errors.push(String(error)));
try {
  await page.addInitScript(() => {globalThis.__panelRoots = []; const original = Element.prototype.attachShadow; Element.prototype.attachShadow = function(options) {const root = original.call(this, options); globalThis.__panelRoots.push(root); return root;};});
  await page.goto(process.env.PAGE_PANEL_URL ?? 'http://127.0.0.1:5440/?dancingai=true&surface=runtime');
  const launcher = page.locator('observer=.dv-tool-launcher');
  await launcher.getByRole('button', {name: 'Feedback', exact: true}).click();
  const feedback = page.locator('observer=.dv-tool-panel[aria-label="反馈"]');
  const body = feedback.getByRole('textbox', {name: '反馈正文', exact: true});
  await body.fill('实际注入工具拖动时保留正文。');
  await launcher.getByRole('button', {name: 'Inspection', exact: true}).click();
  const inspection = page.locator('observer=.dv-tool-panel[aria-label="Runtime Inspection"]');
  await expect(inspection).toBeVisible();
  for (const [panel, name] of [[feedback, 'Feedback'], [inspection, 'Runtime Inspection']]) {
    const before = await panel.boundingBox(), handle = await panel.locator('[data-harness-panel-drag-handle]').boundingBox(); assert(before && handle);
    await page.mouse.move(handle.x + 36, handle.y + 20); await page.mouse.down();
    await page.mouse.move(handle.x - 84, handle.y + 120, {steps: 8}); await page.mouse.up();
    const after = await panel.boundingBox(); assert(after);
    assert(Math.abs(after.x - before.x + 120) < 2 && Math.abs(after.y - before.y - 100) < 2, name + ' actual pointer movement');
    checks.push({name, before, after});
  }
  await expect(body).toHaveValue('实际注入工具拖动时保留正文。');
  await feedback.getByRole('button', {name: '关闭反馈', exact: true}).click();
  await launcher.getByRole('button', {name: 'Feedback', exact: true}).click();
  await expect(body).toHaveValue('实际注入工具拖动时保留正文。');
  await page.screenshot({path: evidence + '/both-panels.png'});
  assert.deepEqual(errors, []);
  await writeFile(evidence + '/result.json', JSON.stringify({status: 'pass', url: page.url(), checks, errors}, null, 2));
  console.log(JSON.stringify({evidence, checks}));
} catch (error) {await page.screenshot({path: evidence + '/failure.png'}); await writeFile(evidence + '/failure.json', JSON.stringify({error: String(error), checks, errors}, null, 2)); throw error;}
finally {await browser.close();}
