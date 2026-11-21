/** Check source-probe isolation without sacrificing inspection of the embedded Inspector; never submits feedback. */
import assert from 'node:assert/strict';
import {chromium,selectors,expect} from '@playwright/test';
await selectors.register('tools',()=>({query(r,s){return this.queryAll(r,s)[0]??null},queryAll(r,s){return window.roots.filter(r=>r.host.isConnected).flatMap(r=>[...r.querySelectorAll(s)])}}));
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});
try{const page=await browser.newPage({viewport:{width:1440,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.addInitScript(()=>{window.roots=[];const original=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const r=original.call(this,o);window.roots.push(r);return r;}});
const origin=process.argv[2];if(!origin)throw Error('Supply the running Playground URL.');await page.goto(origin);await expect(page.locator('.playground-scene-status')).toHaveText('就绪',{timeout:60000});await page.waitForFunction(()=>!!window.dancingai?.page);
const title=page.locator('.playground-subject [data-surface="runtime"] .dv-tool-heading h2');await expect(title).toBeVisible();
const observation=await title.evaluate(async el=>{const api=window.dancingai.page,{sessionId}=await api.runtime.getInfo({}),r=el.getBoundingClientRect();const hit=await api.runtime.rpc.get_component_at_point({sessionId,params:{x:r.x+r.width/2,y:r.y+r.height/2}});const summary=await api.runtime.rpc.get_component_summary({sessionId,params:{componentId:hit.componentId}});return {hit,summary}});assert.equal(observation.summary.component.displayName,'ToolPanelLayout');assert.match(observation.summary.component.source.file,/packages\/page\/src\/v2\/layouts\/studio-layout\.tsx$/);
await page.evaluate(()=>window.dancingai.page.panels.startPicking({panel:'runtime'}));await page.locator('tools=.dv-inspection-picking').first().waitFor({state:'attached'});const box=await title.boundingBox();await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
const selected=page.locator('tools=[data-ui-block="selected-subject"] strong');await expect(selected.filter({hasText:'ToolPanel'}).first()).toHaveText('ToolPanelLayout',{timeout:15000});
await page.waitForTimeout(2000);await page.evaluate(()=>{window.subjectPanel=document.querySelector('.playground-subject [data-surface="runtime"] .dv-studio-panel');});await page.waitForTimeout(5500);
assert(await page.evaluate(()=>window.subjectPanel===document.querySelector('.playground-subject [data-surface="runtime"] .dv-studio-panel')),'subject inspector remounted');await expect(selected.filter({hasText:'ToolPanel'}).first()).toHaveText('ToolPanelLayout');await page.evaluate(()=>window.dancingai.page.panels.collapse({panel:'runtime'}));
const subject=page.locator('.playground-subject');await subject.locator('button[aria-label="选择 Runtime 组件"]').click();await subject.locator('.dv-inspection-picking').waitFor({state:'attached'});
const sample=await page.locator('.playground-sample button').first().boundingBox();await page.mouse.click(sample.x+sample.width/2,sample.y+sample.height/2);
await expect(subject.locator('[data-surface="runtime"] [data-ui-block="selected-subject"] strong')).toHaveText('Button',{timeout:15000});
await page.evaluate(()=>{window.subjectPanel=document.querySelector('.playground-subject [data-surface="runtime"] .dv-studio-panel');});await page.waitForTimeout(5500);
assert(await page.evaluate(()=>window.subjectPanel===document.querySelector('.playground-subject [data-surface="runtime"] .dv-studio-panel')),'subject inspector remounted after sample selection');
await expect(subject.locator('[data-surface="runtime"] [data-ui-block="selected-subject"] strong')).toHaveText('Button');assert.deepEqual(errors,[]);
console.log('PASS: outer picker selects embedded Inspector with source; inner picker selects business sample; both remain mounted across source polls.');
}finally{await browser.close()}
