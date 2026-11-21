/** Real instrumented Runtime and registered Canvas sources presented in one outer local Workspace. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,selectors} from 'playwright';
import {startAgentApp} from '../agent-server.mjs';
const root=fileURLToPath(new URL('../../../../',import.meta.url));
await selectors.register('outer-shadow',()=>({query(r,s){return this.queryAll(r,s)[0]??null;},queryAll(_r,s){return(window.__roots??[]).filter(r=>r.host.isConnected).flatMap(r=>[...r.querySelectorAll(s)]);}}));
async function until(page,predicate,arg,timeout=30000){const end=Date.now()+timeout;while(Date.now()<end){if(await page.evaluate(predicate,arg))return;await page.waitForTimeout(100);}throw Error('Condition did not become true: '+String(predicate));}
const fixture=await startAgentApp(),browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE??'/usr/bin/google-chrome'});
try{
 const pageModule=process.env.DANCINGAI_PAGE_MODULE??'/@fs'+root+'packages/page/src/react/index.tsx';
 const main=join(fixture.sourceRoot,'main.tsx');await writeFile(main,(await readFile(main,'utf8')).replace("'@dancingai/inspection-page/react'",JSON.stringify(pageModule)).replace('frames={false}','frames={{}}'));
 const artifact=await readFile(process.env.DANCINGAI_BROWSER_ARTIFACT??new URL('../../dist/browser/dancingai.global.js',import.meta.url),'utf8');
 await writeFile(join(fixture.sourceRoot,'candidate-dancingai.js'),artifact);
 await writeFile(join(fixture.sourceRoot,'outer.html'),'<!doctype html><meta charset="utf-8"><title>Outer Runtime test</title><h1>Outer host</h1><iframe title="Instrumented child" src="/?dancingai=true" style="width:900px;height:700px"></iframe><script src="/candidate-dancingai.js"></script><script>DancingAI.mount({service:false})</script>');
 const page=await browser.newPage({viewport:{width:1600,height:1200}}),errors=[];page.on('pageerror',error=>errors.push(error.message));await page.addInitScript(()=>{window.__roots=[];const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const r=attach.call(this,options);__roots.push(r);return r;};});
 await page.goto(fixture.url+'outer.html?dancingai=true');const child=page.frames().find(frame=>frame.parentFrame()===page.mainFrame());const sh=s=>page.locator('outer-shadow='+s);
 await child.waitForFunction(()=>window.dancingai?.page?.getStatus().runtime==='available',null,{timeout:60000}).catch(async error=>{console.error('runtime readiness',{errors,child:await child.evaluate(()=>({url:location.href,api:window.dancingai?.page?.getStatus(),keys:Reflect.ownKeys(window).filter(k=>typeof k==='symbol').map(String),text:document.body.innerText.slice(-1500),roots:__roots.map(r=>r.textContent.slice(-1000))}))});throw error;});
 await page.waitForFunction(()=>__roots.some(r=>r.querySelector('select option:not(:disabled):nth-child(2)')));const option=sh('select[aria-label="检查页面"] option:not(:disabled)').nth(1);await sh('select[aria-label="检查页面"]').selectOption(await option.getAttribute('value'));
 await sh('.dv-tool-launcher button[aria-label="React / Runtime Inspection"]').click();
 await sh('[data-surface="runtime"] button[aria-label="全部深度"]').click().catch(async error=>{console.error('outer state',await page.evaluate(()=>__roots.map(r=>r.querySelector('.dv-tools')?.innerText)),errors);throw error;});await sh('[data-surface="runtime"] .exploration-row').filter({hasText:'ExplorationApp'}).locator('button[aria-label="展开"]').click();await sh('[data-surface="runtime"] .exploration-name').filter({hasText:'CounterPanel'}).first().click().catch(async error=>{console.error('tree state',await page.evaluate(()=>__roots.map(r=>r.querySelector('.dv-tools')?.innerText)),errors);throw error;});await sh('[aria-label="选中组件详情"] h3').filter({hasText:'CounterPanel'}).waitFor();
 assert.ok(await sh('[data-surface="runtime"] button[aria-label^="复制源码位置"]').count(),'original instrumented UI retains source location');
 await sh('[data-surface="runtime"] button').filter({hasText:/^截图到反馈$/}).click();await until(page,async()=> (await window.dancingai.page.notes.read({})).content.references.some(ref=>ref.context.kind==='component'&&ref.visual?.length));
 const sources=await child.evaluate(()=>window.dancingai.page.objects.listSources({}));
 for(const source of sources.items.filter(item=>item.source.kind==='canvas-object')){
  await sh('[aria-label="检查数据来源"] button').filter({hasText:source.label}).click();const tree=sh('[aria-label="画布对象树"]');await tree.waitFor();const object=tree.locator('.exploration-name').filter({hasText:/Canvas rectangle|Rect/i}).first();for(let depth=0;depth<6&&!await object.count();depth++){await tree.locator('button[aria-label="展开"]:visible').first().click();}await object.click();
  await sh('[aria-label="画布对象详情"] button').filter({hasText:/^添加到反馈$/}).click();await sh('[aria-label="画布对象详情"] button').filter({hasText:/^截图到反馈$/}).click();
  await until(page,async count=> (await window.dancingai.page.notes.read({})).content.resources?.filter(item=>item.mediaType.startsWith('image/')).length>=count,sources.items.filter(item=>item.source.kind==='canvas-object').indexOf(source)+1);
 }
 const notes=await page.evaluate(()=>window.dancingai.page.notes.read({}));assert.equal(notes.content.resources.filter(item=>item.mediaType==='application/json').length,4);assert.equal(notes.content.resources.filter(item=>item.mediaType.startsWith('image/')).length,4);assert.ok(notes.content.resources.every(item=>item.page.frame.path.length===2));assert.equal((await child.evaluate(()=>window.dancingai.page.notes.read({}))).content.references.length,0);
 // A nested shell belongs to the enhanced parent's original HTML registry.
 await child.evaluate(()=>{const frame=document.createElement('iframe');frame.title='Nested container target';frame.srcdoc='<h1>Nested business</h1><button>Leaf</button>';document.body.append(frame);});
 await page.waitForFunction(()=>__roots.some(root=>[...root.querySelectorAll('select option:not(:disabled)')].some(option=>option.textContent.includes('Nested container target'))));
 const nested=sh('select option:not(:disabled)').filter({hasText:'Nested container target'});await sh('select[aria-label="检查页面"]').selectOption(await nested.getAttribute('value'));
 await sh('button').filter({hasText:/^选中 iframe 容器$/}).click();
 await sh('[aria-label="HTML 元素详情"] h3').filter({hasText:'<iframe> · Nested container target'}).waitFor();
 assert.equal(await sh('select[aria-label="检查页面"] option:checked').textContent(),'Instrumented child');
 assert.equal(await child.locator('[data-dancingai-page-tools]').isVisible(),false);
 assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,enhancedRuntime:true,enhancedParentContainer:true,canvasSources:4,outerMaterials:notes.content.resources.length+notes.content.references.length}));
}finally{await browser.close();await fixture.close();}
