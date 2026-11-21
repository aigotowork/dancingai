/** Read-only acceptance against an already running instrumented app; never submits feedback. */
import assert from 'node:assert/strict';
import {chromium,selectors} from 'playwright';
await selectors.register('enhanced-shadow',()=>({query(r,s){return this.queryAll(r,s)[0]??null;},queryAll(r,s){return(window.__roots??[]).filter(r=>r.host.isConnected).flatMap(r=>[...r.querySelectorAll(s)]);}}));
const parentOrigin=process.env.IFRAME_ORIGIN??'http://127.0.0.1:5446', targetOrigin=process.env.ENHANCED_IFRAME_ORIGIN??'http://192.168.2.178:5432';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE??'/usr/bin/google-chrome'});
try {
 const page=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[],network=[];page.on('requestfailed',request=>network.push({url:request.url(),failure:request.failure()}));page.on('console',message=>{if(message.type()==='error')network.push({console:message.text()});});page.on('pageerror',error=>{errors.push(error.message);console.error(error.stack);});
 await page.addInitScript(()=>{window.__roots=[];const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const root=attach.call(this,options);window.__roots.push(root);return root;};});
 await page.goto(parentOrigin+'/?scenario=same');await page.waitForFunction(()=>!!window.DancingAI);
 const navigating=page.waitForEvent('framenavigated',{predicate:value=>value.url().startsWith(targetOrigin)});
 await page.evaluate(target=>{window.DancingAI.connectFrames([target]);document.querySelector('iframe').src=target;},targetOrigin);
 const frame=await navigating;
 await frame.waitForFunction(()=>!!window.dancingai?.page).catch(async error=>{console.error(JSON.stringify({errors,network,body:await frame.locator('body').innerText()}));throw error;});
 await frame.addScriptTag({url:parentOrigin+'/dancingai.js'});
 await frame.evaluate(parent=>window.DancingAI.connectFrames([parent]),parentOrigin);
 await page.waitForFunction(()=>window.__roots.some(root=>{const option=root.querySelector('select[aria-label="检查页面"] option:nth-child(2)');return option&&!option.textContent.includes(' · ');})).catch(async error=>{console.error(JSON.stringify({errors,parent:await page.evaluate(()=>window.__roots.map(r=>r.querySelector('nav')?.textContent).filter(Boolean)),child:await frame.evaluate(()=>({peer:!!Reflect.get(document,Symbol.for('@dancingai/frame-targets/2')),tools:document.querySelectorAll('[data-dancingai-page-tools]').length,frames:document.querySelectorAll('[data-dancingai-overlay-root=frame-navigation]').length}))}));throw error;});
 const shadow=selector=>page.locator('enhanced-shadow='+selector);await shadow('select[aria-label="检查页面"]').selectOption(await shadow('select[aria-label="检查页面"] option:not(:disabled)').nth(1).getAttribute('value'));
 await frame.waitForFunction(()=>window.dancingai.page.getStatus().runtime==='available');
 const result=await frame.evaluate(async()=>{const api=window.dancingai.page,info=await api.runtime.getInfo({}),structure=await api.runtime.readStructure({depth:4,technical:true});return {info,names:structure.nodes.map(node=>node.label),tools:document.querySelectorAll('[data-dancingai-page-tools]').length};});
 assert.ok(result.info.sessionId);assert.equal(result.tools,1);assert.ok(result.names.some(name=>/ReadingRoom/.test(name)));assert.deepEqual(errors,[]);
 await shadow('.dv-tool-launcher button[aria-label="React / Runtime Inspection"]').click();await shadow('[data-surface="runtime"] .exploration-name').filter({hasText:'ReadingRoom'}).first().waitFor();assert.equal(await frame.locator('[data-dancingai-page-tools]').isVisible(),false);await shadow('select[aria-label="检查页面"]').selectOption('local');
 console.log(JSON.stringify({enhancedIframe:true,originalRuntime:true,oneWorkspace:true,readOnly:true,session:result.info.sessionId,names:result.names}));
} finally {await browser.close();}
