/** Real read-only checks for the five product blocks changed after professional comparison. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium,expect} from '@playwright/test';
const state=JSON.parse(await readFile(process.env.PREVIEW_STATE??'/tmp/workbench-redesign-nime-candidate.json','utf8'));
const expected=JSON.parse(await readFile('workbench/local/test/fixtures/original-focused/expected.json','utf8'));
const base='workbench/evidence/assembly/coverage-repair/professional-corrections';
await mkdir(base,{recursive:true});
const checks=[],errors=[],mutations=[],assets=[],calls=[];
const groups=new Set((process.env.CHECK_GROUPS??'assets,contexts,overview,resources,recovery,native').split(',')),resultName=process.env.RESULT_NAME??'results';
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--no-proxy-server']});
const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});page.setDefaultTimeout(20000);
page.on('pageerror',error=>errors.push(error.message));
page.on('request',request=>{calls.push(request.url());if(request.method()==='POST'&&/\/(create|reply|status|report-handling|decide-handling|save)$/.test(request.url()))mutations.push(request.url());});
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const block=name=>page.locator('[data-ui-block="'+name+'"]');
async function capture(name){
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'page overflow '+name);
 await page.screenshot({path:base+'/'+name+'.png'});
 await writeFile(base+'/'+name+'.json',JSON.stringify({url:page.url(),aria:await page.locator('body').ariaSnapshot(),geometry:await page.evaluate(()=>({width:innerWidth,height:innerHeight,blocks:[...document.querySelectorAll('[data-ui-block],.hui-reader-body,.hui-list-detail')].map(node=>({name:node.getAttribute('data-ui-block')??node.className,box:node.getBoundingClientRect().toJSON(),scrollHeight:node.scrollHeight,clientHeight:node.clientHeight}))}))},null,2));
}
async function verifyAssets(origin,directory){
 const html=await(await page.request.get(origin)).text();
 for(const match of html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)){
  const address=new URL(match[1],origin).href,response=await page.request.get(address),file=directory+'/'+match[1].replace(/^.*?assets\//,'assets/');
  assert(response.ok());const sha256=digest(await response.body());assert.equal(sha256,digest(await readFile(file)));assets.push({address,file,sha256});
 }
}
async function width(value){await page.setViewportSize({width:value,height:value===1440?1000:844});}
try{
 assert(state.serviceCandidate.endsWith(process.env.EXPECTED_SERVICE??'service-v22'));assert(state.localCandidate.endsWith(process.env.EXPECTED_LOCAL??'local-v21'));
 if(groups.has('assets')){
 await verifyAssets(state.service,state.serviceCandidate);await verifyAssets(state.local+'/',state.localCandidate);
 checks.push('Exact HTTP assets equal selected immutable production outputs');
 }
 if(groups.has('contexts')){
 // Delay only delivery of the exact native catalogue response to expose the cold deep-link lifecycle.
 let release,ready;const held=new Promise(resolve=>{release=resolve;}),fetched=new Promise(resolve=>{ready=resolve;});
 const catalogueURL=state.endpoint+'api/v1/feedback-service/contexts';
 await page.route(catalogueURL,async route=>{const response=await route.fetch();ready();await held;await route.fulfill({response});});
 await page.goto(state.service+'#/contexts?'+new URLSearchParams({space:'assembly',resource:state.context.resourceAddress}));
 await fetched;await expect(page.getByText('正在核对原材料目录…',{exact:true})).toBeVisible();await expect(block('context-reading')).toHaveCount(0);
 release();await expect(page.getByRole('tab',{name:'图像',exact:true})).toHaveAttribute('aria-selected','true');await expect(page.locator('.hui-media-frame img')).toBeVisible();
 await page.unroute(catalogueURL);await capture('context-cold-deeplink-wide');
 const reader=await block('context-reading').elementHandle();
 await page.getByRole('tab',{name:'源码',exact:true}).click();await expect(block('context-reading')).toContainText('未保存或不可读取');
 const reads=calls.filter(url=>url===state.endpoint+'api/v1/feedback-service/context').length;
 const refreshed=page.waitForResponse(response=>response.url()===catalogueURL);await page.getByRole('button',{name:'刷新材料',exact:true}).click();await refreshed;
 await expect(page.getByRole('tab',{name:'源码',exact:true})).toHaveAttribute('aria-selected','true');
 assert(await reader.evaluate(node=>node===document.querySelector('[data-ui-block="context-reading"]')));
 assert.equal(calls.filter(url=>url===state.endpoint+'api/v1/feedback-service/context').length,reads);
 for(const value of [390,320]){await width(value);await page.getByRole('button',{name:'材料目录',exact:true}).click();const row=page.locator('.hui-collection-row[aria-current="true"]');await expect(row).toBeFocused();await row.click();await expect(page.getByRole('tab',{name:'源码',exact:true})).toHaveAttribute('aria-selected','true');assert(await reader.evaluate(node=>node===document.querySelector('[data-ui-block="context-reading"]')));await capture('context-retained-source-'+value);}
 await page.goto(state.service+'#/contexts?space=assembly&resource=literal-missing-professional-review');await expect(block('context-reading')).toContainText('未保存或不可读取');await expect(block('context-reader')).toContainText('literal-missing-professional-review');await expect(page.locator('.hui-media-frame img')).toHaveCount(0);
 await width(1440);await page.goto(state.service+'#/feedback?'+new URLSearchParams({space:'assembly',feedback:state.feedbackIds[0]}));const reply=page.getByRole('textbox',{name:'回复原意见',exact:true});await reply.fill('professional comparison retained original draft');await page.locator('a[href*="fromFeedback="]').first().click();await expect(page.locator('.hui-media-frame img')).toBeVisible();await page.getByRole('link',{name:'返回原反馈',exact:true}).first().click();await expect(reply).toHaveValue('professional comparison retained original draft');
 checks.push('Cold literal Context waits for actual catalogue then visual; user source lane/one reader/focus survive refresh and 390/320 return; missing never falls back; original Feedback draft returns');
 }
 if(groups.has('overview')){
 for(const profile of ['service','local']){
  await width(1440);await page.goto(profile==='service'?state.service+'#/overview?space=assembly':state.local+'/overview');
  for(const name of ['overview-attention','overview-connection','overview-work-path','overview-retained'])await expect(block(name)).toHaveCount(1);
  await expect(page.locator('.product-stat-grid>.hui-panel')).toHaveCount(4);await expect(block('overview-work-path').locator('li')).toHaveCount(4);
  await expect(block('overview-connection')).toContainText(profile==='service'?'正式组装验收':'只读参考');
  await expect(block('overview-retained')).toContainText(profile==='service'?'不代表全局最新或Review历史':'不推断最新记录');
  if(profile==='service')await expect(block('overview-retained').getByText('main',{exact:true})).toBeVisible();
  await capture(profile+'-overview-wide');await width(390);await capture(profile+'-overview-390-top');await block('overview-retained').scrollIntoViewIfNeeded();await capture(profile+'-overview-390-retained');
 }
 checks.push('Both Overviews restore four metrics plus named attention/connection/path/retained blocks from actual configured or bounded read facts');
 }
 if(groups.has('resources')){
 for(const profile of ['service','local']){
  await width(1440);await page.goto(profile==='service'?state.service+'#/resources?space=assembly':state.local+'/resources');
  await expect(block('resource-relations')).toContainText('显式引用');await block('resource-relations').getByRole('button',{name:'Feedback',exact:true}).click();await expect(page.locator('.hui-object-header')).toContainText('Feedback');await capture(profile+'-relations-wide');
  for(const value of [390,320]){await width(value);await block('resource-relations').getByRole('button',{name:'Receipt',exact:true}).click();await expect(page.locator('.hui-object-header')).toContainText('Request');await expect(page.locator('.hui-reader-body')).toBeVisible();assert((await page.locator('.hui-reader-body').boundingBox()).height>150);await capture(profile+'-relations-'+value);const method=page.locator('.product-method-row').first();await method.scrollIntoViewIfNeeded();assert(await method.evaluate(node=>{const box=node.getBoundingClientRect();return node.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));}));await capture(profile+'-relation-methods-'+value);await page.getByRole('button',{name:'资源目录',exact:true}).click();await expect(page.locator('.hui-collection-row[aria-pressed="true"]')).toBeFocused();await page.locator('.hui-collection-row[aria-pressed="true"]').click();}
 }
 checks.push('Both resource relation strips select existing identities, with readable methods and original directory focus at 390/320');
 }
 if(groups.has('recovery')){
 await width(1440);await page.goto(state.local+'/recovery');
 for(const kind of ['known','unknown']){
  const row=page.locator('a.hui-collection-row[href*="'+expected[kind]+'"]');await expect(row).toBeVisible();await row.click();
  const original=block('recovery-original-request');await expect(original).toContainText(kind==='known'?'Original submitted once':'Prepared original remains unknown');
  if(kind==='unknown')await expect(original).toContainText('原效果仍未知');else await expect(original).toContainText('原副本记录了回执');
  await expect(original.locator('pre:visible')).toHaveCount(0);await capture('recovery-'+kind+'-wide');
  const url=page.url(),observed=page.waitForResponse(response=>response.url().includes('/api/feedback-recovery/read?'));await page.getByRole('button',{name:'刷新原副本观察',exact:true}).click();await observed;await expect(original).toContainText(kind==='known'?'Original submitted once':'Prepared original remains unknown');assert.equal(page.url(),url);
  for(const value of [390,320]){await width(value);await page.locator('.hui-reader-body').evaluate(node=>{node.scrollTop=0;});await capture('recovery-'+kind+'-'+value);await page.getByText('完整原件与来源身份',{exact:true}).click();await expect(original.locator('pre').last()).toBeVisible();await page.getByText('完整原件与来源身份',{exact:true}).click();await page.getByRole('button',{name:'返回原操作目录',exact:true}).click();await expect(row).toBeFocused();await row.click();await expect(original).toContainText(kind==='known'?'Original submitted once':'Prepared original remains unknown');}
  await width(1440);
 }
 checks.push('Original known and unknown journals prioritize native input/result and independent receipt; full original disclosures, same-reference read refresh and 390/320 focus return, no replay');
 }
 if(groups.has('native')){
 await page.goto(state.service+'#/service-inspection?space=assembly&session=retired');
 await expect(page).toHaveURL(url=>url.hash==='#/feedback?space=assembly');
 checks.push('Retired standalone inspection link returns to scoped feedback');

 }
 assert.deepEqual(errors,[]);assert.deepEqual(mutations,[]);
 await writeFile(base+'/'+resultName+'.json',JSON.stringify({status:'pass',checks,errors,mutations,assets,preview:state},null,2));console.log(JSON.stringify({checks,errors,mutations},null,2));
}catch(error){await capture('failure').catch(()=>{});await writeFile(base+'/'+resultName+'-partial.json',JSON.stringify({checks,errors,mutations,assets,preview:state,groups:[...groups],error:String(error)},null,2));throw error;}finally{await browser.close();}
