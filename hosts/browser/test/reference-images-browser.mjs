/** Real clipboard image paste, remove, once-only save, public original bytes and Server restart. */
import assert from 'node:assert/strict';
import {cp,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createExampleFixture,expect,writeJson,hash,pageAction,pageControlState,settleExamplePage} from '../../../examples/harness/test/product-usability-fixture.mjs';
import {runFeedback} from '../../../examples/harness/feedback-reader.mjs';
import {attachTarget} from './cdp-target.mjs';
const fixture=await createExampleFixture('reference-images',{retainRoot:true});
await cp(import.meta.filename,join(fixture.evidence,'driver.mjs'));
const artifact=resolve(process.env.REFERENCE_ARTIFACT);
let error,panel,observer,cdp,chrome,extension,origin,catalogue;
const gatewayFrames=[];
const saved=[];
async function cli(name,args){let stdout='',stderr='';const code=await runFeedback(args,{api:fixture.api,localDirectory:fixture.local,stdout:{write:s=>stdout+=s},stderr:{write:s=>stderr+=s}});assert.equal(code,0,stderr);await writeFile(join(fixture.evidence,name+'.json'),stdout);return JSON.parse(stdout);}
const rootExpression=`(globalThis.exampleClosedRoots??[]).find(r=>r.host.isConnected&&r.querySelector('[data-dai-page-control]'))`;
async function pageText(page,text){await page.evaluate(({expression,text})=>{const input=eval(expression).querySelector('textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,text);input.dispatchEvent(new Event('input',{bubbles:true}));},{expression:rootExpression,text});}
async function clipboard(page,large=false){
 await page.bringToFront();
 await chrome.grantPermissions(['clipboard-read','clipboard-write'],{origin:new URL(page.url()).origin});
 return page.evaluate(async large=>{const c=document.createElement('canvas');c.width=large?720:480;c.height=large?600:240;const x=c.getContext('2d');x.fillStyle='#e2eefb';x.fillRect(0,0,c.width,c.height);if(large){const pixels=x.createImageData(c.width,c.height);let seed=12345;for(let at=0;at<pixels.data.length;at+=4){for(let n=0;n<3;n++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;pixels.data[at+n]=seed>>>24;}pixels.data[at+3]=255;}x.putImageData(pixels,0,0);}x.fillStyle='#174574';x.font='28px sans-serif';x.fillText('User supplied reference',25,70);x.fillStyle='#cf684a';x.fillRect(25,110,120,90);const b=await new Promise(r=>c.toBlob(r,'image/png'));await navigator.clipboard.write([new ClipboardItem({'image/png':b})]);return {bytes:b.size,base64:await new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result.split(',')[1]);f.readAsDataURL(b);})};},large);
}
async function pastePage(page,label){
 const original=await clipboard(page);
 await page.evaluate(expression=>{const input=eval(expression).querySelector('textarea');globalThis.referencePastes=[];input.addEventListener('paste',async e=>{const record={trusted:e.isTrusted,types:[...e.clipboardData.types],files:[...e.clipboardData.files].map(f=>({type:f.type,size:f.size}))};referencePastes.push(record);const bytes=await e.clipboardData.files[0].arrayBuffer();record.sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');});input.focus();},rootExpression);
 await page.keyboard.press('Meta+V');
 await page.waitForFunction(expression=>eval(expression).querySelectorAll('[data-reference-images] img').length===2,rootExpression);
 await page.evaluate(expression=>eval(expression).querySelector('[data-reference-images] summary').click(),rootExpression);
 await fixture.checkpoint(page,label+'-preview');
 await page.evaluate(expression=>[...eval(expression).querySelectorAll('[data-reference-images] button')].find(b=>b.textContent==='删除参考图').click(),rootExpression);
 await page.waitForFunction(expression=>eval(expression).querySelectorAll('[data-reference-images] img').length===0,rootExpression);
 await page.evaluate(expression=>eval(expression).querySelector('textarea').focus(),rootExpression);await page.keyboard.press('Meta+V');
 await page.waitForFunction(expression=>eval(expression).querySelectorAll('[data-reference-images] img').length===2,rootExpression);
 const events=await page.evaluate(()=>referencePastes);assert(events.length===2&&events.every(e=>e.trusted&&e.files[0].type==='image/png'));
 return {original,events,sha256:events.at(-1).sha256};
}
async function openPanel(page,project){
 await page.bringToFront();const tab=(await cdp.send('Target.getTargets',{filter:[{type:'tab',exclude:false},{exclude:true}]})).targetInfos.find(t=>t.url===page.url());
 await cdp.send('Extensions.triggerAction',{id:extension.id,targetId:tab.targetId});let target;
 await expect.poll(async()=>!!(target=(await cdp.send('Target.getTargets')).targetInfos.find(t=>t.url===`chrome-extension://${extension.id}/sidepanel/index.html`))).toBe(true);
 await panel?.close();panel=await attachTarget(cdp,target.targetId);await panel.wait('document.querySelector("[data-server-origin]")','connection');
 const state=await panel.evaluate("chrome.runtime.sendMessage({channel:'harness:local-server/1',operation:'state'})");
 if(state.state?.preferences.origin!==origin){await panel.fill('[data-server-origin]',origin);await panel.evaluate('document.querySelector("[data-server-form]").requestSubmit()');}
 await expect.poll(async()=>(await panel.evaluate("chrome.runtime.sendMessage({channel:'harness:local-server/1',operation:'state'})")).state.project?.projectId,{timeout:30000}).toBe(project.projectId);
 await panel.wait('document.querySelector(".page-comment-button")&&!document.querySelector(".page-comment-button").disabled','page bound');
}
async function pastePanel(page,selector,label){
 const original=await clipboard(page,selector==='.comment-editor textarea');
 await panel.evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});globalThis.referencePastes=[];globalThis.referencePasteTarget?.removeEventListener('paste',globalThis.referencePasteObserver);globalThis.referencePasteTarget=el;globalThis.referencePasteObserver=async e=>{const record={trusted:e.isTrusted,types:[...e.clipboardData.types],files:[...e.clipboardData.files].map(f=>({type:f.type,size:f.size}))};referencePastes.push(record);const bytes=await e.clipboardData.files[0].arrayBuffer();record.sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');};el.addEventListener('paste',globalThis.referencePasteObserver);el.focus();})()`);
 await panel.send('Input.dispatchKeyEvent',{type:'keyDown',key:'v',code:'KeyV',modifiers:4,commands:['paste']});await panel.send('Input.dispatchKeyEvent',{type:'keyUp',key:'v',code:'KeyV',modifiers:4});
 await panel.wait('document.querySelectorAll("[data-reference-images] img").length===2','pasted preview');
 await panel.click('[data-reference-images] summary');await panel.screenshot(join(fixture.evidence,label+'-preview.png'));
 await panel.clickText('删除参考图');await panel.wait('document.querySelectorAll("[data-reference-images] img").length===0','removed image');
 await panel.wait(`!document.querySelector(${JSON.stringify(selector)}).disabled && !document.querySelector('[data-reference-images] input').disabled`,'image input settled');await panel.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);await panel.send('Input.dispatchKeyEvent',{type:'keyDown',key:'v',code:'KeyV',modifiers:4,commands:['paste']});await panel.send('Input.dispatchKeyEvent',{type:'keyUp',key:'v',code:'KeyV',modifiers:4});
 await panel.wait('document.querySelectorAll("[data-reference-images] img").length===2','second paste');
 const events=await panel.evaluate('referencePastes');assert(events.length===2&&events.every(e=>e.trusted&&e.files[0].type==='image/png'));
 return {original,events,sha256:events.at(-1).sha256};
}
async function inspectionRead(project,sessionId,body,paste,label){
 const admitted=await catalogue.get(project.projectId),history=await fixture.api.openPageReviewClient(fixture.api.projectTransport(admitted,origin));
 const list=await history.listRetainedIssues({retainedSessionId:sessionId,limit:20}),matches=list.issues.filter(i=>i.content===body);assert.equal(matches.length,1,'one original comment');
 const record=matches[0],{trace}=await history.readRetainedTrace({retainedSessionId:sessionId,issueId:record.id,expectedRevision:record.revision});
 assert.equal(trace.issue.referenceImages.length,1);assert(!JSON.stringify(trace).includes(paste.original.base64));
 const reference=trace.issue.referenceImages[0],selection={retainedSessionId:sessionId,issueId:record.id,expectedRevision:record.revision,referenceId:reference.id};
 const result=await history.readRetainedReferenceImage(selection);assert.equal(result.status,'found');assert.equal(hash(Buffer.from(result.image.base64,'base64')),paste.sha256);
 const publicList=await cli(label+'-list',['list','--project',project.projectId,'--source','inspection','--session',sessionId,'--origin',origin,'--format','json']);
 const selected=publicList.items.find(i=>i.id===record.id);assert(selected);
 const output=join(fixture.evidence,label+'-original.png');await cli(label+'-bytes',['evidence',selected.reference,'--category','reference-bytes','--evidence',reference.id,'--output',output,'--origin',origin,'--format','json']);
 assert.equal(hash(await readFile(output)),hash(Buffer.from(result.image.base64,'base64')));
 saved.push({projectId:project.projectId,label,selection,sha256:hash(await readFile(output)),reference:selected.reference});
 fixture.report.checks.push({label,body,reference:selected.reference,metadata:reference,sha256:hash(await readFile(output)),paste:paste.events,onceOnly:true});
}
async function humanRead(body,width,label){
 await panel.click('.history-button');
 if(await panel.evaluate("!!document.querySelector('.project-comments .back-button')")) await panel.click('.project-comments .back-button');
 await panel.wait('document.querySelector(".comments-heading button")','project list');
 await panel.click('[aria-label="刷新项目评论"]');
 await panel.wait(`[...document.querySelectorAll('.comments-list button')].some(b=>b.textContent.includes(${JSON.stringify(body)}))`,'project original comment');
 await panel.evaluate(`[...document.querySelectorAll('.comments-list button')].find(b=>b.textContent.includes(${JSON.stringify(body)})).click()`);
 await panel.wait("[...document.querySelectorAll('.project-comments button')].some(b=>b.textContent.startsWith('查看参考图'))",'reference read action');
 await panel.evaluate("[...document.querySelectorAll('.project-comments button')].find(b=>b.textContent.startsWith('查看参考图')).click()");
 await panel.wait(`[...document.querySelectorAll('.project-comments img')].some(i=>i.alt.startsWith('参考图')&&i.naturalWidth===${width})`,'original reference displayed');
 await panel.screenshot(join(fixture.evidence,label+'-original-read.png'));
 await panel.clickText('页面意见');
}
try{
 const started=await fixture.start({extension:true});({chrome,origin,catalogue}=started);cdp=await chrome.browser().newBrowserCDPSession();extension=await cdp.send('Extensions.loadUnpacked',{path:artifact});fixture.report.artifact=artifact;
 let workerTarget;await expect.poll(async()=>!!(workerTarget=(await cdp.send('Target.getTargets')).targetInfos.find(t=>t.type==='service_worker'&&t.url.startsWith(`chrome-extension://${extension.id}/`)))).toBe(true);
 observer=await attachTarget(cdp,workerTarget.targetId);await observer.send('Network.enable');
 for(const direction of ['Sent','Received'])observer.on('Network.webSocketFrame'+direction,event=>{let value;try{value=JSON.parse(event.response.payloadData);}catch{return;}gatewayFrames.push({direction,bytes:Buffer.byteLength(event.response.payloadData),value:JSON.parse(JSON.stringify(value,(key,value)=>key==='base64'&&typeof value==='string'?`[${value.length} encoded characters]`:value))});});
 for(const project of started.deployment.projects){
  if(process.env.REFERENCE_PROJECT&&project.key!==process.env.REFERENCE_PROJECT)continue;
  const page=await chrome.newPage();await page.goto(project.website+(project.key==='admin'?'/orders':''));await page.getByRole('button',{name:'打开页面工具',exact:true}).waitFor();await settleExamplePage(page,project.key);
  const sessionId=(await catalogue.get(project.projectId)).sessions[0].id;
  await page.getByRole('button',{name:'打开页面工具',exact:true}).click();await pageAction(page,'review');
  const business=project.key==='admin'?page.getByRole('button',{name:'ORD-1043',exact:true}):page.locator('.article-reader .read-toggle');await business.click();
  await expect.poll(async()=>(await pageControlState(page)).task).toBe('review-draft');
  const pageBody=`U11 ${project.key} page component reference`;await pageText(page,pageBody);const pasted=await pastePage(page,project.key+'-page');
  await pageAction(page,'submit-review');await expect.poll(async()=>(await pageControlState(page)).task).toBe('submitted');
  await inspectionRead(project,sessionId,pageBody,pasted,project.key+'-page');await fixture.checkpoint(page,project.key+'-page-saved');
  await pageAction(page,'submission-details');
  await page.evaluate(expression=>[...eval(expression).querySelectorAll('button')].find(b=>b.textContent.startsWith('读取用户参考图')).click(),rootExpression);
  await page.waitForFunction(expression=>[...eval(expression).querySelectorAll('img')].some(i=>i.alt.startsWith('用户参考图')&&i.naturalWidth===480),rootExpression);
  await fixture.checkpoint(page,project.key+'-page-original-read');
  await page.keyboard.press('Escape');await pageAction(page,'dismiss-result');
  // Capture an actual selected quote before opening ordinary Feedback in the sidepanel.
  await page.evaluate(()=>{const r=document.createRange();r.selectNodeContents(document.querySelector('h1'));getSelection().removeAllRanges();getSelection().addRange(r);});
  await openPanel(page,project);await panel.clickText('页面意见');
  for(const target of ['page','component']){
  if(target==='page') await panel.click('.page-comment-button');
  else {await panel.click('.pick-button');await panel.wait('document.querySelector(".pick-button span")?.textContent==="取消选择"','component picker');await business.hover();await business.click();await panel.wait('document.querySelector(".object-heading h2")','picked component');await panel.clickText('写评论');}
  await panel.wait('document.querySelector(".comment-editor textarea")','inspection editor');
  const browserBody=`U11 ${project.key} browser ${target} reference`, browserLabel=project.key+'-browser-'+target;
  await panel.evaluate(`(()=>{const el=document.querySelector('.comment-editor textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,${JSON.stringify(browserBody)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  const browserPaste=await pastePanel(page,'.comment-editor textarea',browserLabel);
  if(await panel.evaluate("[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='重新核对'&&!b.disabled)")) await panel.clickText('重新核对');
  await panel.wait("[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='保存评论'&&!b.disabled)",'save allowed');await panel.clickText('保存评论');await panel.wait('document.querySelector(".save-confirmed")','saved');
  await inspectionRead(project,sessionId,browserBody,browserPaste,browserLabel);await panel.screenshot(join(fixture.evidence,browserLabel+'-saved.png'));
  await humanRead(browserBody,720,browserLabel);await panel.clickText('继续评论');
  }
  await panel.clickText('选文批注');await panel.wait('document.querySelector(".feedback [data-body]")&&!document.querySelector(".feedback [data-body]").disabled','ordinary editor');
  const textBody=`U11 ${project.key} ordinary reference`;await panel.fill('.feedback [data-body]',textBody);await panel.wait('!document.querySelector(".feedback [data-save]").disabled','ordinary preview settled');const textPaste=await pastePanel(page,'.feedback [data-body]',project.key+'-ordinary');
  await panel.wait('!document.querySelector(".feedback [data-save]").disabled','ordinary save');await panel.click('.feedback [data-save]');await panel.wait('document.querySelector(".feedback [data-status]").textContent.includes("文字评论已保存")','ordinary saved');
  const list=await cli(project.key+'-text-list',['list','--project',project.projectId,'--source','historical-feedback','--origin',origin,'--format','json']);const matches=list.items.filter(i=>i.summary===textBody);assert.equal(matches.length,1);
  const details=await cli(project.key+'-text-references',['read',matches[0].reference,'--include','reference-images','--origin',origin,'--format','json']);
  const references=await cli(project.key+'-text-manifest',['evidence',matches[0].reference,'--category','reference-images','--origin',origin,'--format','json']);
  assert.equal(references.references.length,1);const image=references.references[0];assert(image.evidenceId);
  const output=join(fixture.evidence,project.key+'-ordinary-original.png');
  await cli(project.key+'-ordinary-bytes',['evidence',matches[0].reference,'--category','bytes','--evidence',image.evidenceId,'--output',output,'--origin',origin,'--format','json']);
  const sha256=hash(await readFile(output));assert.equal(sha256,textPaste.sha256);
  saved.push({projectId:project.projectId,label:project.key+'-ordinary',reference:matches[0].reference,evidenceId:image.evidenceId,sha256});
  fixture.report.checks.push({label:project.key+'-ordinary',reference:matches[0].reference,paste:textPaste.events,sha256,metadata:image,details});
  await panel.screenshot(join(fixture.evidence,project.key+'-ordinary-saved.png'));
  await humanRead(textBody,480,project.key+'-ordinary');
 }
 await writeJson(join(fixture.evidence,'saved-selections.json'),{root:fixture.root,origin,records:saved});
 await fixture.restart();
 for(const entry of saved){if(entry.evidenceId){const output=join(fixture.evidence,entry.label+'-restart.png');await cli(entry.label+'-restart',['evidence',entry.reference,'--category','bytes','--evidence',entry.evidenceId,'--output',output,'--origin',origin,'--format','json']);assert.equal(hash(await readFile(output)),entry.sha256);fixture.report.checks.push({label:entry.label,restartSha256:entry.sha256});continue;}const admitted=await catalogue.get(entry.projectId),history=await fixture.api.openPageReviewClient(fixture.api.projectTransport(admitted,origin));const read=await history.readRetainedReferenceImage(entry.selection);assert.equal(read.status,'found');assert.equal(hash(Buffer.from(read.image.base64,'base64')),entry.sha256);fixture.report.checks.push({label:entry.label,restartSha256:entry.sha256,originalSession:entry.selection.retainedSessionId});}
}catch(cause){error=cause;if(panel){await writeJson(join(fixture.evidence,'failure-paste.json'),await panel.evaluate('({events:globalThis.referencePastes,active:document.activeElement?.tagName,editors:[...document.querySelectorAll("[data-reference-images] input")].map(i=>({disabled:i.disabled}))})').catch(()=>({})));await panel.screenshot(join(fixture.evidence,'failure-panel.png')).catch(()=>{});await writeFile(join(fixture.evidence,'failure-panel.txt'),await panel.evaluate('document.body.textContent').catch(()=>''));}}finally{await writeJson(join(fixture.evidence,'gateway-frames.json'),gatewayFrames);await observer?.close().catch(()=>{});await panel?.close().catch(()=>{});await fixture.finish(error);}
