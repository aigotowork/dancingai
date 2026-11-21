/** Real local handoff: no service traffic, persisted bytes, text clipboard and complete JSON export. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium, selectors} from 'playwright';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
const origin='http://127.0.0.1:5438';
await selectors.register('shadow',()=>({query(r,s){return this.queryAll(r,s)[0]??null;},queryAll(r,s){return (window.__roots??[]).filter(root=>root.host.isConnected).flatMap(root=>[...root.querySelectorAll(s)]);}}));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE??'/usr/bin/google-chrome'});
try {
  const context=await browser.newContext({permissions:['clipboard-read','clipboard-write']});
  const page=await context.newPage(), requests=[], errors=[];
  page.on('request',request=>requests.push(request.url()));page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{window.__roots=[];const original=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const root=original.call(this,options);window.__roots.push(root);return root;};});
  await page.goto(origin+'/');
  const shadow=selector=>page.locator('shadow='+selector);
  const button=label=>shadow(`button[aria-label="${label}"]`).filter({visible:true});
  await button('展开 Inspection').click();await button('反馈').click();await button('新建草稿').click();
  const editor=shadow('textarea[aria-label="反馈正文"]');const marker=`Local verification ${Date.now()}`;
  await editor.fill(marker);
  await button('添加页面结构').click();
  // Add exact local image bytes through the real upload path.
  const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==';
  await shadow('input[type="file"]').setInputFiles({name:'local-pixel.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await shadow('button').filter({hasText:/^复制给 AI$/}).click();
  const copied=await page.evaluate(()=>navigator.clipboard.readText());
  assert.ok(copied.includes(marker));assert.ok(copied.includes('local-pixel.png'));assert.ok(copied.includes('文字复制不含图片'));assert.ok(!copied.includes(png));
  const downloadPromise=page.waitForEvent('download');await button('下载上下文 JSON').click();
  const download=await downloadPromise;const bundle=JSON.parse(await readFile(await download.path(),'utf8'));
  assert.ok(bundle.body.startsWith(marker));assert.equal(bundle.resources[0].base64,png);
  assert.ok(bundle.references.length>0);assert.ok(copied.includes(origin+'/'));
  // Actual browser offline mode: already-loaded local tools must still work.
  await context.setOffline(true);await editor.fill(marker+' offline');
  await shadow('button').filter({hasText:/^复制给 AI$/}).click();
  assert.ok((await page.evaluate(()=>navigator.clipboard.readText())).includes(marker+' offline'));
  await shadow('[role="tab"]').filter({hasText:'反馈记录'}).click();
  await shadow('.ideas-row-open').filter({hasText:marker}).waitFor();
  await context.setOffline(false);await page.reload();
  await button('展开 Inspection').click();await button('反馈').click();
  // Select the persisted idea, using its actual user-visible title.
  if (!await editor.isVisible()) await shadow('.ideas-row-open').filter({hasText:marker}).first().click();
  await editor.waitFor();assert.equal(await editor.inputValue(),marker+' offline');
  const exported=page.waitForEvent('download');await button('下载上下文 JSON').click();
  const restored=JSON.parse(await readFile(await (await exported).path(),'utf8'));
  assert.equal(restored.resources[0].base64,png);
  const lifecycle=await page.evaluate(async()=>{
    const api=window.DancingAI;
    const original=document.querySelector('script[data-service="false"]').dancingai;
    const lease=api.mount({service:false});await lease.ready;original.dispose();lease.open();
    let rejected=false;try {api.mount({service:false,endpoint:'/dancingai/'});} catch {rejected=true;}
    lease.dispose();await Promise.resolve();
    // Even if another integration advertised a Runtime, local mode must never acquire it.
    Reflect.set(window,Symbol.for('@dancingai/component-runtime/v1'),{acquire(){throw Error('Remote Runtime must not be acquired');}});
    const script=await api.inject({src:'./dancingai.js',service:false,initiallyOpen:true});
    await script.dancingai.ready;
    const mode=script.dancingai.mode;script.dancingai.dispose();
    return {rejected,mode};
  });
  assert.deepEqual(lifecycle,{rejected:true,mode:'local'});
  assert.ok(requests.every(url=>url===origin+'/'||url===origin+'/dancingai.js'||url===origin+'/favicon.ico'),JSON.stringify(requests));
  assert.deepEqual(errors,[]);
  // Exercise the actual React facade without a Vite plugin or service bootstrap.
  const compiled=await build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';import {DancingAI} from '@dancingai/inspection-page/react';createRoot(document.getElementById('app')).render(<DancingAI service={false}/>);`,loader:'tsx',resolveDir:fileURLToPath(new URL('../../',import.meta.url))},bundle:true,write:false,format:'iife',platform:'browser',define:{'process.env.NODE_ENV':'"production"','import.meta.hot':'undefined'}});
  const reactPage=await context.newPage(), reactRequests=[];
  reactPage.on('pageerror',error=>errors.push(error.message));reactPage.on('request',request=>reactRequests.push(request.url()));
  await reactPage.addInitScript(()=>{window.__roots=[];const original=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const root=original.call(this,options);window.__roots.push(root);return root;};});
  await reactPage.route(origin+'/react-local/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><div id="app"></div>'}));
  await reactPage.goto(origin+'/react-local/');await reactPage.addScriptTag({content:compiled.outputFiles[0].text});
  await reactPage.locator('shadow=button[aria-label="展开 Inspection"]').click();
  await reactPage.locator('shadow=button[aria-label="反馈"]').click();
  await reactPage.locator('shadow=button[aria-label="新建草稿"]').click();
  await reactPage.locator('shadow=textarea[aria-label="反馈正文"]').fill('React local facade');
  await reactPage.locator('shadow=button').filter({hasText:/^复制给 AI$/}).click();
  assert.ok((await reactPage.evaluate(()=>navigator.clipboard.readText())).includes('React local facade'));
  assert.deepEqual(reactRequests,[origin+'/react-local/']);assert.deepEqual(errors,[]);
  console.log(JSON.stringify({localOnly:true,clipboardText:true,originalImageExport:true,offlineEditing:true,restoredAfterReload:true,dynamicInjection:true,reactFacade:true,noServiceTraffic:true}));
} finally {await browser.close();}
