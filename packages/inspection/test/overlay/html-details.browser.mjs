/** Native supplied-data block: depth races, exact display copy, failure and original lifetime. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir, writeFile} from 'node:fs/promises';
const requireTool = createRequire(new URL('../../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium, expect} = requireTool('@playwright/test');
const requireUi = createRequire(new URL('../../../ui/package.json', import.meta.url));
const {build} = requireUi('esbuild');
const bundle = await build({entryPoints: [new URL('../../src/overlay/html-details/browser.js', import.meta.url).pathname], bundle: true, write: false, format: 'esm', platform: 'browser', alias: {'@dancingai/inspection-contracts/context': new URL('../../../inspection-contracts/src/context/format.js', import.meta.url).pathname}});
const evidence = new URL(`../.local/html-details-${Date.now()}/`, import.meta.url); await mkdir(evidence, {recursive: true});
const browser = await chromium.launch({headless: true, channel: 'chrome'}), page = await browser.newPage({viewport: {width: 900, height: 700}});
const checks = []; page.setDefaultTimeout(4000);
try {
  await page.setContent('<div id="parent" style="width:380px;margin:30px"><p id="borrowed">Borrowed sibling</p><div id="details"></div></div>');
  await page.addScriptTag({type: 'module', content: `${bundle.outputFiles[0].text}\nwindow.makeDetails=createBrowserHtmlInspectionDetails;`});
  await page.waitForFunction(() => window.makeDetails);
  await page.evaluate(() => {
    window.calls = []; window.pending = []; window.copies = []; window.current = true;
    window.result = (depth, label = 'Chosen content') => ({basis: 'dom-derived', capturedAt: '2026-10-31T00:00:00Z', nodes: [
      {id: 'original', tag: 'section', semantic: false, label: '<section>', childCount: 1, provenance: 'dom-derived'},
      {id: 'content', parentId: 'original', tag: 'p', label: `<p> ${label} at depth${depth}`, childCount: depth < 4 ? 2 : 0, provenance: 'dom-derived'},
    ], truncated: depth === 6, gaps: ['Private canonical gap remains in supplied data, not UI']});
    window.context = {kind: 'element', basis: 'dom-derived', page: {url: 'http://example.test/', title: 'Fixture'}, capturedAt: '2026-10-31T00:00:00Z', element: {tag: 'section', role: 'region', name: 'Pricing', text: 'DO NOT DUPLICATE aggregate text'}, children: [{tag: 'p', text: 'DO NOT DUPLICATE direct child'}], accessibility: {hidden: false, focusable: false, description: 'Plan choices', attributes: {role: 'region', 'aria-label': 'Pricing', 'aria-expanded': 'false', 'data-section': 'pricing'}}, viewport: {width: 900, height: 700, devicePixelRatio: 1}, locators: [], gaps: ['No generic gaps UI']};
    window.mount = () => window.block = window.makeDetails({container: document.querySelector('#details'), context: window.context,
      readStructure(depth) {window.calls.push(depth); return new Promise((resolve, reject) => window.pending.push({depth, resolve, reject}));},
      isCurrent: () => window.current, copyText: async text => {if (window.copyError) throw new Error('Clipboard denied'); window.copies.push(text);},
    });
    window.mount();
  });
  const root = page.locator('[data-html-inspection-details]'), text = root.locator('pre'), copy = root.getByRole('button', {name: '复制属性与内容结构', exact: true});
  const plus = root.getByRole('button', {name: '增加内容深度', exact: true}), minus = root.getByRole('button', {name: '减少内容深度', exact: true});
  assert.deepEqual(await page.evaluate(() => window.calls), [3]); await expect(copy).toBeDisabled();
  await page.evaluate(() => window.pending.shift().resolve(window.result(3)));
  await expect(text).toContainText('<section>'); await expect(text).toContainText('Chosen content at depth3');
  assert.deepEqual(await root.locator('dt').allTextContents(), ['role', 'name', 'description', 'aria-expanded', 'data-section']);
  await expect(root).not.toContainText('DO NOT DUPLICATE'); await expect(root).not.toContainText('canonical gap'); await expect(root).not.toContainText('hidden');
  const displayed = await text.textContent(); await copy.click();
  assert.equal((await page.evaluate(() => window.copies[0])).endsWith(displayed), true);
  assert.deepEqual(await page.evaluate(() => window.calls), [3]); checks.push('default3, selected nonsemantic wrapper, useful properties, no duplicate aliases/default false/gaps/dumps; Copy performs no observation');
  await plus.click(); await minus.click();
  assert.deepEqual(await page.evaluate(() => window.calls), [3, 4, 3]);
  await page.evaluate(() => {window.pending[1].resolve(window.result(3, 'Newest')); window.pending[0].resolve(window.result(4, 'STALE')); window.pending = [];});
  await expect(text).toContainText('Newest at depth3'); await expect(text).not.toContainText('STALE');
  await copy.click(); assert.equal((await page.evaluate(() => window.copies.at(-1))).includes('内容结构 · 深度 3\n' + await text.textContent()), true);
  checks.push('late prior depth cannot replace newest displayed result; exact current depth/text copied');
  for (let index = 0; index < 3; index++) {await plus.click(); await page.evaluate(() => {const p = window.pending.shift(); p.resolve(window.result(p.depth));});}
  await expect(plus).toBeDisabled(); await expect(text).toContainText('…');
  await page.screenshot({path: new URL('depth6.png', evidence).pathname});
  await page.evaluate(() => window.copyError = true); await copy.click(); await expect(root.getByRole('alert')).toHaveText('Clipboard denied');
  assert.equal(await text.textContent() !== '', true); checks.push('bounded depth6 and concise truncation; clipboard failure preserves displayed content');
  await minus.click(); await page.evaluate(() => window.pending.shift().reject(new Error('Original provider refused read')));
  await expect(root.getByRole('alert')).toHaveText('Original provider refused read'); await expect(copy).toBeDisabled();
  checks.push('actual provider failure is readable and cannot copy a previous result');
  await minus.click(); await page.evaluate(() => {window.current = false; window.pending.shift().resolve(window.result(4, 'WITHDRAWN'));});
  await expect(root).toContainText('当前 HTML 选择已失效。'); await expect(plus).toBeDisabled(); await expect(copy).toBeDisabled(); await expect(root).not.toContainText('WITHDRAWN');
  checks.push('original scope withdrawal fences a pending read and disables actions');
  await page.evaluate(() => {window.block.dispose(); window.block.dispose(); window.current = true; window.mount(); window.block.dispose(); window.pending.shift().resolve(window.result(3, 'DISPOSED'));});
  await expect(root).toHaveCount(0); await expect(page.locator('#borrowed')).toHaveText('Borrowed sibling');
  assert.equal(await page.locator('style[data-hui-styles]').count(), 0); checks.push('idempotent disposal rejects late result and releases owned styles/UI while preserving borrowed content');
  // Empty properties render no empty property panel, and the lower bound never starts an extra read.
  await page.evaluate(() => {window.context = {...window.context, element: {tag: 'div', text: ''}, accessibility: {hidden: false, focusable: false, attributes: {}}}; window.mount(); window.pending.shift().resolve(window.result(3));});
  await expect(root.locator('dl')).toHaveCount(0);
  for (let index = 0; index < 2; index++) {await minus.click(); await page.evaluate(() => {const p = window.pending.shift(); p.resolve(window.result(p.depth));});}
  await expect(minus).toBeDisabled(); checks.push('empty facts omitted and depth lower bound1 enforced');
  await page.evaluate(() => window.block.dispose());
  await writeFile(new URL('result.json', evidence), JSON.stringify({passed: true, checks, calls: await page.evaluate(() => window.calls)}, null, 2));
  console.log('PASS supplied HTML details: ' + evidence.pathname);
} catch (error) {
  await page.screenshot({path: new URL('failure.png', evidence).pathname});
  await writeFile(new URL('result.json', evidence), JSON.stringify({passed: false, checks, error: String(error)}, null, 2));
  console.error(evidence.pathname); throw error;
} finally {await browser.close();}
