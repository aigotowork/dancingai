/** Read-only final publication check after CSS/marker build; never repeats business writes. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import {openFeedbackClient} from '@dancingai/api/feedback';
const state=JSON.parse(await readFile('/tmp/workbench-feedback-real-state.json','utf8'));
const proof=JSON.parse(await readFile('workbench/feedback-preview/evidence/real/runtime.json','utf8'));
assert.equal(state.root,proof.state.root);
const client=await openFeedbackClient({endpoint:state.endpoint,serverId:state.serverId}),record=await client.readFeedback({spaceId:state.spaceId,feedbackId:state.feedbackIds[0]});assert.equal(record.record.state,'valid');
const original=await readFile(state.root+'/capture.png');const resource=record.attachments.items.find(item=>item.name==='actual-page.png');assert(resource?.resourceId);
const attachment=await client.readAttachment({spaceId:state.spaceId,feedbackId:state.feedbackIds[0],resourceId:resource.resourceId});assert(Buffer.from(attachment.bytesBase64,'base64').equals(original));
const visual=await client.readContext({spaceId:state.spaceId,resourceAddress:state.context.resourceAddress,lane:'visual'});assert.equal(visual.state,'available');assert(Buffer.from(visual.value[0].base64,'base64').equals(original));
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']}),page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
page.on('pageerror',e=>errors.push(String(e)));
try{await page.goto(state.service);await page.locator('[data-ui-block="feedback-subject"] h2').waitFor();await page.locator('[data-ui-component="feedback-discussion"]').waitFor({state:'attached'});assert.equal(await page.locator('[data-ui-component="feedback-discussion"]').count(),1);assert.equal(await page.locator('[data-ui-block="feedback-discussion"]').count(),0);
await page.getByRole('button',{name:'处理与人工核对',exact:true}).click();const d=page.locator('[data-ui-block="feedback-handling-dialog"][open]'),close=d.locator('.hui-dialog-header > button');const geometry=await close.evaluate(node=>({text:node.textContent,rect:node.getBoundingClientRect().toJSON(),whiteSpace:getComputedStyle(node).whiteSpace,flexShrink:getComputedStyle(node).flexShrink}));assert.equal(geometry.whiteSpace,'nowrap');assert.equal(geometry.flexShrink,'0');assert(geometry.rect.height<52);assert(geometry.rect.width>35);await page.screenshot({path:'workbench/feedback-preview/evidence/real/final-390-handling.png'});await close.click();assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'处理与人工核对');assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.equal(errors.length,0);
await writeFile('workbench/feedback-preview/evidence/real/publication.json',JSON.stringify({pass:true,pid:state.pid,root:state.root,candidate:state.candidate,materialBytes:{contextEqualsOriginalPNG:true,annotationResourceEqualsOriginalPNG:true,byteLength:original.length},handlingClose:geometry,pageErrors:errors,scope:'Read-only post-build verification; prior six native writes and original request IDs are retained.'},null,2));console.log({pass:true,candidate:state.candidate,root:state.root,geometry});}finally{await browser.close();}
