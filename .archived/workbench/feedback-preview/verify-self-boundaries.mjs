/** Observe actual destinations on local/readonly Documents without granting or submitting service writes. */
import assert from 'node:assert/strict';
import {chromium,selectors} from '@playwright/test';
import {readFile,writeFile} from 'node:fs/promises';
const state=JSON.parse(await readFile('/tmp/workbench-feedback-real-state.json','utf8'));
await selectors.register('tools',()=>({query(root,s){return this.queryAll(root,s)[0]??null;},queryAll(root,s){return window.__selfRoots.filter(r=>{let h=r.host;while(h){if(h.matches('[data-dancingai-page-tools]'))return h.isConnected;h=h.getRootNode().host;}return false;}).flatMap(r=>[...r.querySelectorAll(s)]);}}));
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']}),results=[];
try{for(const [name,url] of [['readonly',state.readonly],['controlled','http://192.168.2.178:6212/candidate'],['local','http://192.168.2.178:6214/?preview=controlled']]){
 const context=await browser.newContext({viewport:{width:390,height:844}});await context.addInitScript(()=>{window.__selfRoots=[];const original=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const root=original.call(this,options);window.__selfRoots.push(root);return root;};});
 const page=await context.newPage(),posts=[],sockets=[],errors=[];page.on('request',r=>{if(r.method()==='POST')posts.push({url:r.url(),body:r.postDataJSON()});});page.on('websocket',w=>sockets.push(w.url()));page.on('pageerror',e=>errors.push(String(e)));
 console.log('CHECK',name);await page.goto(url);await page.locator('tools=nav [aria-label="展开 Inspection"]').filter({visible:true}).first().waitFor({timeout:30000});await page.locator('tools=nav [aria-label="展开 Inspection"]').filter({visible:true}).first().click();await page.locator('tools=nav [aria-label="想法"]').filter({visible:true}).first().click();await page.locator('tools=textarea').filter({visible:true}).first().waitFor();
 assert(!posts.some(r=>r.url.startsWith(state.endpoint)&&!r.url.endsWith('/discovery')),'cross-endpoint post');assert(!sockets.some(s=>s.includes('/dancingai/runtime')),'borrowed writable Runtime');assert(!posts.some(r=>/\/context\/import|\/feedback-service\/submit/.test(r.url)),'silent write');
 await page.screenshot({path:`workbench/feedback-preview/evidence/self/${name}-390.png`});results.push({name,url,posts,sockets,errors,toolRoots:await page.locator('[data-dancingai-page-tools]').count()});await context.close();}
 await writeFile('workbench/feedback-preview/evidence/self/boundaries.json',JSON.stringify({pass:true,results},null,2));console.log(JSON.stringify(results.map(r=>({name:r.name,posts:r.posts.length,sockets:r.sockets,errors:r.errors,toolRoots:r.toolRoots})),null,2));}finally{await browser.close();}
