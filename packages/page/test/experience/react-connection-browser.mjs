/** Real HTTP Runtime stays live while independent Page Client admission fails/recovers. No feedback writes. */
import {chromium,selectors} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const output=resolve(process.env.EXPERIENCE_EVIDENCE_DIR??'.local/lan-http/react-connection-final');await mkdir(output,{recursive:true});
await selectors.register('connection-shadow',()=>({query(r,s){return this.queryAll(r,s)[0]??null},queryAll(r,s){return (window.__shadows??[]).filter(r=>r.host.isConnected).flatMap(r=>[...r.querySelectorAll(s)])}}));
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE??'/usr/bin/google-chrome'});
const result={status:'failed',checks:[],errors:[],writes:[],tickets:[]};let page;
try {
 for(const width of [1440,390])for(const mode of ['standard','lightweight']){
  const context=await browser.newContext({viewport:{width,height:1000}});await context.addInitScript(()=>{window.__shadows=[];const a=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const r=a.call(this,o);__shadows.push(r);return r}});
  page=await context.newPage();page.setDefaultTimeout(20000);let allow=false,client,clientConnections=0,failedTickets=0;
  await page.route('**/__dancingai/client-ticket',async route=>{if(allow)return route.continue();failedTickets++;await route.fulfill({status:503,contentType:'application/json',body:'{}'})});
  await page.routeWebSocket('**/client',ws=>{client=ws;clientConnections++;ws.connectToServer()});
  page.on('pageerror',e=>result.errors.push(e.message));page.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname.endsWith('/feedback-service/create'))result.writes.push(r.postDataJSON())});
  page.on('response',r=>{if(r.url().includes('/__dancingai/'))result.tickets.push({url:r.url(),status:r.status(),width,mode})});
  const ui=s=>page.locator('connection-shadow='+s).filter({visible:true}), action=s=>ui('button[aria-label="'+s+'"]');
  const button=()=>action('React / Runtime Inspection'),panel=()=>ui('.dv-tool-panel[data-surface="runtime"]');
  const prefix=width+'-'+mode;
  async function shot(name){
   assert.equal(await button().count(),1,'single persistent React entry');
   const rect=await button().boundingBox();assert(rect.x>=0&&rect.x+rect.width<=width+.5&&rect.y>=0&&rect.y+rect.height<=1000.5);
   await page.screenshot({path:resolve(output,prefix+'-'+name+'.png')});result.checks.push({name:prefix+'-'+name,entry:await button().innerText(),rect});
  }
  async function disconnected(name){await button().filter({hasText:'未连接'}).waitFor();await shot(name);assert.equal(await ui('.exploration-row').filter({hasText:'ReadingRoom'}).count(),0,'no stale tree after withdrawn scope');}
  async function read(){
   const row=ui('.exploration-row').filter({hasText:'ReadingRoom'});await row.waitFor();const expand=row.getByRole('button',{name:'展开',exact:true});if(await expand.count())await expand.click();
   await ui('button').filter({hasText:/^ArticleReader$/}).click();await ui('[aria-label="Props 键值"]').waitFor();await ui('[aria-label="Hook 状态"]').waitFor();
   const props=await ui('[aria-label="Props 键值"]').innerText(),hooks=await ui('[aria-label="Hook 状态"]').innerText();assert.match(props,/article/);assert.match(hooks,/draft/);result.checks.push({name:prefix+'-ArticleReader',props,hooks});
  }
  await page.goto(process.env.EXPERIENCE_URL??'http://192.168.2.178:5432/?dancingai=true');await action('切换标准模式').waitFor();if(mode==='standard')await action('切换标准模式').click();
  const editor=ui('textarea[placeholder*="记下想法"]');await editor.fill('retain connection draft '+prefix);const original=await editor.elementHandle();
  await disconnected('initial-failed');assert(failedTickets>=1);await button().click();await ui('[aria-label="React / Runtime 连接"]').waitFor();await shot('failure-detail');
  const reconnect=()=>ui('button').filter({hasText:/^重新连接 React \/ Runtime$/});
  await reconnect().click();await button().filter({hasText:'未连接'}).waitFor();assert(failedTickets>=2,'failed retry remains visible');await shot('retry-failed');
  allow=true;await reconnect().click();await read();await shot('recovered');assert(clientConnections>=1);
  client.close({code:1012,reason:'controlled network loss after successful admission'});await disconnected('later-disconnected');await ui('[aria-label="React / Runtime 连接"]').waitFor();await shot('later-failure-detail');
  await reconnect().click();await read();await shot('recovered-again');assert(clientConnections>=2);
  assert(await original.evaluate(e=>e.isConnected),'same editor node retained');assert.equal(await original.inputValue(),'retain connection draft '+prefix);
  if(mode==='lightweight'){
   await action('收起 Inspection').click();await shot('collapsed-ready');
   client.close({code:1012,reason:'controlled loss while collapsed'});await disconnected('collapsed-disconnected');
   await button().click();await reconnect().click();await read();await shot('collapsed-recovered');
  }
  await context.close();
 }
 assert.deepEqual(result.errors,[]);assert.deepEqual(result.writes,[]);result.status='passed';
}catch(error){result.failure=error.stack;process.exitCode=1;if(page&&!page.isClosed())await page.screenshot({path:resolve(output,'failure.png')}).catch(()=>{});}
finally{await writeFile(resolve(output,'result.json'),JSON.stringify(result,null,2));await browser.close();console.log(JSON.stringify(result,null,2));}
