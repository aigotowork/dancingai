/** Bounded reads for the last presentation changes; no native mutations or provider suites. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium,expect} from '@playwright/test';
const state=JSON.parse(await readFile(process.env.PREVIEW_STATE??'/tmp/workbench-redesign-nime-candidate.json','utf8'));
const base='workbench/evidence/assembly/coverage-repair',checks=[],errors=[],mutations=[],assets=[];
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--no-proxy-server']});
const page=await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(20000);
page.on('pageerror',error=>errors.push(error.message));
page.on('request',request=>{if(request.method()==='POST'&&/\/(create|reply|status|report-handling|decide-handling|save)$/.test(request.url()))mutations.push(request.url());});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
async function capture(name){
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow '+name);
 await page.screenshot({path:base+'/'+name+'.png'});
 await writeFile(base+'/'+name+'.json',JSON.stringify({url:page.url(),aria:await page.locator('body').ariaSnapshot(),geometry:await page.evaluate(()=>({width:innerWidth,height:innerHeight,methods:[...document.querySelectorAll('.product-method-row')].map(node=>({row:node.getBoundingClientRect().toJSON(),body:node.children[1].getBoundingClientRect().toJSON(),status:node.lastElementChild.getBoundingClientRect().toJSON()}))}))},null,2));
}
async function verifyAssets(origin,directory){
 const html=await(await page.request.get(origin)).text();
 for(const match of html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)){
  const address=new URL(match[1],origin).href,response=await page.request.get(address),file=directory+'/'+match[1].replace(/^.*?assets\//,'assets/');
  assert(response.ok());const sha256=hash(await response.body());assert.equal(sha256,hash(await readFile(file)));assets.push({address,file,sha256});
 }
}
const sourceBefore=await readFile(state.sourceRoot+'/review.md');
try{
 await verifyAssets(state.service,state.serviceCandidate);await verifyAssets(state.local+'/',state.localCandidate);
 for(const profile of ['service','local']){
  await page.setViewportSize({width:320,height:844});
  await page.goto(profile==='service'?state.service+'#/resources?space=assembly':state.local+'/resources');
  await page.locator('.hui-collection-row').first().click();
  const row=page.locator('.product-method-row').first(),body=await row.locator(':scope>div').first().boundingBox(),status=await row.locator(':scope>.hui-status-indicator').boundingBox();
  assert(body.width>180);assert(status.y>=body.y+body.height-1);await capture('final-'+profile+'-resource-methods-320');
 }
 checks.push('Both profile resource methods at 320: original body retains >180px, full-width status below original method facts');
 await page.setViewportSize({width:1440,height:1000});
 await page.goto(state.readonly+'#/feedback?'+new URLSearchParams({space:'assembly',feedback:state.feedbackIds[0]}));
 await page.getByRole('button',{name:'读取与比较处理依据',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'处理声明与人的核对',exact:true});
 await dialog.getByRole('button',{name:'读取核对依据',exact:true}).click();
 await expect(dialog.getByRole('region',{name:'本次核对依据',exact:true})).toBeVisible();
 await dialog.getByRole('button',{name:'核对依据变化',exact:true}).click();
 const comparison=dialog.getByRole('region',{name:'依据比较结果',exact:true});
 await expect(comparison).toContainText('比较结果未变化');
 await expect(dialog.getByRole('textbox',{name:'记录人',exact:true})).toHaveCount(0);
 await expect(dialog.getByRole('textbox',{name:'处理或核对说明',exact:true})).toHaveCount(0);
 await expect(comparison.locator('pre')).toBeHidden();
 await capture('final-readonly-basis-compare-wide');
 for(const width of [390,320]){await page.setViewportSize({width,height:844});await comparison.scrollIntoViewIfNeeded();assert(await dialog.locator('.hui-dialog-body').evaluate(node=>node.scrollWidth<=node.clientWidth),'readonly dialog must wrap original addresses/digests');await capture('final-readonly-basis-compare-'+width);}
 await comparison.locator('summary').click();await expect(comparison.locator('pre')).toContainText('"ok": true');
 await comparison.locator('summary').click();
 checks.push('Readonly original observe/compare: typed summary and source/material facts, closed original CodeBlock, no write fields or mutation requests');
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:width===1440?1000:844});await page.goto(state.local+'/files?source=review&path=review.md');
  await expect(page.getByRole('textbox',{name:'文件文本',exact:true})).toHaveValue(sourceBefore.toString());await capture('final-local-source-selected-'+width);
 }
 await page.goto(state.local+'/files?source=reference&path=reference.md');await expect(page.getByRole('textbox',{name:'文件文本',exact:true})).toHaveAttribute('readonly','');await capture('final-local-source-readonly-390');
 assert.equal(hash(await readFile(state.sourceRoot+'/review.md')),hash(sourceBefore));checks.push('Source selected original text at wide/390 plus configured readonly Source; no save and independent original bytes unchanged');
 await page.setViewportSize({width:1440,height:1000});await page.goto(state.service+'#/feedback?'+new URLSearchParams({space:'assembly',feedback:state.feedbackIds[0]}));
 const reply=page.getByRole('textbox',{name:'回复原意见',exact:true});await reply.fill('retained across named Context blocks');
 await page.locator('a[href*="fromFeedback="]').first().click();
 await expect(page.locator('[data-ui-layout="contexts-workspace"]')).toHaveCount(1);
 for(const block of ['context-directory','context-reader','context-reading'])await expect(page.locator('[data-ui-block="'+block+'"]')).toHaveCount(1);
 await page.getByRole('tab',{name:'图像',exact:true}).click();await expect(page.locator('.hui-media-frame img')).toBeVisible();
 const reader=await page.locator('[data-ui-block="context-reading"]').elementHandle();
 const contextCalls=[];page.on('request',request=>{if(request.url()===state.endpoint+'api/v1/feedback-service/context')contextCalls.push(request.url());});
 await page.getByRole('tab',{name:'快照',exact:true}).click();await expect(page.locator('.hui-code-block')).toContainText('dom-derived');
 assert.equal(contextCalls.length,1,'one original request for the explicitly selected lane');
 await page.getByRole('tab',{name:'图像',exact:true}).click();await expect(page.locator('.hui-media-frame img')).toBeVisible();
 assert.equal(contextCalls.length,2);await capture('final-context-named-blocks-wide');
 for(const width of [390,320]){await page.setViewportSize({width,height:844});assert(await reader.evaluate(node=>node===document.querySelector('[data-ui-block="context-reading"]')));await page.getByRole('button',{name:'材料目录',exact:true}).click();await expect(page.locator('.hui-collection-row').first()).toBeFocused();await page.locator('.hui-collection-row').first().click();await expect(page.locator('.hui-media-frame img')).toBeVisible();await capture('final-context-named-blocks-'+width);}
 await page.getByRole('link',{name:'返回原反馈',exact:true}).first().click();await expect(reply).toHaveValue('retained across named Context blocks');
 checks.push('Named Context layout/blocks: same reader DOM through 390/320 return/reselection, one original read per selected lane and same Feedback draft on literal return');
 assert.deepEqual(errors,[]);assert.deepEqual(mutations,[]);
 await writeFile(base+'/affected-reading-results.json',JSON.stringify({status:'pass',checks,errors,mutations,assets,preview:state},null,2));console.log(JSON.stringify({checks,errors,mutations},null,2));
}catch(error){await capture('affected-reading-failure').catch(()=>{});await writeFile(base+'/affected-reading-partial.json',JSON.stringify({checks,errors,mutations,error:String(error)},null,2));throw error;}finally{await browser.close();}
