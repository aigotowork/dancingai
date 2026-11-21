import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { once, EventEmitter } from 'node:events';

const root = process.env.BR_C02_PRIVATE_ROOT, artifact = process.env.BROWSER_ARTIFACT_DIR;
const historyOnly = process.env.BR_C02_HISTORY_ONLY === '1';
const chromeBin = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

test('actual published Chrome extension: retained local navigation and bounded descriptor reader', { skip: !root || !artifact, timeout: 90000 }, async t => {
  assert.equal(resolve(root), '/tmp/icomment-br-c02local-hemu-20260924-01');
  const profile = join(root, 'profile'); await mkdir(profile, { mode: 0o700 });
  const fixture = await readFile(new URL('../../../../packages/capture/browser/test/fixtures/repeated-targets.html', import.meta.url));
  const server = createServer((request, response) => { response.setHeader('Content-Type', 'text/html; charset=utf-8'); response.end(request.url === '/frame' ? '<p>Unsupported frame-local target</p>' : fixture); });
  server.listen(19642, '127.0.0.1'); await once(server, 'listening');
  const browser = spawn(chromeBin, [`--user-data-dir=${profile}`, '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  const resources = { root, artifact: resolve(artifact), profile, runnerPid: process.pid, chromePid: browser.pid, fixturePort: 19642, cdp: 'owned-pipe', debugPort19643Unused: true };
  await writeFile(join(root, 'evidence/host-resources.json'), JSON.stringify(resources, null, 2));
  let id = 0, buffer = ''; const pending = new Map(), events = [], incoming = new EventEmitter();
  browser.stderr.resume();
  browser.stdio[4].on('data', chunk => {
    buffer += chunk.toString(); let end;
    while ((end = buffer.indexOf('\0')) !== -1) {
      const message = JSON.parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1);
      if (message.id) { const callback = pending.get(message.id); pending.delete(message.id); message.error ? callback?.reject(new Error(JSON.stringify(message.error))) : callback?.resolve(message.result); }
      else { events.push(message); incoming.emit(message.method, message); }
    }
  });
  const cdp = (method, params = {}, sessionId) => new Promise((resolveCall, reject) => {
    const requestId = ++id, timer = setTimeout(() => { pending.delete(requestId); reject(new Error(`CDP timeout: ${method}`)); }, 8000);
    pending.set(requestId, { resolve: value => { clearTimeout(timer); resolveCall(value); }, reject: error => { clearTimeout(timer); reject(error); } });
    browser.stdio[3].write(`${JSON.stringify({ id: requestId, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
  });
  const waitEvent = (method, predicate) => {
    const found = events.find(event => event.method === method && predicate(event)); if (found) return Promise.resolve(found);
    return new Promise((resolveEvent, reject) => {
      const timer = setTimeout(() => { incoming.off(method, handler); reject(new Error(`Event timeout: ${method}`)); }, 8000);
      function handler(event) { if (predicate(event)) { clearTimeout(timer); incoming.off(method, handler); resolveEvent(event); } }
      incoming.on(method, handler);
    });
  };
  let extension, version; const passed = [];
  const check = (name, body) => historyOnly && !name.startsWith('supplied authorized history') ? undefined : t.test(name, async () => { await body(); passed.push(name); });
  try {
    version = await cdp('Browser.getVersion'); extension = await cdp('Extensions.loadUnpacked', { path: resolve(artifact) });
    const page = await cdp('Target.createTarget', { url: 'http://127.0.0.1:19642/' });
    const { sessionId } = await cdp('Target.attachToTarget', { targetId: page.targetId, flatten: true });
    await cdp('Runtime.enable', {}, sessionId); await cdp('Page.enable', {}, sessionId); await cdp('ServiceWorker.enable', {}, sessionId);
    await waitEvent('ServiceWorker.workerVersionUpdated', event => event.params.versions.some(entry => entry.scriptURL === `chrome-extension://${extension.id}/extension/background.js` && entry.status === 'activated'));
    const evaluate = async (expression, contextId) => {
      const output = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, ...(contextId ? { contextId } : {}) }, sessionId);
      assert.equal(output.exceptionDetails, undefined, JSON.stringify(output.exceptionDetails)); return output.result.value;
    };
    await evaluate(`new Promise(resolve => document.readyState==='complete'?resolve():addEventListener('load',resolve,{once:true}))`);
    const tabs = await cdp('Target.getTargets', { filter: [{ type: 'tab', exclude: false }, { exclude: true }] });
    const nativeTab = tabs.targetInfos.find(tab => tab.url === 'http://127.0.0.1:19642/'); assert.ok(nativeTab);
    await cdp('Extensions.triggerAction', { id: extension.id, targetId: nativeTab.targetId });
    const created = await waitEvent('Runtime.executionContextCreated', event => event.sessionId === sessionId && (event.params.context.origin === `chrome-extension://${extension.id}` || event.params.context.name === extension.id));
    const contextId = created.params.context.id, isolated = expression => evaluate(expression, contextId);
    assert.equal(await isolated('chrome.runtime.id'), extension.id, 'Real extension isolated world owns the callable');
    await isolated(`new Promise(resolve => { if(document.querySelector('#icomment-temporary-review')) return resolve(); const watch=new MutationObserver(()=>{if(document.querySelector('#icomment-temporary-review')){watch.disconnect();resolve();}});watch.observe(document,{childList:true,subtree:true});setTimeout(()=>{watch.disconnect();resolve();},5000); })`);
    async function panelCall(selector, functionDeclaration, args = []) {
      const tree = await cdp('DOM.getDocument', { depth: -1, pierce: true }, sessionId), nodes = [];
      const visit = node => { nodes.push(node); for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? [])]) visit(child); }; visit(tree.root);
      const host = nodes.find(node => node.attributes?.includes('icomment-temporary-review')); assert.ok(host?.shadowRoots?.[0], 'Actual native panel exists');
      const { nodeId } = await cdp('DOM.querySelector', { nodeId: host.shadowRoots[0].nodeId, selector }, sessionId); assert.ok(nodeId, selector);
      const { object } = await cdp('DOM.resolveNode', { nodeId }, sessionId);
      const result = await cdp('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration, arguments: args.map(value => ({ value })), returnByValue: true, awaitPromise: true }, sessionId);
      assert.equal(result.exceptionDetails, undefined, JSON.stringify(result.exceptionDetails)); return result.result.value;
    }
    await panelCall('section', `function(){[...this.querySelectorAll('button')].find(button=>button.textContent==='关闭').click();}`);
    await isolated(`(async()=>{
      globalThis.api=await import(chrome.runtime.getURL('src/index.js'));
      globalThis.basis=JSON.parse(document.querySelector('#basis').textContent);
      globalThis.policy={context:'selection',maxInlineBytes:16384,maxCaptureBytes:65536};
      globalThis.make=(extra={})=>api.createBrowserSource({document,artifact:{version:chrome.runtime.getManifest().version},isPagePermitted:()=>true,association:basis.association,...extra});
      globalThis.request=()=>({...basis,representation:{kind:'current',context:{}}});
      globalThis.choose=(source,observation,key=observation.candidateFacts[1].candidateKey)=>source.open({intent:'observed-candidate',target:basis.target,originalRevision:basis.originalRevision,observation,selection:{observationId:observation.observationId,candidateKey:key}});
      globalThis.reset=()=>{document.documentElement.removeAttribute('data-icomment-web-root');document.querySelector('#targets').innerHTML='<button id="a" class="plan" role="button" data-testid="plan">Pro</button><div class="gap"></div><button id="b" class="plan" role="button" data-testid="plan">Pro</button>';};
    })()`);

    await check('public capture keeps frozen local-v1 independently from current complete A/B and explicit B', async () => {
      const result = await isolated(`(async()=>{reset();const source=make();try{
        document.querySelector('#a').textContent='saved-local-v1'; const saved=await source.capture({selection:{kind:'element',element:document.querySelector('#a')},policy});if(!saved.ok)return saved;
        const history=api.createBrowserHistory({kind:'local',facts:saved.value});document.querySelector('#a').textContent='Pro';
        const resolution=await source.resolve(request());if(!resolution.ok)return resolution;const original=JSON.stringify(resolution.value), display=[...resolution.value.candidateFacts].reverse();
        const opened=await choose(source,resolution.value,display[0].candidateKey);const out={history:history.read(),resolution,opened,focus:document.activeElement.id,unchanged:JSON.stringify(resolution.value)===original,frozen:Object.isFrozen(resolution.value.candidateFacts),diagnostics:source.navigation.diagnostics()};history.dispose();return out;
      }finally{source.dispose();}})()`);
      assert.equal(result.resolution?.ok, true, JSON.stringify(result)); assert.equal(result.history.text, 'saved-local-v1'); assert.equal(result.history.provenance, 'local');
      assert.equal(result.resolution.value.status, 'ambiguous'); assert.equal(result.resolution.value.candidateFacts.length, 2); assert.ok(result.resolution.value.candidateFacts.every(candidate => candidate.locators.length >= 4));
      assert.equal(result.opened.value.status, 'opened'); assert.equal(result.focus, 'b'); assert.equal(result.unchanged, true); assert.equal(result.frozen, true); assert.equal(result.diagnostics.highlighted, true);
    });
    await check('actual retained host rejects forged, cross-attempt, wrong-target and incomplete observations', async () => {
      const result = await isolated(`(async()=>{reset();const source=make(),foreign=make();try{
        const r=await source.resolve(request()), observation=r.value, original=JSON.stringify(basis);if(!r.ok)return r;
        const changes=[r=>r.selection.candidateKey='missing',r=>r.selection.observationId='other',r=>r.observation.candidateFacts[1].candidateKey=r.observation.candidateFacts[0].candidateKey,r=>r.observation.revisionFacts=[],r=>r.target.targetId='other',r=>r.originalRevision.sourceId='other',r=>r.observation.candidateFacts[1].locators[0].css='#a',r=>r.observation.candidateFacts.reverse()];
        const results=[];for(const change of changes){const q=structuredClone({intent:'observed-candidate',target:basis.target,originalRevision:basis.originalRevision,observation,selection:{observationId:observation.observationId,candidateKey:observation.candidateFacts[1].candidateKey}});change(q);results.push(await source.open(q));}
        results.push(await choose(foreign,observation));return {results,unchanged:JSON.stringify(basis)===original,diagnostics:source.navigation.diagnostics()};
      }finally{source.dispose();foreign.dispose();}})()`);
      assert.ok(result.results?.every(item => !item.ok && item.error.code === 'invalid-input'), JSON.stringify(result)); assert.equal(result.unchanged, true); assert.equal(result.diagnostics.highlighted, false);
    });
    await check('supplied authorized history opens a real independent frozen view and releases only owned presentation resources', async () => {
      const result = await isolated(`(async()=>{reset();const supplied=api.createBrowserHistory({kind:'authorized',target:basis.target,revision:basis.originalRevision,evidence:[{status:'available',ref:{evidenceId:'controlled-history-evidence',revisionId:basis.originalRevision.revisionId},content:{kind:'inline-text',text:'authorized frozen original v1'}}],scope:'fragment',gaps:basis.originalRevision.gaps});const source=make({history:supplied});try{const original=JSON.stringify(basis);const opened=await source.open({intent:'historical',target:basis.target,revision:basis.originalRevision});const displayed=!!document.querySelector('[data-icomment-history=frozen]');document.querySelector('#a').textContent='current changed later';const frozen=supplied.read().text;source.dispose();return {opened,displayed,frozen,viewReleased:!document.querySelector('[data-icomment-history=frozen]'),callerHistoryRetained:supplied.read().text,unchanged:JSON.stringify(basis)===original};}finally{source.dispose();supplied.dispose();reset();}})()`);
      assert.equal(result.opened.value.status, 'presented'); assert.equal(result.displayed, true); assert.equal(result.frozen, 'authorized frozen original v1'); assert.equal(result.viewReleased, true); assert.equal(result.callerHistoryRetained, result.frozen); assert.equal(result.unchanged, true);
    });
    await check('content, replacement, detachment, same-URL generation, session, project, release and disposal expire B', async () => {
      const result = await isolated(`(async()=>{const cases=[s=>document.querySelector('#b').textContent='changed',s=>document.querySelector('#b').remove(),s=>document.querySelector('#b').replaceWith(document.querySelector('#b').cloneNode(true)),s=>history.pushState({},'',location.href),s=>s.session.cancel(),s=>s.navigation.setAssociation({...basis.association,sessionId:'other-session'}),s=>s.navigation.setAssociation({...basis.association,projectId:'other-project'}),s=>s.navigation.releaseObservation(globalThis.observation.observationId),s=>s.dispose()];const results=[];for(const expire of cases){reset();const source=make();try{const r=await source.resolve(request());if(!r.ok)return r;globalThis.observation=r.value;expire(source);results.push({open:await choose(source,r.value),diagnostics:source.navigation.diagnostics()});}finally{source.dispose();}}return results;})()`);
      assert.equal(result.length, 9, JSON.stringify(result)); assert.ok(result.every(item => item.open.value?.status === 'selection-expired'), JSON.stringify(result)); assert.ok(result.every(item => item.diagnostics.liveLandings === 0 && !item.diagnostics.highlighted));
    });
    await check('cancelled/superseded resolves do not publish late attempts and abort releases held observations', async () => {
      const result = await isolated(`(async()=>{reset();const source=make();try{const a=source.resolve(request()),b=source.resolve(request());const [old,current]=await Promise.all([a,b]);const controller=new AbortController();const held=await source.resolve({...request(),signal:controller.signal});controller.abort();return {old,current,expired:await choose(source,held.value)};}finally{source.dispose();}})()`);
      assert.equal(result.old.error.code, 'cancelled'); assert.equal(result.current.ok, true); assert.equal(result.expired.value.status, 'selection-expired');
    });
    await check('text ranges group complementary support and keep two occurrences in one node distinct', async () => {
      const result = await isolated(`(async()=>{reset();const source=make();try{
        const original=structuredClone(basis.target);const target={...original,kind:'text'};const r=await source.resolve({...request(),target});
        document.querySelector('#targets').innerHTML='<p id="a" class="plan">Pro and Pro</p>';
        const repeated=await source.resolve({...request(),target});if(!repeated.ok)return {r,repeated};
        const observation=repeated.value;const opened=await source.open({intent:'observed-candidate',target,originalRevision:basis.originalRevision,observation,selection:{observationId:observation.observationId,candidateKey:observation.candidateFacts[1]?.candidateKey}});
        document.querySelector('#targets').innerHTML='<p id="a" class="plan">Pr<strong>o</strong></p><p id="b" class="plan">Pr<em>o</em></p>';
        const acrossInline=await source.resolve({...request(),target});
        return {r,repeated,opened,acrossInline};
      }finally{source.dispose();reset();}})()`);
      assert.equal(result.r.ok, true); assert.equal(result.r.value.candidateFacts.length, 2); assert.equal(result.repeated.ok, true); assert.equal(result.repeated.value.candidateFacts.length, 2); assert.equal(result.opened.value.status, 'opened'); assert.equal(result.acrossInline.ok, true); assert.equal(result.acrossInline.value.candidateFacts.length, 2);
    });
    await check('actual canonical B selection preserves full binding and observed revision validation', async () => {
      const result = await isolated(`(async()=>{reset();const source=make();try{const observed=(await source.resolve(request())).value;const {revisionKey,...fact}=observed.revisionFacts[0];const revision={...fact,revisionId:'controlled-canonical-current',sourceId:basis.association.sourceId,resourceId:basis.target.resourceId};const resolution={resolutionId:'controlled-canonical-resolution',targetId:basis.target.targetId,status:observed.status,resolvedRevisionId:revision.revisionId,resolvedAt:observed.observedAt,resolverSourceId:revision.sourceId,candidates:observed.candidateFacts.map(({candidateKey,revisionKey,...value})=>({...value,candidateId:'canonical-'+candidateKey,resourceId:revision.resourceId,revisionId:revision.revisionId}))};const q={intent:'candidate',target:basis.target,revision,resolution,selection:{resolutionId:resolution.resolutionId,candidateId:resolution.candidates[1].candidateId},validity:observed.validity,observationBinding:{observationId:observed.observationId,resolutionId:resolution.resolutionId,revisionBindings:[{revisionKey,revisionId:revision.revisionId}],candidateBindings:observed.candidateFacts.map(c=>({candidateKey:c.candidateKey,candidateId:'canonical-'+c.candidateKey}))}};const opened=await source.open(q);const focus=document.activeElement.id;const bad=structuredClone(q);bad.observationBinding.candidateBindings.pop();return {opened,focus,rejected:await source.open(bad)};}finally{source.dispose();}})()`);
      assert.equal(result.opened.value.status, 'opened'); assert.equal(result.focus, 'b'); assert.equal(result.rejected.error.code, 'invalid-input');
    });
    await check('permission, frame ownership and document replacement independently bound the host', async () => {
      const result = await isolated(`(async()=>{reset();let allowed=true;const source=make({isPagePermitted:()=>allowed});try{const r=await source.resolve(request());allowed=false;const denied=await source.resolve(request()),expired=await choose(source,r.value);const frame=make({document:document.querySelector('#frame').contentDocument});const foreign=await frame.resolve(request());frame.dispose();return {denied,expired,foreign};}finally{source.dispose();}})()`);
      assert.equal(result.denied.error.code, 'unavailable'); assert.equal(result.expired.value.status, 'selection-expired'); assert.equal(result.foreign.error.code, 'unavailable');
      const replacement = await isolated(`(async()=>{reset();const source=make();try{const r=await source.resolve(request());document.documentElement.replaceWith(document.documentElement.cloneNode(true));return await choose(source,r.value);}finally{source.dispose();}})()`);
      assert.equal(replacement.value.status, 'selection-expired');
    });
    await check('real DOM descriptor sampling enhances capture, rejects mixed generations and retains ordinary fallback', async () => {
      const result = await isolated(`(async()=>{reset();const source=make();try{
        const root={protocol:'icomment.web-identity',schemaVersion:1,registrationKey:'controlled-registration',generation:1,publicationRevision:1,state:'ready',buildId:'controlled-build'};
        const publish=()=>{document.documentElement.setAttribute('data-icomment-web-root',JSON.stringify(root));for(const id of ['a','b'])document.querySelector('#'+id).setAttribute('data-icomment-web-node',JSON.stringify({registrationKey:root.registrationKey,generation:root.generation,instanceKey:id,stableId:'pro',component:'Plan'}));};
        const capture=()=>source.capture({selection:{kind:'element',element:document.querySelector('#b')},policy});const ordinary=await capture();publish();const enhanced=await capture(), r=await source.resolve(request());root.generation=2;publish();const expired=await choose(source,r.value);
        root.schemaVersion=99;publish();const unknown=await capture();root.schemaVersion=1;publish();document.querySelector('#b').setAttribute('data-icomment-web-node',JSON.stringify({registrationKey:root.registrationKey,generation:999,instanceKey:'b',stableId:'pro',component:'Plan'}));const mixed=api.readBrowserWebIdentity(document,{policy:api.BROWSER_IDENTITY_POLICY,isCurrent:()=>true});return {ordinary,enhanced,expired,unknown,mixed:mixed.result};
      }finally{source.dispose();reset();}})()`);
      assert.equal(result.ordinary.ok, true); assert.equal(result.enhanced.ok, true); assert.equal(result.enhanced.value.revisionFacts[0].identity.buildId, 'controlled-build');
      assert.ok(result.enhanced.value.targetFact.selectors.some(selector => selector.provider === 'icomment.web-identity')); assert.equal(result.expired.value.status, 'selection-expired');
      assert.equal(result.unknown.ok, true); assert.equal(result.unknown.value.revisionFacts[0].identity.buildId, undefined); assert.ok(result.unknown.value.gaps.some(gap => /unsupported-protocol/.test(gap.description))); assert.equal(result.mixed.status, 'unavailable');
    });
    await check('native review shows frozen local history, reorders only its candidate list, selects B and cleans up', async () => {
      await isolated(`reset();const range=document.createRange();range.selectNodeContents(document.querySelector('#a'));getSelection().removeAllRanges();getSelection().addRange(range);api.startBrowserReview(document,{version:chrome.runtime.getManifest().version},basis);`);
      const waitPanel = prefix => panelCall('[data-role=status]', `function(prefix){return new Promise(resolve=>{if(this.textContent.startsWith(prefix))return resolve(this.textContent);const observer=new MutationObserver(()=>{if(this.textContent.startsWith(prefix)){observer.disconnect();resolve(this.textContent)}});observer.observe(this,{childList:true,subtree:true});setTimeout(()=>{observer.disconnect();resolve(this.textContent)},3000)})}`, [prefix]);
      assert.match(await waitPanel('已冻结'), /^已冻结/);
      await panelCall('textarea', `function(){this.value='owned unsaved draft';}`);
      await panelCall('[data-role=history]', 'function(){this.click();}');
      assert.match(await panelCall('[data-role=history-content]', 'function(){return this.textContent;}'), /冻结本机片段（未持久化）/);
      await panelCall('[data-role=resolve]', 'function(){this.click();}'); assert.match(await waitPanel('ambiguous'), /^ambiguous/);
      await panelCall('[data-role=reverse]', 'function(){this.click();}');
      assert.equal(await panelCall('[data-role=candidates] button', 'function(){return this.dataset.candidate;}'), 'landing-2');
      await panelCall('[data-role=candidates] button', 'function(){this.click();}'); assert.match(await waitPanel('opened'), /^opened/);
      assert.equal(await isolated('document.activeElement.id'), 'b'); assert.equal(await panelCall('textarea', 'function(){return this.value;}'), 'owned unsaved draft');
      const switched = await isolated(`(()=>{const old=document.querySelector('#icomment-temporary-review');api.startBrowserReview(document,{version:chrome.runtime.getManifest().version},{...basis,association:{...basis.association,sessionId:'explicit-new-review'}});return {replaced:old!==document.querySelector('#icomment-temporary-review'),highlighted:CSS.highlights.size};})()`);
      assert.equal(switched.replaced, true, 'An explicit scope switch recreates the old associated review'); assert.equal(switched.highlighted, 0);
      assert.equal(await panelCall('[data-role=candidates]', 'function(){return this.childElementCount;}'), 0);
      await panelCall('section', `function(){[...this.querySelectorAll('button')].find(button=>button.textContent==='关闭').click();}`);
      assert.equal(await isolated(`!document.querySelector('#icomment-temporary-review') && CSS.highlights.size===0`), true);
    });
    await check('real cross-document navigation destroys the old isolated context and leaves no stale highlight', async () => {
      assert.equal(await evaluate('window.businessCalls'), 0, 'No candidate opening dispatches the page business click');
      await isolated(`(async()=>{globalThis.ending=make();globalThis.last=await ending.resolve(request());await choose(ending,last.value);})()`);
      const beforeNavigation = events.length;
      await cdp('Page.navigate', { url: 'http://127.0.0.1:19642/reopened' }, sessionId);
      await waitEvent('Runtime.executionContextsCleared', event => event.sessionId === sessionId && events.indexOf(event) >= beforeNavigation);
      await assert.rejects(cdp('Runtime.evaluate', { expression: 'ending.navigation.diagnostics()', contextId, returnByValue: true }, sessionId), /context|Context/);
      await evaluate(`new Promise(resolve => document.readyState==='complete'?resolve():addEventListener('load',resolve,{once:true}))`);
      assert.equal(await evaluate(`!document.querySelector('#icomment-temporary-review') && CSS.highlights.size===0`), true);
    });
    assert.equal(passed.length, historyOnly ? 1 : 11, 'All selected actual-host cases must pass');
    await writeFile(join(root, historyOnly ? 'evidence/history-host-result.json' : 'evidence/host-result.json'), JSON.stringify({ browser: version.product, extensionId: extension.id, actualExtensionIsolatedWorld: true, nativeAction: true, publicArtifact: resolve(artifact), cases: passed, controlledLocalFixture: true, suppliedHistoryAcquisition: false, persistedHistory: false, realPageSDKRegistryWitness: false, businessWrites: 0 }, null, 2));
    console.log(JSON.stringify({ browser: version.product, actualExtensionIsolatedWorld: true, passed: passed.length }));
  } finally {
    if (extension) await cdp('Extensions.uninstall', { id: extension.id }).catch(() => {});
    await cdp('Browser.close').catch(() => browser.kill('SIGTERM'));
    if (browser.exitCode === null) await once(browser, 'exit');
    server.closeAllConnections(); await new Promise(done => server.close(done)); await rm(profile, { recursive: true, force: true });
    await writeFile(join(root, 'evidence/host-cleanup.json'), JSON.stringify({ ...resources, chromeExited: browser.exitCode !== null, serverClosed: true, profileRemoved: true }, null, 2));
  }
});
