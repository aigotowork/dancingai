/** @aiPurpose Current local Page consumer -> existing listener -> same Workbench -> public independent read. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {startExample} from '../examples/inspection-service/server.mjs';
import {prepare,open,pick,ui} from '../examples/inspection-service/test/e2e/support.mjs';
import {discoverFeedbackService,openFeedbackClient} from '@dancingai/api/feedback';
import {preflightBrowserExecutable} from './browser-executable.mjs';
const workspace=await mkdtemp(join(tmpdir(),'dancingai-embedded-'));let app,browser;
try{
 app=await startExample({port:0,host:'127.0.0.1',publicOrigin:null,workspace,serverId:'embedded-migration'});
 browser=await chromium.launch({headless:true,executablePath:await preflightBrowserExecutable()});const context=await browser.newContext({baseURL:app.origin}),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));await prepare(page);await open(page);
 await pick(page,page.getByRole('heading',{name:'创建项目',exact:true}));
 const marker='Migration UI '+Date.now();await ui(page).body.fill((await ui(page).body.inputValue())+'\n'+marker);
 const writes=[];page.on('request',r=>{if(r.url().endsWith('/feedback-service/create'))writes.push(r);});
 const saved=page.waitForResponse(r=>r.url().endsWith('/feedback-service/create')&&r.request().method()==='POST');
 await ui(page).tools.getByRole('button',{name:'发送反馈',exact:true}).click();
 const response=await saved;assert.equal(response.status(),200);const result=await response.json();assert.equal(result.state,'saved',JSON.stringify(result));assert.equal(writes.length,1);
 const discovery=await discoverFeedbackService({endpoint:app.endpoint});const client=await openFeedbackClient({endpoint:app.endpoint,serverId:discovery.server.id,expectedActorId:discovery.actor.id});
 const read=await client.readFeedback({spaceId:result.spaceId,feedbackId:result.feedbackId});assert(JSON.stringify(read).includes(marker));assert(JSON.stringify(read).includes('创建项目'));
 const admin=await context.newPage();await admin.goto(app.management+'#/feedback?'+new URLSearchParams({space:result.spaceId,feedback:result.feedbackId}));
 await admin.getByText(marker,{exact:false}).first().waitFor({timeout:30000});
 assert.deepEqual(errors,[]);console.log('Actual local Page pick/compose/one submission -> prefixed existing listener -> independent SDK read -> same Workbench record passed.');
}finally{await browser?.close();await app?.close();await rm(workspace,{recursive:true,force:true});}
