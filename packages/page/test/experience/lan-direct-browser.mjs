/** Real default LAN: no route interception, credentials, ticket calls or manual reconnect. */
import {chromium,selectors} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const out=resolve(process.env.EXPERIENCE_EVIDENCE_DIR??'.local/lan-http/lan-direct-final');await mkdir(out,{recursive:true});
await selectors.register('lan-shadow',()=>({query(r,s){return this.queryAll(r,s)[0]??null},queryAll(r,s){return(window.__shadows??[]).filter(r=>r.host.isConnected).flatMap(r=>[...r.querySelectorAll(s)])}}));
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE??'/usr/bin/google-chrome'});
const result={status:'failed',checks:[],errors:[],writes:[],ticketCalls:[],authenticationFrames:[],registrations:[]};let page;
const url=process.env.EXPERIENCE_URL??'http://192.168.2.178:5432/?dancingai=true';
function ui(p,s){return p.locator('lan-shadow='+s).filter({visible:true})}
const entry=p=>ui(p,'button[aria-label="React / Runtime Inspection"]');
async function read(p,name){
 if(!(await ui(p,'.dv-tool-panel[data-surface="runtime"]').count()))await ui(p,'textarea[placeholder*="记下想法"]').waitFor();
 await ui(p,'button[aria-label="React / Runtime Inspection"]').filter({hasText:/^React \/ Runtime$/}).waitFor();
 // Page host opens its original feedback task only once after controller.ready.
 if(!(await ui(p,'.dv-tool-panel[data-surface="runtime"]').count()))await entry(p).click();
 const row=ui(p,'.exploration-row').filter({hasText:'ReadingRoom'});await row.waitFor();
 const expand=row.getByRole('button',{name:'展开',exact:true});if(await expand.count())await expand.click();
 await ui(p,'button').filter({hasText:/^ArticleReader$/}).click();await ui(p,'[aria-label="Props 键值"]').waitFor();await ui(p,'[aria-label="Hook 状态"]').waitFor();
 const props=await ui(p,'[aria-label="Props 键值"]').innerText(),hooks=await ui(p,'[aria-label="Hook 状态"]').innerText();assert.match(props,/article/);assert.match(hooks,/draft/);
 const box=await entry(p).boundingBox(),v=p.viewportSize();assert(box&&box.x>=0&&box.y>=0&&box.x+box.width<=v.width+.5&&box.y+box.height<=v.height+.5);
 result.checks.push({name,props,hooks,rect:box});
}
async function monitor(p){
 p.setDefaultTimeout(20000);p.on('pageerror',e=>result.errors.push(e.message));p.on('request',r=>{if(/ticket/i.test(new URL(r.url()).pathname))result.ticketCalls.push(r.url());if(r.method()==='POST'&&new URL(r.url()).pathname.endsWith('/feedback-service/create'))result.writes.push(r.postDataJSON())});
 p.on('websocket',ws=>{ws.on('framesent',f=>{try{const r=JSON.parse(f.payload);if(r.method==='server.authenticate')result.authenticationFrames.push(r);if(r.method==='runtime.register')result.registrations.push({page:p.url(),method:r.method})}catch{}})});
}
try{
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:1000}});
  await context.addInitScript(()=>{window.__shadows=[];window.__sockets=[];const a=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const r=a.call(this,o);__shadows.push(r);return r};const Native=WebSocket;globalThis.WebSocket=class extends Native{constructor(...args){super(...args);__sockets.push(this)}}});
  page=await context.newPage();await monitor(page);
  for(let i=0;i<10;i++){
   if(!i)await page.goto(url);else await page.reload();
   await read(page,width+'-refresh-'+i);
   if(i===0){const standard=ui(page,'button[aria-label="切换标准模式"]');if(await standard.count())await standard.click();await read(page,width+'-standard');}
   if(i===5){const light=ui(page,'button[aria-label="切换精简模式"]');if(await light.count())await light.click();await read(page,width+'-lightweight');}
   if([0,5,9].includes(i))await page.screenshot({path:resolve(out,width+'-refresh-'+i+'.png')});
   await writeFile(resolve(out,'result.json'),JSON.stringify(result,null,2));
  }
  const other=await context.newPage();await monitor(other);await other.goto(url);await read(other,width+'-second-tab');await read(page,width+'-original-tab-live');
  for(const role of ['client','runtime']){
   await page.evaluate(role=>{const ws=__sockets.findLast(s=>new URL(s.url).pathname==='/'+role&&s.readyState===WebSocket.OPEN);if(!ws)throw Error('Missing live '+role);ws.close(4001,'real browser connection lifecycle verification')},role);
   // Observe actual replacement socket; no click on recovery UI and no RPC replay.
   await page.waitForFunction(role=>__sockets.filter(s=>new URL(s.url).pathname==='/'+role).length>=2 && __sockets.filter(s=>new URL(s.url).pathname==='/'+role&&s.readyState===WebSocket.OPEN).length===1,role);
   await read(page,width+'-'+role+'-reconnected');await read(other,width+'-other-tab-after-'+role);
   await page.screenshot({path:resolve(out,width+'-'+role+'-reconnected.png')});
  }
  const collapse=ui(page,'button[aria-label="收起 Inspection"]');if(await collapse.count()){await collapse.click();assert.equal(await entry(page).count(),1);await page.reload();await read(page,width+'-collapsed-reload');}
  await context.close();
 }
 assert.deepEqual(result.ticketCalls,[]);assert.deepEqual(result.authenticationFrames,[]);assert.deepEqual(result.errors,[]);assert.deepEqual(result.writes,[]);result.status='passed';
}catch(e){result.failure=e.stack;process.exitCode=1;if(page&&!page.isClosed())await page.screenshot({path:resolve(out,'failure.png')}).catch(()=>{})}
finally{await writeFile(resolve(out,'result.json'),JSON.stringify(result,null,2));await browser.close();console.log(JSON.stringify(result,null,2))}
