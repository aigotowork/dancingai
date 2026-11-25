/** Source-authoritative Canvas picker and frozen Notes in the built Page, with a disposable Vite/Chrome instance. */
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {objectSources} from '@dancingai/vite-plugin';
import {chromium,selectors} from 'playwright';
import {expect} from '@playwright/test';

const root=fileURLToPath(new URL('../../',import.meta.url));
const cacheDir=await mkdtemp(join(tmpdir(),'dancingai-canvas2d-'));
let server,browser;
try {
 server=await createServer({root:join(root,'examples/adapter-extension'),cacheDir,configFile:false,
  plugins:[objectSources({sourceRoot:root}),react()],resolve:{dedupe:['react','react-dom']},
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null}});
 await server.listen();
 const origin='http://127.0.0.1:'+server.httpServer.address().port;
 await selectors.register('canvas2dStudio',()=>({
  query(root,selector){return this.queryAll(root,selector)[0]??null;},
  queryAll(root,selector){return (window.testRoots??[]).filter(r=>r.host.isConnected).flatMap(r=>[...r.querySelectorAll(selector)]).filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible');},
 }));
 browser=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 const context=await browser.newContext({viewport:{width:1440,height:950}});
 await context.addInitScript(()=>{
  window.testRoots=[];
  const attach=Element.prototype.attachShadow;
  Element.prototype.attachShadow=function(options){const root=attach.call(this,options);window.testRoots.push(root);return root;};
 });
 const errors=[];
 async function open(page){
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin);
  await page.waitForFunction(()=>window.dancingai?.inspection?.sources().some(s=>s.id==='example-canvas2d'&&s.canPick)&&window.dancingai?.page);
 }
 function studio(page){
  const sh=selector=>page.locator('canvas2dStudio='+selector);
  return {sh,button:label=>sh('button[aria-label="'+label+'"]'),subject:label=>sh('.dv-object-path strong').filter({hasText:label})};
 }
 async function runtime(page){
  const {sh,button}=studio(page);
  assert.equal(await page.evaluate(async()=> (await window.dancingai.page.panels.open({panel:'runtime'})).accepted),true);
  const choose=sh('[aria-label="检查数据来源"]');
  if(await choose.isVisible())await choose.selectOption({label:'原生Canvas 2D'});
  await button('选择画布对象').waitFor();
 }
 async function point(page,x,y){
  const box=await page.locator('canvas.application-canvas').boundingBox();
  assert.ok(box.width<440);
  return [box.x+x*box.width/440,box.y+y*box.height/270];
 }
 const page=await context.newPage();
 await open(page);
 await runtime(page);
 const {sh,button,subject}=studio(page);
 const [x,y]=await point(page,60,60),[blankX,blankY]=await point(page,260,160);
 const handle=await page.evaluate(([x,y])=>{
  const core=window.dancingai.inspection,h=core.hitTest('example-canvas2d',{x,y});
  if(core.objects.get(h).name!=='蓝色卡片')throw Error('The front drawn instance did not win');
  const canvas=document.querySelector('.application-canvas');
  const cover=document.createElement('div');Object.assign(cover.style,{position:'fixed',inset:'0',zIndex:'2147483646'});document.body.append(cover);
  if(core.hitTest('example-canvas2d',{x,y}))throw Error('Obscured canvas was picked');
  cover.remove();canvas.style.rotate='2deg';
  if(core.hitTest('example-canvas2d',{x,y}))throw Error('Unsupported transform produced a hit');
  canvas.style.removeProperty('rotate');
  return h;
 },[x,y]);
 await button('选择画布对象').click();
 await page.mouse.click(blankX,blankY);
 assert.equal(await page.getByLabel('画布点击次数').textContent(),'1');
 await page.mouse.move(x,y);
 await page.locator('[data-dancingai-overlay-root="object-selection"]').waitFor({state:'visible'});
 await page.mouse.click(x,y);
 await subject('蓝色卡片').waitFor();
 assert.equal(await page.getByLabel('画布点击次数').textContent(),'1');
 assert.equal(await page.evaluate(async()=>{
  const notes=window.dancingai.page.notes;
  return (await notes.update({requestId:'native-canvas-note',expected:(await notes.read({})).version,body:'原生 Canvas 草稿'})).state;
 }),'accepted');
 await button('对象图像').click();
 const png=sh('img[alt="整个场景图像"]');
 await png.waitFor();
 const data=(await png.getAttribute('src')).split(',')[1];
 assert.equal(await page.evaluate(()=>document.querySelector('.application-canvas').toDataURL('image/png').split(',')[1]),data);
 await sh('button').filter({hasText:/^加入反馈$/}).click();
 await expect.poll(()=>page.evaluate(async()=> (await window.dancingai.page.resources.list({})).items.some(item=>item.mediaType==='image/png'))).toBe(true);
 await png.waitFor({state:'hidden'});

 // Select from the real scene again if the material action focused Notes.
 if(!await subject('蓝色卡片').isVisible())await runtime(page);
 if(!await subject('蓝色卡片').isVisible()){
  await button('选择画布对象').click();await page.mouse.click(x,y);await subject('蓝色卡片').waitFor();
 }
 // Capture failure must leave the original model and its JSON action usable.
 assert.equal(await page.evaluate(async handle=>{
  const canvas=document.querySelector('.application-canvas'),core=window.dancingai.inspection;
  canvas.toDataURL=()=>{throw new DOMException('Unavailable pixels','SecurityError');};
  try{await core.capture(handle,'captureScene');return false;}
  catch(error){return error.name==='SecurityError'&&core.inspect(handle).label==='蓝色卡片';}
  finally{delete canvas.toDataURL;}
 },handle),true);
 await button('加入当前对象面板上下文').click();
 async function saved(page){
  return page.evaluate(async()=>{
   const api=window.dancingai?.page;if(!api)return null;
   const {items}=await api.resources.list({});
   const json=items.find(item=>item.name.startsWith('inspection-object-')&&item.mediaType==='application/json');
   const png=items.find(item=>item.mediaType==='image/png');
   if(!json||!png)return null;
   const read=async item=>(await api.resources.readBytes({id:item.id,maxBytes:1048576})).base64;
   return {json:await read(json),png:await read(png),body:(await api.notes.read({})).content.body};
  });
 }
 await expect.poll(()=>saved(page)).not.toBeNull();
 const original=await saved(page);
 assert.equal(original.png,data);
 assert.equal(JSON.parse(Buffer.from(original.json,'base64').toString()).object.label,'蓝色卡片');
 assert.equal(original.body.replace(/\[#\d+\]/g,''),'原生 Canvas 草稿');
 assert.equal(await page.evaluate(async()=> (await window.dancingai.page.notes.flush({requestId:'native-canvas-flush'})).state),'saved');
 await page.getByRole('button',{name:'替换蓝色卡片'}).click();
 assert.equal(await page.evaluate(old=>{
  const core=window.dancingai.inspection;
  try{core.inspect(old);return false;}catch{return core.objects.find({source:'example-canvas2d',name:'蓝色卡片'}).id!==old.id;}
 },handle),true);
 await runtime(page);
 await button('选择画布对象').click();
 await page.keyboard.press('Escape');
 await page.locator('[data-dancingai-overlay-root="object-selection"]').waitFor({state:'detached'});
 await button('选择画布对象').click();
 await page.getByRole('button',{name:'注销画布'}).click();
 await page.locator('[data-dancingai-overlay-root="object-selection"]').waitFor({state:'detached'});
 await page.waitForFunction(()=>!window.dancingai.inspection.sources().some(s=>s.id==='example-canvas2d'));
 await page.reload();
 await expect.poll(()=>saved(page)).toEqual(original);

 const narrow=await context.newPage();
 await narrow.setViewportSize({width:390,height:880});
 await open(narrow);await runtime(narrow);
 const ui=studio(narrow);
 await ui.button('选择画布对象').click();await narrow.mouse.click(...await point(narrow,60,60));
 await ui.subject('蓝色卡片').waitFor();
 const box=await ui.sh('.dv-tool-panels').boundingBox();
 assert.ok(box.x>=0&&box.x+box.width<=390);
 assert.deepEqual(errors,[]);
 console.log('Passed: original Canvas model hit, scaled/occluded and blank points, Studio and Notes bytes after reload, replacement/disposal, 390px.');
} finally {
 await browser?.close();await server?.close();await rm(cacheDir,{recursive:true,force:true});
}
