import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { bindCaptureFacts } from '@icomment/sources';
import { asSourceId } from '@dancingai/feedback/history-model';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { once, EventEmitter } from 'node:events';

const root = process.env.BR_C03_PRIVATE_ROOT;
const artifact = process.env.BROWSER_ARTIFACT_DIR;
const chromeBin = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function decodePNG(bytes) {
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20),depth=bytes[24],type=bytes[25];
  assert.equal(depth,8); assert.ok(type===2||type===6); const bpp=type===6?4:3;
  const blocks=[]; for(let offset=8;offset<bytes.length;){ const length=bytes.readUInt32BE(offset),kind=bytes.toString('ascii',offset+4,offset+8); if(kind==='IDAT')blocks.push(bytes.subarray(offset+8,offset+8+length));offset+=12+length; }
  const raw=inflateSync(Buffer.concat(blocks)),pixels=Buffer.alloc(width*height*bpp),stride=width*bpp;
  const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
  for(let y=0;y<height;y++){const filter=raw[y*(stride+1)];for(let x=0;x<stride;x++){const a=x>=bpp?pixels[y*stride+x-bpp]:0,b=y?pixels[(y-1)*stride+x]:0,c=y&&x>=bpp?pixels[(y-1)*stride+x-bpp]:0;const prediction=[0,a,b,Math.floor((a+b)/2),paeth(a,b,c)][filter];assert.notEqual(prediction,undefined);pixels[y*stride+x]=(raw[y*(stride+1)+1+x]+prediction)&255;}}
  return {width,height,rgb:(x,y)=>Array.from(pixels.subarray((Math.floor(y)*width+Math.floor(x))*bpp,(Math.floor(y)*width+Math.floor(x))*bpp+3))};
}

