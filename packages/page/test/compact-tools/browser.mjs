import {requireArtifact} from '../../../../.tools/common-development/artifacts/input.mjs';
/** @aiPurpose Regress edge resizing and compact file location in real Chrome, with original Runtime and disposable file API grants. */
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, rm, symlink} from 'node:fs/promises';
import {createServer as netServer} from 'node:net';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createLocalFeedbackApplication} from '../../../api/dist/local-feedback/node.js';
import {createLocalInspectionBinding} from '../../../api/dist/inspection/server/index.js';
import {debugToolsPlugin} from '../../../vite-plugin/dist/index.js';
import {installPageControlProbe} from '../inspection-ui/control/browser-journey.mjs';
const repo = fileURLToPath(new URL('../../../../', import.meta.url));
const here = fileURLToPath(new URL('./', import.meta.url));
const build = requireArtifact('COMPACT_PAGE_BUILD', ['index.js', 'index.d.ts']);
const example = join(repo, '.tools/inspection-development/examples/react-basic');
const req = createRequire(join(example, 'package.json'));
const runner = createRequire(join(repo, '.tools/inspection-development/package.json'));
const {chromium, selectors} = runner('@playwright/test');
const {createServer} = await import(pathToFileURL(req.resolve('vite')));
const react = req('@vitejs/plugin-react');
const fixture = await mkdtemp(join(here, '.fixture-'));
const directory = '场景验收/这是一个很长的保存子目录用于确认窄屏不会越界'.repeat(3);
const workspace = join(fixture, 'explicit-feedback-workspace');
const output = join(here, 'evidence', new Date().toISOString().replaceAll(':', '-'));
await mkdir(output, {recursive:true});
await mkdir(join(workspace, directory), {recursive:true});
await mkdir(join(fixture, 'readonly'));
await mkdir(join(fixture, 'src'));
await symlink(join(example, 'node_modules'), join(fixture, 'node_modules'));
const reserve = netServer(); reserve.listen(0, '127.0.0.1'); await once(reserve, 'listening'); const port = reserve.address().port; await new Promise(done => reserve.close(done));
const pageOrigin = `http://127.0.0.1:${port}`;
const inspection = createLocalInspectionBinding({projectId:'compact-runtime'});
const errors = [], checks = [], checkpoints = [];
let host, vite, browser, page, saves = 0;
const near = (a,b,message) => assert(Math.abs(a-b)<1.1, `${message}: ${a} vs ${b}`);
await selectors.register('compact', () => ({query(_root, selector) {return globalThis.inspectionClosedRoots?.find(root => root.querySelector('.dv-shell'))?.querySelector(selector) ?? null;}, queryAll(_root, selector) {return [...(globalThis.inspectionClosedRoots?.find(root => root.querySelector('.dv-shell'))?.querySelectorAll(selector) ?? [])];}}));
const v = css => page.locator(`compact=${css}`);
const button = label => v('button').filter({visible:true}).filter({hasText:new RegExp(`^${label}$`)});
const heightControl = () => v('.dv-resize').filter({visible:true});
const bounds = () => v('.dv-shell').boundingBox();
async function checkpoint(name) {
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  assert.equal(await page.evaluate(() => globalThis.inspectionClosedRoots.filter(root => root.host.isConnected && root.querySelector('.dv-shell')).length),1,'exactly one mounted workspace');
  await page.screenshot({path:join(output, name+'.png')});
  const state = await v('.dv-shell').evaluate(node => {
    const rect = el => el?.getBoundingClientRect().toJSON();
    const root = node.getRootNode();
    return {text:node.innerText, shell:rect(node), workspace:rect(node.querySelector('.dv-workspace')), toolbar:rect(node.querySelector('.dv-toolbar')), body:rect(node.querySelector('.dv-body')), directory:rect(node.querySelector('.dv-file-directory')), textarea:rect(node.querySelector('textarea')), viewport:{width:innerWidth,height:innerHeight}, draft:globalThis.compactMount?.controller.getSnapshot(), focused:root.activeElement?.outerHTML, directoryOpen:node.querySelector('.dv-file-directory')?.open, binding:globalThis.compactBinding, controls:[...node.querySelectorAll('button,summary,input,textarea')].filter(el => el.checkVisibility()).map(el => ({tag:el.tagName,label:el.getAttribute('aria-label')??el.textContent,rect:rect(el),disabled:el.disabled,expanded:el.getAttribute('aria-expanded')}))};
  });
  await writeFile(join(output,name+'.json'),JSON.stringify(state,null,2));
  await writeFile(join(output,name+'.aria.yml'),await v('.dv-shell').ariaSnapshot());
  checkpoints.push(name);
  return state;
}
async function drag(locator, dx, dy) {
  const box = await locator.boundingBox(); assert(box);
  const x=box.x+box.width/2,y=box.y+box.height/2;
  await page.mouse.move(x,y); await page.mouse.down();
  await page.mouse.move(x+dx,y+dy,{steps:8}); await page.mouse.up();
}
async function resizeBy(delta, label) {
  const before=await bounds(); await drag(heightControl(),0,delta); const after=await bounds();
  checks.push({label,before,after}); return {before,after};
}
async function load(route='/') {
  page=await browser.newPage({viewport:{width:1440,height:1100}});
  page.on('pageerror',e=>errors.push(e.stack));
  await installPageControlProbe(page);
  page.setDefaultTimeout(10000);
  await page.goto(pageOrigin+route+'?dancingai=true');
  await v('textarea[aria-label="反馈正文"]').waitFor();
  await page.waitForFunction(()=>globalThis.compactMount?.controller.getSnapshot().task==='review-draft');
}
try {
  host = await createLocalFeedbackApplication({roots:[{directory:workspace,label:'页面测试目录',pageOrigins:[pageOrigin],admitDocument:()=>true},{directory:join(fixture,'readonly'),label:'只读文件目录',pageOrigins:[pageOrigin],writable:false,admitDocument:()=>true}],runtimeOrigins:[pageOrigin],pageClientOrigins:[pageOrigin],inspection:{...inspection,listSessions:()=>inspection.inspection.listSessions(),listRuntimePages:()=>inspection.inspection.listRuntimePages()}});
  const apiOrigin=await host.start();
  await writeFile(join(fixture,'index.html'),'<html lang="zh"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>订单页面</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>');
  await writeFile(join(fixture,'src/main.tsx'),'import React from "react"; import {createRoot} from "react-dom/client"; import {App} from "./App"; createRoot(document.getElementById("root")!).render(<App/>);');
  await writeFile(join(fixture,'src/App.tsx'),`import {useState} from 'react'; function OrderCard(){const [count,setCount]=useState(0);return <article style={{padding:24,border:'1px solid #ccd6ea',background:'white',width:280,borderRadius:12}}><h2>今日订单</h2><p>金额与订单编号需要对齐</p><button onClick={()=>setCount(count+1)}>处理订单 {count}</button></article>;}export function App(){return <main style={{fontFamily:'system-ui',padding:36,minHeight:'100vh',background:'#f4f7fc'}}><h1>订单工作台</h1><p>实际 Runtime · 保存目录与面板尺寸回归</p><OrderCard/></main>;}`);
  await writeFile(join(fixture,'src/page-host.ts'),`import {mountInspectionPage} from ${JSON.stringify(join(build,'index.js'))};import {openLocalFeedbackClient} from ${JSON.stringify(join(repo,'apps/api/dist/local-feedback/client.js'))};
export default function(bridge,options){let live=true,mount,client;const listeners=new Set(),url=location.href;const element=document.createElement('div');document.body.append(element);const current=()=>live&&location.href===url;const ready=(async()=>{const connection=await openLocalFeedbackClient({origin:${JSON.stringify(apiOrigin)}});const readonly=new URL(url).pathname==='/readonly/';const root=connection.session.roots[readonly?1:0];client=await connection.bind({rootId:root.rootId,directory:readonly?'.':${JSON.stringify(directory)},document:{documentId:crypto.randomUUID(),url}});globalThis.compactBinding={directory:client.binding.directory,writable:client.binding.writable,workspace:root.workspace};mount=mountInspectionPage(bridge,{...options,parent:element,inspectionClientUrl:${JSON.stringify(apiOrigin.replace('http:','ws:')+'/client')},fileFeedback:{client,root,isCurrent:current,subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);}}});globalThis.compactMount=mount;await mount.ready;})();return{element,ready,open(){mount?.open()},dispose(){live=false;for(const fn of listeners)fn();void client?.revoke({}).catch(()=>{});mount?.dispose();element.remove();listeners.clear();}};}`);
  process.env.DANCINGAI_E2E_INSTALLATION_ORACLE='1';
  vite=await createServer({root:fixture,configFile:false,cacheDir:join(fixture,'.cache/node_modules/.vite'),logLevel:'error',resolve:{dedupe:['react','react-dom']},optimizeDeps:{include:['react','react-dom/client']},plugins:[react(),debugToolsPlugin({projectId:'compact-runtime',serverUrl:apiOrigin.replace('http:','ws:')+'/runtime',reviewPageHostEntry:'/src/page-host.ts'})],server:{host:'127.0.0.1',port,strictPort:true,fs:{allow:[repo]}}});
  await vite.listen();
  browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
  await load();
  await page.route(apiOrigin+'/api/v1/local-feedback/rpc',async route=>{if(route.request().postDataJSON().method==='save')saves++;await route.continue();});
  const draft='调整面板或查看保存目录时，这份原对象的反馈草稿必须保留。';
  await button('改选对象').click(); await v('.dv-selection-note').waitFor();
  await page.getByRole('button',{name:'处理订单 0'}).click(); await v('.dv-selection-note').waitFor({state:'detached'});
  await v('textarea[aria-label="反馈正文"]').fill(draft);
  const selection=await page.evaluate(()=>globalThis.compactMount.controller.getSnapshot().selection.selectionId);
  const initial=await checkpoint('01-initial');
  assert.equal(initial.draft.selection.target.type,'component');
  const handle=await heightControl().boundingBox(), before=await bounds();
  await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);await page.mouse.down();
  near((await bounds()).height,before.height,'pointerdown has no jump');
  await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2+1);const first=await bounds();
  await checkpoint('02-first-pixel');await page.mouse.up();
  near(first.height,before.height+1,'first downward pixel increases total shell height by one');near(first.y,before.y,'top stays fixed');
  let movement=await resizeBy(65,'desktop down');near(movement.after.height,movement.before.height+65,'down increases height');near(movement.after.y,movement.before.y,'down fixes top');
  movement=await resizeBy(-90,'desktop up');near(movement.after.height,movement.before.height-90,'up decreases height');near(movement.after.y,movement.before.y,'up fixes top');
  await checkpoint('03-resized');
  const released=await bounds();await page.mouse.move(800,300);near((await bounds()).height,released.height,'released mouse no longer resizes');
  const cancelHandle=await heightControl().boundingBox();await page.mouse.move(cancelHandle.x+20,cancelHandle.y+15);await page.mouse.down();await page.mouse.move(cancelHandle.x+20,cancelHandle.y-5);
  const cancelled=await bounds();await heightControl().evaluate(el=>el.dispatchEvent(new PointerEvent('pointercancel',{pointerId:1,bubbles:true})));await page.mouse.move(cancelHandle.x+20,cancelHandle.y-80);near((await bounds()).height,cancelled.height,'pointercancel stops resize');await page.mouse.up();
  const captureHandle=await heightControl().boundingBox();await page.mouse.move(captureHandle.x+20,captureHandle.y+15);await page.mouse.down();await page.mouse.move(captureHandle.x+20,captureHandle.y+20);
  const lost=await bounds();await heightControl().evaluate(el=>el.releasePointerCapture(1));await page.mouse.move(captureHandle.x+20,captureHandle.y+60);near((await bounds()).height,lost.height,'lost capture stops resize');await page.mouse.up();
  let box=await bounds();await heightControl().focus();await heightControl().press('ArrowDown');near((await bounds()).height,box.height+40,'bottom key down increases');await heightControl().press('ArrowUp');near((await bounds()).height,box.height,'bottom key up decreases');
  await resizeBy(-1000,'minimum');box=await bounds();near(box.height,480,'minimum height');assert((await v('.dv-body').boundingBox()).height>=140,'minimum retains a readable draft area');await checkpoint('04-minimum');await v('textarea[aria-label="反馈正文"]').scrollIntoViewIfNeeded();await v('textarea[aria-label="反馈正文"]').click();await checkpoint('04b-minimum-draft');
  await drag(v('.dv-drag'),-320,160);const moved=await bounds();assert(moved.x<before.x && moved.y>before.y);
  movement=await resizeBy(75,'moved down');near(movement.after.height,movement.before.height+75,'moved resize delta');near(movement.after.y,movement.before.y,'moved top fixed');
  await resizeBy(2000,'maximum');box=await bounds();near(box.y,moved.y,'maximum keeps moved top');near(box.y+box.height,1088,'maximum fits bottom gutter');await checkpoint('05-moved-maximum');
  const location=v('.dv-file-directory').first(), summary=location.locator('summary');
  near((await location.boundingBox()).height,37,'collapsed directory is one compact line');
  assert.equal(await location.evaluate(el=>el.open),false);await summary.focus();await summary.press('Enter');assert.equal(await location.evaluate(el=>el.open),true);
  assert.match(await location.innerText(),/文件路径基准/);assert((await location.innerText()).includes(directory));await checkpoint('06-location-expanded');
  await summary.press('Escape');assert.equal(await location.evaluate(el=>el.open),false);assert(await v('.dv-shell.dv-expanded').isVisible());
  await summary.press('Space');assert.equal(await location.evaluate(el=>el.open),true);await summary.press('Space');assert.equal(await location.evaluate(el=>el.open),false);
  for(const width of [390,320]) {
    await page.setViewportSize({width,height:844});
    await summary.click();await checkpoint(`${width}-directory-expanded`);
    const overflow=await v('.dv-body').evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}));assert(overflow.scroll<=overflow.width,`${width} no horizontal overflow`);
    assert.equal(await v('textarea[aria-label="反馈正文"]').inputValue(),draft);await summary.click();
    box=await bounds();near(box.y+box.height,844,`${width} docked bottom`);
    assert.match(await heightControl().getAttribute('aria-label'),/顶边/);
    movement=await resizeBy(60,`${width} top down`);near(movement.after.height,movement.before.height-60,`${width} top down shrinks`);near(movement.after.y,movement.before.y+60,`${width} top follows down`);near(movement.after.y+movement.after.height,844,`${width} bottom fixed`);
    movement=await resizeBy(-40,`${width} top up`);near(movement.after.height,movement.before.height+40,`${width} top up grows`);
    box=await bounds();await heightControl().focus();await heightControl().press('ArrowDown');near((await bounds()).height,box.height-40,`${width} key down shrinks`);await heightControl().press('ArrowUp');near((await bounds()).height,box.height,`${width} key up grows`);
    await checkpoint(`${width}-resized`);
  }
  await resizeBy(-2000,'mobile maximum');box=await bounds();near(box.y,12,'mobile maximum top gutter');near(box.y+box.height,844,'mobile maximum fixed bottom');
  await resizeBy(2000,'mobile minimum');near((await bounds()).height,480,'mobile minimum');
  await page.setViewportSize({width:390,height:400});box=await bounds();assert(box.y>=0 && box.y+box.height<=400.1,'short viewport bounded');await button('提交反馈').scrollIntoViewIfNeeded();const submit=await button('提交反馈').boundingBox();assert(submit.y>=0 && submit.y+submit.height<=400,'short viewport submit reachable');await v('textarea[aria-label="反馈正文"]').scrollIntoViewIfNeeded();assert((await v('.dv-body').boundingBox()).height>=140,'short viewport keeps scrollable draft');await v('textarea[aria-label="反馈正文"]').click();await checkpoint('07-short-viewport');
  await page.setViewportSize({width:1440,height:1100});
  await button('反馈').click();await v('textarea[aria-label="反馈正文"]').scrollIntoViewIfNeeded();assert.equal(await v('textarea[aria-label="反馈正文"]').inputValue(),draft);
  assert.equal(await page.evaluate(()=>globalThis.compactMount.controller.getSnapshot().selection.selectionId),selection);
  await v('button[aria-label="收起面板"]').click();await page.getByRole('button',{name:'处理订单 0'}).click();await page.getByRole('button',{name:'处理订单 1'}).waitFor();
  await v('button[aria-label="展开面板"]').click();assert.equal(await v('textarea[aria-label="反馈正文"]').inputValue(),draft);await checkpoint('08-draft-preserved');
  await page.close();await load('/readonly/');await page.setViewportSize({width:320,height:740});
  assert.equal(await page.evaluate(()=>globalThis.compactBinding.writable),false);assert.match(await v('.dv-file-directory summary').innerText(),/只读/);await checkpoint('09-readonly-collapsed');
  await v('.dv-file-directory summary').click();assert.match(await v('.dv-file-directory').innerText(),/此目录当前只读/);await checkpoint('10-readonly-expanded');
  assert.equal(saves,0);assert.equal(errors.length,0,JSON.stringify(errors));
  await writeFile(join(output,'result.json'),JSON.stringify({status:'passed',browser:browser.version(),node:process.version,build,pageOrigin,apiOrigin,fixture,checks,checkpoints,saves,errors,limits:'Real Runtime, selection and immutable file API grants. No save submitted; no recording capability selected; does not establish installed product/example adoption.'},null,2));
  console.log(JSON.stringify({status:'passed',output,checkpoints:checkpoints.length}));
} catch(error) {
  if(page&&!page.isClosed()){await checkpoint('failure').catch(()=>{});}
  await writeFile(join(output,'failure.json'),JSON.stringify({error:error.stack,errors,checks,checkpoints,build},null,2));
  throw error;
} finally {
  await browser?.close();await vite?.close();await host?.close();
  const inputs=['apps/inspection-page/src/v2/workspace.tsx','apps/inspection-page/src/v2/panel-layout.ts','apps/inspection-page/src/v2/styles.ts','apps/inspection-page/src/file-feedback/view.tsx',join(build,'index.js'),join(build,'index.d.ts')];
  await writeFile(join(output,'build.json'),JSON.stringify({inputs, artifact:build},null,2));
  await rm(fixture,{recursive:true,force:true});
  await writeFile(join(output,'cleanup.json'),JSON.stringify({browserClosed:true,viteClosed:true,apiClosed:true,fixtureRemoved:true,portsOwned:[port]},null,2));
}
