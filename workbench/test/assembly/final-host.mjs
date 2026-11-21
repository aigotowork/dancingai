/** Exact accepted assets and retained original test data on the user's existing preview URL. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium,expect} from '@playwright/test';
import {openFeedbackClient} from '@dancingai/api/feedback';
const base='workbench/evidence/assembly/coverage-repair',tag=process.env.EVIDENCE_PREFIX??'final-host-v22';
const state=JSON.parse(await readFile('/tmp/workbench-redesign-nime-preview.json','utf8'));
const before=JSON.parse(await readFile(base+'/'+(process.env.BEFORE_SNAPSHOT??'switch-v22-before.json'),'utf8'));
assert.equal(state.root,before.preview.root);assert.equal(state.local,before.preview.local);assert.equal(state.runtime,before.preview.runtime);assert.equal(state.service,before.preview.service);
assert.equal(state.serviceCandidate,'/tmp/workbench-redesign-nime-service-v22');assert.equal(state.localCandidate,'/tmp/workbench-redesign-nime-local-v21');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex'),files=[],nativeState=[];
for(const [name,original] of Object.entries(before.files)){
 const bytes=await readFile(state.root+'/'+name),current={bytes:bytes.length,sha256:digest(bytes)};
 if(name.includes('/.xschema/state/')){nativeState.push({name,before:original,current,changed:current.sha256!==original.sha256});continue;}
 assert.equal(bytes.length,original.bytes);assert.equal(current.sha256,original.sha256,name);files.push(name);
}
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--no-proxy-server']});
const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],assets=[];page.on('pageerror',error=>errors.push(error.message));
async function capture(name){await page.screenshot({path:base+'/'+name+'.png'});await writeFile(base+'/'+name+'.json',JSON.stringify({url:page.url(),aria:await page.locator('body').ariaSnapshot()},null,2));}
async function verifyAssets(origin,directory){
 const response=await page.request.get(origin);assert(response.ok());const html=await response.text();
 for(const match of html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)){
  const address=new URL(match[1],origin).href,response=await page.request.get(address),file=directory+'/'+match[1].replace(/^.*?assets\//,'assets/');
  assert(response.ok());const sha256=digest(await response.body());assert.equal(sha256,digest(await readFile(file)));assets.push({address,file,sha256});
 }
}
try{
 await verifyAssets(state.service,state.serviceCandidate);await verifyAssets(state.local+'/',state.localCandidate);
 const client=await openFeedbackClient({endpoint:state.endpoint,serverId:'assembly-service'});
 const feedback=await client.readFeedback({spaceId:'assembly',feedbackId:state.feedbackIds[0]});
 assert.equal(feedback.record.state,'valid');assert(feedback.record.record.content.includes('alt'));
 await page.goto(state.service+'#/contexts?'+new URLSearchParams({space:'assembly',resource:state.context.resourceAddress}));await expect(page.locator('[data-ui-layout="contexts-workspace"]')).toHaveCount(1);await expect(page.locator('.hui-media-frame img')).toBeVisible();await expect(page.locator('.product-context-identity')).toContainText(state.context.resourceAddress);await capture(tag+'-context-1440');
 await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'材料目录',exact:true}).click();await expect(page.locator('.hui-collection-row[aria-current="true"]')).toBeFocused();await page.locator('.hui-collection-row[aria-current="true"]').click();await expect(page.locator('.hui-media-frame img')).toBeVisible();await capture(tag+'-context-390');
 await page.goto(state.local+'/files?source=review&path=review.md');await expect(page.getByRole('textbox',{name:'文件文本',exact:true})).toHaveValue(await readFile(state.sourceRoot+'/review.md','utf8'));await capture(tag+'-local-source-390');
 await page.setViewportSize({width:1440,height:1000});await page.goto(state.service+'#/contexts?space=assembly');await expect(page.locator('.hui-media-frame img')).toBeVisible();await expect(page.locator('.product-context-identity')).toContainText(state.context.resourceAddress);await capture(tag+'-user-contexts-url');
 assert.deepEqual(errors,[]);
 await writeFile(base+'/'+tag+'-results.json',JSON.stringify({status:'pass',preview:state,retainedFiles:files,nativeState,originalFeedback:state.feedbackIds[0],assets,errors,checks:['Original root/service/local/runtime addresses retained','All original authored service/Source/reference/history/journal files retain exact bytes','HTTP assets equal selected service-v22/local-v21 immutable builds','Original Feedback independently read; actual Context wide/narrow and Source selected on original URL'],limits:['Only task-owned preview PID was replaced.','Native xschema cache/index/lock/WAL files are retained and reported separately; normal native read/index activity changes them.','Existing default dev/prototype processes independently checked in protected-instances.json.','Previous exact path scopes remain as recorded, no full native write suites repeated.']},null,2));
 console.log(JSON.stringify({status:'pass',pid:state.pid,root:state.root,retainedFiles:files.length,assets:assets.length,errors},null,2));
}finally{await browser.close();}
