/** @aiPurpose Consume the published Browser/API candidate in actual examples with task-owned stores/profiles. */
import assert from 'node:assert/strict';
import {cp,readFile,writeFile,readdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {attachTarget} from './cdp-target.mjs';
import {createExampleFixture,expect,repository,writeJson} from '../../../examples/harness/test/product-usability-fixture.mjs';
import {bindCaptureFacts} from '@icomment/sources';

const fixture=await createExampleFixture('project-comments');
await cp(import.meta.filename,join(fixture.evidence,'driver.mjs'));
let error,panel,cdp,extension,project,origin,catalogue,history;
const bodies=['U14 原页面已关闭：第一会话的整页意见','U14 第二会话：跨页面历史仍可阅读'];
const agent={actorId:'u14-public-agent',kind:'agent',displayName:'U14 公共能力 Agent'};
const agentText='U14 Agent：已核对原意见，建议调整页面文案。';
const humanText='U14 人工回复：收到，请按原意见继续处理。';
const referenceName='U14-用户页面参考.png';
const local=operation=>panel.evaluate(`chrome.runtime.sendMessage(${JSON.stringify({channel:'harness:local-server/1',...operation})})`);
const screenshot=async name=>{await panel.screenshot(join(fixture.evidence,name+'.png'));await writeFile(join(fixture.evidence,name+'.txt'),await panel.evaluate('document.body.innerText'));};
async function openPanel(page){
  await page.bringToFront();
  const tab=(await cdp.send('Target.getTargets',{filter:[{type:'tab',exclude:false},{exclude:true}]})).targetInfos.find(value=>value.url===page.url());assert(tab);
  await cdp.send('Extensions.triggerAction',{id:extension.id,targetId:tab.targetId});let target;
  await expect.poll(async()=>!!(target=(await cdp.send('Target.getTargets')).targetInfos.find(value=>value.url===`chrome-extension://${extension.id}/sidepanel/index.html`))).toBe(true);
  await panel?.close();panel=await attachTarget(cdp,target.targetId);
  await panel.wait('document.querySelector("[data-server-origin]")','local connection form');
  if((await local({operation:'state'})).state.preferences.origin!==origin){await panel.fill('[data-server-origin]',origin);await panel.evaluate('document.querySelector("[data-server-form]").requestSubmit()');}
  await expect.poll(async()=>(await local({operation:'state'})).state.page?.binding.projectId,{timeout:30000}).toBe(project.projectId);
  await panel.wait('document.querySelector(".page-comment-button")&&!document.querySelector(".page-comment-button").disabled','native page ready');
}
async function fillReact(selector,text){await panel.evaluate(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,${JSON.stringify(text)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`);}
async function savePageComment(text){
  await panel.click('.page-comment-button');await panel.wait('document.querySelector(".comment-editor textarea")','page draft');await fillReact('.comment-editor textarea',text);
  const ready=`[...document.querySelectorAll('button')].some(value=>value.textContent.trim()==='保存评论'&&!value.disabled)`;
  try{await panel.wait(ready,'page save ready');}catch(error){
    // Preparation is a read: explicitly recover a busy initial target once, before any create.
    if(!(await panel.evaluate('document.body.innerText')).includes('target-busy'))throw error;
    fixture.report.preparationRecovery=(fixture.report.preparationRecovery??0)+1;
    await panel.clickText('重新核对');await panel.wait(ready,'page plan rechecked');
  }
  await panel.clickText('保存评论');await panel.wait('document.querySelector(".save-confirmed")','original page comment committed');
  const state=(await local({operation:'state'})).state;
  const list=await history.listRetainedIssues({retainedSessionId:state.page.binding.runtimeSessionId,limit:20});const row=list.issues.find(value=>value.content===text);assert(row);
  const trace=await history.readRetainedTrace({retainedSessionId:list.sessionId,issueId:row.id,expectedRevision:row.revision});assert.equal(trace.trace.issue.component,undefined);
  await panel.clickText('继续评论');return trace;
}
async function openComment(body,location=''){const matches=`x.innerText.includes(${JSON.stringify(body)})&&x.innerText.includes(${JSON.stringify(location)})`;await panel.wait(`Array.from(document.querySelectorAll('.comments-list button')).some(x=>${matches})`,'saved comment row');await panel.evaluate(`[...document.querySelectorAll('.comments-list button')].find(x=>${matches}).click()`);await panel.wait('document.querySelector(".comments-body")','original body');}
async function publicRuntime(work){const selected=await fixture.api.readProjectDescriptor(project.descriptorPath);const opened=await fixture.api.openFeedbackRuntime(selected.application.storage);assert(opened.ok);try{return await work(opened.value,selected.application.workbench.scope);}finally{assert((await opened.value.close()).ok);}}
async function seedPages(deployment){
  const original=deployment.projects[0],selected=await fixture.api.readProjectDescriptor(original.descriptorPath),opened=await fixture.api.openFeedbackRuntime(selected.application.storage);assert(opened.ok);
  try{
    const client=opened.value.project(selected.application.workbench.scope),source=(await client.getSource(selected.application.browser.sourceId)).value;
    for(let index=0;index<21;index++){
      const capturedAt=new Date().toISOString(),captureId=randomUUID();
      const facts={captureId,capturedAt,source:{sourceType:'browser',sourceVersion:'0.0.0',capabilities:['text']},resourceHint:{kind:'web-page',label:'U14 公开能力分页输入',addresses:[{kind:'url',value:original.website+'/orders',redactions:[]}]},revisionFacts:[{revisionKey:'page',capturedAt,identity:{kind:'web',url:original.website+'/orders',loadedAt:capturedAt},availability:'available',gaps:[]}],targetFact:{revisionKey:'page',kind:'text',selectors:[{type:'text-quote',exact:'U14 bounded public fixture',prefix:'',suffix:''}],capturedLabel:'U14 分页原页面',sourceCapabilities:['text']},evidenceFacts:[{evidenceKey:'text',revisionKey:'page',state:'inline',role:'primary',mediaType:'text/plain',content:{kind:'inline-text',text:'U14 bounded public fixture'},completeness:'bounded',redactions:[],capturedAt}],gaps:[],attachments:[]};
      const graph=bindCaptureFacts(facts,{sourceId:source.sourceId});assert(graph.ok);const preview=await client.previewCapture(graph.value);assert(preview.ok);
      const result=await client.submitCapture({clientMutationId:captureId,graph:graph.value,body:{text:`U14 分页评论 ${String(index+1).padStart(2,'0')}`},resourceChoice:{kind:'create-new'},acceptedGaps:preview.value.gaps,acceptedMissingEvidenceKeys:[],stages:[]});assert.equal(result.status,'committed',JSON.stringify(result));
    }
  }finally{assert((await opened.value.close()).ok);}
}
try{
  const started=await fixture.start({extension:true,beforeStart:seedPages});({origin,catalogue}=started);project=started.deployment.projects[0];
  cdp=await started.chrome.browser().newBrowserCDPSession();
  const candidate=resolve(process.env.COMMENTS_BROWSER_CANDIDATE??join(repository,'examples/extensions/browser/dist'));
  extension=await cdp.send('Extensions.loadUnpacked',{path:candidate});fixture.report.extension={...extension,path:candidate};
  fixture.report.extensionHashes={};
  async function captureHashes(directory,prefix=''){for(const entry of await readdir(directory,{withFileTypes:true})){const path=join(directory,entry.name),key=prefix+entry.name;if(entry.isDirectory())await captureHashes(path,key+'/');else fixture.report.extensionHashes[key]=createHash('sha256').update(await readFile(path)).digest('hex');}}
  await captureHashes(candidate);
  const traces=[];
  for(let index=0;index<2;index++){
    const page=await started.chrome.newPage();await page.goto(project.website+(index?'/users':'/orders'));
    await expect(page.getByRole('button',{name:'打开页面工具',exact:true})).toBeEnabled({timeout:30000});
    history=await fixture.api.openPageReviewClient(fixture.api.projectTransport(await catalogue.get(project.projectId),origin));
    await openPanel(page);traces.push(await savePageComment(bodies[index]));
    if(index===1){
      await panel.clickText('选文批注');await panel.wait('document.querySelector(".feedback [data-body]")&&!document.querySelector(".feedback [data-body]").disabled','ordinary feedback draft');
      const referencePath=join(fixture.evidence,referenceName);await page.screenshot({path:referencePath,clip:{x:0,y:0,width:320,height:200}});
      const {root}=await panel.send('DOM.getDocument');const {nodeId}=await panel.send('DOM.querySelector',{nodeId:root.nodeId,selector:'.feedback input[type=file]'});assert(nodeId);
      await panel.send('DOM.setFileInputFiles',{nodeId,files:[referencePath]});await panel.wait(`document.querySelector('.feedback [data-reference-editor]').innerText.includes(${JSON.stringify(referenceName)})`,'ordinary reference selected');
      await panel.fill('.feedback [data-body]','U14 普通网页文字意见');await panel.wait('!document.querySelector(".feedback [data-save]").disabled','ordinary save');await panel.click('.feedback [data-save]');await panel.wait('document.querySelector(".feedback [data-status]").textContent.includes("文字评论已保存")','ordinary feedback committed');
    }
    await page.close();
  }
  assert.notEqual(traces[0].sessionId,traces[1].sessionId);await expect.poll(async()=>(await catalogue.get(project.projectId)).sessions.length).toBe(0);
  await expect.poll(async()=>(await local({operation:'state'})).state.pageStatus).toBe('none');
  assert.equal((await local({operation:'state'})).state.project.projectId,project.projectId);
  fixture.report.originalTraces=traces;
  // Keep a neutral tab so the native sidepanel remains visible after original pages close.
  const neutral=await started.chrome.newPage();await neutral.goto(origin);
  await panel.click('[aria-label="项目评论"]');await panel.wait('document.querySelectorAll(".comments-list li").length===20','unified first page');
  const first=await panel.evaluate(`[...document.querySelectorAll('.comments-list li')].map(value=>value.innerText)`);await screenshot('01-unified-history-offline');
  assert(first.some(value=>value.includes(bodies[0])));assert(first.some(value=>value.includes(bodies[1])));assert(first.every(value=>!value.includes('session_')));
  await panel.clickText('下一页');await panel.wait('document.querySelectorAll(".comments-list li").length===4','continuation keeps exact overflow');
  const second=await panel.evaluate(`[...document.querySelectorAll('.comments-list li')].map(value=>value.innerText)`);assert.equal(new Set([...first,...second]).size,24);fixture.report.pagination={first,second,unique:24};await screenshot('02-next-page');
  await openComment('U14 普通网页文字意见');await panel.wait(`document.querySelector('[aria-label="保存的图片"]').innerText.includes(${JSON.stringify('参考图：'+referenceName)})`,'exact Feedback reference manifest');
  await panel.clickText('查看参考图：'+referenceName);await panel.wait(`Array.from(document.querySelectorAll('.comments-detail img')).some(image=>image.alt===${JSON.stringify('参考图：'+referenceName)}&&image.complete&&image.naturalWidth===320)`,'original user reference bytes');await screenshot('03a-ordinary-reference');
  await panel.clickText('返回项目评论');await panel.clickText('上一页');await openComment(bodies[0]);await screenshot('03-original-no-locator');
  await panel.clickText('查看原现场截图');await panel.wait(`Array.from(document.querySelectorAll('.comments-detail img')).some(image=>image.alt==='原现场截图'&&image.complete&&image.naturalWidth>0)`,'original retained screenshot bytes');await screenshot('03b-original-screenshot');
  await panel.clickText('开始讨论');await panel.wait(`[...document.querySelectorAll('button')].some(value=>value.textContent.trim()==='建立讨论')`,'explicit continuation confirmation');
  const consent=await panel.evaluate(`!!document.querySelector('.comments-detail input[type=checkbox]')`);if(consent)await panel.click('.comments-detail input[type=checkbox]');
  await panel.clickText('建立讨论');await panel.wait('document.querySelector(".comments-detail textarea")&&!document.querySelector(".comments-detail textarea").disabled','canonical discussion linked');
  const association=await history.lookupObservation({retainedSessionId:traces[0].sessionId,issueId:traces[0].issueId,expectedRevision:traces[0].revision});assert.equal(association.status,'found');fixture.report.association=association;
  const agentReply=await publicRuntime(async(runtime,scope)=>{const client=runtime.project({...scope,actor:agent}),annotation=await client.getAnnotation({annotationId:association.basis.annotationId});assert(annotation.ok);const thread=await client.getThread(annotation.value.threadId);assert(thread.ok);return client.appendMessage({clientMutationId:randomUUID(),threadId:thread.value.threadId,expectedVersion:thread.value.version,kind:'comment',text:agentText});});
  assert.equal(agentReply.status,'committed',JSON.stringify(agentReply));assert.deepEqual(agentReply.receipt.value.messages.at(-1).author,agent);fixture.report.agentReply=agentReply;
  await panel.clickText('刷新讨论与状态');await panel.wait(`document.querySelector('.comments-detail').innerText.includes(${JSON.stringify(agentText)})`,'real Agent reply');await screenshot('04-agent-reply');
  await fillReact('.comments-detail textarea',humanText);await panel.wait(`[...document.querySelectorAll('button')].some(value=>value.textContent.trim()==='发送回复'&&!value.disabled)`,'human reply');await panel.clickText('发送回复');await panel.wait(`document.querySelector('.discussion-message:last-of-type')?.innerText.includes(${JSON.stringify(humanText)})`,'human reply committed');
  await panel.clickText('提交处理');await panel.wait(`document.querySelector('.comments-detail').innerText.includes('讨论状态：待处理')`,'valid status saved');await screenshot('05-human-reply-state');
  const original=await history.readRetainedTrace({retainedSessionId:traces[0].sessionId,issueId:traces[0].issueId,expectedRevision:traces[0].revision});assert.equal(original.trace.issue.resolution.status,'open');
  await fixture.restart();await local({operation:'refresh'});
  await expect.poll(async()=>(await local({operation:'state'})).state.status,{timeout:30000}).toBe('ready');
  await panel.click('[aria-label="项目评论"]');await panel.wait('document.querySelectorAll(".comments-list li").length>0','restart project history');
  // The explicit continuation now adds a separately identified discussion row; select the original page-comment by its older URL.
  await openComment(bodies[0],traces[0].trace.issue.scope.url);await panel.wait(`document.querySelector('.comments-detail').innerText.includes(${JSON.stringify(humanText)})`,'persisted original thread after Server restart');await screenshot('06-restart-original-thread');
  fixture.report.persisted=await publicRuntime(async(runtime,scope)=>{const client=runtime.project(scope),annotation=(await client.getAnnotation({annotationId:association.basis.annotationId})).value;return {annotation,thread:(await client.getThread(annotation.threadId)).value};});
  assert.equal(fixture.report.persisted.annotation.workflow,'submitted');assert(fixture.report.persisted.thread.messages.some(value=>value.text===agentText&&value.author.kind==='agent'));assert(fixture.report.persisted.thread.messages.some(value=>value.text===humanText&&value.author.kind==='user'));
  const other=started.deployment.projects[1];await local({operation:'project',projectId:other.projectId});await panel.wait('document.querySelector(".project-comments")&&!document.querySelector(".comments-list li")','project isolation');assert(!(await panel.evaluate('document.querySelector(".project-comments").innerText')).includes(bodies[0]));await screenshot('07-other-project-empty');
  await local({operation:'disconnect'});await panel.wait(`document.querySelector('.project-comments').innerText.includes('连接并选择项目后')`,'project admission revoked');assert.equal((await local({operation:'state'})).state.project,null);await screenshot('08-disconnected');
  fixture.report.checks.push('actual published MV3 and actual Admin routes/two runtime sessions; no-locator page comments survive close','20+4 bounded unified pages preserve all 24 inputs','exact original continuation and real public Agent author; human reply and legal status persisted after supervisor Server restart','other project excludes original comments; task-owned resources only');
}catch(failure){error=failure;}
finally{await panel?.close().catch(()=>{});await fixture.finish(error);}
