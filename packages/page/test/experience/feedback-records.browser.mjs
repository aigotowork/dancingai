/** Read-only acceptance against the real Playground and its original feedback service. */
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium,selectors} from 'playwright';
const url=process.env.EXPERIENCE_URL??'http://192.168.2.178:6237/';
const output=new URL('../../../../.local/feedback-records/',import.meta.url);await mkdir(output,{recursive:true});
await selectors.register('records',()=>({query(root,selector){return this.queryAll(root,selector)[0]??null;},queryAll(root,selector){return window.feedbackRoots.filter(root=>root.host.isConnected).flatMap(root=>[...root.querySelectorAll(selector)]);}}));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH??'/usr/bin/google-chrome'});
try {
 const checks=[];
 for(const width of [1440,390]) {
  const context=await browser.newContext({viewport:{width,height:1000}});
  await context.addInitScript(()=>{window.feedbackRoots=[];const original=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const root=original.call(this,options);window.feedbackRoots.push(root);return root;};});
  const page=await context.newPage(),errors=[],writes=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{const path=new URL(request.url()).pathname;if(path.includes('/feedback-service/')&&request.method()!=='GET'&&!/\/(discovery|list|feedback|request|resources|attachments)$/.test(path))writes.push(path);});
  const ui=selector=>page.locator('records='+selector).filter({visible:true}).first();
  await page.goto(url);
  const openFeedback=async()=>{
    await page.locator('.playground-scene-status').filter({hasText:/^就绪$/}).waitFor();
    await ui('.dv-tool-launcher').waitFor();
    if(await page.locator('records=textarea[aria-label="反馈正文"]').filter({visible:true}).count())return;
    if(await page.locator('records=nav [aria-label="展开 Inspection"]').filter({visible:true}).count())await ui('nav [aria-label="展开 Inspection"]').click();
    await ui('nav [aria-label="反馈"]').click();
  };
  await openFeedback();
  const heading=ui('[data-surface="feedback"] .dv-tool-heading');
  await heading.locator('button[aria-label="反馈记录"]').waitFor();
  const feedbackHeadings=await page.locator('records=header').filter({visible:true}).evaluateAll(nodes=>nodes.map(node=>({title:node.querySelector('h2,strong')?.textContent.trim(),text:node.textContent,classes:node.className})));
  assert.equal(feedbackHeadings.filter(node=>node.title==='反馈').length,1,JSON.stringify(feedbackHeadings));
  for(const label of ['新建草稿','反馈记录'])assert.equal(await heading.locator('button[aria-label="'+label+'"]').count(),1);
  const body=ui('textarea[aria-label="反馈正文"]');await body.fill('验收草稿：浏览已发送后正文应保持');const original=await body.elementHandle();
  await ui('button[aria-label="反馈记录"]').click();await ui('#feedback-drafts-tab').waitFor();
  assert.match(await ui('.ideas-list').textContent(),/验收草稿/);
  await page.screenshot({path:new URL('drafts-'+width+'.png',output).pathname});
  await ui('#feedback-sent-tab').click();
  await ui('.composer-history-row').waitFor().catch(async error=>{console.error('Sent panel:',await ui('.ideas-library').textContent());console.error('Page errors:',errors);await page.screenshot({path:new URL('failure-'+width+'.png',output).pathname});throw error;});const count=await page.locator('records=.composer-history-row').filter({visible:true}).count();
  await ui('.composer-history-row').click();await ui('[aria-label="已发送反馈正文"]').waitFor();
  const text=await ui('[aria-label="已发送反馈正文"]').inputValue();assert(text.length>0);
  const href=await ui('.ideas-library a').getAttribute('href');assert(href?.includes('feedback='));
  const overflow=await ui('.ideas-library').evaluate(node=>{const r=node.getBoundingClientRect();return [...node.querySelectorAll('button,textarea')].filter(item=>item.getBoundingClientRect().height).filter(item=>{const b=item.getBoundingClientRect();return b.left<r.left-1||b.right>r.right+1;}).map(item=>item.getAttribute('aria-label')??item.textContent);});assert.deepEqual(overflow,[]);
  await page.screenshot({path:new URL('sent-'+width+'.png',output).pathname});
  // Shared icon hints dismiss before their containing record surface.
  const hint=page.locator('records=.hui-tooltip').filter({visible:true}),hadHint=await hint.count()>0;
  await page.keyboard.press('Escape');
  if(hadHint){await hint.waitFor({state:'hidden'});await page.keyboard.press('Escape');}
  await page.locator('records=.ideas-library').first().waitFor({state:'hidden'});
  assert.equal(await body.inputValue(),'验收草稿：浏览已发送后正文应保持');assert(await original.evaluate(node=>node.isConnected));
  assert.equal(await ui('button[aria-label="反馈记录"]').evaluate(node=>node.getRootNode().activeElement===node),true);
  await page.reload();await openFeedback();assert.equal(await body.inputValue(),'验收草稿：浏览已发送后正文应保持');
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);checks.push({width,sentCount:count,draftRetained:true,reloadRetained:true,overflow,errors,writes});await context.close();
 }
 await writeFile(new URL('report.json',output),JSON.stringify({url,checks},null,2));console.log(JSON.stringify({url,checks,evidence:fileURLToPath(output)},null,2));
} finally {await browser.close();}