test('real Chrome: permitted screenshot, region and geometry', { skip: !root || !artifact, timeout: 120000 }, async (t) => {
  assert.ok(resolve(root).startsWith('/tmp/icomment-br-c03-fanu-'), 'Use the recorded task-owned private root');
  const profile = join(root, 'profile');
  await mkdir(profile, { mode: 0o700 });
  const fixture = await readFile(new URL('../../../../packages/capture/browser/test/fixtures/visual-page.html', import.meta.url));
  const server = createServer((request, response) => {
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    response.end(request.url === '/frame' ? '<p>Cross-origin frame secret</p>' : fixture);
  });
  server.listen(19563, '127.0.0.1');
  await once(server, 'listening');
  const browser = spawn(chromeBin, [
    `--user-data-dir=${profile}`, '--remote-debugging-pipe', '--remote-debugging-port=19564', '--enable-unsafe-extension-debugging',
    `--force-device-scale-factor=${process.env.BR_C03_DEVICE_SCALE ?? 2}`, '--no-first-run', '--no-default-browser-check', '--disable-background-networking', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  await writeFile(join(root, 'evidence/resources.json'), JSON.stringify({
    root, artifact, profile, runnerPid: process.pid, chromePid: browser.pid, fixturePort: 19563,
  }, null, 2));
  let id = 0, buffer = '';
  const pending = new Map();
  const events = [];
  const incoming = new EventEmitter();
  browser.stderr.resume();
  browser.stdio[4].on('data', (chunk) => {
    buffer += chunk.toString();
    let end;
    while ((end = buffer.indexOf('\0')) !== -1) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (message.id) {
        const callback = pending.get(message.id);
        pending.delete(message.id);
        message.error ? callback?.reject(new Error(JSON.stringify(message.error))) : callback?.resolve(message.result);
      } else { events.push(message); incoming.emit(message.method, message.params); }
    }
  });
  function cdp(method, params = {}, sessionId) {
    return new Promise((resolveResult, reject) => {
      const requestId = ++id;
      const timeout = setTimeout(() => { pending.delete(requestId); reject(new Error(`CDP timeout: ${method}`)); }, 8000);
      pending.set(requestId, { resolve: (value) => { clearTimeout(timeout); resolveResult(value); }, reject: (error) => { clearTimeout(timeout); reject(error); } });
      browser.stdio[3].write(`${JSON.stringify({ id: requestId, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
    });
  }
  function waitEvent(method, predicate) {
    const found = events.find((event) => event.method === method && predicate(event.params));
    if (found) return Promise.resolve(found.params);
    return new Promise((resolveEvent, reject) => {
      const timer = setTimeout(() => { incoming.off(method, handler); reject(new Error(`Event timeout: ${method}`)); }, 8000);
      function handler(params) { if (predicate(params)) { clearTimeout(timer); incoming.off(method, handler); resolveEvent(params); } }
      incoming.on(method, handler);
    });
  }
  let extension;
  const passedCases = [];
  const runCase = (name, body) => process.env.BR_C03_CASE && !name.includes(process.env.BR_C03_CASE) ? Promise.resolve() : t.test(name, async () => { await body(); passedCases.push(name); });
  try {
    const version = await cdp('Browser.getVersion');
    extension = await cdp('Extensions.loadUnpacked', { path: resolve(artifact) });
    const { targetId } = await cdp('Target.createTarget', { url: 'http://127.0.0.1:19563/' });
    const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
    await cdp('Runtime.enable', {}, sessionId);
    await cdp('ServiceWorker.enable', {}, sessionId);
    await waitEvent('ServiceWorker.workerVersionUpdated', (params) => params.versions.some((entry) => entry.scriptURL === `chrome-extension://${extension.id}/extension/background.js` && entry.status === 'activated'));
    const worker = (await cdp('Target.getTargets')).targetInfos.find((target) => target.url === `chrome-extension://${extension.id}/extension/background.js`);
    const workerSession = (await cdp('Target.attachToTarget', { targetId: worker.targetId, flatten: true })).sessionId;
    await cdp('Runtime.enable', {}, workerSession);
    async function evaluate(expression) {
      const output = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
      assert.equal(output.exceptionDetails, undefined, JSON.stringify(output.exceptionDetails));
      return output.result.value;
    }
    await evaluate(`new Promise(resolve => { if (document.readyState === 'complete') resolve(); else addEventListener('load', resolve, { once: true }); })`);
    await evaluate(`(() => { const range = document.createRange(); range.selectNodeContents(document.querySelector('#quote strong')); const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range); })()`);
    const { targetInfos } = await cdp('Target.getTargets', { filter: [{ type: 'tab', exclude: false }, { exclude: true }] });
    const tab = targetInfos.find((target) => target.url === 'http://127.0.0.1:19563/');
    assert.ok(tab, 'Native browser tab target exists');
    await cdp('Extensions.triggerAction', { id: extension.id, targetId: tab.targetId });
    const loaded = await evaluate(`new Promise(resolve => { const observer = new MutationObserver(() => { if (document.querySelector('#icomment-temporary-review')) { observer.disconnect(); resolve(true); } }); if (document.querySelector('#icomment-temporary-review')) resolve(true); else { observer.observe(document, { childList: true, subtree: true }); setTimeout(() => { observer.disconnect(); resolve(false); }, 5000); } })`);
    assert.equal(loaded, true, 'Native action injected a real isolated-world extension module');

    async function panelCall(selector, functionDeclaration, args = []) {
      const tree = await cdp('DOM.getDocument', { depth: -1, pierce: true }, sessionId);
      const all = [];
      function collect(node) { all.push(node); for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? [])]) collect(child); }
      collect(tree.root);
      const host = all.find((node) => node.attributes?.includes('icomment-temporary-review'));
      assert.ok(host?.shadowRoots?.[0], 'Closed preview root exists in the real DOM');
      const { nodeId } = await cdp('DOM.querySelector', { nodeId: host.shadowRoots[0].nodeId, selector }, sessionId);
      assert.ok(nodeId, `Preview control exists: ${selector}`);
      const { object } = await cdp('DOM.resolveNode', { nodeId }, sessionId);
      const result = await cdp('Runtime.callFunctionOn', {
        objectId: object.objectId, functionDeclaration, arguments: args.map((value) => ({ value })), returnByValue: true, awaitPromise: true,
      }, sessionId);
      assert.equal(result.exceptionDetails, undefined, JSON.stringify(result.exceptionDetails));
      return result.result.value;
    }
    const waitStatus = (prefix) => panelCall('[data-role=status]', `function(prefix) {
      return new Promise(resolve => {
        if (this.textContent.startsWith(prefix)) return resolve(this.textContent);
        const observer = new MutationObserver(() => { if (this.textContent.startsWith(prefix)) { observer.disconnect(); resolve(this.textContent); } });
        observer.observe(this, {childList:true, subtree:true});
        setTimeout(() => {observer.disconnect(); resolve(this.textContent);}, 3000);
      });
    }`, [prefix]);
    const readPanel = (selector) => panelCall(selector, 'function() { return this.textContent; }');
    const context = events.find(event => event.method === 'Runtime.executionContextCreated' && event.sessionId === sessionId && event.params.context.origin === `chrome-extension://${extension.id}`)?.params.context;
    assert.ok(context, JSON.stringify(events.filter(event=>event.method==='Runtime.executionContextCreated')));
    async function isolated(expression) {
      const output = await cdp('Runtime.evaluate', {expression,contextId:context.id,returnByValue:true,awaitPromise:true},sessionId);
      assert.equal(output.exceptionDetails,undefined,JSON.stringify(output.exceptionDetails)); return output.result.value;
    }
    await evaluate(`document.querySelector('#icomment-temporary-review').style.visibility='hidden'`);
    await isolated(`(async()=>{globalThis.c03=await import(chrome.runtime.getURL('src/index.js'));globalThis.visualSource=c03.createBrowserSource({document,artifact:{version:chrome.runtime.getManifest().version},isPagePermitted:()=>true,screenshotHost:{capture:()=>chrome.runtime.sendMessage({type:'icomment:capture-visible'})}});globalThis.visualPolicy={context:'selection',maxInlineBytes:16384,maxCaptureBytes:8388608};})()`);
    const waitRate = () => new Promise(resolve=>setTimeout(resolve,650));
    const captureVisual = (selection, extra='') => isolated(`(async()=>{${extra}const result=await visualSource.capture({selection:${JSON.stringify(selection)},policy:visualPolicy});if(!result.ok)return result;return {ok:true,visual:result.value.visual,manifest:result.value.attachments[0].manifest,bytes:Array.from(result.value.attachments[0].bytes),evidence:result.value.evidenceFacts};})()`);
    await runCase('actual extension viewport returns exact immutable image bytes',async()=>{
      const result=await isolated(`(async()=>{const result=await visualSource.capture({selection:{kind:'viewport'},policy:visualPolicy});if(!result.ok)return result;globalThis.lastVisual=result.value;return {ok:true,visual:result.value.visual,manifest:result.value.attachments[0].manifest,bytes:Array.from(result.value.attachments[0].bytes),frozen:Object.isFrozen(result.value.evidenceFacts),facts:{...result.value,attachments:[]}};})()`);
      assert.equal(result.ok,true,JSON.stringify(result));
      const bytes=Buffer.from(result.bytes);
      assert.equal(bytes.length,result.manifest.byteLength);
      assert.equal('sha256:'+(await import('node:crypto')).createHash('sha256').update(bytes).digest('hex'),result.manifest.digest);
      assert.equal(bytes.readUInt32BE(16),result.visual.transform.pixelCrop.width);
      assert.equal(bytes.readUInt32BE(20),result.visual.transform.pixelCrop.height);
      assert.equal(result.frozen,true);
      const facts={...result.facts,attachments:[{evidenceKey:result.facts.evidenceFacts[0].evidenceKey,bytes:new Uint8Array(bytes),manifest:result.manifest}]};
      const bound=bindCaptureFacts(facts,{sourceId:asSourceId('c03-explicit-source')});
      assert.equal(bound.ok,true,JSON.stringify(bound));
      assert.equal(bound.value.evidence[0].state,'acquired');
      assert.equal(bound.value.evidence[0].bytes.digest.value,result.manifest.digest.slice(7));
      assert.equal(result.visual.transform.geometry.dpr, Number(process.env.BR_C03_DEVICE_SCALE ?? 2));
      const image=decodePNG(bytes),t=result.visual.transform;
      assert.ok(image.rgb(300*t.scaleX,110*t.scaleY).every((n,i)=>Math.abs(n-[16,160,80][i])<=3), 'Native display color conversion stays within 3 RGB levels');
      assert.deepEqual(image.rgb(100*t.scaleX,145*t.scaleY),[240,32,48]);
      await writeFile(join(root,'evidence/viewport.json'),JSON.stringify({browser:version.product,manifest:result.manifest,visual:result.visual},null,2));
    });
    await runCase('explicit crop and opaque masks preserve measured pixels and post-redaction digest',async()=>{
      await waitRate();
      const result=await captureVisual({kind:'region',rect:{x:40,y:60,width:160,height:100},redactions:[{x:50,y:75,width:100,height:30}]});
      assert.equal(result.ok,true,JSON.stringify(result)); const bytes=Buffer.from(result.bytes),image=decodePNG(bytes),t=result.visual.transform;
      assert.equal(image.width,t.pixelCrop.width);assert.equal(image.height,t.pixelCrop.height);
      assert.deepEqual(image.rgb(30*t.scaleX,30*t.scaleY),[0,0,0]);
      assert.deepEqual(image.rgb(70*t.scaleX,85*t.scaleY),[240,32,48]);
      assert.equal(result.manifest.digest,'sha256:'+createHash('sha256').update(bytes).digest('hex'));
      assert.equal(result.manifest.byteLength,bytes.length);assert.equal(result.evidence[0].state,'acquired');
      assert.equal(result.evidence[0].redactions[0].rule,'opaque-viewport-mask');
      await writeFile(join(root,'evidence/region.json'),JSON.stringify({manifest:result.manifest,visual:result.visual,pixelChecks:['opaque-mask','unmasked-red']},null,2));
    });
    await runCase('actual desktop zoom and high DPR use image/layout ratios',async()=>{
      await cdp('Runtime.evaluate',{expression:`chrome.tabs.query({active:true,currentWindow:true}).then(tabs=>chrome.tabs.setZoom(tabs[0].id,1.25))`,awaitPromise:true},workerSession);
      await waitRate();
      const result=await captureVisual({kind:'region',rect:{x:240,y:60,width:120,height:100}});
      assert.equal(result.ok,true,JSON.stringify(result));assert.equal(result.visual.zoom,1.25);
      const image=decodePNG(Buffer.from(result.bytes));assert.ok(image.rgb(image.width/2,image.height/2).every((n,i)=>Math.abs(n-[16,160,80][i])<=3));
      assert.equal(result.visual.transform.scaleX,result.visual.transform.geometry.dpr);assert.equal(result.visual.transform.scaleY,2.5);assert.equal(image.height,250);
      await writeFile(join(root,'evidence/zoom.json'),JSON.stringify({visual:result.visual,manifest:result.manifest},null,2));
      await cdp('Runtime.evaluate',{expression:`chrome.tabs.query({active:true,currentWindow:true}).then(tabs=>chrome.tabs.setZoom(tabs[0].id,1))`,awaitPromise:true},workerSession);
      await waitRate();
    });
    await runCase('cross-origin DOM refusal requires a separately selected top-level pixel region',async()=>{
      const refused=await isolated(`visualSource.capture({selection:{kind:'element',element:document.querySelector('iframe')},policy:visualPolicy})`);
      assert.equal(refused.error.code,'unsupported');
      assert.equal(await evaluate(`(()=>{try{return !!document.querySelector('iframe').contentWindow.document;}catch{return false;}})()`),false);
      const rect=await evaluate(`(()=>{const r=document.querySelector('iframe').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};})()`);
      await waitRate();const selected=await captureVisual({kind:'region',rect});assert.equal(selected.ok,true,JSON.stringify(selected));
      const image=decodePNG(Buffer.from(selected.bytes));assert.equal(image.width,Math.ceil(rect.width*2));assert.equal(image.height,Math.ceil(rect.height*2));
      assert.equal(selected.visual.transform.root,'viewport-css-px');
    });
    await runCase('pinch transform, invalid region, budget and redaction renderer failures remain honest',async()=>{
      await cdp('Emulation.setPageScaleFactor',{pageScaleFactor:1.5},sessionId);
      const pinch=await captureVisual({kind:'viewport'});assert.equal(pinch.error.code,'unsupported');
      await cdp('Emulation.setPageScaleFactor',{pageScaleFactor:1},sessionId);
      const invalid=await captureVisual({kind:'region',rect:{x:-1,y:0,width:10,height:10}});assert.equal(invalid.error.code,'invalid-input');
      await waitRate();
      const budget=await isolated(`visualSource.capture({selection:{kind:'viewport'},policy:{context:'selection',maxInlineBytes:1,maxCaptureBytes:100}})`);
      assert.equal(budget.error.code,'invalid-input');assert.equal(budget.value,undefined);
      await waitRate();
      const redaction=await isolated(`(async()=>{const old=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(){throw new Error('controlled renderer failure')};try{return await visualSource.capture({selection:{kind:'viewport',redactions:[{x:0,y:0,width:20,height:20}]},policy:visualPolicy});}finally{HTMLCanvasElement.prototype.toBlob=old;}})()`);
      assert.equal(redaction.error.code,'unavailable');assert.equal(redaction.value,undefined);
    });
    await runCase('native rate limit rejects immediate retry without replacing prior acquired pixels',async()=>{
      await waitRate();const first=await captureVisual({kind:'region',rect:{x:240,y:60,width:120,height:100}});assert.equal(first.ok,true);
      const second=await captureVisual({kind:'viewport'});assert.equal(second.error.code,'unavailable');assert.match(second.error.message,/rate limit/);
      assert.equal(await isolated(`(async()=>lastVisual.attachments[0].manifest.digest==='sha256:'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',lastVisual.attachments[0].bytes)),n=>n.toString(16).padStart(2,'0')).join(''))()`),true);
    });
    await cdp('Runtime.addBinding',{name:'c03Captured'},sessionId);
    let barrierIndex=0;
    const pendingCapture = async (mutation, expected) => {
      await waitRate();const tag=`leaf-${++barrierIndex}`;
      const pending=isolated(`(async()=>{globalThis.captureAllowed=true;globalThis.pendingAbort=new AbortController();globalThis.raceSource=c03.createBrowserSource({document,artifact:{version:'0.1.0'},isPagePermitted:()=>captureAllowed,screenshotHost:{capture:async()=>{const result=await chrome.runtime.sendMessage({type:'icomment:capture-visible'});await new Promise(resolve=>{globalThis.releaseCapture=resolve;c03Captured('${tag}')});return result;}}});try{return await raceSource.capture({selection:{kind:'viewport'},policy:visualPolicy,signal:pendingAbort.signal});}finally{raceSource.dispose();}})()`);
      await waitEvent('Runtime.bindingCalled',p=>p.name==='c03Captured'&&p.payload===tag);
      await isolated(mutation);
      let result;
      if (expected==='cancelled') { result=await pending; await isolated('releaseCapture()'); }
      else { await isolated('releaseCapture()'); result=await pending; }
      assert.equal(result.ok,false,JSON.stringify(result));assert.equal(result.error.code,expected);assert.equal(result.value,undefined);
    };
    await runCase('cancel and detected frame/navigation/viewport changes discard real late pixels',async()=>{
      await pendingCapture('raceSource.session.cancel()','cancelled');
      await pendingCapture('pendingAbort.abort()','cancelled');
      await pendingCapture('captureAllowed=false','unavailable');
      await pendingCapture("history.pushState({c03:true},'',location.href)",'context-changed');
      await pendingCapture("document.querySelector('iframe').src='http://localhost:19563/frame?changed=1'",'context-changed');
      await pendingCapture('scrollTo(0,200)','context-changed');
      await isolated('scrollTo(0,0)');
      await pendingCapture('raceSource.dispose()','cancelled');
    });
    await runCase('background rejects a requesting-tab switch after real native acquisition',async()=>{
      await waitRate();
      await cdp('Runtime.addBinding',{name:'c03HostCaptured'},workerSession);
      await cdp('Runtime.evaluate',{expression:`globalThis.originalCapture=chrome.tabs.captureVisibleTab;chrome.tabs.captureVisibleTab=async(...args)=>{const data=await originalCapture.apply(chrome.tabs,args);await new Promise(resolve=>{globalThis.releaseHost=resolve;c03HostCaptured('tab-switch')});return data;}`,returnByValue:true},workerSession);
      const pending=captureVisual({kind:'viewport'});
      await waitEvent('Runtime.bindingCalled',p=>p.name==='c03HostCaptured'&&p.payload==='tab-switch');
      const other=await cdp('Target.createTarget',{url:'http://127.0.0.1:19563/other'});
      await cdp('Target.activateTarget',{targetId:other.targetId});
      await cdp('Runtime.evaluate',{expression:'releaseHost();chrome.tabs.captureVisibleTab=originalCapture'},workerSession);
      const result=await pending;assert.equal(result.ok,false);assert.equal(result.error.code,'context-changed');
      await cdp('Target.closeTarget',{targetId:other.targetId});await cdp('Target.activateTarget',{targetId});
    });
    await runCase('actual activeTab denial supplies no image and no expanded permission',async()=>{
      await waitRate();const other=await cdp('Target.createTarget',{url:'http://localhost:19563/denied'});
      await cdp('Target.activateTarget',{targetId:other.targetId});
      const denied=await cdp('Runtime.evaluate',{expression:`chrome.tabs.query({active:true,currentWindow:true}).then(async tabs=>{try{await chrome.tabs.captureVisibleTab(tabs[0].windowId,{format:'png'});return false;}catch{return true;}})`,awaitPromise:true,returnByValue:true},workerSession);
      assert.equal(denied.result.value,true);
      await cdp('Target.closeTarget',{targetId:other.targetId});await cdp('Target.activateTarget',{targetId});
    });
    await runCase('native screenshot control preserves draft and releases preview URL on close',async()=>{
      await new Promise(resolve=>setTimeout(resolve,650));
      await evaluate(`document.querySelector('#icomment-temporary-review').style.visibility=''`);
      await panelCall('textarea',"function(){this.value='C03 draft remains';}");
      await panelCall('[data-role=viewport]',"function(){this.click();}");
      assert.match(await waitStatus('已冻结截图'),/^已冻结截图/);
      assert.equal(await panelCall('textarea','function(){return this.value;}'),'C03 draft remains');
      assert.ok(await panelCall('[data-role=visual] img','function(){return this.decode().then(()=>this.naturalWidth>0);}'));
      assert.match(await readPanel('[data-role=visual-facts]'),/sha256/);
      await panelCall('[data-role=viewport]',"function(){this.click();}");
      assert.match(await waitStatus('unavailable'),/^unavailable/);
      assert.equal(await panelCall('textarea','function(){return this.value;}'),'C03 draft remains');
      assert.match(await readPanel('[data-role=visual-facts]'),/"state": "missing"/);
      await panelCall('[data-role=downgrade]','function(){this.click();}');
      assert.match(await readPanel('[data-role=status]'),/明确选择仅保留/);
      await panelCall('[data-role=region]','function(){this.click();}');
      assert.equal(await evaluate(`!!document.querySelector('[data-icomment-region]')`),true);
      await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27},sessionId);
      assert.equal(await evaluate(`!!document.querySelector('[data-icomment-region]')`),false);
      await waitRate();
      await panelCall('[data-role=mask]','function(){this.click();}');
      for(const [type,x,y] of [['mousePressed',50,75],['mouseMoved',150,105],['mouseReleased',150,105]]) await cdp('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1},sessionId);
      assert.match(await readPanel('[data-role=status]'),/已添加 1/);
      await panelCall('[data-role=region]','function(){this.click();}');
      for(const [type,x,y] of [['mousePressed',40,60],['mouseMoved',200,160],['mouseReleased',200,160]]) await cdp('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1},sessionId);
      assert.match(await waitStatus('已冻结截图'),/^已冻结截图/);
      assert.match(await readPanel('[data-role=visual-facts]'),/"redactions"/);
      assert.equal(await panelCall('[data-role=visual] img','function(){return this.decode().then(()=>this.naturalWidth);}'),320);
      const url=await panelCall('[data-role=visual] img','function(){return this.src;}');
      await panelCall('button:last-child','function(){this.click();}');
      assert.equal(await evaluate(`!!document.querySelector('#icomment-temporary-review')`),false);
      assert.equal(await isolated(`fetch(${JSON.stringify(url)}).then(()=>false,()=>true)`),true);
    });
    await runCase('top-document replacement destroys the pending caller and cannot publish old pixels',async()=>{
      await waitRate();
      await cdp('Runtime.evaluate',{expression:`chrome.tabs.captureVisibleTab=async(...args)=>{const data=await originalCapture.apply(chrome.tabs,args);await new Promise(resolve=>{globalThis.releaseHost=resolve;c03HostCaptured('document-replaced')});return data;}`,returnByValue:true},workerSession);
      const pending=captureVisual({kind:'viewport'}).then(value=>({value}),error=>({error:String(error)}));
      await waitEvent('Runtime.bindingCalled',p=>p.name==='c03HostCaptured'&&p.payload==='document-replaced');
      await cdp('Page.enable',{},sessionId);
      await cdp('Page.navigate',{url:'http://localhost:19563/new-document'},sessionId);
      await cdp('Runtime.evaluate',{expression:'releaseHost();chrome.tabs.captureVisibleTab=originalCapture'},workerSession);
      const ended=await pending;assert.ok(ended.error || ended.value?.ok===false,JSON.stringify(ended));
      await evaluate(`new Promise(resolve=>{if(document.readyState==='complete')resolve();else addEventListener('load',resolve,{once:true})})`);
      assert.equal(await evaluate(`!!document.querySelector('#icomment-temporary-review')`),false);
    });

    assert.equal(passedCases.length,process.env.BR_C03_CASE ? 1 : 11,'Every selected native case must pass before successful evidence is written');
    await writeFile(join(root,process.env.BR_C03_CASE ? 'evidence/focused-host-result.json' : 'evidence/host-result.json'),JSON.stringify({browser:version.product,artifact,passedCases},null,2));
  } finally {
    if (extension) await cdp('Extensions.uninstall', { id: extension.id }).catch(() => {});
    await cdp('Browser.close').catch(() => browser.kill('SIGTERM'));
    if (browser.exitCode === null) await once(browser, 'exit');
    server.closeAllConnections();
    await new Promise((resolveClose) => server.close(resolveClose));
    await rm(profile, { recursive: true, force: true });
    await writeFile(join(root, 'evidence/cleanup.json'), JSON.stringify({ chromeExited: browser.exitCode !== null, serverClosed: true, profileRemoved: true }));
  }
});
