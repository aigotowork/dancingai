/** Actual Chromium checks for compact state continuity, short label paint and CSS-owned selection. */
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const requireTool = createRequire(new URL('../../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium, expect} = requireTool('@playwright/test');
const requireUi = createRequire(new URL('../../../ui/package.json', import.meta.url));
const {build} = requireUi('esbuild');
const overlay = fileURLToPath(new URL('../../src/overlay/', import.meta.url));
const capture = fileURLToPath(new URL('../../../capture/browser/src/styles/', import.meta.url));
const bundle = await build({stdin: {contents: `
import {createBrowserComponentExploration,createBrowserStructureExploration} from './exploration/adapters.js';
import {createBrowserCssWorkspace} from './css-workspace/browser.js';
import {readElementCss,createCssOverrideLease,formatCssObservation,formatCssPropertyDetails} from '${capture}index.ts';
window.tools={createBrowserComponentExploration,createBrowserStructureExploration,createBrowserCssWorkspace,readElementCss,createCssOverrideLease,formatCssObservation,formatCssPropertyDetails};`, resolveDir: overlay}, bundle: true, write: false, format: 'esm', platform: 'browser', alias: {'@dancingai/ui/dom': fileURLToPath(new URL('../../../ui/src/dom/index.js', import.meta.url))}});
const evidence = new URL(`../.local/compact-tools-${Date.now()}/`, import.meta.url);
await mkdir(evidence, {recursive: true});
const browser = await chromium.launch({headless: true, channel: 'chrome'});
const page = await browser.newPage({viewport: {width: 1000, height: 720}});
page.setDefaultTimeout(5000);
const checkpoints = [];
try {
  await page.setContent(`<style>:root{--Accent:coral}.subject{position:absolute;left:40px;top:80px;width:400px;height:240px;background:#f1f5f9;color:var(--Accent);padding-top:var(--space,12px)}.child{margin:30px;width:180px;height:70px}.panel{position:absolute;right:12px;bottom:12px;width:420px;background:white;border:1px solid #ccc}#compact-slot{display:flex}#css-panel{position:absolute;right:12px;top:12px;width:400px;background:white;border:1px solid #ccc}</style><main class="subject">Representative long page content<section class="child">Selected child</section></main><section id="panel" class="panel"><div id="compact-slot"></div><div id="tree-slot"></div></section>`);
  await page.addScriptTag({type: 'module', content: bundle.outputFiles[0].text});
  await page.waitForFunction(() => window.tools);
  for (const kind of ['component', 'structure']) {
    await page.evaluate(kind => {
      window.reads = 0; window.summaries = 0; window.references = []; window.selected = 'leaf';
      const nodes = [{id: 'root', label: '<main> 页面结构正文不应铺在页面上 '.repeat(6), box: {x: 40,y: 80,width: 400,height: 240}}, {id: 'leaf', parentId: 'root', label: '<section> Selected child', box: {x: 70,y: 110,width: 180,height: 70}}];
      const options = {document, container: document.querySelector('#tree-slot'), compactContainer: document.querySelector('#compact-slot'), selectedId: 'leaf', cancel() {}, onReference: id => window.references.push(id)};
      window.explorer = kind === 'component' ? window.tools.createBrowserComponentExploration({...options,
        readInventory: async () => {window.reads++; return {components: nodes.map(n => ({...n,displayName:n.label,childCount:n.id==='root'?1:0,meta:{role:'layout'}})), boxes:nodes.map(n=>({componentId:n.id,box:n.box})),truncated:false};},
        readSummary: async componentId => {window.summaries++; return {componentId,state:[],events:[]};},
      }) : window.tools.createBrowserStructureExploration({...options,readStructure: async () => {window.reads++; return {basis:'dom-derived',capturedAt:new Date().toISOString(),nodes:nodes.map(n=>({...n,provenance:'dom-derived'})),truncated:false,gaps:[]};}});
      window.explorer.setEnabled(true);
    }, kind);
    const overlayRoot = page.locator('[data-dancingai-component-overview]');
    await page.locator('[data-tree-node-id="leaf"][data-selected="true"]').waitFor();
    assert.equal(await overlayRoot.locator('.exploration-label').count(), 1);
    const visibleIdentity = await overlayRoot.locator('.exploration-label').innerText();
    assert(visibleIdentity.length <= 48);
    if (kind === 'structure') assert.equal(visibleIdentity, '<main>');
    await page.getByRole('button', {name: '深度 +', exact: true}).click();
    await page.locator('[data-tree-node-id="root"]').hover();
    const tooltip = overlayRoot.locator('[data-node-id="root"]').getByRole('tooltip');
    await expect(tooltip).toBeVisible();
    assert.match(await tooltip.innerText(), /页面结构正文/);
    assert.equal(await page.evaluate(() => window.summaries), kind === 'component' ? 1 : 0);
    await page.evaluate(() => window.explorer.setCompact(true));
    const compact = page.locator('#compact-slot');
    assert.equal(await compact.getByRole('button', {name: '深度 +', exact: true}).isVisible(), true);
    assert.equal(await page.locator('#tree-slot .exploration').isVisible(), false);
    await compact.getByRole('button', {name: '聚焦所选对象', exact: true}).click();
    assert.equal(await overlayRoot.locator('[data-node-id="root"]').count(), 0);
    assert.equal(await overlayRoot.locator('[data-node-id="leaf"]').count(), 1);
    await compact.getByRole('button', {name: '返回整页结构', exact: true}).click();
    await compact.getByRole('button', {name: '隐藏结构轮廓', exact: true}).click();
    assert.equal(await overlayRoot.locator('[data-node-id]').count(), 0);
    await compact.getByRole('button', {name: '显示结构轮廓', exact: true}).click();
    assert.equal(await overlayRoot.locator('[data-node-id]').count(), 2);
    await page.evaluate(() => {window.explorer.setCompact(false); window.explorer.setEnabled(true);});
    assert.equal(await page.locator('[data-tree-node-id="leaf"][data-selected="true"]').count(), 1);
    assert.match(await page.locator('.exploration-toolbar strong').innerText(), /2/);
    assert.deepEqual(await page.evaluate(() => ({reads:window.reads,summaries:window.summaries,references:window.references})), {reads:1,summaries:kind === 'component' ? 1 : 0,references:[]});
    await page.evaluate(() => window.explorer.setCompact(true));
    await page.screenshot({path:new URL(`${kind}-compact.png`,evidence).pathname});
    checkpoints.push({kind, statePreserved:true, reads:1, shortPageIdentity:visibleIdentity, detailReads:kind === 'component' ? 1 : 0});
    await page.evaluate(() => window.explorer.dispose());
  }
  await page.evaluate(() => {
    const container=document.createElement('div'); container.id='css-panel'; document.body.append(container);
    window.cssReads=0; window.htmlPicks=0; window.runtimePicks=0; window.cssCurrent=true;
    const options={document,isPagePermitted:()=>window.cssCurrent};
    const original=document.querySelector('.subject');
    window.cssTarget={key:'original',label:'HTML · <main>',isCurrent:()=>window.cssCurrent&&original.isConnected,
      read:()=>{window.cssReads++; const observed=window.tools.readElementCss(original,options); window.observed=observed; return {label:'Original selected',groups:[{id:'colors',label:'颜色',rows:[{name:'color',value:getComputedStyle(original).color}]}],gaps:[],text:window.tools.formatCssObservation(observed)};},
      createPreview:()=>window.tools.createCssOverrideLease(original,options)};
    window.css=window.tools.createBrowserCssWorkspace({container,isCurrent:()=>window.cssCurrent,
      readPage:()=>({label:'Page',groups:[],gaps:[],text:'Page'}),copyText:async()=>{},
      pickHtml:()=>{window.htmlPicks++;window.css.setTarget(window.cssTarget,{activate:true});},
      pickRuntime:()=>{window.runtimePicks++;},
    });
  });
  const css = page.locator('#css-panel');
  await css.getByRole('button',{name:'选择 HTML 元素',exact:true}).click();
  await expect(css.getByRole('tab',{name:'选中样式',exact:true})).toHaveAttribute('aria-selected','true');
  assert.equal(await page.evaluate(()=>window.cssReads),1);
  const details=await page.evaluate(()=>window.tools.formatCssPropertyDetails(window.observed,'color'));
  assert(details.some(line=>line.includes('var(--Accent)')&&line.includes('--Accent → coral')));
  await page.evaluate(()=>{window.css.setCompact(true);});
  assert.equal(await css.getByRole('tablist').isVisible(),false);
  assert.equal(await css.getByRole('button',{name:'选择 HTML 元素',exact:true}).isVisible(),true);
  await css.getByRole('button',{name:'选择 Runtime 组件',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.runtimePicks),1);
  await page.evaluate(()=>window.css.setCompact(false));
  await css.getByText('本地预览',{exact:true}).click();
  await css.getByRole('textbox',{name:'预览属性',exact:true}).fill('color');
  await css.getByRole('textbox',{name:'预览值',exact:true}).fill('blue');
  await css.getByRole('button',{name:'应用',exact:true}).click();
  await expect.poll(()=>page.locator('.subject').evaluate(el=>el.style.color)).toBe('blue');
  await page.evaluate(()=>window.css.setPickers({pickHtml:()=>{window.htmlPicks++;}}));
  assert.equal(await css.getByRole('button',{name:'选择 Runtime 组件',exact:true}).count(),0);
  assert.equal(await page.locator('.subject').evaluate(el=>el.style.color),'blue');
  await page.evaluate(()=>window.css.setCompact(true));
  assert.equal(await page.locator('.subject').evaluate(el=>el.style.color),'blue');
  await css.getByRole('button',{name:'还原 CSS 预览',exact:true}).click();
  await expect.poll(()=>page.locator('.subject').evaluate(el=>el.style.color)).toBe('');
  await page.screenshot({path:new URL('css-compact.png',evidence).pathname});
  await page.setViewportSize({width:390,height:740});
  await css.evaluate(el=>{el.style.width='min(360px,calc(100vw - 24px))';el.style.right='12px';});
  const bounds=await css.boundingBox(); assert(bounds.x>=0&&bounds.x+bounds.width<=391);
  await page.screenshot({path:new URL('css-compact-narrow.png',evidence).pathname});
  await page.evaluate(()=>{window.css.dispose();});
  checkpoints.push({kind:'CSS', pickerRoutes:true, activatesSelected:true, actualVariableReferences:details, compactPreviewRetained:true, resetRestored:true, narrowBounds:bounds});
  await writeFile(new URL('result.json',evidence),JSON.stringify({passed:true,basis:'Overlay/Capture CSS source and public UI styles in actual Chromium',checkpoints},null,2));
  console.log(`PASS compact state, short labels/local details, CSS picker activation, variable references and reversible preview: ${evidence.pathname}`);
} catch(error) {
  await page.screenshot({path:new URL('failure.png',evidence).pathname});
  const state=await page.evaluate(()=>({reads:window.reads,summary:window.summaries,dom:document.querySelector('[data-dancingai-component-overview]')?.shadowRoot?.innerHTML,compact:document.querySelector('#compact-slot')?.innerHTML}));
  await writeFile(new URL('result.json',evidence),JSON.stringify({passed:false,error:String(error),checkpoints,state},null,2));
  console.error(`Retained compact-tools failure: ${evidence.pathname}`); throw error;
} finally {await browser.close();}
