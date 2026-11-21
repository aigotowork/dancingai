import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile, appendFile, mkdir, rm, cp, readdir } from 'node:fs/promises';
import { resolve, join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once, EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';

const root = process.env.WS_C03_PRIVATE_ROOT;
const casePattern = process.env.WS_C03_CASE_PATTERN ? new RegExp(process.env.WS_C03_CASE_PATTERN) : undefined;
const task = new URL('../../../../.controller/tasks/v1-migration/browser-host.md',import.meta.url);
const chromeBin = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const digest = value => createHash('sha256').update(value).digest('hex');
async function filesAt(directory, prefix='') {
  const output=[];
  for (const entry of await readdir(directory,{withFileTypes:true})) {
    const name=join(prefix,entry.name), path=join(directory,entry.name);
    if(entry.isDirectory()) output.push(...await filesAt(path,name));
    else if(entry.isFile()) output.push([name,digest(await readFile(path))]);
  }
  return output.sort(([a],[b])=>a.localeCompare(b));
}

// CDP transport follows the accepted native-host harness and owns only this Chrome's pipes.
function connect(browser) {
  let id=0, buffer=''; const pending=new Map(), events=[], incoming=new EventEmitter();
  browser.stderr.resume();
  browser.stdio[4].on('data',chunk=>{
    buffer+=chunk.toString(); let end;
    while((end=buffer.indexOf('\0'))!==-1) {
      const message=JSON.parse(buffer.slice(0,end)); buffer=buffer.slice(end+1);
      if(message.id) { const callback=pending.get(message.id); pending.delete(message.id); message.error?callback?.reject(new Error(JSON.stringify(message.error))):callback?.resolve(message.result); }
      else { events.push(message); incoming.emit(message.method,message); }
    }
  });
  const call=(method,params={},sessionId)=>new Promise((resolveCall,reject)=>{
    const requestId=++id, timer=setTimeout(()=>{pending.delete(requestId);reject(new Error(`CDP timeout: ${method}`));},12000);
    pending.set(requestId,{resolve:value=>{clearTimeout(timer);resolveCall(value);},reject:error=>{clearTimeout(timer);reject(error);}});
    browser.stdio[3].write(`${JSON.stringify({id:requestId,method,params,...(sessionId?{sessionId}:{})})}\0`);
  });
  const wait=(method,predicate,after=0)=>{
    const found=events.slice(after).find(event=>event.method===method&&predicate(event)); if(found)return Promise.resolve(found);
    return new Promise((resolveEvent,reject)=>{
      const timer=setTimeout(()=>{incoming.off(method,handler);reject(new Error(`Event timeout: ${method}`));},12000);
      function handler(event){if(predicate(event)){clearTimeout(timer);incoming.off(method,handler);resolveEvent(event);}}
      incoming.on(method,handler);
    });
  };
  return {call,wait,events};
}

test('WS-C03 actual published extension with actual page SDK', {skip:!root,timeout:180000}, async t=>{
  assert.match(resolve(root),/^\/tmp\/icomment-browser-wsc03-ravi-[a-zA-Z0-9-]+$/);
  const browserEntry=fileURLToPath(import.meta.resolve('@icomment/sources/browser'));
  const sdkEntry=fileURLToPath(import.meta.resolve('@icomment/sources/web-sdk'));
  const artifact=resolve(process.env.BROWSER_HOST_ARTIFACT_DIR), sdkDirectory=dirname(sdkEntry);
  const sourceDist=resolve(artifact,'..'), baseline=await filesAt(sourceDist);
  await mkdir(root,{mode:0o700});
  const profile=join(root,'profile'), copy=join(root,'extension');
  await cp(artifact,copy,{recursive:true,errorOnExist:true});
  const provenance={browserEntry,sdkEntry,artifactFiles:await filesAt(artifact),sdkFiles:await filesAt(sdkDirectory)};
  assert.deepEqual(await filesAt(copy),provenance.artifactFiles,'Byte-identical published extension copy');
  const manifest=JSON.parse(await readFile(join(copy,'manifest.json'),'utf8'));
  const fixture=await readFile(new URL('../../../../packages/capture/web-sdk/test/pages/browser-integration.html',import.meta.url));
  const sdkFiles=new Map();
  for(const [name] of provenance.sdkFiles) if(name.endsWith('.js')) sdkFiles.set(`/sdk/${name}`,await readFile(join(sdkDirectory,name)));
  const requests=[];
  const server=createServer((request,response)=>{
    requests.push({method:request.method,url:request.url,host:request.headers.host});
    const path=new URL(request.url,'http://localhost').pathname;
    response.setHeader('Cache-Control','no-store');
    if(sdkFiles.has(path)){response.setHeader('Content-Type','text/javascript; charset=utf-8');response.end(sdkFiles.get(path));}
    else if(path==='/frame'){response.setHeader('Content-Type','text/html; charset=utf-8');response.end('<!doctype html><button id="foreign">Foreign Pro</button>');}
    else if(path==='/plain'){response.setHeader('Content-Type','text/html; charset=utf-8');response.end('<!doctype html><title>Ordinary no-SDK page</title><button id="plain">Ordinary Pro</button>');}
    else if(['/','/reopened','/favicon.ico'].includes(path)){response.setHeader('Content-Type','text/html; charset=utf-8');response.end(path==='/favicon.ico'?'':fixture);}
    else {response.statusCode=404;response.end('Unowned route');}
  });
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  const port=server.address().port, origin=`http://127.0.0.1:${port}`;
  await appendFile(task,`\n- Allocated before host use: \`${root}\`; runner PID ${process.pid}; fixture ${origin}; CDP owned pipes (TCP port: none); published artifact copied byte-for-byte; no compilation.\n`);
  const browser=spawn(chromeBin,[`--user-data-dir=${profile}`,'--remote-debugging-pipe','--enable-unsafe-extension-debugging','--no-first-run','--no-default-browser-check','--disable-background-networking','about:blank'],{stdio:['ignore','ignore','pipe','pipe','pipe']});
  const resources={root,profile,extensionCopy:copy,runnerPid:process.pid,chromePid:browser.pid,fixturePort:port,cdp:'owned-pipe',debugPort:null};
  await writeFile(join(root,'resources.json'),JSON.stringify(resources,null,2));
  await appendFile(task,`- Host spawned for \`${basename(root)}\`: Chrome PID ${browser.pid}; fixture port ${port}; no debug listener.\n`);
  const {call,wait,events}=connect(browser), passed=[], failures=[], traces={}, selected=[], skipped=[];
  let extension,version,cleanup;
  const check=async(name,body)=>{
    if(casePattern&&!casePattern.test(name)){skipped.push(name);return;}
    selected.push(name);
    await t.test(name,async()=>{try{const value=await body();traces[name]=value;passed.push(name);}catch(error){failures.push({name,error:error.stack});throw error;}});
  };
  try {
    version=await call('Browser.getVersion');
    extension=await call('Extensions.loadUnpacked',{path:copy});
    const page=await call('Target.createTarget',{url:origin+'/'}), {sessionId}=await call('Target.attachToTarget',{targetId:page.targetId,flatten:true});
    await call('Runtime.enable',{},sessionId); await call('Page.enable',{},sessionId); await call('Network.enable',{},sessionId); await call('ServiceWorker.enable',{},sessionId);
    await wait('ServiceWorker.workerVersionUpdated',event=>event.params.versions.some(entry=>entry.scriptURL===`chrome-extension://${extension.id}/extension/background.js`&&entry.status==='activated'));
    const evaluate=async(expression,contextId)=>{
      const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,...(contextId?{contextId}:{})},sessionId);
      assert.equal(result.exceptionDetails,undefined,JSON.stringify(result.exceptionDetails));return result.result.value;
    };
    await evaluate(`new Promise(resolve=>document.readyState==='complete'?resolve():addEventListener('load',resolve,{once:true}))`);
    assert.equal(await evaluate('window.fixtureReady'),true,'The actual page SDK is loaded');
    await evaluate(`const range=document.createRange();range.selectNodeContents(document.querySelector('#b'));getSelection().removeAllRanges();getSelection().addRange(range);`);
    const tabs=await call('Target.getTargets',{filter:[{type:'tab',exclude:false},{exclude:true}]}), nativeTab=tabs.targetInfos.find(tab=>tab.url===origin+'/');
    assert.ok(nativeTab); await call('Extensions.triggerAction',{id:extension.id,targetId:nativeTab.targetId});
    const created=await wait('Runtime.executionContextCreated',event=>event.sessionId===sessionId&&(event.params.context.origin===`chrome-extension://${extension.id}`||event.params.context.name===extension.id));
    const contextId=created.params.context.id, isolated=expression=>evaluate(expression,contextId);
    assert.equal(await isolated('chrome.runtime.id'),extension.id);
    assert.equal(await isolated('typeof fixture'),'undefined','Page SDK handles do not cross into the isolated world');
    await isolated(`new Promise(resolve=>{if(document.querySelector('#icomment-temporary-review'))return resolve();const watch=new MutationObserver(()=>{if(document.querySelector('#icomment-temporary-review')){watch.disconnect();resolve();}});watch.observe(document,{childList:true,subtree:true});})`);
    const panelCall=async(selector,functionDeclaration,args=[])=>{
      const {root:tree}=await call('DOM.getDocument',{depth:-1,pierce:true},sessionId), nodes=[];
      const visit=node=>{nodes.push(node);for(const child of [...(node.children??[]),...(node.shadowRoots??[])])visit(child);};visit(tree);
      const host=nodes.find(node=>node.attributes?.includes('icomment-temporary-review'));assert.ok(host?.shadowRoots?.[0],'Loaded extension has native closed-shadow review panel');
      const {nodeId}=await call('DOM.querySelector',{nodeId:host.shadowRoots[0].nodeId,selector},sessionId);assert.ok(nodeId,selector);
      const {object}=await call('DOM.resolveNode',{nodeId},sessionId);
      const result=await call('Runtime.callFunctionOn',{objectId:object.objectId,functionDeclaration,arguments:args.map(value=>({value})),returnByValue:true,awaitPromise:true},sessionId);
      assert.equal(result.exceptionDetails,undefined,JSON.stringify(result.exceptionDetails));return result.result.value;
    };
    const waitPanel=prefix=>panelCall('[data-role=status]',`function(prefix){return new Promise(resolve=>{if(this.textContent.startsWith(prefix))return resolve(this.textContent);const observer=new MutationObserver(()=>{if(this.textContent.startsWith(prefix)){observer.disconnect();resolve(this.textContent);}});observer.observe(this,{childList:true,subtree:true});setTimeout(()=>{observer.disconnect();resolve(this.textContent);},4000);})}`,[prefix]);
    const closePanel=()=>panelCall('section',`function(){[...this.querySelectorAll('button')].find(button=>button.textContent==='关闭').click();}`);
    await check('native extension action consumes actual page publisher across isolated worlds',async()=>{
      assert.match(await waitPanel('已冻结'),/^已冻结/);
      const facts=await panelCall('[data-role=facts]','function(){return this.textContent;}');
      assert.match(facts,/wsc03-build-v1/);assert.match(facts,/pricing:plan-pro:purchase/);assert.match(facts,/app\/pricing\/PurchaseButton.tsx/);
      assert.equal(await evaluate("document.querySelector('#icomment-temporary-review').shadowRoot"),null);
      return {extensionId:extension.id,nativeAction:true,pageRegistryLoaded:true,isolatedRuntime:true,closedShadow:true};
    });
    await closePanel();
    const basis={
      association:{sourceId:'wsc03-controlled-source',resourceId:'wsc03-controlled-resource',sessionId:'wsc03-ravi-session',projectId:'wsc03-controlled-project'},
      target:{targetId:'wsc03-original-target',resourceId:'wsc03-controlled-resource',revisionId:'wsc03-original-v1',kind:'element',capturedLabel:'Saved v1 Pro',selectors:[{type:'dom',css:'.plan'},{type:'custom',provider:'icomment.web-identity',value:{stableId:'pricing:plan-pro:purchase',component:'PurchaseButton',buildId:'wsc03-build-v1'}}],sourceCapabilities:['dom','text-quote']},
      originalRevision:{revisionId:'wsc03-original-v1',resourceId:'wsc03-controlled-resource',sourceId:'wsc03-controlled-source',capturedAt:'2026-09-24T10:00:00.000Z',identity:{kind:'web',url:origin+'/',loadedAt:'2026-09-24T09:00:00.000Z',buildId:'wsc03-build-v1'},availability:'partial',gaps:[{code:'full-revision-unavailable',severity:'warning',canContinue:true,description:'Controlled original-v1 supplied fragment; no persisted history claim.'}]},
      evidence:[{kind:'inline-text',text:'Saved v1 Pro'}],workflow:'draft',
    };
    await isolated(`(async()=>{
      globalThis.api=await import(chrome.runtime.getURL('src/index.js'));
      globalThis.basis=${JSON.stringify(basis)};globalThis.originalBasis=JSON.stringify(basis);
      const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};freeze(basis);
      globalThis.policy={context:'selection',maxInlineBytes:16384,maxCaptureBytes:65536};globalThis.sources=[];
      globalThis.make=(extra={})=>{const source=api.createBrowserSource({document,artifact:{version:chrome.runtime.getManifest().version},isPagePermitted:()=>true,association:basis.association,...extra});sources.push(source);return source;};
      globalThis.request=()=>({target:basis.target,originalRevision:basis.originalRevision,representation:{kind:'current',context:{}}});
      globalThis.openRequest=(observation,key=observation.candidateFacts[1].candidateKey)=>({intent:'observed-candidate',target:basis.target,originalRevision:basis.originalRevision,observation,selection:{observationId:observation.observationId,candidateKey:key}});
      globalThis.choose=(source,observation,key)=>source.open(openRequest(observation,key));
      globalThis.capture=(source,id='b')=>source.capture({selection:{kind:'element',element:document.querySelector('#'+id)},policy});
    })()`);
    await check('ordinary no-SDK capture omits all prior identity and reports the exact fallback',async()=>{
      await evaluate('fixture.mount({sdk:false})');
      const result=await isolated(`(async()=>{const s=make();try{return await capture(s);}finally{s.dispose();}})()`);
      assert.equal(result.ok,true,JSON.stringify(result));assert.equal(result.value.revisionFacts[0].identity.buildId,undefined);
      assert.equal(result.value.targetFact.selectors.some(s=>s.provider==='icomment.web-identity'),false);
      assert.ok(result.value.gaps.some(gap=>/missing-sdk/.test(gap.description)));assert.doesNotMatch(JSON.stringify(result),/sourceRef|wsc03-build/);
      return result;
    });

    await check('a separate ordinary page has no SDK import and still captures through the native action',async()=>{
      const plain=await call('Target.createTarget',{url:origin+'/plain'}), attached=await call('Target.attachToTarget',{targetId:plain.targetId,flatten:true});
      try {
        await call('Runtime.enable',{},attached.sessionId);
        const pageEval=async(expression,plainContext)=>{
          const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,...(plainContext?{contextId:plainContext}:{})},attached.sessionId);
          assert.equal(result.exceptionDetails,undefined,JSON.stringify(result.exceptionDetails));return result.result.value;
        };
        await pageEval(`new Promise(resolve=>document.readyState==='complete'?resolve():addEventListener('load',resolve,{once:true}))`);
        await pageEval(`const range=document.createRange();range.selectNodeContents(document.querySelector('#plain'));getSelection().addRange(range);`);
        const all=await call('Target.getTargets',{filter:[{type:'tab',exclude:false},{exclude:true}]}), tab=all.targetInfos.find(item=>item.url===origin+'/plain');
        await call('Extensions.triggerAction',{id:extension.id,targetId:tab.targetId});
        const context=await wait('Runtime.executionContextCreated',event=>event.sessionId===attached.sessionId&&(event.params.context.name===extension.id||event.params.context.origin===`chrome-extension://${extension.id}`));
        const result=await pageEval(`(async()=>{const api=await import(chrome.runtime.getURL('src/index.js'));const source=api.createBrowserSource({document,isPagePermitted:()=>true,artifact:{version:chrome.runtime.getManifest().version}});try{return {sdkAbsent:!document.documentElement.hasAttribute('data-icomment-web-root'),pageScripts:document.scripts.length,capture:await source.capture({selection:{kind:'element',element:document.querySelector('#plain')},policy:{context:'selection',maxInlineBytes:16384,maxCaptureBytes:65536}})};}finally{source.dispose();}})()`,context.params.context.id);
        assert.equal(result.sdkAbsent,true);assert.equal(result.pageScripts,0);assert.equal(result.capture.ok,true);assert.ok(result.capture.value.gaps.some(gap=>/missing-sdk/.test(gap.description)));
        assert.equal(result.capture.value.revisionFacts[0].identity.buildId,undefined);return result;
      }finally{await call('Target.closeTarget',{targetId:plain.targetId});await call('Target.activateTarget',{targetId:page.targetId});}
    });
    await check('saved v1 remains frozen while full current A/B and reordered presentation explicitly open B',async()=>{
      await evaluate('fixture.mount()');
      const result=await isolated(`(async()=>{const s=make();let history;try{
        document.querySelector('#a').textContent='Saved v1 Pro';const saved=await capture(s,'a');if(!saved.ok)return saved;
        const before=JSON.stringify(saved.value);history=api.createBrowserHistory({kind:'local',facts:saved.value});document.querySelector('#a').textContent='Pro';
        const resolved=await s.resolve(request());if(!resolved.ok)return resolved;const observation=resolved.value,original=JSON.stringify(observation),display=[...observation.candidateFacts].reverse();
        const opened=await choose(s,observation,display[0].candidateKey),focus=document.activeElement.id,repeated=await choose(s,observation,display[0].candidateKey);
        return {saved,history:history.read(),resolved,opened,repeated,focus,observationUnchanged:JSON.stringify(observation)===original,savedUnchanged:JSON.stringify(saved.value)===before,frozen:Object.isFrozen(observation.candidateFacts),diagnostics:s.navigation.diagnostics()};
      }finally{history?.dispose();s.dispose();}})()`);
      assert.equal(result.resolved?.ok,true,JSON.stringify(result));assert.equal(result.history.text,'Saved v1 Pro');assert.equal(result.history.provenance,'local');
      const observation=result.resolved.value;assert.equal(observation.status,'ambiguous');assert.equal(observation.candidateFacts.length,2);
      assert.equal(new Set(observation.candidateFacts.map(candidate=>candidate.candidateKey)).size,2);
      assert.equal(new Set(observation.candidateFacts.map(candidate=>candidate.locators.find(locator=>locator.provider==='icomment.web-identity').value.instanceKey)).size,2);
      assert.ok(observation.candidateFacts.every(candidate=>candidate.revisionKey===observation.revisionFacts[0].revisionKey));
      assert.equal(result.opened.value.status,'opened');assert.equal(result.repeated.value.status,'opened');assert.equal(result.focus,'b');
      assert.equal(result.observationUnchanged,true);assert.equal(result.savedUnchanged,true);assert.equal(result.frozen,true);
      assert.equal(observation.validity.context.sourceId,basis.association.sourceId);assert.equal(observation.validity.context.frame,'top');return result;
    });
    await check('same-build remount and DOM reorder require a new observation and explicit instance choice',async()=>{
      const before=await evaluate('fixture.mount()');
      await isolated(`(async()=>{globalThis.remountSource=make();globalThis.remountObservation=(await remountSource.resolve(request())).value;})()`);
      const after=await evaluate(`fixture.replaceB();document.querySelector('#targets').prepend(document.querySelector('#b'));fixture.state()`);
      const result=await isolated(`(async()=>{try{
        const old=await choose(remountSource,remountObservation),fresh=await remountSource.resolve(request());if(!fresh.ok)return {old,fresh};
        const identity=api.readBrowserWebIdentity(document,{policy:api.BROWSER_IDENTITY_POLICY,isCurrent:()=>true}).entries.find(entry=>entry.element.id==='b').identity;
        const key=fresh.value.candidateFacts.find(candidate=>candidate.locators.some(locator=>locator.provider==='icomment.web-identity'&&locator.value.instanceKey===identity.instanceKey)).candidateKey;
        return {old,fresh,opened:await choose(remountSource,fresh.value,key),focus:document.activeElement.id};
      }finally{remountSource.dispose();}})()`);
      assert.notEqual(JSON.parse(before.nodes[1].descriptor).instanceKey,JSON.parse(after.nodes.find(n=>n.id==='b').descriptor).instanceKey);
      assert.equal(result.old.value.status,'selection-expired');assert.equal(result.fresh.value.candidateFacts.length,2);assert.equal(result.opened.value.status,'opened');assert.equal(result.focus,'b');return result;
    });
    await check('malformed, mixed, altered and foreign observations are invalid-input without a landing',async()=>{
      await evaluate('fixture.mount()');
      const result=await isolated(`(async()=>{const s=make(),foreign=make();try{
        const first=(await s.resolve(request())).value,second=(await s.resolve(request())).value;
        const changes={unknownKey:q=>q.selection.candidateKey='absent',crossAttempt:q=>q.selection.observationId=first.observationId,
          wrongTarget:q=>q.target.targetId='wrong-target',wrongRevision:q=>q.originalRevision.revisionId='wrong-revision',wrongSource:q=>q.originalRevision.sourceId='foreign-source',
          duplicateKeys:q=>q.observation.candidateFacts[1].candidateKey=q.observation.candidateFacts[0].candidateKey,missingRevision:q=>q.observation.revisionFacts=[],
          changedLocator:q=>q.observation.candidateFacts[1].locators[0]={type:'dom',css:'#a'},changedObservation:q=>q.observation.observedAt='2001-01-01T00:00:00.000Z',
          reorderedObservation:q=>q.observation.candidateFacts.reverse(),forgedValidity:q=>q.observation.validity.context.documentKey='page-claims-authority',
          missingCandidate:q=>q.observation.candidateFacts.pop(),unknownObservation:q=>{q.observation.observationId='forged';q.selection.observationId='forged';}};
        const results={};for(const [name,change] of Object.entries(changes)){const q=structuredClone(openRequest(second));change(q);results[name]=await s.open(q);}
        results.foreignHost=await choose(foreign,second);return {results,unchanged:JSON.stringify(basis)===originalBasis,diagnostics:s.navigation.diagnostics()};
      }finally{s.dispose();foreign.dispose();}})()`);
      for(const [name,value] of Object.entries(result.results))assert.equal(value.error?.code,'invalid-input',`${name}: ${JSON.stringify(value)}`);
      assert.equal(result.unchanged,true);assert.equal(result.diagnostics.highlighted,false);return result;
    });
    await check('real content node build generation session and association changes expire a formerly valid B',async()=>{
      const changes=[
        ['content','page',`document.querySelector('#b').textContent='Changed Pro'`],
        ['detached node','page',`document.querySelector('#b').remove()`],
        ['same-id remount','page','fixture.replaceB()'],
        ['build','page',`fixture.reregister({buildId:'wsc03-build-v2'})`],
        ['registration generation','page','fixture.reregister()'],
        ['publisher dispose','page','fixture.disposePublisher()'],
        ['registration dispose','page','fixture.disposeRegistration()'],
        ['same-URL navigation generation','page',`history.pushState({wsc03:true},'',location.href)`],
        ['capture session cancel','host','expiring.session.cancel()'],
        ['navigation cancel','host','expiring.navigation.cancel()'],
        ['review session switch','host',`expiring.navigation.setAssociation({...basis.association,sessionId:'other-session'})`],
        ['source switch','host',`expiring.navigation.setAssociation({...basis.association,sourceId:'other-source'})`],
        ['resource switch','host',`expiring.navigation.setAssociation({...basis.association,resourceId:'other-resource'})`],
        ['project switch','host',`expiring.navigation.setAssociation({...basis.association,projectId:'other-project'})`],
        ['permission revoked','host','permitted=false'],
        ['observation release','host','expiring.navigation.releaseObservation(expiringObservation.observationId)'],
        ['resolve signal abort','host','expiryAbort.abort()'],
        ['source dispose','host','expiring.dispose()'],
      ];
      const results=[];
      for(const [name,world,change] of changes){
        await evaluate('fixture.mount()');
        const before=await isolated(`(async()=>{globalThis.permitted=true;globalThis.expiryAbort=new AbortController();globalThis.expiring=make({isPagePermitted:()=>permitted});globalThis.expiringObservation=(await expiring.resolve({...request(),signal:expiryAbort.signal})).value;return await choose(expiring,expiringObservation);})()`);
        assert.equal(before.value.status,'opened',name);
        try {
          await (world==='page'?evaluate(change):isolated(change));
          const after=await isolated(`(async()=>({open:await choose(expiring,expiringObservation),diagnostics:expiring.navigation.diagnostics(),focus:document.activeElement.id}))()`);
          assert.equal(after.open.value?.status,'selection-expired',`${name}: ${JSON.stringify(after)}`);assert.equal(after.diagnostics.highlighted,false);assert.equal(after.diagnostics.liveLandings,0);assert.notEqual(after.focus,'a');results.push({name,before:before.value.status,...after});
        }finally{await isolated('expiring.dispose()');}
      }
      return results;
    });
    await check('actual publisher changes during capture and cancellation reject late work',async()=>{
      await evaluate('fixture.mount()');
      const result=await isolated(`(async()=>{const s=make();try{
        const pending=capture(s);document.dispatchEvent(new Event('wsc03-reregister'));const mixed=await pending;
        const abort=new AbortController(),cancel=s.capture({selection:{kind:'element',element:document.querySelector('#b')},policy,signal:abort.signal});abort.abort();
        const resolveAbort=new AbortController();resolveAbort.abort();const cancelledResolve=await s.resolve({...request(),signal:resolveAbort.signal});
        const r=await s.resolve(request());const cancelledOpen=await s.open({...openRequest(r.value),signal:resolveAbort.signal});
        return {mixed,cancelledCapture:await cancel,cancelledResolve,cancelledOpen};
      }finally{s.dispose();}})()`);
      assert.equal(result.mixed.error.code,'context-changed');for(const name of ['cancelledCapture','cancelledResolve','cancelledOpen'])assert.equal(result[name].error.code,'cancelled');return result;
    });
    await check('unknown protocol malformed descriptors mixed generations and finite budgets fall back honestly',async()=>{
      const mutations=[
        ['unknown major',`const root=JSON.parse(document.documentElement.getAttribute('data-icomment-web-root'));root.schemaVersion=99;document.documentElement.setAttribute('data-icomment-web-root',JSON.stringify(root));`,'unsupported-protocol'],
        ['malformed root',`document.documentElement.setAttribute('data-icomment-web-root','{bad JSON');`,'invalid-input'],
        ['malformed node',`document.querySelector('#b').setAttribute('data-icomment-web-node','{bad JSON');`,'invalid-input'],
        ['mixed generation',`const node=JSON.parse(document.querySelector('#b').getAttribute('data-icomment-web-node'));node.generation++;document.querySelector('#b').setAttribute('data-icomment-web-node',JSON.stringify(node));`,'context-changed'],
        ['foreign registration',`const node=JSON.parse(document.querySelector('#b').getAttribute('data-icomment-web-node'));node.registrationKey='foreign-registration';document.querySelector('#b').setAttribute('data-icomment-web-node',JSON.stringify(node));`,'context-changed'],
        ['root updating',`const root=JSON.parse(document.documentElement.getAttribute('data-icomment-web-root'));root.state='updating';document.documentElement.setAttribute('data-icomment-web-root',JSON.stringify(root));`,'context-changed'],
      ];
      const results=[];
      for(const [name,change,reason] of mutations){
        await evaluate('fixture.mount()');await evaluate(`(()=>{${change}})()`);
        const result=await isolated(`(async()=>{const s=make();try{return {read:api.readBrowserWebIdentity(document,{policy:api.BROWSER_IDENTITY_POLICY,isCurrent:()=>true}).result,capture:await capture(s)};}finally{s.dispose();}})()`);
        assert.equal(result.read.status,'unavailable',name);assert.equal(result.read.reason,reason,name);assert.equal(result.capture.ok,true,name);
        assert.equal(result.capture.value.revisionFacts[0].identity.buildId,undefined,name);assert.equal(result.capture.value.targetFact.selectors.some(selector=>selector.provider==='icomment.web-identity'),false,name);
        assert.ok(result.capture.value.gaps.some(gap=>gap.description.includes(reason)),name);results.push({name,...result});
      }
      await evaluate('fixture.mount()');
      const bounded=await isolated(`(async()=>{const s=make({identityPolicy:{...api.BROWSER_IDENTITY_POLICY,maxCandidates:1}});try{
        return {read:api.readBrowserWebIdentity(document,{policy:{...api.BROWSER_IDENTITY_POLICY,maxCandidates:1},isCurrent:()=>true}).result,
          resolution:await s.resolve(request()),rootBudget:api.readBrowserWebIdentity(document,{policy:{...api.BROWSER_IDENTITY_POLICY,maxRootBytes:16},isCurrent:()=>true}).result,
          captureBudget:await s.capture({selection:{kind:'element',element:document.querySelector('#b')},policy:{...policy,maxCaptureBytes:64}})};
      }finally{s.dispose();}})()`);
      assert.equal(bounded.read.status,'available');assert.equal(bounded.read.completeness,'incomplete');assert.equal(bounded.resolution.error.code,'invalid-input');assert.equal(bounded.rootBudget.reason,'budget-exceeded');assert.equal(bounded.captureBudget.error.code,'invalid-input');
      return {results,bounded};
    });
    await check('foreign DOM ownership closed shadow and frame roots cannot supply top-document authority',async()=>{
      await evaluate(`fixture.mount({projectKey:'untrusted-page-project'})`);
      const result=await isolated(`(async()=>{const s=make(),frame=document.querySelector('#same-frame'),foreign=frame.contentDocument;
        const shadowHost=document.createElement('div');document.body.append(shadowHost);const shadow=shadowHost.attachShadow({mode:'closed'}),button=document.createElement('button');button.textContent='Hidden Pro';shadow.append(button);
        try{const foreignNode=api.readBrowserWebIdentity(document,{policy:api.BROWSER_IDENTITY_POLICY,isCurrent:()=>true},[foreign.querySelector('#foreign')]);
          const foreignRoot=api.readBrowserWebIdentity(foreign,{policy:api.BROWSER_IDENTITY_POLICY,isCurrent:()=>true});
          const foreignSource=make({document:foreign}),foreignResolution=await foreignSource.resolve(request());foreignSource.dispose();
          const shadowCapture=await s.capture({selection:{kind:'element',element:button},policy}),frameCapture=await s.capture({selection:{kind:'element',element:foreign.querySelector('#foreign')},policy});
          const resolved=await s.resolve(request());return {foreignNode:foreignNode.result,foreignRoot:foreignRoot.result,foreignResolution,shadowCapture,frameCapture,
            inaccessibleFrame:document.querySelector('#foreign-frame').contentDocument===null,association:resolved.value?.validity.context};
        }finally{s.dispose();shadowHost.remove();}})()`);
      assert.equal(result.foreignNode.reason,'context-changed');assert.equal(result.foreignRoot.reason,'context-changed');assert.equal(result.foreignResolution.error.code,'unavailable');
      assert.equal(result.shadowCapture.ok,false);assert.equal(result.frameCapture.ok,false);assert.equal(result.inaccessibleFrame,true);
      assert.equal(result.association.projectId,basis.association.projectId);assert.equal(result.association.sourceId,basis.association.sourceId);return result;
    });
    await check('unmounted identity returns not-found and a changed build never promises exact',async()=>{
      await evaluate('fixture.mount()');
      await isolated(`(async()=>{globalThis.missingSource=make();globalThis.missingObservation=(await missingSource.resolve(request())).value;})()`);
      try {
        await evaluate('fixture.mount({count:0})');
        const missing=await isolated(`(async()=>({open:await choose(missingSource,missingObservation),resolve:await missingSource.resolve(request())}))()`);
        assert.equal(missing.open.value.status,'selection-expired');assert.equal(missing.resolve.value.status,'not-found');assert.equal(missing.resolve.value.candidateFacts.length,0);
        await evaluate(`fixture.mount({buildId:'wsc03-build-v2',count:1})`);
        const changed=await isolated('missingSource.resolve(request())');assert.equal(changed.value.status,'candidate');assert.equal(changed.value.revisionFacts[0].identity.buildId,'wsc03-build-v2');return {missing,changed};
      }finally{await isolated('missingSource.dispose()');}
    });
    await check('canonical compatibility validates complete preassigned fixture bindings and preserves history forms',async()=>{
      await evaluate('fixture.mount()');
      const result=await isolated(`(async()=>{const history=api.createBrowserHistory({kind:'authorized',target:basis.target,revision:basis.originalRevision,evidence:[{status:'available',ref:{evidenceId:'wsc03-controlled-history-evidence',revisionId:basis.originalRevision.revisionId},content:{kind:'inline-text',text:'Saved v1 Pro'}}],scope:'fragment',gaps:[]});const s=make({history});try{
        const observed=(await s.resolve(request())).value,{revisionKey,...fact}=observed.revisionFacts[0];
        const revision={...fact,revisionId:'wsc03-canonical-fixture-revision',sourceId:basis.association.sourceId,resourceId:basis.target.resourceId};
        const resolution={resolutionId:'wsc03-canonical-fixture-resolution',targetId:basis.target.targetId,status:observed.status,resolvedRevisionId:revision.revisionId,resolvedAt:observed.observedAt,resolverSourceId:revision.sourceId,
          candidates:observed.candidateFacts.map(({candidateKey,revisionKey,...value},index)=>({...value,candidateId:['wsc03-canonical-fixture-A','wsc03-canonical-fixture-B'][index],resourceId:revision.resourceId,revisionId:revision.revisionId}))};
        const q={intent:'candidate',target:basis.target,revision,resolution,selection:{resolutionId:resolution.resolutionId,candidateId:resolution.candidates[1].candidateId},validity:observed.validity,
          observationBinding:{observationId:observed.observationId,resolutionId:resolution.resolutionId,revisionBindings:[{revisionKey,revisionId:revision.revisionId}],candidateBindings:observed.candidateFacts.map((candidate,index)=>({candidateKey:candidate.candidateKey,candidateId:resolution.candidates[index].candidateId}))}};
        const opened=await s.open(q),focus=document.activeElement.id,invalid=[];
        for(const change of [q=>q.observationBinding.candidateBindings.pop(),q=>q.observationBinding.revisionBindings=[],q=>q.resolution.candidates[1].locators[0]={type:'dom',css:'#a'},q=>q.revision.identity.buildId='forged-build',q=>q.validity.context.documentKey='foreign-document',q=>q.selection.candidateId='absent']){const bad=structuredClone(q);change(bad);invalid.push(await s.open(bad));}
        const historical=await s.open({intent:'historical',target:basis.target,revision:basis.originalRevision}),current=await s.open({intent:'current-resource',target:basis.target,revision:basis.originalRevision});
        const unprovided=make();const unavailable=await unprovided.open({intent:'historical',target:basis.target,revision:basis.originalRevision});unprovided.dispose();
        return {opened,focus,invalid,historical,current,unavailable,historicalViewAttached:!!document.querySelector('[data-icomment-history="frozen"]'),history:history.read(),unchanged:JSON.stringify(basis)===originalBasis};
      }finally{s.dispose();history.dispose();}})()`);
      assert.equal(result.opened.value.status,'opened');assert.equal(result.focus,'b');assert.ok(result.invalid.every(value=>value.error?.code==='invalid-input'));
      assert.equal(result.historical.value.representation,'historical');assert.equal(result.historical.value.status,'presented');assert.equal(result.historicalViewAttached,true);
      assert.equal(await isolated(`!!document.querySelector('[data-icomment-history="frozen"]')`),false,'Disposed compatibility caller releases its actual historical view');
      assert.equal(result.history.text,'Saved v1 Pro');assert.equal(result.history.provenance,'authorized');
      assert.equal(result.current.value.status,'opened');assert.equal(result.current.value.targetLocated,false);assert.equal(result.unavailable.value.status,'unavailable');assert.equal(result.unchanged,true);return result;
    });
    await check('native review retains draft history and explicit B selection then shows genuine expiry',async()=>{
      await evaluate('fixture.mount()');
      await isolated(`const selection=getSelection(),range=document.createRange();range.selectNodeContents(document.querySelector('#b'));selection.removeAllRanges();selection.addRange(range);api.startBrowserReview(document,{version:chrome.runtime.getManifest().version},basis);`);
      try {
        assert.match(await waitPanel('已冻结'),/^已冻结/);await panelCall('textarea',`function(){this.value='WS-C03 unsaved review draft';}`);
        await panelCall('[data-role=history]','function(){this.click();}');assert.match(await panelCall('[data-role=history-content]','function(){return this.textContent;}'),/冻结本机片段（未持久化）/);
        await panelCall('[data-role=resolve]','function(){this.click();}');assert.match(await waitPanel('ambiguous'),/^ambiguous/);
        await panelCall('[data-role=reverse]','function(){this.click();}');assert.equal(await panelCall('[data-role=candidates] button','function(){return this.dataset.candidate;}'),'landing-2');
        await panelCall('[data-role=candidates] button','function(){this.click();}');assert.match(await waitPanel('opened'),/^opened/);assert.equal(await isolated('document.activeElement.id'),'b');
        await evaluate('fixture.reregister()');await panelCall('[data-role=candidates] button','function(){this.click();}');const expired=await waitPanel('selection-expired');assert.match(expired,/^selection-expired/);
        assert.equal(await panelCall('textarea','function(){return this.value;}'),'WS-C03 unsaved review draft');return {opened:'B',expired,draftPreserved:true};
      }finally{await closePanel();assert.equal(await isolated(`!document.querySelector('#icomment-temporary-review')&&CSS.highlights.size===0`),true);}
    });
    await check('real document-root replacement expires B and removes every retained landing',async()=>{
      await evaluate('fixture.mount()');
      const result=await isolated(`(async()=>{const s=make();try{const observed=(await s.resolve(request())).value;const opened=await choose(s,observed);document.documentElement.replaceWith(document.documentElement.cloneNode(true));return {opened,expired:await choose(s,observed),diagnostics:s.navigation.diagnostics()};}finally{s.dispose();}})()`);
      assert.equal(result.opened.value.status,'opened');assert.equal(result.expired.value.status,'selection-expired');assert.equal(result.diagnostics.liveLandings,0);assert.equal(result.diagnostics.highlighted,false);return result;
    });

    const final=await isolated(`sources.forEach(s=>s.dispose());({basisUnchanged:JSON.stringify(basis)===originalBasis,diagnostics:sources.map(s=>s.navigation.diagnostics()),highlights:CSS.highlights.size})`);
    assert.equal(final.basisUnchanged,true);assert.equal(final.highlights,0);assert.ok(final.diagnostics.every(d=>d.listeners===0&&d.liveLandings===0&&d.liveObservations===0&&!d.highlighted));
    await evaluate('fixture.mount();fixture.dispose()');
    const pageState=await evaluate('fixture.state()');assert.deepEqual(pageState.counters,{clicks:0,submissions:0,storageWrites:0,databaseOpens:0});
    assert.equal(pageState.root,null);assert.ok(pageState.nodes.every(node=>node.descriptor===null));
    assert.ok(requests.every(request=>request.method==='GET'&&(['/','/frame','/plain','/reopened','/favicon.ico'].includes(new URL(request.url,origin).pathname)||sdkFiles.has(new URL(request.url,origin).pathname))));
    const network=events.filter(event=>event.sessionId===sessionId&&event.method==='Network.requestWillBeSent').map(event=>event.params.request);
    assert.ok(network.every(request=>request.method==='GET'&&[origin,`http://localhost:${port}`,`chrome-extension://${extension.id}`].some(prefix=>request.url.startsWith(prefix+'/'))),'Only owned fixture/public-module transport occurs');
    assert.deepEqual(manifest.permissions,['activeTab','scripting'],'No business-storage permission is granted');
    traces.final={...final,pageState,requests};
    await check('real cross-document navigation destroys old host and rejects its observation in the new document',async()=>{
      await evaluate('fixture.mount()');
      const saved=await isolated(`(async()=>{globalThis.ending=make();globalThis.last=(await ending.resolve(request())).value;const opened=await choose(ending,last);return {observation:last,opened};})()`);
      assert.equal(saved.opened.value.status,'opened');
      const checkpoint=events.length;
      await call('Page.navigate',{url:origin+'/reopened?sdk=none'},sessionId);
      await wait('Runtime.executionContextsCleared',event=>event.sessionId===sessionId,checkpoint);
      await assert.rejects(call('Runtime.evaluate',{expression:'ending.navigation.diagnostics()',contextId,returnByValue:true},sessionId),/context|Context/);
      await evaluate(`new Promise(resolve=>document.readyState==='complete'?resolve():addEventListener('load',resolve,{once:true}))`);
      assert.equal(await evaluate(`!document.querySelector('#icomment-temporary-review')&&CSS.highlights.size===0&&!document.documentElement.hasAttribute('data-icomment-web-root')`),true);
      const all=await call('Target.getTargets',{filter:[{type:'tab',exclude:false},{exclude:true}]}), tab=all.targetInfos.find(item=>item.url===origin+'/reopened?sdk=none');
      await call('Extensions.triggerAction',{id:extension.id,targetId:tab.targetId});
      const fresh=await wait('Runtime.executionContextCreated',event=>event.sessionId===sessionId&&(event.params.context.name===extension.id||event.params.context.origin===`chrome-extension://${extension.id}`),checkpoint);
      const replay={intent:'observed-candidate',target:basis.target,originalRevision:basis.originalRevision,observation:saved.observation,selection:{observationId:saved.observation.observationId,candidateKey:saved.observation.candidateFacts[1].candidateKey}};
      const foreign=await evaluate(`(async()=>{const api=await import(chrome.runtime.getURL('src/index.js'));const source=api.createBrowserSource({document,isPagePermitted:()=>true,artifact:{version:chrome.runtime.getManifest().version},association:${JSON.stringify(basis.association)}});try{return await source.open(${JSON.stringify(replay)});}finally{source.dispose();}})()`,fresh.params.context.id);
      assert.equal(foreign.error.code,'invalid-input','New document never owns a caller-transplanted old observation');
      await evaluate(`new Promise(resolve=>{if(document.querySelector('#icomment-temporary-review'))return resolve();const watch=new MutationObserver(()=>{if(document.querySelector('#icomment-temporary-review')){watch.disconnect();resolve();}});watch.observe(document,{childList:true,subtree:true});})`);
      await closePanel();await evaluate('fixture.dispose()');return {openedBeforeNavigation:saved.opened,oldContextDestroyed:true,newDocumentHasNoStaleHighlight:true,foreign};
    });
    assert.equal(selected.length+skipped.length,15,'The full integration matrix remains enumerated');
    assert.ok(selected.length>0,'A focused pattern must select an actual case');assert.equal(passed.length,selected.length,'Every selected case must pass');
  } catch(error) {
    failures.push({name:'host orchestration',error:error.stack});throw error;
  } finally {
    if(extension)await call('Extensions.uninstall',{id:extension.id}).catch(()=>{});
    await call('Browser.close').catch(()=>browser.kill('SIGTERM'));
    if(browser.exitCode===null)await once(browser,'exit');
    server.closeAllConnections();await new Promise(done=>server.close(done));
    await rm(profile,{recursive:true,force:true});await rm(copy,{recursive:true,force:true});
    const finalFiles=await filesAt(sourceDist),unselected=files=>files.filter(([name])=>!name.startsWith('browser/'));
    cleanup={chromeExited:browser.exitCode!==null,serverClosed:!server.listening,profileRemoved:true,extensionCopyRemoved:true,sourceDistUnchanged:JSON.stringify(finalFiles)===JSON.stringify(baseline),unselectedOutputUnchanged:JSON.stringify(unselected(finalFiles))===JSON.stringify(unselected(baseline))};
    const report={resources,versions:{node:process.version,browser:version?.product,protocol:version?.protocolVersion,extension:manifest.version,sdkDescriptor:1,sourceContract:'1.1'},provenance,sourceDistBefore:baseline,sourceDistAfter:finalFiles,selected,skipped,passed,failures,traces,cleanup};
    await writeFile(join(root,'result.json'),JSON.stringify(report,null,2));
    await appendFile(task,`- Run result \`${basename(root)}\`: ${passed.length} cases passed; ${failures.length} failed; Chrome PID ${browser.pid} exited=${cleanup.chromeExited}; listener closed=${cleanup.serverClosed}; profile/copy removed=true; accepted Sources output unchanged=${cleanup.sourceDistUnchanged}. Exact run record: \`${join(root,'result.json')}\`.\n`);
    assert.ok(cleanup.chromeExited&&cleanup.serverClosed&&cleanup.unselectedOutputUnchanged,'Owned resource cleanup and unselected accepted outputs');
  }
});
