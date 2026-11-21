/** Explicit HTTP LAN consumer: native React reads and one durable feedback request. */
import {chromium, selectors} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir, writeFile, access} from 'node:fs/promises';
import {resolve} from 'node:path';
const output=resolve(process.env.EXPERIENCE_EVIDENCE_DIR??'.local/lan-http/journey');
await mkdir(output,{recursive:true});
const receiptFile=resolve(output,'receipt.json');
try {await access(receiptFile);throw Error('Existing receipt: use read-only continuation instead of submitting again.');} catch(error) {if(error.code!=='ENOENT')throw error;}
await selectors.register('lan-shadow',()=>({query(root,selector){return this.queryAll(root,selector)[0]??null},queryAll(root,selector){return (window.__shadows??[]).filter(s=>s.host.isConnected).flatMap(s=>[...s.querySelectorAll(selector)])}}));
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE??'/home/long/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome'});
const context=await browser.newContext({viewport:{width:1440,height:1000}});
await context.addInitScript(()=>{window.__shadows=[];const a=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const s=a.call(this,o);__shadows.push(s);return s}});
const page=await context.newPage();page.setDefaultTimeout(30000);
const result={status:'failed',errors:[],writes:[],checks:[],ticketCalls:[],authenticationFrames:[]};
page.on('pageerror',e=>result.errors.push(e.message));
page.on('request',r=>{if(/ticket/i.test(new URL(r.url()).pathname))result.ticketCalls.push(r.url())});
page.on('websocket',ws=>ws.on('framesent',frame=>{try{const value=JSON.parse(frame.payload);if(value.method==='server.authenticate')result.authenticationFrames.push(value.method)}catch{}}));
page.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname.endsWith('/feedback-service/create'))result.writes.push(r.postDataJSON())});
const ui=s=>page.locator('lan-shadow='+s).filter({visible:true});
const action=s=>ui('button[aria-label="'+s+'"]');
const textButton=s=>ui('button').filter({hasText:new RegExp('^'+s+'$')});
async function shot(name){await page.screenshot({path:resolve(output,name+'.png')});result.checks.push(name)}
async function value(label){return ui('[aria-label="'+label+'"]').innerText()}
try {
 await page.goto(process.env.EXPERIENCE_URL??'http://192.168.2.178:5432/?dancingai=true');
 await ui('textarea[placeholder*="记下想法"]').waitFor();
 await action('React / Runtime Inspection').filter({hasText:/^React \/ Runtime$/}).waitFor();
 await action('React / Runtime Inspection').click();
 await ui('.exploration-row').filter({hasText:'ReadingRoom'}).getByRole('button',{name:'展开',exact:true}).click();
 await textButton('ArticleReader').click();
 await ui('[aria-label="Props 键值"]').waitFor();await ui('[aria-label="Hook 状态"]').waitFor();
 result.context=await page.evaluate(()=>({secure:isSecureContext,randomUUID:typeof crypto.randomUUID,subtle:typeof crypto.subtle,origin:location.origin}));
 assert.equal(result.context.secure,false);
 result.before={props:await value('Props 键值'),hooks:await value('Hook 状态')};
 assert.match(result.before.props,/article/);assert.match(result.before.props,/false/);
 await shot('react-before');
 await page.getByRole('button',{name:'Mark as read'}).click();
 const note='HTTP LAN real React note';await page.getByLabel('A thought to keep').fill(note);await page.getByRole('button',{name:'Save note'}).click();
 await page.waitForTimeout(350);
 await action('重新读取属性与内容').click();await action('重新读取状态').click();
 await page.waitForFunction(note=>__shadows.filter(s=>s.host.isConnected).some(s=>{const p=s.querySelector('[aria-label="Props 键值"]'),h=s.querySelector('[aria-label="Hook 状态"]');return p?.textContent.includes(note)&&h?.textContent.includes(note)}),note);
 result.after={props:await value('Props 键值'),hooks:await value('Hook 状态')};assert.match(result.after.props,/true/);assert.match(result.after.hooks,/true/);
 await shot('react-updated');await action('关闭React / Runtime Inspection').click();
 if(await action('切换标准模式').count())await action('切换标准模式').click();
 const editor=ui('textarea[placeholder*="记下想法"]');if(!await editor.count())await action('想法').click();
 const body='[HTTP LAN single feedback verification] '+new Date().toISOString();await editor.fill(body);
 const responsePromise=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/feedback-service/create'));
 await textButton('提交反馈').click();
 const response=await responsePromise;const receipt=await response.json();
 // Persist the acknowledgement immediately; later checks must never trigger a second submission.
 await writeFile(receiptFile,JSON.stringify({body,receipt,writes:result.writes},null,2));
 assert.equal(response.status(),200);assert.equal(receipt.state,'saved');assert.equal(result.writes.length,1);
 result.receipt=receipt;await shot('feedback-saved');
 const admin=await context.newPage();
 const management=new URL('http://192.168.2.178:8823/ui/');management.hash='/feedback?'+new URLSearchParams({space:receipt.spaceId,feedback:receipt.feedbackId});
 await admin.goto(management.href);await admin.getByText(body,{exact:false}).first().waitFor({timeout:45000});
 await admin.screenshot({path:resolve(output,'workbench-readback.png')});
 await admin.reload();await admin.getByText(body,{exact:false}).first().waitFor();
 await admin.screenshot({path:resolve(output,'workbench-reload.png')});result.checks.push('workbench-exact-record-and-reload');
 assert.equal(result.writes.length,1);assert.deepEqual(result.errors,[]);if(process.env.EXPERIENCE_EXPECT_DIRECT_LAN==='true'){assert.deepEqual(result.ticketCalls,[]);assert.deepEqual(result.authenticationFrames,[]);}result.status='passed';
} catch(error) {result.failure=error.stack;process.exitCode=1;await page.screenshot({path:resolve(output,'failure.png')}).catch(()=>{});}
finally {await writeFile(resolve(output,'result.json'),JSON.stringify(result,null,2));await browser.close();console.log(JSON.stringify(result,null,2))}
