/** Exercise the hosted browser artifact with plain Playwright locators and no shadow hooks. */
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {chromium, expect} from '@playwright/test';

const asset = process.env.DANCINGAI_BROWSER_ASSET
  ? await readFile(process.env.DANCINGAI_BROWSER_ASSET)
  : await readFile(new URL('../../api/assets/browser/dancingai.js', import.meta.url));
const server = createServer((request, response) => {
  if (request.url === '/dancingai.js') {
    response.writeHead(200, {'content-type': 'text/javascript'}).end(asset);
    return;
  }
  if (request.url !== '/' && request.url !== '/frame') {
    response.writeHead(404).end();
    return;
  }
  const frame = request.url === '/frame';
  response.writeHead(200, {'content-type': 'text/html; charset=utf-8'}).end(`<!doctype html>
    <title>Automation IDs</title>
    <button id="sample-target">Inspect me</button>
    ${frame ? '<div id="dancingai-page-tools">Host-owned ID</div>' : '<iframe title="Embedded fixture" src="/frame"></iframe>'}
    <script src="/dancingai.js" data-service="false" data-mode="html" data-frames="false"></script>`);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
let browser;

async function assertUniqueIds(tools) {
  assert.deepEqual(await tools.evaluate(host => {
    const problems = [];
    function scan(root) {
      const seen = new Set();
      for (const node of root.querySelectorAll('*')) {
        if (node.id && seen.has(node.id)) problems.push(node.id);
        if (node.id) seen.add(node.id);
        if (node.shadowRoot) scan(node.shadowRoot);
      }
    }
    scan(host.shadowRoot);
    return problems;
  }), []);
}

try {
  browser = await chromium.launch({executablePath: process.env.CHROME_EXECUTABLE || undefined});
  const page = await browser.newPage({viewport: {width: 1440, height: 1000}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  // A Playwright locator from page also descends into other open shadows, but
  // never into an iframe until the script selects the child Document.
  const tools = page.locator('#dancingai-page-tools'), id = name => tools.locator(`#dancingai-${name}`);
  const expand = id('toolbar-expand');
  await expect(expand).toBeVisible();
  await expand.click();
  const htmlTool = tools.getByRole('button', {name: 'HTML Inspection', exact: true});
  await expect(htmlTool).toHaveAttribute('aria-controls', 'dancingai-panel-html');
  await expect(htmlTool).toHaveAttribute('aria-expanded', 'false');
  await htmlTool.click();
  await expect(htmlTool).toHaveAttribute('aria-expanded', 'true');
  await expect(tools.getByRole('region', {name: 'HTML Inspection'})).toHaveAttribute('id', 'dancingai-panel-html');
  await id('html-pick').click();
  await page.locator('#sample-target').click();
  await expect(id('html-subject')).toContainText('button');
  await id('html-tab-overview').focus();
  await page.keyboard.press('End');
  const structure = tools.getByRole('tab', {name: '结构', selected: true});
  await expect(structure).toHaveAttribute('id', 'dancingai-html-tab-structure');
  await expect(structure).toBeFocused();
  await expect(tools.getByRole('tabpanel', {name: '结构'})).toHaveAttribute('id', 'dancingai-html-reader');
  await assertUniqueIds(tools);

  await id('toolbar-css').click();
  await expect(id('panel-css')).toBeVisible();
  await expect(htmlTool).toHaveAttribute('aria-expanded', 'false');
  await expect(id('css-search')).toBeVisible();
  await id('css-search').fill('color');
  await id('toolbar-objects').click();
  await expect(id('objects-search')).toBeVisible();

  await id('toolbar-feedback').click();
  await expect(id('feedback-body')).toBeEditable();
  await id('feedback-body').fill('Retain this draft while the panels change');
  await id('feedback-settings-open').click();
  await expect(id('feedback-title-edit')).toBeVisible();
  await id('feedback-settings-close').click();
  await id('feedback-history-open').click();
  await expect(id('feedback-drafts-search')).toBeVisible();
  const draft = tools.locator('[data-dancingai-id^="dancingai-feedback-draft-item-"]').filter({hasText: 'Retain this draft'});
  await expect(draft).toBeVisible();
  const draftId = await draft.getAttribute('id');
  await id('feedback-drafts-search').fill('unmatched query');
  await expect(draft).toHaveCount(0);
  await id('feedback-drafts-search').clear();
  await expect(draft).toHaveAttribute('id', draftId);
  await id('feedback-history-close').click();
  await expect(id('feedback-body')).toHaveValue('Retain this draft while the panels change');
  await assertUniqueIds(tools);

  const frame = page.frameLocator('iframe'), frameTools = frame.locator('[data-dancingai-id="dancingai-page-tools"]');
  await expect(frame.locator('#dancingai-page-tools')).toHaveText('Host-owned ID');
  await expect(frameTools).toHaveAttribute('id', 'dancingai-page-tools--2');
  await frameTools.locator('#dancingai-toolbar-expand').click();
  await frameTools.locator('#dancingai-toolbar-feedback').click();
  await expect(frameTools.locator('#dancingai-feedback-body')).toBeEditable();
  assert.deepEqual(errors, []);
  console.log('Browser automation IDs: artifact, HTML pick, CSS search, objects, draft filtering and iframe scope passed.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
