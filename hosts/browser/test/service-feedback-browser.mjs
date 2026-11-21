/** Native connection form, dual inspection, neutral submission and independent persisted reads. */
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {chromium,expect} from '@playwright/test';
import {startExperience} from '../../../.tools/inspection-development/examples/self-feedback/host.mjs';
import {attachTarget} from './cdp-target.mjs';
const apiManifest=JSON.parse(await readFile(new URL('../../api/package.json',import.meta.url),'utf8'));
const apiEntry=apiManifest.exports['./feedback'];
const {openFeedbackClient}=await import(new URL('../../api/'+(typeof apiEntry==='string'?apiEntry:apiEntry.import),import.meta.url));
const feedbackManifest=JSON.parse(await readFile(new URL('../../../capabilities/feedback/application/package.json',import.meta.url),'utf8'));
const feedbackEntry=feedbackManifest.exports['./node'];
const {createFeedback}=await import(new URL('../../../capabilities/feedback/application/'+(typeof feedbackEntry==='string'?feedbackEntry:feedbackEntry.import),import.meta.url));
const visualFixture=process.env.BROWSER_SERVICE_VISUAL_FIXTURE;
const credentialFile=process.env.BROWSER_CONTEXT_CREDENTIAL_FILE;
const credential=credentialFile ? JSON.parse(await readFile(credentialFile,'utf8')).clientCredential : undefined;
const subjectSelector=process.env.BROWSER_CONTEXT_SUBJECT_SELECTOR ?? '#sample button';
const componentName=process.env.BROWSER_CONTEXT_COMPONENT_NAME ?? 'ExampleOrder';
const spaceLabel=process.env.BROWSER_CONTEXT_SPACE_LABEL ?? 'Inspection 体验 / Inspection 反馈';
const storage=process.env.BROWSER_FEEDBACK_STORAGE ?? 'files';
const candidate=resolve(process.env.BROWSER_CONTEXT_ARTIFACT ?? '../../examples/extensions/browser/dist'), evidence=resolve(process.env.BROWSER_CONTEXT_EVIDENCE ?? '.artifacts/service-'+storage+'-'+Date.now()), temporary=await mkdtemp(join(tmpdir(),'browser-interaction-'));
await mkdir(evidence,{recursive:true});
let context,host,page,settings; const checks=[];
try {
 context=await chromium.launchPersistentContext(join(temporary,'profile'),{executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:false,viewport:{width:1440,height:900},args:['--enable-unsafe-extension-debugging'],ignoreDefaultArgs:['--disable-extensions']});
 const cdp=await context.browser().newBrowserCDPSession(),extension=await cdp.send('Extensions.loadUnpacked',{path:candidate});
 const extensionOrigin=`chrome-extension://${extension.id}`;
 if(!process.env.BROWSER_CONTEXT_URL){
   const workspace=join(temporary,'workspace');await mkdir(workspace,{recursive:true});
   const owner=await createFeedback({cwd:workspace,workspaceRoot:workspace,configFile:false,storage:storage==='files'?{kind:'files'}:{kind:'sqlite',database:join(workspace,'feedback.sqlite')}});
   try{const old=await owner.createAnnotation({directory:'.',draft:{metadata:{schema:'feedback-annotation',status:'open',target:{kind:'directory',ref:'.'}},content:'此前保存的反馈'}});assert(old.ok);const reply=await owner.createReply({to:old.value.address,content:'此前保存的讨论'});assert(reply.ok);
     if(visualFixture){
       const contextManifest=JSON.parse(await readFile(new URL('../../../capabilities/inspection/context/package.json',import.meta.url),'utf8'));
       const contextEntry=contextManifest.exports['.'];
       const {createContextService}=await import(new URL('../../../capabilities/inspection/context/'+(typeof contextEntry==='string'?contextEntry:contextEntry.import),import.meta.url));
       const contexts=createContextService({resources:owner,directory:'contexts'});
       const fixture=JSON.parse(await readFile(visualFixture,'utf8'));
       for(const item of fixture.attempt.content.references)assert.equal((await contexts.importCapture({capture:{snapshot:item.context,...(item.structure?{structure:item.structure}:{})}})).state,'saved');
       contexts.stopAdmission();await contexts.whenDrained();
     }}finally{await owner.close();}
 }

 host=process.env.BROWSER_CONTEXT_URL ? {url:process.env.BROWSER_CONTEXT_URL,apiOrigin:process.env.BROWSER_CONTEXT_API_ORIGIN,close:async()=>{}} : await startExperience({port:0,live:false,workspace:join(temporary,'workspace'),feedbackStorage:storage,extensionOrigins:[extensionOrigin]});
 assert(host.apiOrigin,'Provide BROWSER_CONTEXT_API_ORIGIN with an existing host URL');
 page=await context.newPage(); await page.goto(process.env.BROWSER_CONTEXT_URL ? host.url : `${host.url}&surface=sidebar`); await expect(page.locator(subjectSelector)).toBeVisible({timeout:60000});
 await page.bringToFront(); const targets=await cdp.send('Target.getTargets',{filter:[{type:'tab',exclude:false},{exclude:true}]});
 await cdp.send('Extensions.triggerAction',{id:extension.id,targetId:targets.targetInfos.find(t=>t.url===page.url()).targetId});
 const launcher=page.locator('[data-harness-tool-launcher]');

 await launcher.getByRole('button',{name:'Feedback',exact:true}).click();
 const composer=page.locator('html > [data-harness-page-context]');
 await composer.locator('summary').filter({hasText:'反馈空间与恢复'}).click();
 await composer.getByRole('button',{name:'连接与提交设置',exact:true}).click();
 let target; await expect.poll(async()=>!!(target=(await cdp.send('Target.getTargets')).targetInfos.find(t=>t.url===extensionOrigin+'/sidepanel/index.html'))).toBe(true);
 settings=await attachTarget(cdp,target.targetId);
 await settings.wait(`document.querySelector('[aria-label="设置"]')`, 'settings entry');
 await settings.click('[aria-label="设置"]');
 await settings.wait(`document.querySelector('[aria-label="服务地址"]')`, 'connection form');
 await settings.evaluate(`document.querySelector('[aria-label="服务地址"]').select()`);
 await settings.send('Input.insertText',{text:host.apiOrigin});
 if(credential){
   await settings.evaluate(`document.querySelector('[aria-label="访问凭据"]').focus()`);
   await settings.send('Input.insertText',{text:credential});
 }
 await settings.wait(`[...document.querySelectorAll('button')].some(el=>el.textContent.trim()==='连接服务'&&!el.disabled)`, 'connect action ready');
 await settings.clickText('连接服务');
 await expect.poll(async () => {const value=(await settings.evaluate(`chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})`)).state;return value.connected&&value.origin===host.apiOrigin;}).toBe(true);
 const state=await settings.evaluate(`chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})`);
 assert(state.state.connected, JSON.stringify(state));
 if(credential){
   assert.equal(await settings.evaluate(`document.querySelector('[aria-label="访问凭据"]').value`),'');
   const exposed=await settings.evaluate(`Promise.all([chrome.storage.local.get(null),chrome.storage.session.get(null),chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})])`);
   assert(!JSON.stringify(exposed).includes(credential),'service credential is absent from extension preferences, session storage and projected state');
   checks.push('authenticated native Settings connects and clears credential; no credential in preferences, session storage or projected state');
 }
 await settings.screenshot(join(evidence,'connected-sidebar.png'));
 await settings.click('[aria-label="返回内容"]');
 if(!process.env.BROWSER_CONTEXT_URL){
   await settings.wait(`document.querySelector('[aria-label="反馈列表"]')?.textContent.includes('此前保存的反馈')`, 'existing feedback in ordinary history');
   await settings.click('[aria-label="反馈列表"] .service-row');
   await settings.wait(`document.querySelector('[aria-label="讨论"]')?.textContent.includes('此前保存的讨论')`, 'existing native discussion');
   await settings.screenshot(join(evidence,'existing-discussion.png'));
   await settings.clickText('返回反馈列表');
   checks.push('existing canonical feedback and its prior discussion visible in ordinary content UI without migration or compatibility mode');
 }
 if(visualFixture){
   for(const width of [320,384]){
     await settings.send('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:false});
     await settings.screenshot(join(evidence,`feedback-list-${width}.png`));
     await settings.clickText('上下文');
     await settings.wait(`document.querySelectorAll('[aria-label="已保存上下文"] .service-row').length===2`, 'seeded retained visual fixture');
     const geometry=await settings.evaluate(`(()=>{const row=document.querySelector('[aria-label="已保存上下文"] .service-row');const style=getComputedStyle(row);return {align:style.alignItems,text:style.textAlign,overflow:document.documentElement.scrollWidth>innerWidth};})()`);
     assert.equal(geometry.align,'flex-start');assert.equal(geometry.text,'left');assert.equal(geometry.overflow,false);
     await settings.screenshot(join(evidence,`context-list-${width}.png`));
     await settings.clickText('反馈');
   }
   checks.push('actual native Sidebar320/384 renderer widths: readable seeded content rows aligned left, no horizontal overflow, no business mutation');
 }else{
 await settings.clickText('新反馈');
 await page.bringToFront();
 await expect(composer.locator('[aria-label="附件与提交恢复"]')).toContainText('提交到 '+spaceLabel);
 await composer.getByRole('textbox',{name:'反馈正文',exact:true}).fill('服务存储无关反馈：两个上下文与附件。');
 await composer.getByRole('button',{name:'添加上下文',exact:true}).click();
 const html=page.locator('[data-harness-inspection-panel="html"]');
 await expect(html).toBeVisible();
 await composer.getByRole('button',{name:'关闭',exact:true}).click();
 await html.getByRole('button',{name:'选择元素',exact:true}).click();
 const subject=page.locator(subjectSelector); await subject.scrollIntoViewIfNeeded(); const rect=await subject.boundingBox(); assert(rect);
 await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);
 await expect(html.locator('[aria-label="节点详情"]')).toContainText('<button>');
 await html.getByRole('button',{name:'保存上下文',exact:true}).click();
 await expect(html.getByRole('button',{name:'复制引用',exact:true})).toBeEnabled();
 await html.locator('summary').filter({hasText:'保存详情'}).click();
 const receipt=JSON.parse(await html.locator('[aria-label="上下文留存"] pre').innerText());
 const response=await fetch(receipt.reference.readUrl,{headers:credential?{authorization:'Bearer '+credential,Origin:extensionOrigin}:{}}); assert.equal(response.status,200);
 const persisted=await response.json(); await writeFile(join(evidence,'retained-context.json'),JSON.stringify({receipt,persisted},null,2));
 await html.getByRole('button',{name:'添加到反馈',exact:true}).click();
 await expect(composer.getByRole('textbox',{name:'反馈正文',exact:true})).toHaveValue(/服务存储无关反馈.*\[#1\]/);
 assert.equal(await composer.evaluate(el=>el.style.zIndex),'2147483647');
 await page.screenshot({path:join(evidence,'saved-and-added.png')});
 checks.push('actual connection form -> explicit save -> independent readUrl read -> add original reference preserving prose');
 {
   await page.setViewportSize({width:1440,height:900});
   await composer.getByRole('button',{name:'关闭',exact:true}).click();
   await html.getByRole('button',{name:'关闭 Inspection',exact:true}).click();
   await launcher.getByRole('button',{name:'Runtime Inspection',exact:true}).click();
   const runtime=page.locator('[data-harness-inspection-panel="runtime"]');
   await expect(runtime.getByRole('button',{name:'选择组件',exact:true})).toBeEnabled({timeout:20000});
   await subject.scrollIntoViewIfNeeded();
   await runtime.getByRole('button',{name:'选择组件',exact:true}).click();
   await expect(runtime.getByRole('button',{name:'取消选择',exact:true})).toBeVisible({timeout:15000});
   const target=await subject.boundingBox(); assert(target);
   await page.mouse.click(target.x+target.width/2,target.y+target.height/2);
   await expect(runtime.locator('[aria-label="节点详情"]')).toContainText(componentName);
   await runtime.getByRole('button',{name:'保存上下文',exact:true}).click();
   await expect(runtime.getByRole('button',{name:'复制引用',exact:true})).toBeEnabled();
   await runtime.locator('summary').filter({hasText:'保存详情'}).click();
   const receipt=JSON.parse(await runtime.locator('[aria-label="上下文留存"] pre').innerText());
   const response=await fetch(receipt.reference.readUrl,{headers:credential?{authorization:'Bearer '+credential,Origin:extensionOrigin}:{}}); assert.equal(response.status,200);
   await writeFile(join(evidence,'runtime-context.json'),JSON.stringify({receipt,persisted:await response.json()},null,2));
   await runtime.getByRole('button',{name:'添加到反馈',exact:true}).click();
   await expect(composer.getByRole('textbox',{name:'反馈正文',exact:true})).toHaveValue(/\[#2\]/);
   await page.screenshot({path:join(evidence,'runtime-added.png')});
   checks.push('Runtime launcher fresh proof without injected inspect command -> actual pointer selection -> save/read -> second shared reference');
 }
 const attachment=Buffer.from('neutral feedback attachment bytes\n');
 await composer.locator('input[type="file"]').setInputFiles({name:'note.txt',mimeType:'text/plain',buffer:attachment});
 await composer.getByRole('button',{name:'提交反馈',exact:true}).click();
 const getState=async()=> (await settings.evaluate(`chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})`)).state;
 await expect.poll(async()=>(await getState()).attempt?.result.state,{timeout:20000}).toBe('saved');
 const completed=await getState(), attempt=completed.attempt;
 const client=await openFeedbackClient({origin:host.apiOrigin,serverId:completed.discovery.server.id,headers:{Origin:extensionOrigin,...(credential?{authorization:'Bearer '+credential}:{})}});
 const saved=await client.readFeedback({spaceId:attempt.result.spaceId,feedbackId:attempt.result.feedbackId});
 assert.equal(saved.record.state,'valid');
 assert.equal((await client.listFeedback({spaceId:attempt.result.spaceId})).items.filter(item=>item.preview?.text?.includes('服务存储无关反馈')).length,1,'one new root feedback after one submit');
 assert.match(saved.record.record.content,/服务存储无关反馈/);
 assert.deepEqual(attempt.input.contextRefs.map(link=>link.markerId),[1,2]);
 const resources=saved.attachments.items.filter(item=>item.resourceId).map(item=>item.resourceId);
 assert(resources?.length);
 let found=false;
 for(const resourceId of resources){const file=await client.readAttachment({spaceId:attempt.result.spaceId,feedbackId:attempt.result.feedbackId,resourceId});if(file.name==='note.txt'){assert.deepEqual(Buffer.from(file.bytesBase64,'base64'),attachment);found=true;}}
 assert(found,'original attachment is readable through public API');
 await writeFile(join(evidence,'saved-feedback.json'),JSON.stringify({attempt,saved},null,2));
 await settings.click('[aria-label="刷新反馈"]');
 await settings.wait(`document.querySelector('[aria-label="反馈列表"] .service-row')`, 'persisted feedback list');
 assert.equal(await settings.evaluate(`!!document.querySelector('[aria-label="服务地址"]')`),false,'healthy content screen hides setup');
 await settings.screenshot(join(evidence,'feedback-list.png'));
 await settings.evaluate(`[...document.querySelectorAll('[aria-label="反馈列表"] .service-row')].find(el=>el.textContent.includes('服务存储无关反馈')).click()`);
 await settings.wait(`document.querySelector('[aria-label="反馈详情"]')?.textContent.includes('服务存储无关反馈')`, 'feedback detail');
 await settings.evaluate(`document.querySelector('[aria-label="回复"]').focus()`);
 await settings.send('Input.insertText',{text:'从侧栏继续讨论。'});
 await settings.clickText('发送回复');
 await settings.wait(`document.querySelector('[aria-label="讨论"]')?.textContent.includes('从侧栏继续讨论。')`, 'persisted discussion reply');
 await settings.evaluate(`document.querySelector('[aria-label="反馈状态"]').focus()`);
 await settings.send('Input.insertText',{text:'resolved'});
 await settings.clickText('更新状态');
 await settings.wait(`document.querySelector('[aria-label="反馈详情"] .service-meta')?.textContent.includes('resolved')`, 'updated status');
 await settings.screenshot(join(evidence,'feedback-discussion.png'));
 const revised=await client.readFeedback({spaceId:attempt.result.spaceId,feedbackId:attempt.result.feedbackId});
 assert.equal(revised.record.record.metadata.status,'resolved');
 assert(revised.discussion.responses.items.some(item=>item.read.state==='valid'&&item.read.record.content.includes('从侧栏继续讨论。')));
 await settings.clickText('上下文');
 await settings.wait(`document.querySelectorAll('[aria-label="已保存上下文"] .service-row').length>=2`, 'retained HTML and Runtime collection');
 await settings.screenshot(join(evidence,'context-list.png'));
 await settings.click('[aria-label="已保存上下文"] .service-row');
 await settings.wait(`document.querySelector('[aria-label="上下文详情"]')`, 'saved context detail');
 await settings.screenshot(join(evidence,'context-detail.png'));
 const contextsBefore=await client.listContexts({spaceId:attempt.result.spaceId});
 assert.equal(contextsBefore.items.length,2,'exactly two retained source contexts');
 await page.bringToFront();
 await composer.locator('summary').filter({hasText:/^更多$/}).click();
 await composer.getByRole('button',{name:'新建草稿',exact:true}).click();
 await expect(composer.getByRole('textbox',{name:'反馈正文',exact:true})).toHaveValue('');
 await settings.clickText('添加到反馈');
 await expect(composer.getByRole('textbox',{name:'反馈正文',exact:true})).toHaveValue(/\[#1\]/);
 const contextsAfter=await client.listContexts({spaceId:attempt.result.spaceId});
 assert.deepEqual(contextsAfter.items.map(x=>x.resourceAddress),contextsBefore.items.map(x=>x.resourceAddress),'adding saved context performs no recapture/import');
 await page.screenshot({path:join(evidence,'reused-saved-context.png')});
 checks.push('saved context added to new shared draft with original service locator, without new capture/import');
 checks.push('content-first sidebar real feedback list/detail/reply/status plus retained context collection/detail, no setup on healthy main screen');
 await page.screenshot({path:join(evidence,'submitted.png')});
 checks.push('native neutral connection, space draft, one create with two stable markers, independent API record and original attachment-byte read');
 if(credential){
   await composer.getByRole('button',{name:'关闭',exact:true}).click();
   const runtime=page.locator('[data-harness-inspection-panel="runtime"]');
   if(await runtime.getByRole('button',{name:'关闭 Inspection',exact:true}).isVisible())await runtime.getByRole('button',{name:'关闭 Inspection',exact:true}).click();
   const before=(await settings.evaluate(`chrome.runtime.sendMessage({type:'dancingai.sidepanel.targets.request',requestId:crypto.randomUUID(),action:'snapshot'})`)).state.registry.workerInstanceId;
   const worker=(await cdp.send('Target.getTargets')).targetInfos.find(t=>t.type==='service_worker'&&t.url.startsWith(extensionOrigin+'/'));
   await settings.send('ServiceWorker.enable'); await settings.send('ServiceWorker.stopAllWorkers');
   if(worker)await expect.poll(async()=>(await cdp.send('Target.getTargets')).targetInfos.some(t=>t.targetId===worker.targetId)).toBe(false);
   await page.bringToFront();
   await launcher.getByRole('button',{name:'Runtime Inspection',exact:true}).click();
   await expect(launcher).toContainText('提供此服务的访问凭据');
   await settings.click('[aria-label="设置"]');
   await settings.wait(`document.querySelector('[aria-label="访问凭据"]')`, 'credential setup after Worker restart');
   await settings.evaluate(`document.querySelector('[aria-label="访问凭据"]').focus()`);
   await settings.send('Input.insertText',{text:credential});
   await settings.wait(`[...document.querySelectorAll('button')].some(el=>el.textContent.trim()==='连接服务'&&!el.disabled)`, 'reauthentication ready');
   await settings.clickText('连接服务');
   await expect.poll(async()=>{const value=(await settings.evaluate(`chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})`)).state;return value.connected&&value.origin===host.apiOrigin;}).toBe(true);
   await page.bringToFront();
   await launcher.getByRole('button',{name:'Runtime Inspection',exact:true}).click();
   await expect(runtime.getByRole('button',{name:'选择组件',exact:true})).toBeEnabled({timeout:20000});
   await runtime.getByRole('button',{name:'选择组件',exact:true}).click();
   await expect(runtime.getByRole('button',{name:'取消选择',exact:true})).toBeVisible({timeout:15000});
   const box=await subject.boundingBox();assert(box);await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
   await expect(runtime.locator('[aria-label="节点详情"]')).toContainText(componentName);
   const after=(await settings.evaluate(`chrome.runtime.sendMessage({type:'dancingai.sidepanel.targets.request',requestId:crypto.randomUUID(),action:'snapshot'})`)).state.registry.workerInstanceId;
   assert.notEqual(after,before,'fresh authenticated Worker graph');
   assert.equal((await client.listContexts({spaceId:attempt.result.spaceId})).items.length,2,'reconnection does not recapture');
   assert.equal((await client.listFeedback({spaceId:attempt.result.spaceId})).items.length,1,'reconnection does not replay submission');
   await page.screenshot({path:join(evidence,'authenticated-worker-recovery.png')});
   checks.push('actual authenticated Worker stop clears credentials; visible reauthentication reacquires exact Runtime proof and pointer selection without replay or recapture');
 }
 }
 await writeFile(join(evidence,'result.json'),JSON.stringify({storage,candidate,url:host.url,apiOrigin:host.apiOrigin,extensionOrigin,checks},null,2)); console.log(JSON.stringify({evidence,checks}));
} catch(error) {if(settings){await settings.screenshot(join(evidence,'failed-sidebar.png')).catch(()=>{});await writeFile(join(evidence,'failed-sidebar.json'),JSON.stringify({postDiscovery:await settings.evaluate(`fetch(${JSON.stringify(host.apiOrigin+'/api/v1/feedback-service/discovery')},{method:'POST',headers:{'content-type':'application/json'},body:'{}'}).then(async r=>({status:r.status,body:await r.json()}))`).catch(String),discovery:await settings.evaluate(`fetch(${JSON.stringify(host.apiOrigin+'/api/v1/feedback-service/discovery')}).then(async r=>({status:r.status,body:await r.text()}))`).catch(String),body:await settings.evaluate('document.body.innerText'),state:await settings.evaluate("chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})")},null,2));}await page?.screenshot({path:join(evidence,'failure.png')}).catch(()=>{});await writeFile(join(evidence,'final-targets.json'),JSON.stringify(await settings?.evaluate(`chrome.runtime.sendMessage({type:'dancingai.sidepanel.targets.request',requestId:crypto.randomUUID(),action:'snapshot'})`) ?? null,null,2));await writeFile(join(evidence,'final-picker.json'),JSON.stringify(await settings?.evaluate(`chrome.runtime.sendMessage({channel:'harness:page-picker/1',action:'state'})`) ?? null,null,2));await writeFile(join(evidence,'failure.json'),JSON.stringify({error:String(error),checks,launcher:await page?.locator('[data-harness-tool-launcher]').innerText().catch(()=>null),runtime:await page?.locator('[data-harness-inspection-panel="runtime"]').evaluate(el=>el.shadowRoot?.querySelector('.inspection-shell')?.textContent).catch(()=>null)},null,2));throw error;}
finally {await context?.close();await host?.close();await rm(temporary,{recursive:true,force:true});}
