/** Production Worker message admission + shared workspace in an isolated disposable extension. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp, mkdir, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../package.json',import.meta.url));
const {build}=require('esbuild');const {chromium}=require('playwright');
const root=resolve(new URL('../../..',import.meta.url).pathname),temp=await mkdtemp(join(tmpdir(),'ideas-extension-')),extension=join(temp,'extension');
const evidence=process.env.IDEAS_EVIDENCE??join(root,'products/.sketches/ideas-panel/evidence');await mkdir(extension,{recursive:true});await mkdir(evidence,{recursive:true});
await writeFile(join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'Ideas isolated acceptance',version:'0.0.1',permissions:['storage','scripting','activeTab'],host_permissions:['http://localhost/*','http://127.0.0.1/*'],action:{},background:{service_worker:'worker.js',type:'module'},content_scripts:[{matches:['http://localhost/*','http://127.0.0.1/*'],js:['content.js'],run_at:'document_idle'}]}));
await build({stdin:{contents:"import {installPageContextHost} from './src/page-context/host.ts';installPageContextHost(()=>{});",resolveDir:join(root,'apps/browser'),loader:'ts'},bundle:true,platform:'browser',format:'esm',outfile:join(extension,'worker.js')});
await build({stdin:{contents:`
import {mountIdeasWorkspace} from '@dancingai/inspection-page/feedback-ui/ideas';
const channel='harness:page-context/1';
const workspace=mountIdeasWorkspace({document,persistence:{request:input=>chrome.runtime.sendMessage({channel,...input})},ideas:{request:input=>chrome.runtime.sendMessage({channel,operation:'ideas-request',input})}});
workspace.ready.then(ready=>{document.querySelector('[data-harness-ideas]').dataset.ready=String(ready)});
`,resolveDir:join(root,'apps/browser'),loader:'ts'},bundle:true,platform:'browser',format:'iife',outfile:join(extension,'content.js')});
const server=createServer((_req,res)=>{res.setHeader('content-type','text/html');res.end('<!doctype html><html lang="zh-CN"><title>Ideas cross-site acceptance</title><h1>Development page</h1></html>');});await new Promise(resolve=>server.listen(0,'0.0.0.0',resolve));const port=server.address().port;
let context;const checks=[],errors=[];
try{
 context=await chromium.launchPersistentContext(join(temp,'profile'),{headless:true,executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE??'/usr/bin/google-chrome',args:['--no-sandbox','--enable-unsafe-extension-debugging','--disable-extensions-except='+extension,'--load-extension='+extension],viewport:{width:1280,height:900}});
 const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker',{timeout:15000});worker.on('console',()=>{});
 const one=await context.newPage();one.on('pageerror',error=>errors.push(error.message));await one.goto('http://localhost:'+port);await one.locator('[data-harness-ideas][data-ready="true"]').waitFor();
 await one.getByLabel('想法正文').fill('从 localhost 记录的灵感');await one.getByRole('tab',{name:'查看想法',exact:true}).click();await one.locator('.ideas-row').waitFor();
 const two=await context.newPage();two.on('pageerror',error=>errors.push(error.message));await two.goto('http://127.0.0.1:'+port);await two.locator('[data-harness-ideas][data-ready="true"]').waitFor();assert.equal(await two.locator('.ideas-row').count(),0);
 await two.getByRole('tab',{name:'查看想法',exact:true}).click();await two.getByLabel(/^查看范围与标签筛选/).click();await two.getByRole('button',{name:/全部想法/}).click();assert.equal(await two.locator('.ideas-row').count(),1);checks.push('A real Chrome Worker library is shared across localhost and 127.0.0.1 while site filters remain separate');
 await two.locator('.ideas-row-open').click();await two.getByLabel('想法正文').fill('在另一个网站继续整理同一条想法');await two.getByRole('tab',{name:'查看想法',exact:true}).click();await two.getByLabel('搜索想法').waitFor();
 let saved=await worker.evaluate(async()=> (await chrome.storage.local.get('harness.page-ideas.v1'))['harness.page-ideas.v1']);assert.equal(saved.ideas.find(i=>i.content.body.includes('继续整理')).source.url,'http://localhost:'+port+'/');checks.push('Editing a foreign idea keeps its original source URL');
 await two.getByLabel(/^查看范围与标签筛选/).click();await two.getByRole('button',{name:/本站/}).click();await two.getByRole('button',{name:'新建想法',exact:true}).click();await two.getByLabel('想法正文').waitFor();await two.waitForFunction(()=>{const walk=root=>{for(const node of root.querySelectorAll('*')){if(node.getAttribute('aria-label')==='想法正文')return node.value==='';if(node.shadowRoot){const value=walk(node.shadowRoot);if(value!==undefined)return value;}}};return walk(document)===true;});await two.getByLabel('想法正文').fill('从 127.0.0.1 记录的任务');await two.getByRole('tab',{name:'查看想法',exact:true}).click();await two.locator('.ideas-row').waitFor();
 await one.reload();await one.locator('[data-harness-ideas][data-ready="true"]').waitFor();await one.getByRole('tab',{name:'查看想法',exact:true}).click();assert.equal(await one.locator('.ideas-row').count(),1);await one.getByLabel(/^查看范围与标签筛选/).click();await one.getByRole('button',{name:/全部想法/}).click();assert.equal(await one.locator('.ideas-row').count(),2);checks.push('Both source domains persist independently and are discoverable after reloading');
 saved=await worker.evaluate(async()=> (await chrome.storage.local.get('harness.page-ideas.v1'))['harness.page-ideas.v1']);assert.equal(saved.ideas.filter(i=>i.content.body).length,2);assert.deepEqual(errors,[]);
 await two.screenshot({path:join(evidence,'extension-cross-site.png')});await writeFile(join(evidence,'extension-checks.json'),JSON.stringify({checks,errors,browser:context.browser()?.version(),transport:'production installPageContextHost + Chrome storage.local'},null,2));console.log(JSON.stringify({checks,errors},null,2));
}finally{await context?.close();await new Promise(resolve=>server.close(resolve));}
