/** Bounded CDP screenshot-surface investigation; no Story or recording effects. */
import {chromium, expect} from '@playwright/test';
import {mkdtemp, mkdir, cp, rm, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {attachTarget} from '../cdp-target.mjs';
const evidence = process.env.JOURNEYX_SURFACE_EVIDENCE;
if (!evidence) throw Error('Choose new owned evidence directory');
const mode = process.env.JOURNEYX_SURFACE_MODE ?? 'matrix';
if (!['matrix', 'clip-first', 'resize-first', 'capture320-first', 'warmup'].includes(mode)) throw Error('Unknown surface probe mode');
await mkdir(evidence, {recursive: false});
const temp = await mkdtemp(join(tmpdir(), 'jx-surface-dona-'));
let context, panel, server; const result = {mode, cases: [], scope: 'Read-only extension UI; no recording or API effect'};
try {
  await cp(import.meta.filename, join(evidence, 'driver.mjs'));
  await cp(resolve('apps/browser/.local/journeyx-b2'), join(temp, 'extension'), {recursive: true});
  server = createServer((req, res) => {res.writeHead(200, {'content-type': 'text/html;charset=utf-8'});res.end('<title>Surface probe</title><h1>Owned screenshot probe</h1>');});
  await new Promise(done => server.listen(0, '127.0.0.1', done)); const url=`http://127.0.0.1:${server.address().port}/`;
  context=await chromium.launchPersistentContext(join(temp,'chrome'),{executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:false,viewport:null,args:['--enable-unsafe-extension-debugging','--disable-background-networking'],ignoreDefaultArgs:['--disable-extensions']});
  const cdp=await context.browser().newBrowserCDPSession(), extension=await cdp.send('Extensions.loadUnpacked',{path:join(temp,'extension')}), page=await context.newPage();await page.goto(url);
  await expect.poll(()=>context.serviceWorkers().some(w=>w.url().startsWith(`chrome-extension://${extension.id}`))).toBe(true);
  const worker=context.serviceWorkers().find(w=>w.url().startsWith(`chrome-extension://${extension.id}`));await expect.poll(()=>worker.evaluate('chrome.action.onClicked.hasListeners()')).toBe(true);
  await page.bringToFront();const target=(await cdp.send('Target.getTargets',{filter:[{type:'tab',exclude:false},{exclude:true}]})).targetInfos.find(t=>t.url===url);await cdp.send('Extensions.triggerAction',{id:extension.id,targetId:target.targetId});
  let side;await expect.poll(async()=>!!(side=(await cdp.send('Target.getTargets')).targetInfos.find(t=>t.url===`chrome-extension://${extension.id}/sidepanel/index.html`))).toBe(true);panel=await attachTarget(cdp,side.targetId);await panel.wait('document.querySelector(".jx-entry")','entry');
  const settle=()=>panel.evaluate(`(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})));})()`);
  const metrics=width=>panel.send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:false});
  const snap=async(name,params={})=>{await settle();const data=await panel.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,...params});await writeFile(join(evidence,name+'.png'),Buffer.from(data.data,'base64'));const state=await panel.evaluate(`({innerWidth,innerHeight,outerWidth,outerHeight,dpr:devicePixelRatio,visual:{width:visualViewport.width,height:visualViewport.height,scale:visualViewport.scale},roots:document.querySelectorAll('.v2').length,tabs:document.querySelectorAll('.jx-section-tabs button').length,scroll:document.documentElement.scrollWidth,header:document.querySelector('.v2-header').getBoundingClientRect().toJSON(),root:document.querySelector('.v2').getBoundingClientRect().toJSON(),rightHit:document.elementFromPoint(innerWidth-5,25)?.outerHTML})`);const layout=await panel.send('Page.getLayoutMetrics');result.cases.push({name,params,state,layout});};
  await snap('01-native-entry');
  if (mode === 'warmup') {
    await metrics(390);await panel.click('[aria-label="打开场景工具"]');await snap('02-first-390');
    await panel.evaluate('(async()=>{for(let i=0;i<32;i++)await new Promise(requestAnimationFrame)})()');
    await snap('03-after-32-frames-390');await snap('04-repeat-390');
  } else if (mode === 'capture320-first') {
    await metrics(320);await panel.click('[aria-label="打开场景工具"]');await snap('02-capture320-first');
    await metrics(390);await snap('03-after-capture320-390');
    await panel.send('Emulation.setVisibleSize',{width:390,height:844});await snap('04-visible-size-390');
    await snap('05-repeat-visible-size-390');
  } else if (mode === 'resize-first') {
    await metrics(320);await settle();await metrics(390);await settle();
    await panel.click('[aria-label="打开场景工具"]');await snap('02-resize-first-390');
    await snap('03-resize-first-repeat');
  } else if (mode === 'clip-first') {
    await metrics(390);await panel.click('[aria-label="打开场景工具"]');
    await snap('02-explicit-clip-first-390',{captureBeyondViewport:true,clip:{x:0,y:0,width:390,height:844,scale:1}});
    await snap('03-default-after-clip');
  } else {
  await metrics(390);await panel.click('[aria-label="打开场景工具"]');await snap('02-direct-390');
  await snap('03-direct-390-beyond',{captureBeyondViewport:true});
  await snap('04-direct-390-clip',{captureBeyondViewport:true,clip:{x:0,y:0,width:390,height:844,scale:1}});
  await snap('05-direct-390-view',{fromSurface:false});
  await metrics(320);await snap('06-shrink-320');await metrics(390);await snap('07-after-320-to-390');
  await panel.send('Emulation.clearDeviceMetricsOverride');await snap('08-native-after-clear');
  await metrics(390);await panel.send('Page.reload');await panel.wait('document.querySelector(".jx-entry")','reloaded');await panel.click('[aria-label="打开场景工具"]');await snap('09-reloaded-390');
  }
  result.status='complete';
} catch(error) {result.error=String(error.stack);process.exitCode=1;console.error(error);}
finally {await panel?.close().catch(()=>{});await context?.close();if(server)await new Promise(done=>{server.close(done);server.closeAllConnections();});await rm(temp,{recursive:true,force:true});result.cleaned=true;await writeFile(join(evidence,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({status:result.status,evidence,cases:result.cases.map(c=>({name:c.name,width:c.state.innerWidth,outerWidth:c.state.outerWidth}))}));}
