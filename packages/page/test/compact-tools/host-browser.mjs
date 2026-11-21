/** Source Page host fixture: real HTML/CSS/pointer/focus, supplied Runtime scope; no package output or user profile. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {dirname} from 'node:path';
import {mkdir, writeFile} from 'node:fs/promises';
const requireUi = createRequire(new URL('../../../ui/package.json', import.meta.url));
const requirePage = createRequire(new URL('../../package.json', import.meta.url));
const requireDev = createRequire(new URL('../../../../.tools/inspection-development/package.json', import.meta.url));
const {build} = requireUi('esbuild'), {chromium, expect, selectors} = requireDev('@playwright/test');
const repo = new URL('../../../../', import.meta.url).pathname;
const result = await build({stdin: {loader: 'tsx', resolveDir: new URL('../../', import.meta.url).pathname, contents: `
import {createRoot} from 'react-dom/client';
import {Workspace} from './src/v2/workspace.js';
import {installStyles} from '@dancingai/ui/styles';
import {twoPanelStyles} from './src/v2/layouts/two-panel-layout.js';
window.mountCompactHost = () => {
  const host = document.createElement('div'); host.dataset.dancingaiPageTools = 'compact-fixture'; document.body.append(host);
  const shadow = host.attachShadow({mode:'closed'}), lease = installStyles(shadow);
  const style = document.createElement('style'); style.textContent = twoPanelStyles; shadow.append(style);
  const surface = document.createElement('div'); surface.className = 'hui-root'; shadow.append(surface);
  const root = createRoot(surface), listeners = new Set();
  let snapshot = {task:'idle',componentId:null,component:null,canStartInspect:true};
  const component = {id:'fixture',displayName:'Runtime fixture',useSiteId:'dus_'+'a'.repeat(32),childCount:0,flags:{},lastSeenAt:1};
  const publish = patch => {snapshot = {...snapshot,...patch}; listeners.forEach(listener => listener());};
  window.runtimeReads = [];
  const scope = {key:'original',session:{id:'session',projectId:'fixture'},capabilities:['component-exploration'],isCurrent:()=>true,transport:{request:async input => {
    window.runtimeReads.push(input);
    if (input.method === 'get_component_exploration' && input.params.kind === 'inventory') return {kind:'inventory',components:[component],boxes:[{componentId:component.id,box:(()=>{const rect=document.querySelector('#pick').getBoundingClientRect();return{x:rect.x,y:rect.y,width:rect.width,height:rect.height};})()}],truncated:false};
    if (input.method === 'get_component_exploration') return {kind:'detail',componentId:component.id,capturedAt:1,props:{status:'found',value:{}},dom:{status:'found',value:{roots:[],truncated:false,gaps:[]}}};
    if (input.method === 'get_component_state') return {status:'unavailable',componentId:component.id,reason:'fixture'};
    return {};
  }}};
  const connection = {scope};
  const select = () => {window.removeEventListener('click',select,true); publish({task:'inspect-result',componentId:component.id,component});};
  const controller = {getSnapshot:()=>snapshot,cancelReview(){window.removeEventListener('click',select,true);publish({task:'idle',componentId:null,component:null});},async startInspect(){publish({task:'inspect-selecting',componentId:null,component:null});window.addEventListener('click',select,{capture:true,once:true});},async selectComponent(){publish({task:'inspect-result',componentId:component.id,component});}};
  const feedbackSession = {mount:{setOpen(){},attach(){}},addLocal(){throw new Error('Unexpected Feedback capture');}};
  root.render(<Workspace host={host} session={{subscribe:()=>()=>{},getSnapshot:()=>connection}} controller={controller}
    adapter={{subscribe:listener=>{listeners.add(listener);return()=>listeners.delete(listener);},getSnapshot:()=>snapshot}}
    options={{document,restoreFocus:null,onRemove(){},role:'owner'}} fileFeedback={undefined} openRequest={0} saved={null} feedbackSession={feedbackSession}/>);
  window.compactShadow = shadow;
  window.disposeCompactHost = () => {root.unmount(); lease.release(); host.remove();window.removeEventListener('click',select,true);};
};`}, bundle: true, write: false, format: 'iife', jsx: 'automatic', define: {'process.env.NODE_ENV':'"production"'},
  alias: {react: dirname(requirePage.resolve('react/package.json')), 'react-dom': dirname(requirePage.resolve('react-dom/package.json')),
    '@dancingai/ui/dom': `${repo}capabilities/ui/src/dom/index.ts`, '@dancingai/inspection/overlay': `${repo}capabilities/inspection/overlay-agent/src/index.ts`,
    '@icomment/sources/browser/context': `${repo}capabilities/capture/browser/src/context/index.ts`, '@icomment/sources/browser': `${repo}capabilities/capture/browser/src/index.ts`,
    '@dancingai/inspection-contracts/context': `${repo}capabilities/inspection/context/src/index.ts`}});
await selectors.register('compact', () => ({query(root, selector) {return this.queryAll(root,selector)[0] ?? null;}, queryAll(_root, selector) {return [...(window.compactShadow?.querySelectorAll(selector) ?? [])];}}));
const evidence = process.env.PAGE_COMPACT_EVIDENCE ?? `apps/inspection-page/.local/compact-host-${Date.now()}`;
await mkdir(evidence,{recursive:true});
const browser = await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const page = await browser.newPage({viewport:{width:1440,height:900}}), errors = [];
page.on('pageerror',error=>errors.push(error.message));
const panel = surface => page.locator(`compact=.dv-tool-panel[data-surface="${surface}"]`);
const launcher = name => page.locator('compact=.dv-tool-launcher').getByRole('button',{name,exact:true});
const button = (surface,name) => panel(surface).getByRole('button',{name,exact:true});
const state = [];
async function checkpoint(name) {
  const facts = await page.evaluate(() => [...window.compactShadow.querySelectorAll('.dv-tool-panel')].map(node=>({surface:node.dataset.surface,compact:node.dataset.compact,hidden:node.hidden,rect:node.getBoundingClientRect().toJSON()})));
  state.push({name,panels:facts,runtimeReads:await page.evaluate(()=>window.runtimeReads)});
  await page.screenshot({path:`${evidence}/${name}.png`});
}
try {
  const html = '<style>:root{--Accent:coral} body{margin:40px} #pick{margin-top:120px;width:260px;height:44px;color:var(--Accent)}</style><main><h1>Compact host</h1><section aria-label="Original subject"><button id="pick" aria-label="Long original subject label supplied by the page, retained across compact picking">Business target</button><p>Business page remains usable</p></section></main>';
  await page.route('http://127.0.0.1:5548/**', route=>route.fulfill({contentType:'text/html',body:html})); await page.goto('http://127.0.0.1:5548/');
  await page.addScriptTag({content:result.outputFiles[0].text}); await page.evaluate(()=>window.mountCompactHost());
  await launcher('HTML Inspection').click();
  await expect(panel('html').locator('[data-tree-node-id]').first()).toBeVisible();
  await page.evaluate(()=>{window.originalHtml = window.compactShadow.querySelector('[data-surface="html"] [data-dancingai-exploration-section]');});
  await button('html','深度 +').click(); await button('html','收起HTML Inspection').click();
  await expect(panel('html')).toHaveAttribute('data-compact','true');
  await button('html','选择 HTML 元素').click(); await page.locator('#pick').click();
  await expect(button('html','聚焦所选对象')).toBeEnabled(); await button('html','聚焦所选对象').click();
  await expect(button('html','返回整页结构')).toBeVisible();
  assert.equal(await page.evaluate(()=>window.compactShadow.querySelector('[data-surface="html"] [data-dancingai-exploration-section]')===window.originalHtml),true);
  await checkpoint('wide-html-compact');
  await button('html','展开HTML Inspection').click(); await expect(button('html','返回整页结构')).toBeVisible();
  await button('html','关闭HTML Inspection').click(); await launcher('CSS').click();
  await button('css','选择 HTML 元素').click(); await page.locator('#pick').click();
  await expect(panel('html')).toBeHidden(); await expect(button('css','选择 HTML 元素')).toBeFocused();
  await expect(panel('css').getByRole('tab',{name:'选中样式',exact:true})).toHaveAttribute('aria-selected','true');
  await button('css','编辑 color').click();
  await panel('css').locator('.css-editor').getByLabel('color sRGB 选色',{exact:true}).fill('#010203');
  await panel('css').locator('.css-editor').getByRole('button',{name:'应用',exact:true}).click();
  await expect(page.locator('#pick')).toHaveCSS('color','rgb(1, 2, 3)');
  await button('css','收起CSS').click(); await expect(page.locator('#pick')).toHaveCSS('color','rgb(1, 2, 3)');
  await button('css','选择 HTML 元素').click(); await page.waitForFunction(()=>window.compactShadow.querySelector('.dv-tools').dataset.picking==='true'); await page.keyboard.press('Escape');
  await expect(button('css','取消 CSS 选择')).toHaveCount(0);
  await expect(button('css','选择 HTML 元素')).toBeFocused(); await expect(page.locator('#pick')).toHaveCSS('color','rgb(1, 2, 3)');
  await checkpoint('wide-css-compact');
  await button('css','关闭CSS').click(); await expect(page.locator('#pick')).toHaveCSS('color','rgb(255, 127, 80)');
  await launcher('Runtime Inspection').click(); await button('runtime','收起Runtime Inspection').click();
  await button('runtime','选择 Runtime 组件').click(); await page.locator('#pick').click();
  await expect(button('runtime','聚焦所选对象')).toBeEnabled();
  await expect(panel('runtime')).not.toHaveClass(/dv-tool-panel-picking/);
  assert.equal(await page.evaluate(()=>window.runtimeReads.some(input=>input.method==='get_component_state'||input.method==='get_component_exploration'&&input.params.kind==='detail')),false);
  await page.setViewportSize({width:390,height:760}); await page.waitForFunction(()=>{const rect=window.compactShadow.querySelector('[data-surface=runtime]').getBoundingClientRect();return rect.left>=0&&rect.right<=390;}); await checkpoint('narrow-runtime-compact');
  const geometry = await panel('runtime').boundingBox(); assert(geometry.x>=0&&geometry.x+geometry.width<=390&&geometry.height<200);
  await button('runtime','关闭Runtime Inspection').click(); await launcher('CSS').click();
  await button('css','选择 Runtime 组件').click(); await page.waitForFunction(()=>window.compactShadow.querySelector('.dv-tools').dataset.picking==='true'); await page.locator('#pick').click();
  await expect(panel('runtime')).toBeHidden(); await expect(button('css','选择 Runtime 组件')).toBeFocused();
  await expect(panel('css').locator('.css-compact-target')).toHaveText(/Runtime/);
  const targetBeforeCancel = await panel('css').locator('.css-compact-target').textContent();
  await button('css','选择 Runtime 组件').click(); await page.waitForFunction(()=>window.compactShadow.querySelector('.dv-tools').dataset.picking==='true'); await page.keyboard.press('Escape');
  await expect(panel('runtime')).toBeHidden(); await expect(button('css','选择 Runtime 组件')).toBeFocused();
  await expect(button('css','取消 CSS 选择')).toHaveCount(0);
  assert.equal(await panel('css').locator('.css-compact-target').textContent(),targetBeforeCancel);
  assert.equal(await page.evaluate(()=>window.runtimeReads.some(input=>input.method==='get_component_state'||input.method==='get_component_exploration'&&input.params.kind==='detail')),false);
  await checkpoint('narrow-css-runtime-compact');
  assert.deepEqual(errors,[]);
  await writeFile(`${evidence}/result.json`,JSON.stringify({status:'pass',fixture:'source Page Workspace, real HTML/CSS and supplied Runtime controller/transport',state,errors},null,2));
  console.log(JSON.stringify({status:'pass',evidence,checkpoints:state.map(item=>item.name)}));
} catch(error) {
  await page.screenshot({path:`${evidence}/failure.png`});
  await writeFile(`${evidence}/failure.json`,JSON.stringify({error:String(error),errors,state,html:await page.locator('compact=.dv-tools').innerText().catch(()=> '')},null,2)); throw error;
} finally {await page.evaluate(()=>window.disposeCompactHost?.()).catch(()=>{});await browser.close();}
