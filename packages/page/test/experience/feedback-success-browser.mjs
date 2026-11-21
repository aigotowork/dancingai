/** Real HTTP success lifecycle and OS clipboard paste; one receipt per viewport. */
import {chromium, selectors} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile,access} from 'node:fs/promises';
import {resolve} from 'node:path';
const output=resolve(process.env.EXPERIENCE_EVIDENCE_DIR??'.local/lan-http/feedback-success');
await mkdir(output,{recursive:true});
await selectors.register('success-shadow',()=>({query(root,s){return this.queryAll(root,s)[0]??null},queryAll(root,s){return(window.__shadows??[]).filter(r=>r.host.isConnected).flatMap(r=>[...r.querySelectorAll(s)])}}));
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome'});
const result={status:'failed',checks:[],writes:[],ticketCalls:[],errors:[],clipboard:[]};
try {
 for(const width of (process.env.EXPERIENCE_WIDTHS??'1440,390').split(',').map(Number)){
  const receiptFile=resolve(output,width+'-receipt.json');
  try {await access(receiptFile);throw Error('Existing receipt; refusing another submission: '+receiptFile);}catch(e){if(e.code!=='ENOENT')throw e;}
  const context=await browser.newContext({viewport:{width,height:1000}});
  await context.addInitScript(()=>{window.__shadows=[];const a=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const r=a.call(this,o);__shadows.push(r);return r}});
  const page=await context.newPage();page.setDefaultTimeout(30000);
  page.on('pageerror',e=>result.errors.push(e.message));
  page.on('request',r=>{if(/ticket/i.test(new URL(r.url()).pathname))result.ticketCalls.push(r.url());if(r.method()==='POST'&&r.url().endsWith('/feedback-service/create'))result.writes.push(r.postDataJSON())});
  const ui=s=>page.locator('success-shadow='+s).filter({visible:true});
  const button=s=>ui('button').filter({hasText:new RegExp('^'+s+'$')});
  const editor=()=>ui('textarea[placeholder*="记下想法"]');
  await page.goto('http://192.168.2.178:5432/?dancingai=true');await editor().waitFor();
  const body='[saved lifecycle '+width+'] '+new Date().toISOString();await editor().fill(body);
  // Include a real local attachment and verify it is consumed with this version.
  await page.locator('success-shadow=input[type=file]').setInputFiles({name:'feedback-proof.txt',mimeType:'text/plain',buffer:Buffer.from('saved lifecycle attachment')});
  await page.waitForFunction(()=>__shadows.filter(r=>r.host.isConnected).some(r=>r.querySelector('.reference-row')?.textContent.includes('feedback-proof.txt')));
  const response=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/feedback-service/create'));
  await button('提交反馈').click();const reply=await response;const receipt=await reply.json();
  await writeFile(receiptFile,JSON.stringify({body,receipt},null,2));assert.equal(receipt.state,'saved');
  await page.waitForFunction(()=>__shadows.filter(r=>r.host.isConnected).some(r=>{const b=r.querySelector('textarea[placeholder*="记下想法"]');return b&&b.value===''}));
  assert.equal(await page.locator('success-shadow=.reference-row').filter({hasText:'feedback-proof.txt'}).count(),0);
  await page.screenshot({path:resolve(output,width+'-saved.png')});
  assert.equal(await button('继续编辑').count(),0);assert.equal(await ui('summary').filter({hasText:'原请求详情'}).count(),0);
  await button('复制反馈引用').click();
  // Paste using the browser's native clipboard path, without injecting clipboardData.
  await editor().focus();await page.keyboard.press('Control+v');
  const expected=new URL('http://192.168.2.178:8823/ui/');expected.hash='/feedback?'+new URLSearchParams({space:receipt.spaceId,feedback:receipt.feedbackId});
  await page.waitForFunction(expected=>__shadows.filter(r=>r.host.isConnected).some(r=>r.querySelector('textarea[placeholder*="记下想法"]')?.value===expected),expected.href);
  result.clipboard.push({width,pasted:await editor().inputValue(),secure:await page.evaluate(()=>isSecureContext),clipboardApi:await page.evaluate(()=>typeof navigator.clipboard)});
  assert.equal(await editor().inputValue(),expected.href);
  await context.storageState({path:resolve(output,width+'-storage.json')});
  const admin=await context.newPage();await admin.setViewportSize({width:1440,height:1000});await admin.goto(expected.href);await admin.getByText(body,{exact:false}).first().waitFor();await admin.screenshot({path:resolve(output,width+'-copied-link-readback.png')});await admin.close();
  const next='next feedback draft '+width;await editor().fill(next);
  // Let the normal draft autosave complete before the actual navigation.
  await page.waitForTimeout(6000);assert.equal(await button('复制反馈引用').count(),0);
  assert.equal(await page.locator('success-shadow=[aria-label="提交结果"]').textContent(),'');
  await page.screenshot({path:resolve(output,width+'-next-draft.png')});
  await page.reload();await editor().waitFor();assert.equal(await editor().inputValue(),next);
  assert.equal(await page.locator('success-shadow=.reference-row').filter({hasText:'feedback-proof.txt'}).count(),0);await page.screenshot({path:resolve(output,width+'-refresh.png')});
  await context.storageState({path:resolve(output,width+'-storage-final.json')});
  result.checks.push({width,cleared:true,attachmentCleared:true,nativeClipboardPaste:true,linkReadback:true,newDraftRefresh:true});await context.close();
 }
 assert.equal(result.writes.length,(process.env.EXPERIENCE_WIDTHS??'1440,390').split(',').length);assert.deepEqual(result.ticketCalls,[]);assert.deepEqual(result.errors,[]);result.status='passed';
}catch(error){result.failure=error.stack;process.exitCode=1;for(const context of browser.contexts())for(const page of context.pages())await page.screenshot({path:resolve(output,'failure-'+context.pages().indexOf(page)+'.png')}).catch(()=>{});}
finally{await writeFile(resolve(output,'result.json'),JSON.stringify(result,null,2));await browser.close();console.log(JSON.stringify(result,null,2));}
