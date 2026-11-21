/** Actual ToolPanel state probe; no retained writes or synthetic Runtime observations. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir, writeFile} from 'node:fs/promises';
const require = createRequire(new URL('../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium, expect, selectors} = require('@playwright/test');
await selectors.register('observer', () => ({query(root, selector) {return this.queryAll(root, selector)[0] ?? null;}, queryAll(_root, selector) {const root = window.__probeRoots.find(root => root.host.isConnected && root.host.matches('[data-dancingai-page-tools]')); return root ? [...root.querySelectorAll(selector)] : [];}}));
const evidence = 'apps/inspection-page/.local/portable-toolpanel-state-' + Date.now(); await mkdir(evidence, {recursive: true});
const browser = await chromium.launch({headless:true, executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const context = await browser.newContext({viewport:{width:1600,height:1100}, permissions:['clipboard-read','clipboard-write']});
const page = await context.newPage(), errors = [];
page.on('pageerror', error => errors.push(error.message));
await page.addInitScript(() => {window.__probeRoots = []; const attach = Element.prototype.attachShadow; Element.prototype.attachShadow = function(options) {const root = attach.call(this,options); window.__probeRoots.push(root); return root;};});
try {
  await page.goto('http://127.0.0.1:5440/?dancingai=true&surface=runtime');
  await page.locator('observer=.dv-tool-launcher').getByRole('button',{name:'Inspection',exact:true}).click();
  const inspection = page.locator('observer=.dv-tool-panel[aria-label="Runtime Inspection"]'), tree = inspection.locator('[data-dancingai-exploration-section]');
  for (const label of ['Surface','Workspace','TwoPanelLayout']) {
    const select = tree.getByRole('button',{name:label,exact:true}).first();
    await expect(select).toBeVisible({timeout:15000});
    const row = select.locator('..');
    const expand = row.getByRole('button',{name:'展开',exact:true});
    if (await expand.count()) await expand.click();
  }
  const panel = tree.getByRole('button',{name:'ToolPanel',exact:true}).first();
  await expect(panel).toBeVisible(); await panel.click();
  await inspection.getByRole('tab',{name:'状态',exact:true}).click();
  await expect(inspection.getByRole('button',{name:'复制当前状态',exact:true})).toBeEnabled();
  await inspection.getByRole('button',{name:'复制当前状态',exact:true}).click();
  const result = await page.evaluate(() => navigator.clipboard.readText());
  const state = JSON.parse(result); assert(['found','unavailable','error','not-found'].includes(state.status));
  await writeFile(`${evidence}/state.json`, result);
  await writeFile(`${evidence}/result.json`, JSON.stringify({component:'ToolPanel',state,errors,ui:await inspection.innerText()},null,2));
  await page.screenshot({path:`${evidence}/state.png`,fullPage:true});
  console.log(JSON.stringify({evidence,component:'ToolPanel',state,errors}));
} catch(error) {
  await page.screenshot({path:`${evidence}/failure.png`,fullPage:true}); await writeFile(`${evidence}/failure.json`,JSON.stringify({error:String(error),errors,ui:await page.locator('observer=.dv-tools').innerText().catch(()=> '')},null,2)); throw error;
} finally {await context.close(); await browser.close();}
