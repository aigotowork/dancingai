/** Actual Admin/Reading text comments using copied real examples and independent stores. */
import assert from 'node:assert/strict';
import {cp, readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createExampleFixture, expect, repository, writeJson, hash, settleExamplePage} from '../../../examples/harness/test/product-usability-fixture.mjs';
import {runFeedback} from '../../../examples/harness/feedback-reader.mjs';
import {attachTarget} from './cdp-target.mjs';
assert(tmpdir().startsWith('/Volumes/xdisk/MacMiniStorage/tmp/'));
const fixture=await createExampleFixture('text-comment');
await cp(import.meta.filename,join(fixture.evidence,'driver.mjs'));
let chrome,cdp,panel,error,currentPage;
const artifact=resolve(process.env.TEXT_ARTIFACT);
fixture.report.artifact=artifact;
const send=(operation,input)=>panel.evaluate(`chrome.runtime.sendMessage(${JSON.stringify({channel:'harness:feedback/1',operation,input})})`);
async function shot(name){await panel.screenshot(join(fixture.evidence,name+'.png'));await writeFile(join(fixture.evidence,name+'.txt'),await panel.evaluate('document.body.innerText'));}
async function cli(name,args){let stdout='',stderr='';const code=await runFeedback(args,{api:fixture.api,localDirectory:fixture.local,stdout:{write:v=>stdout+=v},stderr:{write:v=>stderr+=v}});assert.equal(code,0,stderr);await writeFile(join(fixture.evidence,name+'.json'),stdout);return JSON.parse(stdout);}
try{
 const {chrome:context,deployment,origin}=await fixture.start({extension:true, beforeStart: async deployment => {
   if(process.env.TEXT_INLINE_SOURCE!=='1') return;
   for(const project of deployment.projects) {
     const descriptor=JSON.parse(await readFile(project.descriptorPath,'utf8'));
     const plan=JSON.parse(await readFile(join(project.projectRoot,'.local/browser-reference-source.json'),'utf8').catch(()=>readFile(join(project.projectRoot,'.local/browser-image-source.json'),'utf8')));
     descriptor.application.browser.sourceId=plan.originalSource.sourceId;
     await writeJson(project.descriptorPath,descriptor);
   }
   fixture.report.sourceSelection='Explicit original inline-text Source on independent stores only';
 }});chrome=context;
 cdp=await chrome.browser().newBrowserCDPSession();const extension=await cdp.send('Extensions.loadUnpacked',{path:artifact});fixture.report.extension=extension;
 fixture.report.workerHash=hash(await readFile(join(artifact,'service-worker.js')));
 for(const project of deployment.projects){
   if(process.env.TEXT_PROJECT && project.key!==process.env.TEXT_PROJECT) continue;
   const page=await chrome.newPage();currentPage=page;await page.goto(project.website+(project.key==='admin'?'/orders':''));
   await page.getByRole('button',{name:'打开页面工具',exact:true}).waitFor();await settleExamplePage(page,project.key);
   const quote=await page.evaluate(()=>{const heading=document.querySelector('h1');const range=document.createRange();range.selectNodeContents(heading);getSelection().removeAllRanges();getSelection().addRange(range);return range.toString();});
   assert(quote);
   const tab=(await cdp.send('Target.getTargets',{filter:[{type:'tab',exclude:false},{exclude:true}]})).targetInfos.find(t=>t.url===page.url());
   await cdp.send('Extensions.triggerAction',{id:extension.id,targetId:tab.targetId});let target;
   await expect.poll(async()=>!!(target=(await cdp.send('Target.getTargets')).targetInfos.find(t=>t.url===`chrome-extension://${extension.id}/sidepanel/index.html`))).toBe(true);
   await panel?.close();panel=await attachTarget(cdp,target.targetId);await panel.wait('document.querySelector("[data-server-origin]")','connection form');
   const connected=(await panel.evaluate("chrome.runtime.sendMessage({channel:'harness:local-server/1',operation:'state'})")).state.preferences.origin;
   if(connected!==origin){await panel.fill('[data-server-origin]',origin);await panel.evaluate('document.querySelector("[data-server-form]").requestSubmit()');}
   await expect.poll(async()=>(await panel.evaluate("chrome.runtime.sendMessage({channel:'harness:local-server/1',operation:'state'})")).state.project?.projectId,{timeout:30000}).toBe(project.projectId);
   await expect.poll(async()=>!!(await send('state')).state.capture,{timeout:15000}).toBe(true);
   const native=(await send('state')).state;assert.equal(native.capture.facts.targetFact.kind,'text');
   // Losing the page selection when typing in the panel must not replace the frozen quote.
   if(process.env.TEXT_EXPECT_BLOCKED!=='1') await page.evaluate(()=>getSelection().removeAllRanges());
   await settleExamplePage(page,project.key);
   await page.evaluate(async () => {
     globalThis.textCaptureChanges=[];
     new MutationObserver(records=>{for(const record of records) if(textCaptureChanges.length<60) textCaptureChanges.push({time:performance.now(),type:record.type,tag:record.target.nodeName,attribute:record.attributeName,outer:record.target instanceof Element?record.target.outerHTML.slice(0,220):record.target.parentElement?.outerHTML.slice(0,220)});}).observe(document.documentElement,{attributes:true,childList:true,characterData:true,subtree:true});
     await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   });
   await panel.clickText('选文批注');await panel.wait('document.querySelector(".feedback [data-body]")&&!document.querySelector(".feedback [data-body]").disabled','editor');
   const body=`U13 ${project.key} 原选文一次保存 ${Date.now()}`;
   await panel.fill('.feedback [data-body]',body);
   if(process.env.TEXT_EXPECT_BLOCKED==='1') {
     await panel.wait('document.querySelector(".feedback [data-diagnostic]").hidden===false','baseline preview refusal');
     assert.equal(await panel.evaluate('document.querySelector(".feedback [data-save]").disabled'),true);
     const state=await send('state');assert.equal(state.state.capture.screenshot.status,'available');assert.equal(state.state.preview,undefined);
     const diagnostic=await panel.text('.feedback [data-error]');assert(diagnostic.includes('400'));
     await shot(project.key+'-baseline-blocked');
     await writeJson(join(fixture.evidence,project.key+'-blocked.json'),{state,diagnostic});
     fixture.report.checks.push({project:project.key,baselineReproduced:true,diagnostic,saveDisabled:true,businessWrites:0});
     continue;
   }
   await panel.wait('!document.querySelector(".feedback [data-save]").disabled','original preview');
   const prepared=(await send('state')).state;
   assert.equal(prepared.capture.facts.captureId,native.capture.facts.captureId);
   assert.equal(prepared.capture.facts.targetFact.kind,'text');
   assert.equal(prepared.capture.facts.evidenceFacts.find(e=>e.evidenceKey==='selected-text').content.text,quote);
   assert.equal(prepared.capture.screenshot.status,process.env.TEXT_INLINE_SOURCE==='1'?'missing':'available',JSON.stringify(prepared.capture.screenshot));
   await shot(project.key+'-ready');
   await panel.click('.feedback [data-save]');await panel.wait('document.querySelector(".feedback [data-status]").textContent.includes("文字评论已保存")','one save');
   const saved=(await send('state')).state.pending.filter(r=>r.intent.request.body.text===body);assert.equal(saved.length,1);assert.equal(saved[0].delivery.status,'committed');
   const original=await cli(project.key+'-public-list',['list','--project',project.projectId,'--source','historical-feedback','--origin',origin,'--format','json']);
   const matches=original.items.filter(item=>item.summary===body);assert.equal(matches.length,1);
   const detail=await cli(project.key+'-public-read',['read',matches[0].reference,'--origin',origin,'--format','json']);assert.equal(detail.summary.content.text,body);
   const image=await send('screenshot',{intentId:saved[0].intent.id});assert.equal(image.screenshot.status,process.env.TEXT_INLINE_SOURCE==='1'?'missing':'available');
   const bytes=Buffer.from(image.screenshot.dataUrl?.split(',')[1]??'','base64');if(bytes.length) await writeFile(join(fixture.evidence,project.key+'-saved.png'),bytes);await shot(project.key+'-saved-panel');
   fixture.report.checks.push({project:project.key,quote,body,captureId:prepared.capture.facts.captureId,documentId:prepared.capture.documentId,sourceId:prepared.session.source.sourceId,intent:saved[0].intent.id,reference:matches[0].reference,pngBytes:bytes.length,pngSha256:hash(bytes),submitCount:1});
   await panel.click('.feedback [data-continue]');await panel.wait('!document.querySelector(".feedback [data-body]").disabled','new comment');
   await panel.fill('.feedback [data-body]','Do not move this draft to the next Document');
   const old=(await send('state')).state;
   await page.reload();await page.getByRole('button',{name:'打开页面工具',exact:true}).waitFor();await settleExamplePage(page,project.key);
   await expect.poll(async()=>!!(await send('state')).state.preview).toBe(false);
   assert.equal(await panel.evaluate('document.querySelector(".feedback [data-body]").value'),'Do not move this draft to the next Document');
   const stale=await send('save',{previewId:old.preview?.id,body:'Never submit to stale Document',acceptGaps:true});assert.equal(stale.ok,false);assert.equal(stale.saveStatus,'not-started');
   fixture.report.checks.push({project:project.key,documentLoss:'preview revoked, body retained, stale save not-started'});
 }
}catch(cause){error=cause;if(currentPage) await writeJson(join(fixture.evidence,"capture-changes.json"),await currentPage.evaluate(()=>globalThis.textCaptureChanges??[]));if(panel) await writeJson(join(fixture.evidence,"failure-feedback.json"),await send("state").catch(e=>({error:String(e)})));}finally{await panel?.close().catch(()=>{});await fixture.finish(error);}
