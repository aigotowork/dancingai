/** Full iframe feedback against a task-owned temporary service; never writes the running app. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDancingAI} from '@dancingai/api/binding';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {chromium,selectors} from 'playwright';
await selectors.register('service-frame-shadow',()=>({query(r,s){return this.queryAll(r,s)[0]??null;},queryAll(r,s){return(window.__roots??[]).filter(r=>r.host.isConnected).flatMap(r=>[...r.querySelectorAll(s)]);}}));
const origin=process.env.IFRAME_ORIGIN??'http://127.0.0.1:5446', childOrigin=new URL(origin).origin.replace(/:(\d+)$/,(_,port)=>':'+(Number(port)+1));
const data=await mkdtemp(join(tmpdir(),'dancingai-frame-service-'));
let service,browser;
const server=createServer((request,response)=>{void service.handleRequest(request,response).then(handled=>{if(!handled)response.writeHead(404).end();}).catch(error=>{console.error(error);response.writeHead(500).end();});});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
try {
  const publicOrigin=`http://127.0.0.1:${server.address().port}`,endpoint=publicOrigin+'/dancingai/';
  service=await createDancingAI({publicOrigin,allowedOrigins:[origin,childOrigin],dataDirectory:data,projectId:'iframe-verification',name:'Temporary iframe verification'});
  server.on('upgrade',(request,socket,head)=>{if(!service.handleUpgrade(request,socket,head))socket.destroy();});
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE??'/usr/bin/google-chrome'});
  for(const scenario of ['same','cross']) {
    const page=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>{window.__roots=[];const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const root=attach.call(this,options);window.__roots.push(root);return root;};});
    await page.goto(origin+'/?'+new URLSearchParams({scenario,endpoint}));await page.waitForFunction(()=>!!window.exampleMount);
    const frame=page.frames().find(frame=>frame.parentFrame());await frame.waitForFunction(()=>!!window.dancingai?.page);
    await page.waitForFunction(()=>window.__roots.some(root=>{const option=root.querySelector('select[aria-label="检查页面"] option:nth-child(2)');return option&&!option.textContent.includes(' · ');}));
    await page.locator('service-frame-shadow=select[aria-label="检查页面"]').selectOption(await page.locator('service-frame-shadow=select[aria-label="检查页面"] option:not(:disabled)').nth(1).getAttribute('value'));
    const shadow=selector=>page.locator('service-frame-shadow='+selector);
    await shadow('.dv-tool-launcher button[aria-label="HTML Inspection"]').click();await shadow('[data-surface="html"] button[aria-label="选择 HTML 元素"]').click();await frame.locator('#target').click();
    await shadow('[aria-label="HTML 元素详情"] h3').waitFor();await shadow('[data-surface="html"] button').filter({hasText:/^添加到反馈$/}).click();
    await page.evaluate(()=>window.dancingai.page.panels.open({panel:'notes'}));
    const marker=`[iframe service ${scenario} ${Date.now()}]`;await shadow('textarea[aria-label="反馈正文"]').fill(marker);
    const capture=await frame.evaluate(async()=>{const api=window.dancingai.page,{items}=await api.html.query({selector:'#target'});return api.html.capture({target:items[0].target});});
    await page.evaluate(capture=>window.dancingai.page.notes.addCapture({requestId:crypto.randomUUID(),capture}),capture);
    const submit=shadow('button').filter({hasText:/^发送反馈$/});await submit.waitFor();await submit.waitFor({state:'visible'});
    await page.waitForFunction(()=>window.__roots.some(root=>[...root.querySelectorAll('button')].some(button=>button.textContent==='发送反馈'&&!button.disabled)));
    const response=page.waitForResponse(response=>response.url().endsWith('/feedback-service/create')&&response.request().method()==='POST');await submit.click();
    const result=await(await response).json();assert.equal(result.state,'saved');
    const client=await openFeedbackClient({endpoint}),saved=await client.readFeedback({spaceId:result.spaceId,feedbackId:result.feedbackId});
    assert.ok(JSON.stringify(saved).includes(marker));assert.ok(saved.attachments.items.length>0);
    const attachments=[];
    for(const item of saved.attachments.items)attachments.push(await client.readAttachment({spaceId:result.spaceId,feedbackId:result.feedbackId,resourceId:item.resourceId}));
    const contexts=attachments.filter(item=>item.mediaType==='application/json').map(item=>JSON.parse(Buffer.from(item.bytesBase64,'base64').toString('utf8')));
    const expectedPage=new URL(frame.url());expectedPage.search='';expectedPage.hash='';assert.ok(contexts.some(item=>item.snapshot?.page.url===expectedPage.href&&item.snapshot.page.frame?.path.length===2));assert.ok(attachments.some(item=>item.mediaType.startsWith('image/')&&Buffer.from(item.bytesBase64,'base64').length>100));
    assert.deepEqual(errors,[]);console.log(JSON.stringify({scenario,saved:true,childPage:true,frameProvenance:true,screenshotBytesReadBack:true}));await page.close();
  }
} finally {await browser?.close();await service?.close();await new Promise(done=>server.close(done));await rm(data,{recursive:true,force:true});}
