/** Real LAN consumer: launcher reachability across persisted placement, mode, disclosure and reload. */
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const output=resolve(process.env.EXPERIENCE_EVIDENCE_DIR??'.local/lan-http/toolbar');
const url=process.env.EXPERIENCE_URL??'http://192.168.2.178:5432/?dancingai=true';
await mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE??'/home/long/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome'});
const result={url,checkpoints:[],errors:[],status:'failed',scope:'Fresh isolated browser contexts, native pointer input; no token injection or feedback submission.'};
let page;
const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
async function element(selector){return page.evaluateHandle(selector=>__shadows.flatMap(s=>[...s.querySelectorAll(selector)]).find(e=>e.checkVisibility()),selector);}
async function click(label){const h=await page.waitForFunction(label=>__shadows.flatMap(s=>[...s.querySelectorAll('button')]).find(b=>b.getAttribute('aria-label')===label&&!b.disabled&&b.checkVisibility()),label,{timeout:20000});await h.asElement().click();await settle();}
async function ready(){await page.waitForFunction(()=>__shadows.some(s=>s.querySelector('button[aria-label="React / Runtime Inspection"]')),{},{timeout:25000});await settle();}
async function checkpoint(name,screenshot=false){
 await settle();
 const state=await page.evaluate(()=>({viewport:{width:innerWidth,height:innerHeight},scrollWidth:document.documentElement.scrollWidth,launchers:__shadows.flatMap(s=>[...s.querySelectorAll('.dv-tool-launcher')].map(e=>({mode:e.closest('[data-mode]').dataset.mode,rect:e.getBoundingClientRect().toJSON(),hidden:e.hidden,hostHidden:s.host.hidden,translate:getComputedStyle(e).translate,controls:[...e.querySelectorAll('button,a')].map(b=>{const r=b.getBoundingClientRect(),hit=s.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {label:b.getAttribute('aria-label'),visible:b.checkVisibility(),rect:r.toJSON(),hit:hit===b||b.contains(hit)}})})))}));
 assert.equal(state.launchers.length,1,name+' one launcher');
 for(const l of state.launchers){
  assert(!l.hidden&&!l.hostHidden);assert(l.controls.length);
  for(const item of [{label:'launcher',rect:l.rect,visible:true,hit:true},...l.controls]){
   assert(item.visible,name+' visible '+item.label);assert(item.hit,name+' pointer target '+item.label);
   assert(item.rect.left>=-0.5&&item.rect.right<=state.viewport.width+0.5&&item.rect.top>=-0.5&&item.rect.bottom<=state.viewport.height+0.5,name+' fully in viewport '+item.label);
  }
 }
 result.checkpoints.push({name,...state});
 if(screenshot)await page.screenshot({path:resolve(output,name+'.png')});console.log(name);
}
async function standard(){if(await page.evaluate(()=>__shadows.some(s=>s.querySelector('[data-mode="lightweight"]'))))await click('切换标准模式');}
async function savedPosition(){return page.evaluate(()=>localStorage.getItem('harness.panel-layout.v1:page:'+location.hostname+':launcher'));}
try{
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:width===390?844:1000}});
  // Retain references solely for automation; the application's closed shadow mode is unchanged.
  await context.addInitScript(()=>{window.__shadows=[];const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const s=attach.call(this,o);__shadows.push(s);return s;};});
  page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>result.errors.push(e.message));
  await page.goto(url);await ready();await checkpoint(width+'-fresh',true);await standard();await checkpoint(width+'-standard');
  let editor=await element('textarea[placeholder*="记下想法"]');if(!editor.asElement()){await click('想法');editor=await element('textarea[placeholder*="记下想法"]');}
  const draft='Toolbar continuity '+width;await editor.asElement().fill(draft);
  await page.evaluate(()=>{window.__originalLauncher=__shadows.flatMap(s=>[...s.querySelectorAll('.dv-tool-launcher')])[0]});
  const grip=await element('.dv-tool-launcher-drag'),r=await grip.asElement().boundingBox();
  await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();await page.mouse.move(r.x+r.width/2+(width===390?-10:-350),r.y+r.height/2+300,{steps:8});await page.mouse.up();await settle();
  await checkpoint(width+'-dragged',true);const saved=await savedPosition();
  await click('切换精简模式');await checkpoint(width+'-light-after-drag',true);assert.equal(await editor.asElement().inputValue(),draft);
  await click('收起 Inspection');await checkpoint(width+'-collapsed',true);await click('展开 Inspection');await checkpoint(width+'-reopened');assert.equal(await editor.asElement().inputValue(),draft);
  await click('React / Runtime Inspection');await checkpoint(width+'-react-light',true);await click('关闭React / Runtime Inspection');await checkpoint(width+'-react-closed');
  for(let i=0;i<3;i++){
   await click('切换标准模式');await checkpoint(width+'-standard-'+i);await click('React / Runtime Inspection');await checkpoint(width+'-react-standard-'+i);await click('切换精简模式');await checkpoint(width+'-light-'+i);assert.equal(await editor.asElement().inputValue(),draft);
  }
  assert(await page.evaluate(()=>__originalLauncher===__shadows.flatMap(s=>[...s.querySelectorAll('.dv-tool-launcher')])[0]));assert.equal(await savedPosition(),saved);
  await page.reload();await ready();await checkpoint(width+'-reload-light',true);await click('切换标准模式');await checkpoint(width+'-restored-standard',true);
  const restoredEditor=await element('textarea[placeholder*="记下想法"]');assert.equal(await restoredEditor.asElement().inputValue(),draft,'persisted draft after reload');
  await page.reload();await ready();await checkpoint(width+'-reload-standard');await click('切换精简模式');await checkpoint(width+'-light-from-persisted');
  if(width===390){
   await standard();await page.evaluate(()=>localStorage.setItem('harness.panel-layout.v1:page:'+location.hostname+':launcher',JSON.stringify({position:{x:1800,y:1500}})));
   await page.reload();await ready();await checkpoint('390-old-offscreen-standard',true);await click('切换精简模式');await checkpoint('390-old-offscreen-light',true);
  }
  await context.close();
 }
 assert.deepEqual(result.errors,[]);result.status='passed';
}catch(error){result.failure=error.stack;process.exitCode=1;console.error(error);if(page&&!page.isClosed())await page.screenshot({path:resolve(output,'failure.png')}).catch(()=>{});}
finally{await writeFile(resolve(output,'result.json'),JSON.stringify(result,null,2));await browser.close();console.log(result.status,result.checkpoints.length);}
