/** Current HTTP consumer: click React, restore compact preferences, read real component data. No feedback writes. */
import {chromium, selectors} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const output=resolve(process.env.EXPERIENCE_EVIDENCE_DIR??'.local/lan-http/react-panel-final');
await mkdir(output,{recursive:true});
await selectors.register('react-shadow',()=>({query(root,s){return this.queryAll(root,s)[0]??null},queryAll(root,s){return (window.__shadows??[]).filter(r=>r.host.isConnected).flatMap(r=>[...r.querySelectorAll(s)])}}));
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE??'/home/long/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome'});
const result={status:'failed',url:process.env.EXPERIENCE_URL??'http://192.168.2.178:5432/?dancingai=true',checks:[],errors:[],writes:[],modules:[]};
let page;
try {
 for(const width of [1440,390])for(const mode of ['lightweight','standard']){
  const context=await browser.newContext({viewport:{width,height:width===390?844:1000}});
  await context.addInitScript(()=>{window.__shadows=[];const a=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const s=a.call(this,o);__shadows.push(s);return s}});
  page=await context.newPage();page.setDefaultTimeout(15000);
  page.on('pageerror',e=>result.errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname.endsWith('/feedback-service/create'))result.writes.push(r.postDataJSON());if(r.url().includes('/packages/page/')&&result.modules.length<20)result.modules.push(r.url())});
  const ui=s=>page.locator('react-shadow='+s).filter({visible:true});
  const action=s=>ui('button[aria-label="'+s+'"]');
  const panel=()=>ui('.dv-tool-panel[data-surface="runtime"]');
  const name=width+'-'+mode;
  async function snapshot(label){
   const details=await panel().evaluate(e=>{const r=e.getBoundingClientRect();return {hidden:e.hidden,compact:e.dataset.compact,rect:r.toJSON(),mode:e.closest('[data-mode]').dataset.mode}});
   assert.equal(details.hidden,false);assert.equal(details.compact,'false');assert(details.rect.top>=-0.5&&details.rect.left>=-0.5&&details.rect.right<=width+0.5);
   await ui('.exploration-row').filter({hasText:'ReadingRoom'}).waitFor();
   result.checks.push({name:name+'-'+label,...details});await page.screenshot({path:resolve(output,name+'-'+label+'.png')});
  }
  async function open(){await action('React / Runtime Inspection').click();await snapshot('open-'+result.checks.length)}
  async function data(){
   const row=ui('.exploration-row').filter({hasText:'ReadingRoom'});
   if(await row.getByRole('button',{name:'展开',exact:true}).count())await row.getByRole('button',{name:'展开',exact:true}).click();
   await ui('button').filter({hasText:/^ArticleReader$/}).click();
   await ui('[aria-label="Props 键值"]').waitFor();await ui('[aria-label="Hook 状态"]').waitFor();
   const props=await ui('[aria-label="Props 键值"]').innerText(),hooks=await ui('[aria-label="Hook 状态"]').innerText();assert.match(props,/article/);assert.match(props,/read/);assert.match(hooks,/draft/);
   result.checks.push({name:name+'-ArticleReader',props,hooks});await page.screenshot({path:resolve(output,name+'-data.png')});
  }
  await page.goto(result.url);await action('React / Runtime Inspection').waitFor();
  await page.screenshot({path:resolve(output,name+'-default.png')});
  if(mode==='standard'&&await action('展开 Inspection').count())await action('展开 Inspection').click();
  if(mode==='standard')await action('切换标准模式').click();
  await open();await data();
  // Native compact action writes the same preferences as a user's earlier visit.
  await action('收起React / Runtime Inspection').click();
  assert.equal(await panel().getAttribute('data-compact'),'true');
  await page.screenshot({path:resolve(output,name+'-compact-before-reopen.png')});
  await open();await data();
  await action('收起React / Runtime Inspection').click();await action('关闭React / Runtime Inspection').click();
  await page.reload();await action('React / Runtime Inspection').waitFor();await open();await data();
  await action('收起React / Runtime Inspection').click();await page.reload();await action('React / Runtime Inspection').waitFor();
  await open();await data();
  await context.close();
 }
 assert.deepEqual(result.errors,[]);assert.deepEqual(result.writes,[]);result.status='passed';
}catch(error){result.failure=error.stack;process.exitCode=1;if(page&&!page.isClosed())await page.screenshot({path:resolve(output,'failure.png')}).catch(()=>{});}
finally{await writeFile(resolve(output,'result.json'),JSON.stringify(result,null,2));await browser.close();console.log(JSON.stringify(result,null,2));}
