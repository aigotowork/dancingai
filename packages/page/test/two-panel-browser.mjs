/** Actual source-host two-panel acceptance; runs against an explicitly supplied development URL. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir, writeFile, readFile} from 'node:fs/promises';
const require = createRequire(new URL('../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium, expect, selectors} = require('@playwright/test');
await selectors.register('observer', () => ({query(root, selector) {return this.queryAll(root, selector)[0] ?? null;}, queryAll(_root, selector) {const host = globalThis.__pageRoots.find(root => root.host.isConnected && root.host.matches('[data-dancingai-page-tools]')); return host ? [...host.querySelectorAll(selector)] : [];}}));
const evidence = process.env.PAGE_TWO_PANEL_EVIDENCE ?? 'apps/inspection-page/.local/two-panel-evidence';
await mkdir(evidence, {recursive: true});
const browser = await chromium.launch({headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const page = await browser.newPage({viewport: {width: 1440, height: 1100}}), errors = [];
page.on('pageerror', error => errors.push(error.message));
const diagnostics = [];
page.on('console', message => diagnostics.push({console: message.type(), text: message.text()}));
page.on('websocket', socket => {diagnostics.push({socket: socket.url(), event: 'open'}); socket.on('close', () => diagnostics.push({socket: socket.url(), event: 'close'}));});
try {
  await page.addInitScript(() => {globalThis.__pageRoots = []; const attach = Element.prototype.attachShadow; Element.prototype.attachShadow = function(options) {const root = attach.call(this, options); globalThis.__pageRoots.push(root); return root;};});
  await page.goto(process.env.PAGE_TWO_PANEL_URL ?? 'http://127.0.0.1:5440/?dancingai=true');
  const subject = page.locator('#subject [data-inspection-page-subject]');
  const feedback = subject.locator('.dv-tool-panel[aria-label="Feedback"]');
  const inspection = subject.locator('.dv-tool-panel[aria-label="Inspection"]');
  await expect(feedback).toBeVisible({timeout: 30000});
  const body = feedback.getByRole('textbox', {name: '反馈正文', exact: true});
  await body.fill('独立反馈 A/B');
  await subject.getByRole('button', {name: 'Inspection', exact: true}).click();
  await expect(inspection).toBeVisible();
  const tree = inspection.locator('[data-dancingai-exploration-section]');
  await expect(tree).toBeVisible({timeout: 30000});
  const refs = tree.getByRole('button', {name: '引用', exact: true});
  await expect(refs.first()).toBeVisible();
  await refs.first().click();
  await expect(body).toHaveValue(/\[#1\]/);
  if (await refs.count() > 1) {await refs.nth(1).click(); await expect(body).toHaveValue(/\[#2\]/);}
  await expect(inspection).toBeVisible();
  const frozen = await body.inputValue();
  await inspection.getByRole('button', {name: '关闭Inspection', exact: true}).click();
  await expect(feedback).toBeVisible();
  await subject.getByRole('button', {name: 'Inspection', exact: true}).click();
  await feedback.getByRole('button', {name: '关闭Feedback', exact: true}).click();
  await expect(inspection).toBeVisible();
  await subject.getByRole('button', {name: 'Feedback', exact: true}).click();
  await expect(body).toHaveValue(frozen);
  assert.equal(await subject.locator('.dv-task-nav').count(), 0);
  if (process.env.PAGE_TWO_PANEL_SUBMIT === 'true') {
    const request = page.waitForRequest(request => request.url().endsWith('/api/v1/local-feedback/rpc') && request.postDataJSON()?.method === 'submitFeedback');
    await feedback.getByRole('button', {name: '提交反馈', exact: true}).click();
    const payload = (await request).postDataJSON();
    assert.equal(payload.input.observation, undefined);
    assert.equal(payload.input.content, frozen);
    assert(payload.input.materials.some(item => item.name === 'context-references.json'));
    await expect(feedback.getByText('反馈已保存', {exact: true}).first()).toBeVisible({timeout: 15000});
  }
  let ownerEvidence;
  if (process.env.PAGE_TWO_PANEL_HMR === 'true') {
    const launcher = page.locator('observer=button').filter({hasText: /^Feedback$/});
    await launcher.click();
    const ownerBody = page.locator('observer=[data-harness-page-context]').getByRole('textbox', {name: '反馈正文', exact: true});
    await expect(ownerBody).toBeVisible();
    await ownerBody.fill('Top Document owner survives Workspace and style HMR');
    const ownerText = await ownerBody.inputValue();
    // Connect the public observer only after explicit Page intent has established ownership.
    const modulePath = `/@fs${new URL('../dist/feedback-ui/feedback-session/browser.js', import.meta.url).pathname}`;
    const ownerBefore = await page.evaluate(async path => {
      const {connectFeedbackSessionBridge} = await import(path);
      globalThis.__ownerProbe = await connectFeedbackSessionBridge({window, namespace: 'tools', owner: {ownerId: 'hmr-probe', host: 'page'}, handler: {show: async () => false, addRetainedCapture: async () => false}});
      return globalThis.__ownerProbe.currentOwner();
    }, modulePath);
    assert(ownerBefore?.ownerId.startsWith('page:'));
    const assertOwner = async () => {
      assert.deepEqual(await page.evaluate(() => globalThis.__ownerProbe.currentOwner()), ownerBefore);
      await expect(ownerBody).toHaveValue(ownerText);
      await expect(page.locator('observer=[data-harness-page-context]')).toHaveCount(1);
    };
    const path = new URL('../src/v2/styles.js', import.meta.url), original = await readFile(path, 'utf8');
    let navigations = 0; const navigation = frame => {if (frame === page.mainFrame()) navigations++;};
    page.on('framenavigated', navigation);
    try {
      // A CSS-only edit exercises the root style accept boundary, not a React remount.
      await writeFile(path, original.replace('export const styles = `', 'export const styles = `\n.dv-tools{--page-hmr-probe:ready;}'));
      await expect.poll(() => page.evaluate(() => globalThis.__pageRoots.filter(root => root.host.isConnected && root.host.matches('[data-inspection-page-subject],[data-dancingai-page-tools]')).map(root => [...root.querySelectorAll('style')].some(style => style.textContent.includes('--page-hmr-probe:ready'))))).toEqual([true, true]);
      await expect(body).toHaveValue(frozen); await assertOwner(); assert.equal(navigations, 0);
    } finally {await writeFile(path, original); page.off('framenavigated', navigation);}
    await expect.poll(() => page.evaluate(() => globalThis.__pageRoots.filter(root => root.host.isConnected && root.host.matches('[data-inspection-page-subject],[data-dancingai-page-tools]')).every(root => [...root.querySelectorAll('style')].every(style => !style.textContent.includes('--page-hmr-probe:ready'))))).toBe(true);
    await expect(body).toHaveValue(frozen);
    const workspacePath = new URL('../src/v2/workspace.js', import.meta.url), workspaceOriginal = await readFile(workspacePath, 'utf8');
    let tsxNavigations = 0; const tsxNavigation = frame => {if (frame === page.mainFrame()) tsxNavigations++;}; page.on('framenavigated', tsxNavigation);
    try {
      await writeFile(workspacePath, workspaceOriginal.replace('>退出工具</Button>', '>退出工具 HMR</Button>'));
      await expect(subject.getByRole('button', {name: '退出工具 HMR', exact: true})).toBeVisible();
      await expect(body).toHaveValue(frozen); await assertOwner(); assert.equal(tsxNavigations, 0);
    } finally {await writeFile(workspacePath, workspaceOriginal); page.off('framenavigated', tsxNavigation);}
    await expect(subject.getByRole('button', {name: '退出工具', exact: true})).toBeVisible();
    await expect(body).toHaveValue(frozen);
    await assertOwner();
    await page.locator('observer=button[aria-label="关闭Feedback"]').click();
    await launcher.click();
    await assertOwner();
    await ownerBody.fill(`${ownerText} — editable after HMR`);
    await expect(ownerBody).toHaveValue(`${ownerText} — editable after HMR`);
    ownerEvidence = {ownerBefore, ownerAfter: await page.evaluate(() => globalThis.__ownerProbe.currentOwner()), bodyPreserved: true, reopenAndEdit: true, navigations, tsxNavigations};
    await page.evaluate(() => globalThis.__ownerProbe.dispose());
  }
  await page.screenshot({path: `${evidence}/two-panels.png`, fullPage: true});
  const report = {url: page.url(), body: frozen, treeEmbedded: await tree.count(), panels: 2, hmr: process.env.PAGE_TWO_PANEL_HMR === 'true', ownerEvidence, errors};
  await writeFile(`${evidence}/report.json`, JSON.stringify(report, null, 2));
  assert.deepEqual(errors, []); console.log(JSON.stringify(report));
} catch (error) {
  const roots = await page.evaluate(() => globalThis.__pageRoots.map(root => ({connected: root.host.isConnected, host: root.host.outerHTML.slice(0, 200), text: root.textContent.slice(-3000)})));
  await writeFile(`${evidence}/failure.json`, JSON.stringify({diagnostics, roots, error: String(error)}, null, 2));
  console.error(JSON.stringify({errors})); await page.screenshot({path: `${evidence}/failure.png`, fullPage: true}); throw error;} finally {await browser.close();}
