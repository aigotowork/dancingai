/** @aiPurpose Diagnose first-capture readiness against the exact final MV3 artifact without saving feedback. */
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, writeFile, rm, realpath, cp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {chromium, expect} from '@playwright/test';
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';
import {attachTarget} from './cdp-target.mjs';

const evidence = process.env.BROWSER_CAPTURE_EVIDENCE, candidate = process.env.BROWSER_FILE_ARTIFACT;
if (!evidence || !candidate) throw Error('Supply BROWSER_CAPTURE_EVIDENCE (new directory) and BROWSER_FILE_ARTIFACT (final extension)');
await mkdir(evidence); await cp(import.meta.filename, join(evidence, 'driver.mjs'));
const stage = await realpath(await mkdtemp(join(tmpdir(), 'browser-capture-ready-')));
const hashes = {}; for (const file of ['service-worker.js','sidepanel.js','feedback-capture.js','content.js','manifest.json']) hashes[file] = createHash('sha256').update(await readFile(join(candidate,file))).digest('hex');
let context, panel, host, server, result, worker, tabId;
const observations = [];
try {
  const workspace=join(stage,'workspace'); await mkdir(workspace);
  server=createServer((_req,res)=>{res.writeHead(200,{'content-type':'text/html;charset=utf-8'});res.end('<!doctype html><title>文件反馈普通网页</title><style>body{font:20px sans-serif;padding:60px;color:#25324b}button{padding:16px;margin:20px}</style><h1>普通网页原始文本</h1><p>没有 Runtime 也可以评论。</p><button>保存设置</button>');});
  server.listen(0,'127.0.0.1');await once(server,'listening');const pageOrigin=`http://127.0.0.1:${server.address().port}`;
  context=await chromium.launchPersistentContext(join(stage,'chrome'),{executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:false,viewport:null,args:['--enable-unsafe-extension-debugging','--disable-background-networking'],ignoreDefaultArgs:['--disable-extensions']});
  const cdp=await context.browser().newBrowserCDPSession();const extension=await cdp.send('Extensions.loadUnpacked',{path:resolve(candidate)});const extensionOrigin=`chrome-extension://${extension.id}`;
  host=await createLocalFeedbackApplication({roots:[{directory:workspace,label:'Workspace',pageOrigins:[pageOrigin]}],extensionOrigins:[extensionOrigin]});const origin=await host.start();
  const ordinary=await context.newPage();await ordinary.goto(pageOrigin);await ordinary.locator('h1').evaluate(el=>{const range=document.createRange();range.selectNodeContents(el);getSelection().removeAllRanges();getSelection().addRange(range);});
  await expect.poll(()=>context.serviceWorkers().some(w=>w.url().startsWith(extensionOrigin))).toBe(true);worker=context.serviceWorkers().find(w=>w.url().startsWith(extensionOrigin));await expect.poll(()=>worker.evaluate('chrome.action.onClicked.hasListeners()')).toBe(true);
  await ordinary.bringToFront();const target=(await cdp.send('Target.getTargets',{filter:[{type:'tab',exclude:false},{exclude:true}]})).targetInfos.find(t=>t.url===ordinary.url());assert(target);await cdp.send('Extensions.triggerAction',{id:extension.id,targetId:target.targetId});
  tabId=await worker.evaluate(async pageOrigin=>(await chrome.tabs.query({url:pageOrigin+'/*'}))[0].id,pageOrigin);
  // Observe the public capture observer in its own isolated world. No DOM writes, byte changes or weakened guards.
  await worker.evaluate(async tabId=>chrome.scripting.executeScript({target:{tabId},func:()=>{
    const Original=MutationObserver, trace=[];let serial=0;
    const geometry=()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,x:scrollX,y:scrollY,visual:visualViewport&&{width:visualViewport.width,height:visualViewport.height,scale:visualViewport.scale,offsetLeft:visualViewport.offsetLeft,offsetTop:visualViewport.offsetTop}});
    const log=(kind,value={})=>{if(trace.length<400)trace.push({at:performance.timeOrigin+performance.now(),kind,geometry:geometry(),...value});};
    const records=values=>values.map(record=>({type:record.type,target:record.target.nodeName,attribute:record.attributeName,added:[...record.addedNodes].map(n=>n.outerHTML?.slice(0,800)||n.textContent?.slice(0,300)),removed:[...record.removedNodes].map(n=>n.outerHTML?.slice(0,800)||n.textContent?.slice(0,300))}));
    globalThis.__captureTrace={trace,log,geometry};
    globalThis.MutationObserver=class extends Original{constructor(callback){const id=++serial;super((values,observer)=>{log('observer-callback',{id,records:records(values)});callback(values,observer);});this.id=id;}observe(target,options){log('observe',{id:this.id,target:target.nodeName,options});return super.observe(target,options);}takeRecords(){const values=super.takeRecords();log('takeRecords',{id:this.id,records:records(values)});return values;}disconnect(){log('disconnect',{id:this.id});return super.disconnect();}};
    for(const event of ['resize','scroll','load','pagehide','hashchange','popstate'])addEventListener(event,()=>log(event),true);
    visualViewport?.addEventListener('resize',()=>log('visual-resize'));
    new Original(values=>log('dom',{records:records(values)})).observe(document.documentElement,{subtree:true,attributes:true,characterData:true,childList:true});log('installed');
  }}),tabId);
  let panelTarget;await expect.poll(async()=>!!(panelTarget=(await cdp.send('Target.getTargets')).targetInfos.find(t=>t.url===`${extensionOrigin}/sidepanel/index.html`))).toBe(true);panel=await attachTarget(cdp,panelTarget.targetId);await panel.wait('document.querySelector(".v2")','mount');
  await panel.evaluate(`(()=>{const send=chrome.runtime.sendMessage.bind(chrome.runtime);globalThis.fileWire=[];chrome.runtime.sendMessage=async request=>{const at=Date.now();const reply=await send(request);if(request.operation&&request.operation!=='state')fileWire.push({at,endedAt:Date.now(),operation:request.operation,error:reply?.error,screenshot:reply?.state?.capture?.screenshot?.status,captureId:reply?.state?.capture?.id});return reply;};})()`);
  await panel.send('Emulation.setDeviceMetricsOverride',{width:384,height:900,deviceScaleFactor:1,mobile:false});
  const input=(selector,value)=>panel.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});const p=e instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`);
  const click=async label=>{const expression=`[...document.querySelectorAll('button')].find(e=>e.checkVisibility()&&e.textContent.trim()===${JSON.stringify(label)}&&!e.disabled)`;await panel.wait(expression,label);await panel.evaluate(expression+'.click()');};
  await panel.click('[aria-label="连接与设置"]');await input('[aria-label="服务地址"]',origin);await click('连接服务');await panel.wait('document.querySelectorAll("[aria-label=保存根目录] option").length===2','roots');await input('[aria-label="保存根目录"]',await panel.evaluate('document.querySelectorAll("[aria-label=保存根目录] option")[1].value'));await panel.wait('document.querySelector("[data-file-location]")','bound root');await panel.click('[aria-label="连接与设置"]');
  const trace=async()=>{const values=await worker.evaluate(async tabId=>chrome.scripting.executeScript({target:{tabId},func:()=>globalThis.__captureTrace.trace}),tabId);return values[0].result;};
  const mark=async label=>worker.evaluate(async({tabId,label})=>chrome.scripting.executeScript({target:{tabId},args:[label],func:label=>globalThis.__captureTrace.log(label)}),{tabId,label});
  const capture=async label=>{
    await mark(label+':before');await click('整页');await click('采集当前页面');
    await panel.wait('!document.querySelector("[aria-label=保存根目录]").disabled','capture returned');
    const state=await panel.evaluate("chrome.runtime.sendMessage({channel:'harness:file-feedback/1',operation:'state'})");
    await mark(label+':after');const screenshot=state.state.capture?.screenshot;
    if(screenshot?.dataUrl)await writeFile(join(evidence,label+'-pixels.png'),Buffer.from(screenshot.dataUrl.split(',')[1],'base64'));
    observations.push({label,captureId:state.state.capture?.id,screenshot:screenshot&&{...screenshot,dataUrl:undefined},gaps:state.state.capture?.wire.gaps,trace:await trace()});
    await panel.screenshot(join(evidence,label+'-panel.png'));
  };
  await mark('playwright-screenshot:before');await ordinary.screenshot({path:join(evidence,'selected-image.png')});await mark('playwright-screenshot:after');
  await capture('original-first');
  // A second explicit observation after DOM/geometry have stayed unchanged; no feedback save is ever sent.
  const ready=await ordinary.evaluate(async()=>{
    await document.fonts.ready;const start=performance.now();let lastChange=start,count=0;
    const geometry=()=>JSON.stringify([innerWidth,innerHeight,devicePixelRatio,scrollX,scrollY,visualViewport?.width,visualViewport?.height,visualViewport?.scale,visualViewport?.offsetLeft,visualViewport?.offsetTop]);let previous=geometry();
    const observer=new MutationObserver(()=>{lastChange=performance.now();count++;});observer.observe(document.documentElement,{subtree:true,attributes:true,childList:true,characterData:true});
    return new Promise((resolve,reject)=>{const check=()=>{const now=performance.now(),current=geometry();if(current!==previous){previous=current;lastChange=now;count++;}if(document.readyState==='complete'&&now-lastChange>=1200){observer.disconnect();resolve({elapsed:now-start,quietFor:now-lastChange,changes:count,geometry:JSON.parse(previous)});}else if(now-start>=5000){observer.disconnect();reject(Error('Page never reached bounded stable geometry/DOM'));}else requestAnimationFrame(check);};check();});
  });
  await capture('settled');assert.equal(observations.at(-1).screenshot.status,'captured');
  const wire=await panel.evaluate('globalThis.fileWire');assert(!wire.some(entry=>['save','runtime-save'].includes(entry.operation)));
  result={status:'pass',candidate:resolve(candidate),candidateHashes:hashes,extensionId:extension.id,ready,observations,wire};
} catch(error){result={status:'fail',error:String(error),candidate:resolve(candidate),candidateHashes:hashes,observations,panel:await panel?.evaluate('document.body.innerText').catch(()=>null)};process.exitCode=1;console.error(error);}
finally{await panel?.close().catch(()=>{});await context?.close();if(server)await new Promise(done=>server.close(done));const closed=await host?.close();if(host)await host.whenClosed();await rm(stage,{recursive:true,force:true});await writeFile(join(evidence,'result.json'),JSON.stringify({...result,cleanup:{chromeClosed:true,profileRemoved:true,host:closed}},null,2));console.log(JSON.stringify({evidence,status:result.status,captures:observations.map(o=>({label:o.label,status:o.screenshot?.status,message:o.screenshot?.message}))}));}
