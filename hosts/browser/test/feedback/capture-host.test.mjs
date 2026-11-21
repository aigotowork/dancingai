import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { once, EventEmitter } from 'node:events';

const root = process.env.BR_C01_PRIVATE_ROOT;
const artifact = process.env.BROWSER_ARTIFACT_DIR;
const chromeBin = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

test('real Chrome: explicit no-SDK capture, failures and temporary preview', { skip: !root || !artifact, timeout: 60000 }, async (t) => {
  assert.ok(resolve(root).startsWith('/tmp/icomment-br-c01-zime-'), 'Use the recorded task-owned private root');
  const profile = join(root, 'profile');
  await mkdir(profile, { mode: 0o700 });
  const fixture = await readFile(new URL('../../../../packages/capture/browser/test/fixtures/capture-page.html', import.meta.url));
  const server = createServer((request, response) => {
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    response.end(request.url === '/frame' ? '<p>Cross-origin frame secret</p>' : fixture);
  });
  server.listen(19482, '127.0.0.1');
  await once(server, 'listening');
  const browser = spawn(chromeBin, [
    `--user-data-dir=${profile}`, '--remote-debugging-pipe', '--enable-unsafe-extension-debugging',
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  await writeFile(join(root, 'evidence/resources.json'), JSON.stringify({
    root, artifact, profile, runnerPid: process.pid, chromePid: browser.pid, fixturePort: 19482,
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
  const runCase = (name, body) => t.test(name, async () => { await body(); passedCases.push(name); });
  try {
    const version = await cdp('Browser.getVersion');
    extension = await cdp('Extensions.loadUnpacked', { path: resolve(artifact) });
    const { targetId } = await cdp('Target.createTarget', { url: 'http://127.0.0.1:19482/' });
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
    const tab = targetInfos.find((target) => target.url === 'http://127.0.0.1:19482/');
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
    await runCase('native action captures exact Unicode with an honest temporary preview', async () => {
      assert.match(await waitStatus('已冻结'), /^已冻结/);
      assert.equal(await readPanel('[data-role=quote]'), 'selected café 中文 😀');
      assert.match(await readPanel('h2'), /临时预览，尚未保存/);
      assert.match(await readPanel('[data-role=facts]'), /full-revision-unavailable/);
      assert.equal(await evaluate("document.querySelector('#icomment-temporary-review').shadowRoot"), null);
    });

    await evaluate(`(async () => {
      globalThis.browserModule = await import('chrome-extension://${extension.id}/src/index.js');
      globalThis.makeSource = (isPagePermitted = () => true) => browserModule.createBrowserSource({document, artifact:{version:'0.1.0'}, isPagePermitted});
      globalThis.capturePolicy = {context:'selection',maxInlineBytes:16384,maxCaptureBytes:65536};
      globalThis.rangeFor = (selector) => { const range = document.createRange(); range.selectNodeContents(document.querySelector(selector)); return range; };
    })()`);
    await runCase('real DOM text/element facts stay frozen and remain portable JSON', async () => {
      const result = await evaluate(`(async () => {
        const source=makeSource();
        try {
          const text=await source.capture({selection:{kind:'text',range:rangeFor('#quote strong')},policy:capturePolicy});
          const element=await source.capture({selection:{kind:'element',element:document.querySelector('#second')},policy:capturePolicy});
          const before=JSON.stringify(element); document.querySelector('#second').textContent='changed later';
          return {text,element,frozen:Object.isFrozen(element.value.targetFact.selectors),unchanged:JSON.stringify(element)===before};
        } finally {source.dispose(); document.querySelector('#second').textContent='Repeated button';}
      })()`);
      assert.equal(result.text.ok, true); assert.equal(result.element.ok, true);
      assert.equal(result.element.value.targetFact.kind, 'element');
      assert.equal(result.element.value.evidenceFacts[0].content.text, 'Repeated button');
      assert.equal(result.frozen, true); assert.equal(result.unchanged, true);
      assert.equal(result.text.value.targetFact.selectors.some((item) => item.type === 'text-position'), false);
      assert.equal(result.text.value.targetFact.selectors.find((item) => item.type === 'rect').coordinate, 'viewport-css-px');
    });
    await runCase('permission denied and revoked during acquisition return unavailable', async () => {
      const results = await evaluate(`(async () => {
        let allowed=false; const source=makeSource(()=>allowed);
        try {
          const denied=await source.capture({selection:{kind:'element',element:document.querySelector('#first')},policy:capturePolicy});
          allowed=true; const pending=source.capture({selection:{kind:'element',element:document.querySelector('#first')},policy:capturePolicy});
          allowed=false; return [denied, await pending];
        } finally {source.dispose();}
      })()`);
      for (const result of results) assert.equal(result.error.code, 'unavailable');
    });
    await runCase('route, same-URL navigation, content mutation and detachment reject mixed captures', async () => {
      for (const mutation of [
        "history.pushState({}, '', '/changed-route')",
        "history.pushState({generation:2}, '', location.href)",
        "document.querySelector('#first').textContent='mutated'",
        "document.querySelector('#first').remove()",
      ]) {
        const result = await evaluate(`(async () => {
          const source=makeSource(); const node=document.querySelector('#first'); const next=node.nextSibling;
          try { const pending=source.capture({selection:{kind:'element',element:node},policy:capturePolicy}); ${mutation}; return await pending; }
          finally { if(!node.isConnected) next.before(node); node.textContent='Repeated button'; history.replaceState({}, '', '/'); source.dispose(); }
        })()`);
        assert.equal(result.error.code, 'context-changed', mutation);
      }
    });
    await runCase('cancellation and superseded generations never replace the new result', async () => {
      const result = await evaluate(`(async () => {
        const source=makeSource(); const abort=new AbortController();
        try {
          const pending=source.capture({selection:{kind:'element',element:document.querySelector('#first')},policy:capturePolicy,signal:abort.signal});
          abort.abort(); const cancelled=await pending;
          const old=source.capture({selection:{kind:'element',element:document.querySelector('#first')},policy:capturePolicy});
          const current=source.capture({selection:{kind:'element',element:document.querySelector('#second')},policy:capturePolicy});
          return {cancelled,old:await old,current:await current};
        } finally {source.dispose();}
      })()`);
      assert.equal(result.cancelled.error.code, 'cancelled');
      assert.equal(result.old.error.code, 'cancelled');
      assert.equal(result.current.ok, true);
      assert.match(result.current.value.targetFact.selectors[0].css, /button:nth-of-type\(2\)/);
    });
    await runCase('byte budget, changed native selection and ended document are exact failures', async () => {
      const result = await evaluate(`(async () => {
        const source=makeSource();
        try {
          const budget=await source.capture({selection:{kind:'element',element:document.querySelector('#large')},policy:{...capturePolicy,maxInlineBytes:16,maxCaptureBytes:128}});
          const range=rangeFor('#quote strong'); const selection=getSelection(); selection.removeAllRanges(); selection.addRange(range);
          const pending=source.capture({selection:{kind:'text',range:range.cloneRange()},policy:capturePolicy});
          selection.removeAllRanges(); const changed=await pending;
          const ending=source.capture({selection:{kind:'element',element:document.querySelector('#first')},policy:capturePolicy}); source.dispose();
          return {budget,changed,ended:await ending};
        } finally {source.dispose();}
      })()`);
      assert.equal(result.budget.error.code, 'invalid-input');
      assert.equal(result.changed.error.code, 'context-changed');
      assert.equal(result.ended.error.code, 'context-changed');
    });
    await runCase('query identity is redacted without claiming resource equivalence', async () => {
      const result = await evaluate(`(async () => {
        history.replaceState({}, '', '/?private=controlled#route');
        const source=makeSource();
        try {return await source.capture({selection:{kind:'element',element:document.querySelector('#first')},policy:capturePolicy});}
        finally {source.dispose();history.replaceState({}, '', '/');}
      })()`);
      assert.equal(result.ok, true);
      assert.equal(result.value.revisionFacts[0].identity.url, 'http://127.0.0.1:19482/');
      assert.equal(result.value.resourceHint.addresses[0].redactions[0].rule, 'browser-origin-path');
      assert.ok(result.value.gaps.some((gap) => gap.code === 'redacted'));
    });
    await runCase('shadow roots, frame interiors and form values are never acquired', async () => {
      const result = await evaluate(`(async () => {
        const source=makeSource(); const open=document.createElement('div');document.body.append(open);
        const inner=document.createElement('span');inner.textContent='Unpermitted shadow';open.attachShadow({mode:'open'}).append(inner);
        const input=document.createElement('input');input.value='Form secret';document.body.append(input);
        try {
          const shadow=await source.capture({selection:{kind:'element',element:inner},policy:capturePolicy});
          const frame=await source.capture({selection:{kind:'element',element:document.querySelector('iframe')},policy:capturePolicy});
          const form=await source.capture({selection:{kind:'element',element:input},policy:capturePolicy});
          const closed=await source.capture({selection:{kind:'element',element:document.querySelector('#closed')},policy:capturePolicy});
          let crossOriginDenied=false;try{document.querySelector('iframe').contentWindow.document.body.textContent;}catch{crossOriginDenied=true;}
          return {shadow,frame,form,closed,crossOriginDenied};
        } finally {source.dispose();open.remove();input.remove();}
      })()`);
      for (const resultKey of ['shadow', 'frame', 'form']) assert.equal(result[resultKey].error.code, 'unsupported');
      assert.equal(result.closed.ok, true);
      assert.equal(result.closed.value.evidenceFacts[0].content.text, '');
      assert.match(result.closed.value.gaps[0].description, /shadow\/frame interiors/);
      assert.equal(result.crossOriginDenied, true);
    });
    await runCase('UI element mode prevents the page action and retains the draft after cancel/failure', async () => {
      await panelCall('textarea', 'function(){this.value="draft remains local";}');
      await panelCall('button:nth-child(2)', 'function(){this.click();}');
      await evaluate("globalThis.pageClicked=false;document.querySelector('#second').onclick=()=>{pageClicked=true};document.querySelector('#second').click()");
      assert.match(await waitStatus('已冻结'), /^已冻结/);
      assert.equal(await readPanel('[data-role=quote]'), 'Repeated button');
      assert.equal(await evaluate('pageClicked'), false);
      await panelCall('button:nth-child(2)', 'function(){this.click();}');
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, sessionId);
      assert.match(await waitStatus('cancelled'), /^cancelled/);
      await evaluate('getSelection().removeAllRanges()');
      await cdp('Extensions.triggerAction', { id: extension.id, targetId: tab.targetId });
      assert.match(await waitStatus('invalid-input'), /^invalid-input/);
      assert.equal(await panelCall('textarea', 'function(){return this.value;}'), 'draft remains local');
      assert.equal(await readPanel('[data-role=quote]'), 'Repeated button');
    });
    await runCase('closing removes overlay/listeners and a new review has no saved draft', async () => {
      await panelCall('button:nth-child(4)', 'function(){this.click();}');
      assert.equal(await evaluate("!!document.querySelector('#icomment-temporary-review')"), false);
      assert.equal(await evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',cancelable:true,bubbles:true}))"), true);
      await evaluate("document.querySelector('#second').click()");
      assert.equal(await evaluate('pageClicked'), true);
      await cdp('Extensions.triggerAction', { id: extension.id, targetId: tab.targetId });
      await evaluate(`new Promise(resolve=>{const observer=new MutationObserver(()=>{if(document.querySelector('#icomment-temporary-review')){observer.disconnect();resolve();}});observer.observe(document,{childList:true,subtree:true});if(document.querySelector('#icomment-temporary-review')){observer.disconnect();resolve();}})`);
      assert.equal(await panelCall('textarea', 'function(){return this.value;}'), '');
    });
    await runCase('actual Chrome denies ungranted tabs and revokes activeTab on origin change', async () => {
      const deniedTarget = await cdp('Target.createTarget', { url: 'http://localhost:19482/' });
      const denied = await cdp('Runtime.evaluate', { expression: `chrome.tabs.query({}).then(async tabs => {
        const tab=tabs.find(tab=>tab.id && tab.id!==-1 && tab.active);
        try {await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>document.title});return false;} catch {return true;}
      })`, awaitPromise: true, returnByValue: true }, workerSession);
      assert.equal(denied.result.value, true, 'No grant exists for the newly created tab');
      await cdp('Target.closeTarget', { targetId: deniedTarget.targetId });
      await cdp('Target.activateTarget', { targetId });
      await cdp('Page.enable', {}, sessionId);
      await cdp('Page.navigate', { url: 'http://localhost:19482/' }, sessionId);
      await evaluate(`new Promise(resolve=>{if(document.readyState==='complete')resolve();else addEventListener('load',resolve,{once:true})})`);
      const revoked = await cdp('Runtime.evaluate', { expression: `chrome.tabs.query({active:true}).then(async tabs => {
        try {await chrome.scripting.executeScript({target:{tabId:tabs[0].id},func:()=>document.title});return false;} catch {return true;}
      })`, awaitPromise: true, returnByValue: true }, workerSession);
      assert.equal(revoked.result.value, true, 'The original temporary origin grant was revoked');
      assert.equal(await evaluate("!!document.querySelector('#icomment-temporary-review')"), false, 'New document has no saved preview');
    });
    await runCase('browser internal and file pages receive no content injection', async () => {
      for (const url of ['chrome://version/', 'file:///nonexistent-icomment-fixture']) {
        const created = await cdp('Target.createTarget', { url });
        const tabs = await cdp('Target.getTargets', { filter: [{ type: 'tab', exclude: false }, { exclude: true }] });
        const nativeTab = tabs.targetInfos.find((entry) => entry.url === url);
        assert.ok(nativeTab);
        await cdp('Extensions.triggerAction', { id: extension.id, targetId: nativeTab.targetId });
        const attached = await cdp('Target.attachToTarget', { targetId: created.targetId, flatten: true });
        const absent = await cdp('Runtime.evaluate', { expression: "!document.querySelector('#icomment-temporary-review')", returnByValue: true }, attached.sessionId);
        assert.equal(absent.result.value, true);
        await cdp('Target.closeTarget', { targetId: created.targetId });
      }
    });
    assert.equal(passedCases.length, 12, 'Every native case must pass before writing successful evidence');
    await writeFile(join(root, 'evidence/host-result.json'), JSON.stringify({
      browser: version.product, manifest: 3, extensionId: extension.id, noSDK: true,
      nativeAction: true, temporaryPreview: true, selectedText: true,
      permissions: ['activeTab', 'scripting'],
      cases: ['text', 'element', 'frozen-json', 'denied', 'revoked', 'route', 'same-url-generation', 'mutation', 'detach', 'cancel', 'late-generation', 'budget', 'selection-change', 'document-ended', 'redaction', 'shadow', 'frame', 'form', 'ui-draft', 'keyboard-cancel', 'actual-activeTab-revocation', 'internal-file-exclusion'],
      passedCases,
    }, null, 2));
    console.log(JSON.stringify({ browser: version.product, extensionLoaded: true, nativeAction: true, temporaryPreview: true }));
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
