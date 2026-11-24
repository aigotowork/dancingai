/** Actual UI mutations against the owned files provider, independently read with a fresh public client. */
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chromium} from '@playwright/test';
import {openFeedbackClient} from '@dancingai/api/feedback';
const state=JSON.parse(await readFile(process.env.PREVIEW_STATE??'/tmp/workbench-feedback-real-state.json','utf8'));
const out=resolve('workbench/feedback-preview/evidence/real');await mkdir(out,{recursive:true});
const reader=await openFeedbackClient({endpoint:state.endpoint,serverId:state.serverId}),scope={spaceId:state.spaceId,feedbackId:state.feedbackIds[0]};
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const retained=process.env.RESUME_REAL?JSON.parse(await readFile(out+'/failure.json','utf8')):undefined;
const page=await browser.newPage({viewport:{width:1440,height:1000}}),requests=retained?.requests??[],errors=[],effects=retained?.effects??[];
page.on('pageerror',error=>errors.push(String(error)));
page.on('request',request=>{if(request.method()==='POST'&&request.url().includes('/feedback-service/')){let body;try{body=request.postDataJSON();}catch{body=request.postData();}requests.push({url:request.url(),body});}});
const replyText='Native UI reply '+Date.now(),processingText='Native processing: reviewed the captured DOM and PNG against the original requirement.',reviewText='Independent human decision: read the original requirement, processing statement and material descriptions.';
async function read(){return reader.readFeedback(scope);}
function responses(value){assert(!('error'in value.discussion.responses));return value.discussion.responses.items.flatMap(item=>item.read.state==='valid'?[item.read.record]:[]);}
try{
 await page.goto(state.service);await page.locator('[data-ui-block="feedback-subject"] h2').waitFor();
 if(!retained){
 const before=await read();assert.equal(before.record.state,'valid');assert.equal(before.record.record.metadata.status,'open');
 // Same original draft and actual saved Context travel through the production hash router.
 await page.getByRole('textbox',{name:'回复原意见'}).fill(replyText);
 await page.getByRole('combobox',{name:'原材料内容',exact:true}).selectOption('summary');
 const originalRoute=await page.evaluate(()=>location.hash);
 await page.getByRole('link',{name:'在材料页打开并保留返回'}).click();await page.locator('[data-context-lane="summary"][data-ui-block="context-reading"]').waitFor();
 await page.getByRole('link',{name:'返回原反馈',exact:true}).click();await page.getByRole('textbox',{name:'回复原意见'}).waitFor();assert.equal(await page.getByRole('textbox',{name:'回复原意见'}).inputValue(),replyText);assert.equal(await page.evaluate(()=>location.hash),originalRoute);
 await page.getByRole('button',{name:'保存回复',exact:true}).click();await page.locator('[data-ui-component="feedback-operation-results"]').getByText('回复已保存',{exact:true}).waitFor();
 const replied=await read();assert(responses(replied).some(record=>record.content===replyText));effects.push({operation:'reply',record:replied});
 await page.getByRole('button',{name:'处理与人工核对',exact:true}).click();const d=page.locator('[data-ui-block="feedback-handling-dialog"]');await d.getByRole('button',{name:'读取核对依据',exact:true}).click();await d.getByRole('heading',{name:'原反馈要求',exact:true}).waitFor();await d.getByRole('button',{name:'核对依据变化',exact:true}).click();await d.getByText('比较结果未变化',{exact:true}).waitFor();await d.getByRole('textbox',{name:'处理或核对说明'}).fill(processingText);await d.getByRole('button',{name:'报告已处理',exact:true}).click();await d.getByText('处理记录与状态均已保存',{exact:true}).waitFor();
 const reported=await read();assert.equal(reported.record.record.metadata.status,'addressed');assert(responses(reported).some(record=>record.content===processingText&&record.metadata.handling?.kind==='processing'));effects.push({operation:'reportHandling',record:reported});
 await d.getByRole('button',{name:'开始新的处理操作',exact:true}).click();await d.getByRole('combobox',{name:'处理说明依据',exact:true}).selectOption({index:1});await d.getByRole('button',{name:'读取核对依据',exact:true}).click();await d.getByRole('heading',{name:'所选处理说明',exact:true}).waitFor();await d.getByRole('textbox',{name:'记录人',exact:true}).fill('Independent preview reviewer');await d.getByRole('textbox',{name:'处理或核对说明'}).fill(reviewText);await d.getByRole('checkbox').check();await d.getByRole('button',{name:'确认解决',exact:true}).click();await d.getByText('处理记录与状态均已保存',{exact:true}).waitFor();
 const reviewed=await read();assert.equal(reviewed.record.record.metadata.status,'resolved');assert(responses(reviewed).some(record=>record.content===reviewText&&record.metadata.handling?.choice==='confirm'));effects.push({operation:'decideHandling',record:reviewed});
 await page.keyboard.press('Escape');await page.getByRole('button',{name:'更多操作',exact:true}).click();const more=page.locator('[data-ui-block="feedback-more-dialog"]');await more.getByRole('combobox',{name:'反馈处理状态'}).selectOption('open');await more.getByRole('button',{name:'保存状态',exact:true}).click();await more.getByText('状态已保存',{exact:true}).waitFor();const status=await read();assert.equal(status.record.record.metadata.status,'open');assert.equal(responses(status).length,responses(reviewed).length);effects.push({operation:'setStatus',record:status});await page.keyboard.press('Escape');
 }
 // Actual append and new multi-comment batches use the existing editor and native submit.
 for(const append of [true,false]){
 if(effects.some(effect=>effect.operation===(append?'append two comments':'new two comments')))continue;
 const old=await reader.readConversation({spaceId:state.spaceId,conversationId:state.conversationIds[0]});assert(old.ok);const oldCount=old.value.members.items.length;
 await page.getByRole('button',{name:append?'追加评论':'新建会话',exact:true}).click();const create=page.locator('[data-ui-block="feedback-create-dialog"][open]');const texts=[`Native ${append?'append':'new'} comment one ${Date.now()}`,`Native ${append?'append':'new'} comment two ${Date.now()}`];await create.getByRole('textbox',{name:'评论正文'}).fill(texts[0]);await create.getByRole('button',{name:'添加评论',exact:true}).click();await create.getByRole('textbox',{name:'评论正文'}).fill(texts[1]);await create.getByRole('button',{name:append?'追加全部评论':'提交全部会话',exact:true}).click();await create.getByText('全部保存',{exact:true}).waitFor();const links=await create.locator('.conversation-result-steps a').evaluateAll(nodes=>nodes.map(node=>({text:node.textContent,hash:new URL(node.href).hash})));
 const nativeRecords=[];for(const link of links.filter(item=>item.text.includes('打开独立评论'))){const params=new URLSearchParams(link.hash.split('?')[1]),record=await reader.readFeedback({spaceId:state.spaceId,feedbackId:params.get('feedback')});assert.equal(record.record.state,'valid');nativeRecords.push(record.record.record);}
 assert.deepEqual(nativeRecords.map(record=>record.content).sort(),texts.sort());
 const ownerLink=links.find(item=>item.text.includes('打开会话')),conversationId=ownerLink?new URLSearchParams(ownerLink.hash.split('?')[1]).get('conversation'):state.conversationIds[0];const after=await reader.readConversation({spaceId:state.spaceId,conversationId});assert(after.ok);assert.equal(after.value.members.items.length,append?oldCount+2:2);effects.push({operation:append?'append two comments':'new two comments',conversation:after,annotations:nativeRecords});await page.keyboard.press('Escape');
 }
 await page.screenshot({path:out+'/native-wide.png'});
 await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'证据与材料',exact:true}).click();const evidence=page.getByRole('dialog').filter({visible:true}).last();await evidence.getByRole('button',{name:/附件/}).click();await evidence.getByRole('button',{name:'读取材料',exact:true}).click();await evidence.getByRole('link',{name:'下载原材料',exact:true}).waitFor();await page.screenshot({path:out+'/native-390-evidence.png'});await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'证据与材料');assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 const readonly=await browser.newPage();await readonly.goto(state.readonly);await readonly.getByRole('textbox',{name:'回复原意见'}).waitFor();assert(await readonly.getByRole('textbox',{name:'回复原意见'}).getAttribute('readonly')!==null);assert.equal(await readonly.getByRole('button',{name:'新建会话',exact:true}).count(),0);await readonly.close();
 function requestIds(value){if(!value||typeof value!=='object')return[];return [...(typeof value.requestId==='string'?[value.requestId]:[]),...Object.values(value).flatMap(requestIds)];}
 const ids=[...new Set(requests.flatMap(request=>requestIds(request.body)))],receipts=[];for(const requestId of ids){const receipt=await reader.lookupRequest({spaceId:state.spaceId,requestId});assert.equal(receipt.state,'found');receipts.push({requestId,receipt});}assert(ids.length>=6);
 async function files(directory){const entries=await readdir(directory,{withFileTypes:true});return(await Promise.all(entries.map(entry=>entry.isDirectory()?files(join(directory,entry.name)):[join(directory,entry.name)]))).flat();}
 const storedFiles=await files(state.root);assert(storedFiles.some(path=>path.endsWith('.yaml')));
 assert.equal(errors.length,0);await writeFile(out+'/runtime.json',JSON.stringify({pass:true,provider:'native files provider in newly owned root',state:{...state,seed:undefined,independentReadback:undefined},effects,requests,receipts,storedFiles,pageErrors:errors},null,2));console.log(JSON.stringify({pass:true,effects:effects.map(e=>e.operation),originalRequests:ids,storedFiles:storedFiles.length,root:state.root},null,2));
}catch(error){await page.screenshot({path:out+'/failure.png'}).catch(()=>{});await writeFile(out+'/failure.json',JSON.stringify({error:String(error),stack:error.stack,effects,requests,pageErrors:errors},null,2));throw error;}finally{await browser.close();}
