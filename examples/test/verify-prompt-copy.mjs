/** Actual iframe Notes → AI copy → full resource/screenshot export, in a disposable browser context. */
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {chromium, selectors} from 'playwright';
const origin = process.env.PROMPT_COPY_ORIGIN ?? 'http://127.0.0.1:5446';
await selectors.register('copy-shadow',()=>({query(root,s){return this.queryAll(root,s)[0]??null;},queryAll(root,s){return (window.__copyRoots??[]).filter(r=>r.host.isConnected).flatMap(r=>[...r.querySelectorAll(s)]);}}));
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true});
const context=await browser.newContext({permissions:['clipboard-read','clipboard-write'],viewport:{width:1440,height:1100}});
const page=await context.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));
try {
 if (process.env.DANCINGAI_BROWSER_ARTIFACT) await page.route('**/dancingai.js',route=>route.fulfill({path:process.env.DANCINGAI_BROWSER_ARTIFACT,contentType:'text/javascript'}));
 await page.addInitScript(()=>{window.__copyRoots=[];const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const root=attach.call(this,options);window.__copyRoots.push(root);return root;};});
 await page.goto(`${origin}/?scenario=same`);
 const child=page.frames().find(f=>f.parentFrame()===page.mainFrame());
 await child.waitForFunction(()=>!!window.dancingai?.page);
 const shadow=(frame,s)=>frame.locator('copy-shadow='+s);
 await page.waitForFunction(()=>window.__copyRoots.some(root=>{const item=root.querySelector('select[aria-label="检查页面"] option:nth-child(2)');return item&&!item.textContent.includes(' · ');}));
 await shadow(page,'select[aria-label="检查页面"]').selectOption(await shadow(page,'select[aria-label="检查页面"] option:not(:disabled)').nth(1).getAttribute('value'));
 await page.evaluate(()=>window.dancingai.page.panels.open({panel:'notes'}));
 await shadow(page,'.dv-tool-launcher button[aria-label="选择 HTML 元素"]').click();await child.locator('#target').click();
 const deadline=Date.now()+30000;while(!(await page.evaluate(async()=>(await window.dancingai.page.notes.read({})).content.references.length))){if(Date.now()>deadline)throw Error('No outer selection reference');await page.waitForTimeout(100);}
 const original=await child.evaluate(async()=>{
  const api=window.dancingai.page;
  const local=await api.runtime.local.list({});const component=local.snapshot.components.find(c=>c.displayName==='FrameCounter');
  const detail=await api.runtime.local.read({scopeId:local.scopeId,id:component.id});
  const page=(await api.html.readTarget({target:(await api.html.query({selector:'#target'})).items[0].target})).page;
  const value={page,capturedAt:new Date().toISOString(),...detail};
  const bytes=new TextEncoder().encode(JSON.stringify(value));const base64=btoa(Array.from(bytes,b=>String.fromCharCode(b)).join(''));
  const resource={source:'file',name:'react-FrameCounter.json',mediaType:'application/json',base64,page,capturedAt:value.capturedAt,gaps:detail.gaps};return {value,base64,resource};
 });
 await page.evaluate(resource=>window.dancingai.page.notes.addResource({requestId:'prompt-copy-react',resource}),original.resource);
 await shadow(page,'button').filter({hasText:/^复制给 AI$/}).click();
 let copied=await page.evaluate(()=>navigator.clipboard.readText());
 assert.match(copied,/React 组件 FrameCounter/);assert.match(copied,/Props：label="iframe React 无插桩"/);assert.match(copied,/状态槽位：\[0\]=0/);
 assert.equal(copied.split(new URL('/child.html', origin).href).length-1,1);
 assert.doesNotMatch(copied,/capturedAt|browser-react-1|采集：|DOM 语义|未安装源码|文字复制不含原文件/);
 const capture=await child.evaluate(async()=>{const api=window.dancingai.page;const {items}=await api.html.query({selector:'#target'});return api.html.capture({target:items[0].target});});
 await page.evaluate(capture=>window.dancingai.page.notes.addCapture({requestId:'prompt-copy-screenshot',capture}),capture);
 const download=page.waitForEvent('download');await shadow(page,'button[aria-label="下载上下文 JSON"]').click();
 const bundle=JSON.parse(await readFile(await (await download).path(),'utf8'));
 assert.equal(bundle.resources[0].base64,original.base64);assert.deepEqual(JSON.parse(Buffer.from(bundle.resources[0].base64,'base64')),original.value);
 assert.ok(bundle.references[0].context.page.frame.path.length>=2);
 assert.ok(bundle.references.some(ref=>ref.visual?.some(v=>v.base64.length>100)));
 if (process.env.PROMPT_COPY_OUTPUT) await writeFile(process.env.PROMPT_COPY_OUTPUT,copied);
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({passed:true,characters:copied.length,copy:copied,exportOriginal:true,errors}));
} finally {await context.close();await browser.close();}
