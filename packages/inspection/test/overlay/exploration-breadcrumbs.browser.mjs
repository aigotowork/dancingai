/** Narrow native geometry check for long supplied ancestor labels after focusing. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir, writeFile} from 'node:fs/promises';
const requireTool = createRequire(new URL('../../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium} = requireTool('@playwright/test');
const requireUi = createRequire(new URL('../../../ui/package.json', import.meta.url));
const {build} = requireUi('esbuild');
const bundle = await build({entryPoints: [new URL('../../src/overlay/exploration/adapters.js', import.meta.url).pathname], bundle: true, write: false, format: 'esm', platform: 'browser'});
const evidence = new URL(`../.local/breadcrumbs-${Date.now()}/`, import.meta.url); await mkdir(evidence, {recursive: true});
const browser = await chromium.launch({headless: true, channel: 'chrome'}), page = await browser.newPage({viewport: {width: 900, height: 700}});
try {
  await page.setContent('<div id="panel" style="width:360px;height:260px;overflow:auto"></div>');
  await page.addScriptTag({type: 'module', content: `${bundle.outputFiles[0].text}\nwindow.makeExplorer=createBrowserStructureExploration;`});
  await page.waitForFunction(() => window.makeExplorer);
  await page.evaluate(() => {
    window.longLabel = '<body> ' + '完整提供的祖先内容，应当只占一行并保留完整名称。'.repeat(18);
    window.explorer = window.makeExplorer({document, container: document.querySelector('#panel'), initialFocusId: 'target', readStructure: async () => ({basis: 'dom-derived', capturedAt: new Date().toISOString(), truncated: false, gaps: [], nodes: [
      {id: 'root', label: window.longLabel, provenance: 'dom-derived'}, {id: 'middle', parentId: 'root', label: window.longLabel, provenance: 'dom-derived'}, {id: 'target', parentId: 'middle', label: '<h1> Target', provenance: 'dom-derived'},
    ]}), cancel() {}}); window.explorer.setEnabled(true);
  });
  const row = page.locator('[data-tree-node-id="target"]'); await row.waitFor();
  const geometry = await page.evaluate(() => {
    const nav = document.querySelector('.exploration-breadcrumbs'), trigger = document.querySelector('[data-tree-node-id="target"] .exploration-actions');
    const rect = trigger.getBoundingClientRect();
    return {height: nav.getBoundingClientRect().height, scrollWidth: nav.scrollWidth, width: nav.clientWidth, labels: [...nav.children].map(button => ({text: button.textContent, title: button.title, nowrap: getComputedStyle(button).whiteSpace, height: button.getBoundingClientRect().height})), triggerHit: trigger.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))};
  });
  assert.equal(geometry.height, 44); assert.equal(geometry.scrollWidth > geometry.width, true);
  for (const label of geometry.labels.slice(1)) {assert.equal(label.title, label.text); assert.equal(label.nowrap, 'nowrap'); assert(label.height <= geometry.height - 8);}
  assert.equal(geometry.triggerHit, true, 'breadcrumb navigation cannot cover focused target action');
  await row.locator('.exploration-actions').click(); assert.equal(await page.locator('[role="menu"]:popover-open').count(), 1);
  await page.screenshot({path: new URL('focused-menu.png', evidence).pathname});
  await page.evaluate(() => window.explorer.dispose());
  await writeFile(new URL('result.json', evidence), JSON.stringify({passed: true, geometry}, null, 2)); console.log('PASS long breadcrumb geometry: ' + evidence.pathname);
} catch (error) {await page.screenshot({path: new URL('failure.png', evidence).pathname}); await writeFile(new URL('result.json', evidence), JSON.stringify({passed: false, error: String(error)}, null, 2)); throw error;}
finally {await browser.close();}
