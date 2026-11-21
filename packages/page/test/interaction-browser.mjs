/** Real observer pointer selection of the inspectable subject; no injected selection. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir, writeFile, readFile} from 'node:fs/promises';
const require = createRequire(new URL('../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium, expect, selectors} = require('@playwright/test');
await selectors.register('observer', () => ({query(root, selector) {return this.queryAll(root, selector)[0] ?? null;}, queryAll(_root, selector) {const host = globalThis.__roots.find(root => root.host.isConnected && root.host.matches('[data-dancingai-page-tools]')); return host ? [...host.querySelectorAll(selector)] : [];}}));
const evidence = process.env.PAGE_INTERACTION_EVIDENCE ?? 'apps/inspection-page/.local/interaction-pointer';
await mkdir(evidence, {recursive: true});
const browser = await chromium.launch({headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const page = await browser.newPage({viewport: {width: 1440, height: 900}}), errors = [], messages = [], resourceFailures = [], consoleErrors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {messages.push(message.text()); if (message.type() === 'error') consoleErrors.push({text: message.text(), location: message.location()});});
page.on('requestfailed', request => resourceFailures.push({url: request.url(), type: request.resourceType(), error: request.failure()?.errorText}));
page.on('response', response => {if (response.status() >= 400) resourceFailures.push({url: response.url(), type: response.request().resourceType(), status: response.status()});});
try {
  await page.addInitScript(() => {globalThis.__roots = []; const attach = Element.prototype.attachShadow; Element.prototype.attachShadow = function(options) {const root = attach.call(this, options); globalThis.__roots.push(root); return root;};});
  await page.goto(process.env.PAGE_INTERACTION_URL ?? 'http://127.0.0.1:5440/?dancingai=true');
  const button = text => page.locator('observer=button').filter({hasText: new RegExp(`^${text}$`)});
  await expect(button('Inspection')).toBeVisible({timeout: 30000});
  await button('Inspection').click();
  await expect(button('选择组件')).toBeEnabled();
  await expect(page.locator('observer=[data-dancingai-exploration-section]')).toBeVisible();
  await page.screenshot({path: `${evidence}/initial.png`});
  await button('选择组件').click();
  await expect(button('取消选择')).toBeVisible();
  const subject = page.locator('#subject [data-inspection-page-subject]');
  const target = subject.getByRole('textbox', {name: '反馈正文', exact: true});
  await expect(target).toBeVisible();
  const rect = await target.boundingBox();
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.screenshot({path: `${evidence}/hover.png`});
  await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await expect(button('选择组件')).toBeVisible({timeout: 15000});
  const detail = page.locator('observer=[aria-label="选中组件详情"]');
  await expect(detail.locator('h3')).toBeVisible();
  const name = await detail.locator('h3').innerText();
  await button('源码').click();
  const source = await detail.innerText();
  const selected = await page.locator('observer=[data-selected="true"]').getAttribute('data-tree-component-id');
  assert(selected); assert(source.includes(':'));
  const selectedGeometry = () => page.locator('observer=[data-selected="true"]').evaluate(row => {
    const rect = row.getBoundingClientRect();
    let top = 0, bottom = innerHeight;
    for (let parent = row.parentElement; parent; parent = parent.parentElement) {
      if (/auto|scroll|hidden|clip/.test(getComputedStyle(parent).overflowY)) {
        const bounds = parent.getBoundingClientRect();
        top = Math.max(top, bounds.top); bottom = Math.min(bottom, bounds.bottom);
      }
    }
    return {top: rect.top, bottom: rect.bottom, clipTop: top, clipBottom: bottom, visible: rect.height > 0 && rect.top >= top - 1 && rect.bottom <= bottom + 1};
  });
  await expect.poll(async () => (await selectedGeometry()).visible).toBe(true);
  // A real viewport change refreshes the inventory. Check the replacement row,
  // rather than accepting one lucky frame before a refresh resets tree scrolling.
  const beforeRefresh = await page.locator('observer=[data-selected="true"]').elementHandle();
  await page.setViewportSize({width: 1439, height: 900});
  await page.setViewportSize({width: 1440, height: 900});
  await expect.poll(() => beforeRefresh.evaluate(row => row.isConnected)).toBe(false);
  await expect.poll(async () => (await selectedGeometry()).visible).toBe(true);
  const layers = await page.evaluate(() => {
    const panel = document.querySelector('[data-dancingai-page-tools]');
    return {panel: Number(getComputedStyle(panel).zIndex), explorers: [...document.querySelectorAll('[data-dancingai-component-overview]')].map(host => ({zIndex: Number(getComputedStyle(host).zIndex), boxes: host.shadowRoot.querySelectorAll('.box').length}))};
  });
  assert(layers.explorers.every(layer => layer.zIndex < layers.panel), JSON.stringify(layers));
  const selectionVisibility = await selectedGeometry();
  await page.screenshot({path: `${evidence}/selected.png`});
  const afterCapture = await selectedGeometry();
  await writeFile(`${evidence}/capture-geometry.json`, JSON.stringify({before: selectionVisibility, afterCapture}, null, 2));
  assert.deepEqual(afterCapture, selectionVisibility, 'Viewport capture must not change selected-row geometry');
  assert.equal(afterCapture.visible, true, 'Selected row remains fully visible after screenshot capture');
  await button('选择组件').click(); await expect(button('取消选择')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button('选择组件')).toBeVisible();
  await expect(detail.locator('h3')).toHaveText(name);
  await expect(page.locator('observer=[data-selected="true"]')).toHaveAttribute('data-tree-component-id', selected);
  // Open Feedback explicitly; verify borrowed attachments precede the only primary action.
  await button('Feedback').click();
  const body = page.locator('observer=[data-harness-page-context]').getByRole('textbox', {name: '反馈正文', exact: true});
  await body.fill('保留正文，并验证附件在提交之前。');
  if (process.env.PAGE_INTERACTION_VISUAL === 'true') {
    await button('添加到反馈').click();
    await expect(body).toHaveValue(/\[#1\]/);
    const tree = page.locator('observer=[data-dancingai-exploration-section]');
    await tree.getByRole('button', {name: 'ExampleOrder', exact: true}).click();
    await expect(detail.locator('h3')).toHaveText('ExampleOrder');
    await button('添加到反馈').click(); await expect(body).toHaveValue(/\[#2\]/);
    await button('源码').click();
  }
  const finalBody = await body.inputValue();
  const order = await page.locator('observer=[data-harness-page-context]').evaluate(host => {
    const root = host.shadowRoot, attachments = root.querySelector('.attachments-region'), submit = root.querySelector('button[data-variant="primary"]');
    return {borrowed: attachments.textContent.includes('附件'), beforeSubmit: !!(attachments.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING), primary: root.querySelectorAll('button[data-variant="primary"]').length};
  });
  assert.deepEqual(order, {borrowed: true, beforeSubmit: true, primary: 1});
  await page.screenshot({path: `${evidence}/feedback.png`});
  let presentation;
  if (process.env.PAGE_INTERACTION_VISUAL === 'true') {
    const composer = page.locator('observer=[data-harness-page-context]');
    const attachments = composer.locator('.attachments-region');
    await attachments.locator('summary').first().click();
    await attachments.getByLabel('添加参考图片', {exact: true}).setInputFiles({name: 'reference.png', mimeType: 'image/png', buffer: await page.screenshot({clip: {x: 0, y: 0, width: 32, height: 32}})});
    await expect(attachments.getByRole('button', {name: '删除参考图', exact: true})).toBeVisible();
    await expect.poll(() => attachments.locator('img').first().evaluate(image => image.complete && image.naturalWidth === 32)).toBe(true);
    const originalPreview = await attachments.locator('img').first().getAttribute('src');
    await page.locator('observer=button[aria-label="关闭反馈"]').click();
    await button('Feedback').click();
    await expect(attachments.locator('img').first()).toHaveAttribute('src', originalPreview);
    await expect.poll(() => attachments.locator('img').first().evaluate(image => image.complete && image.naturalWidth === 32)).toBe(true);
    await expect(body).toHaveValue(finalBody);
    presentation = await composer.evaluate(host => {
      const root = host.shadowRoot;
      return {disclosures: [...root.querySelectorAll('details')].map(element => ({variant: element.dataset.variant, border: getComputedStyle(element).borderTopWidth, weight: getComputedStyle(element.querySelector('summary')).fontWeight})), attachmentButtons: [...root.querySelectorAll('[data-reference-images] button')].every(element => element.classList.contains('hui-button')), attachmentSurface: !!root.querySelector('[data-reference-images].hui-root')};
    });
    assert(presentation.disclosures.length > 0);
    assert(presentation.disclosures.every(item => item.variant === 'plain' && item.border === '0px' && item.weight === '400'), JSON.stringify(presentation));
    assert(presentation.attachmentButtons && presentation.attachmentSurface);
    await page.screenshot({path: `${evidence}/attachments.png`});
    await attachments.locator('summary').first().click();
  }
  await page.setViewportSize({width: 600, height: 850});
  await expect(body).toBeVisible();
  await expect(page.locator('observer=.dv-tool-panel[aria-label="Runtime Inspection"]')).not.toBeVisible();
  await button('Inspection').click();
  await expect(detail.locator('h3')).toBeVisible();
  await expect(body).not.toBeVisible();
  await button('Feedback').click(); await expect(body).toHaveValue(finalBody);
  await page.screenshot({path: `${evidence}/narrow.png`});
  let hmr;
  if (process.env.PAGE_INTERACTION_HMR === 'true') {
    const modulePath = `/@fs${new URL('../dist/feedback-ui/feedback-session/browser.js', import.meta.url).pathname}`;
    const owner = await page.evaluate(async path => {
      const {connectFeedbackSessionBridge} = await import(path);
      globalThis.__probe = await connectFeedbackSessionBridge({window, namespace: 'tools', owner: {ownerId: 'interaction-observer', host: 'page'}, handler: {show: async () => false, addRetainedCapture: async () => false}});
      return globalThis.__probe.currentOwner();
    }, modulePath);
    let navigations = 0; page.on('framenavigated', frame => {if (frame === page.mainFrame()) navigations++;});
    for (const [relative, before, after] of [
      ['../src/v2/styles.ts', 'export const styles = `', 'export const styles = `\n.dv-tools{--interaction-hmr:ready;}'],
      ['../src/v2/workspace.tsx', 'label="退出工具"', 'label="退出工具 HMR"'],
    ]) {
      const path = new URL(relative, import.meta.url), original = await readFile(path, 'utf8');
      try {
        assert(original.includes(before)); await writeFile(path, original.replace(before, after));
        if (relative.endsWith('styles.ts')) await expect.poll(() => page.evaluate(() => globalThis.__roots.filter(r => r.host.isConnected && r.host.matches('[data-dancingai-page-tools]')).some(r => r.textContent.includes('--interaction-hmr:ready')))).toBe(true);
        else await expect(page.locator('observer=button[aria-label="退出工具 HMR"]')).toBeVisible();
        await expect(body).toHaveValue(finalBody);
        assert.deepEqual(await page.evaluate(() => globalThis.__probe.currentOwner()), owner); assert.equal(navigations, 0);
      } finally {await writeFile(path, original);}
      if (relative.endsWith('workspace.tsx')) await expect(page.locator('observer=button[aria-label="退出工具"]')).toBeVisible();
    }
    await expect(body).toHaveValue(finalBody);
    hmr = {owner, navigations, bodyPreserved: true}; await page.evaluate(() => globalThis.__probe.dispose());
  }
  await writeFile(`${evidence}/report.json`, JSON.stringify({name, source, selected, selectionVisibility, layers, pointer: true, escapeRestoresSelection: true, attachments: order, presentation, narrowSwitchPreservesBody: true, hmr, errors, messages, resourceFailures, consoleErrors}, null, 2));
  assert.deepEqual(resourceFailures.filter(item => item.url.startsWith('blob:')), [], 'Attachment preview URLs must remain usable while mounted');
  assert.deepEqual(errors, []); console.log(JSON.stringify({name, selected, errors}));
} catch (error) {
  await writeFile(`${evidence}/failure.json`, JSON.stringify({error: String(error), errors, messages, resourceFailures, consoleErrors, roots: await page.evaluate(() => globalThis.__roots.filter(root => root.host.isConnected).map(root => ({host: root.host.outerHTML.slice(0, 120), text: root.textContent.slice(-6000)})))}, null, 2));
  await page.screenshot({path: `${evidence}/failure.png`}); throw error;
} finally {await browser.close();}
