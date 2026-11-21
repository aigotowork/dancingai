/** Real DOM mutation/slow-provider regression, followed by label disclosure and lifetime checks. */
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const requireTool = createRequire(new URL('../../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium, expect} = requireTool('@playwright/test');
const requireUi = createRequire(new URL('../../../ui/package.json', import.meta.url));
const {build} = requireUi('esbuild');
const bundle = await build({entryPoints: [new URL('../../src/overlay/exploration/adapters.js', import.meta.url).pathname], bundle: true, write: false, format: 'esm', platform: 'browser', alias: {'@dancingai/ui/dom': new URL('../../../ui/src/dom/index.js', import.meta.url).pathname}});
const evidence = new URL(`../.local/highlight-continuity-${Date.now()}/`, import.meta.url);
await mkdir(evidence, {recursive: true});
const browser = await chromium.launch({headless: true, channel: 'chrome'});
const page = await browser.newPage({viewport: {width: 1000, height: 700}});
page.setDefaultTimeout(5000);
const checkpoints = [];
try {
  await page.setContent('<style>#subject{position:absolute;left:40px;top:80px;width:400px;height:240px;background:#edf3ff}#panel{position:absolute;right:12px;bottom:12px;width:420px}</style><main id="subject"><p id="ticker">Long subject text that belongs only in the local detail disclosure.</p><button id="business">Business action</button></main><div id="panel" data-fixture-tool><div id="compact"></div><div id="tree"></div></div>');
  await page.addScriptTag({type: 'module', content: `${bundle.outputFiles[0].text}\nwindow.factories={html:createBrowserStructureExploration,runtime:createBrowserComponentExploration};`});
  await page.waitForFunction(() => window.factories);
  await page.evaluate(() => {
    window.reads = 0; window.activeReads = 0; window.maxActive = 0; window.delay = 0; window.fail = false; window.hold = false; window.pending = []; window.focuses = []; window.clicks = 0;
    document.querySelector('#business').onclick = () => window.clicks++;
    window.snapshot = () => ({basis: 'dom-derived', capturedAt: new Date().toISOString(), truncated: false, gaps: [], nodes: document.querySelector('#subject') ? [{id: 'subject', label: '<main> ' + document.querySelector('#ticker').textContent, tag: 'main', provenance: 'dom-derived', box: document.querySelector('#subject').getBoundingClientRect().toJSON()}] : []});
    window.explorer = window.factories.html({document, container: document.querySelector('#tree'), compactContainer: document.querySelector('#compact'),
      isToolUiTarget: target => target instanceof Element && !!target.closest('[data-fixture-tool]'),
      onFocus: id => window.focuses.push(id), cancel() {},
      readStructure: async () => {
        window.reads++; window.activeReads++; window.maxActive = Math.max(window.maxActive, window.activeReads);
        const result = window.snapshot();
        try {
          if (window.hold) await new Promise(resolve => window.pending.push(resolve));
          else if (window.delay) await new Promise(resolve => setTimeout(resolve, window.delay));
          if (window.fail) throw new Error('Controlled provider failure');
          return result;
        } finally {window.activeReads--;}
      },
    });
    window.explorer.setEnabled(true);
  });
  const root = page.locator('[data-dancingai-component-overview]');
  const outline = root.locator('[data-node-id="subject"]');
  await outline.waitFor();
  const continuous = await page.evaluate(async () => {
    window.delay = 240;
    const before = window.reads, samples = [], started = performance.now();
    const timer = setInterval(() => {
      document.querySelector('#ticker').textContent = 'Long subject text that belongs only in the local detail disclosure. Tick ' + Math.floor(performance.now());
      document.querySelector('#subject').style.color = Math.random() > .5 ? 'navy' : 'black';
    }, 20);
    while (performance.now() - started < 1100) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      samples.push(document.querySelector('[data-dancingai-component-overview]').shadowRoot.querySelectorAll('[data-node-id="subject"]').length);
    }
    clearInterval(timer);
    return {phase: '1100ms text/style mutations every 20ms; provider latency 240ms', before, reads: window.reads, maxActive: window.maxActive, samples, minPaint: Math.min(...samples)};
  });
  checkpoints.push(continuous);
  assert.equal(continuous.minPaint, 1, 'ordinary refresh must retain the last good outline throughout continuous mutations');
  assert(continuous.reads - continuous.before >= 2 && continuous.reads - continuous.before <= 4, 'provider refresh must progress during updates with bounded starts');
  assert.equal(continuous.maxActive, 1, 'only one provider read may run at once');
  await expect.poll(() => outline.locator('[role="tooltip"] strong').textContent()).toBe('<main> ' + await page.locator('#ticker').textContent());
  await expect.poll(() => page.evaluate(() => window.activeReads)).toBe(0);
  await page.evaluate(() => {window.delay = 0;});
  const label = outline.locator('.exploration-label');
  assert.equal(await label.innerText(), '<main>');
  assert.equal(await root.locator('.exploration-label').innerText(), '<main>');
  await page.mouse.move(420, 280);
  assert.equal(await root.getByRole('tooltip').isVisible(), false, 'element body hover must not open details');
  const idleReads = await page.evaluate(() => window.reads);
  await label.hover();
  const details = root.getByRole('tooltip');
  await expect(details).toBeVisible();
  assert.match(await details.innerText(), /Long subject text/);
  const focus = outline.getByRole('button', {name: '聚焦 <main>', exact: true});
  const a = await label.boundingBox(), b = await focus.boundingBox();
  for (let i = 0; i <= 8; i++) await page.mouse.move(a.x + a.width / 2 + (b.x + b.width / 2 - a.x - a.width / 2) * i / 8, a.y + a.height / 2);
  await expect(focus).toBeVisible();
  await focus.click();
  assert.deepEqual(await page.evaluate(() => window.focuses), ['subject']);
  await outline.getByRole('button', {name: '深度 +', exact: true}).click();
  await expect(page.locator('#tree .exploration-toolbar strong')).toHaveText('结构 · 2');
  // A completed refresh must preserve the same focused label/action nodes.
  await label.focus();
  await page.evaluate(() => {window.originalLabel = document.querySelector('[data-dancingai-component-overview]').shadowRoot.querySelector('.exploration-label'); document.querySelector('#ticker').textContent += ' refreshed';});
  await expect.poll(() => page.evaluate(() => window.reads)).toBeGreaterThan(idleReads);
  await expect.poll(() => details.innerText()).toContain('refreshed');
  assert.equal(await label.evaluate(el => el === window.originalLabel && el.getRootNode().activeElement === el), true);
  await page.keyboard.press('Tab');
  assert.equal(await focus.evaluate(el => el.getRootNode().activeElement === el), true);
  await page.keyboard.press('Escape');
  await expect(details).toBeHidden();
  await page.getByRole('button', {name: 'Business action', exact: true}).click();
  assert.equal(await page.evaluate(() => window.clicks), 1, 'business click ownership is preserved');
  await page.evaluate(() => window.explorer.setCompact(true));
  await label.click();
  await expect(details).toBeVisible();
  const beforeTools = await page.evaluate(() => window.reads);
  await page.evaluate(() => {const tool = document.createElement('div'); tool.dataset.fixtureTool = ''; document.body.append(tool); tool.textContent = 'Owned tool mutation'; tool.remove();});
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 350)));
  assert.equal(await page.evaluate(() => window.reads), beforeTools, 'label/details/actions and tool-only mutations must not refresh subject inventory');
  await page.screenshot({path: new URL('label-actions.png', evidence).pathname});
  await page.setViewportSize({width: 390, height: 740});
  await label.waitFor(); await label.click();
  await expect(details).toBeVisible();
  const narrow = await details.boundingBox(); assert(narrow.x >= 0 && narrow.x + narrow.width <= 390, 'details fit the narrow viewport');
  await page.screenshot({path: new URL('label-narrow.png', evidence).pathname});
  // Failure withdraws the last good paint and a later ordinary mutation recovers it.
  await page.evaluate(() => {window.fail = true; document.querySelector('#ticker').textContent += ' fail';});
  await expect(page.locator('#compact strong')).toHaveText('节点读取暂不可用');
  await expect(outline).toHaveCount(0);
  await page.evaluate(() => {window.fail = false; document.querySelector('#ticker').textContent += ' recover';});
  await outline.waitFor();
  await page.evaluate(() => {document.querySelector('#subject').remove();});
  await expect(outline).toHaveCount(0);
  // Disable/re-enable while an old scope read is unresolved must not admit it.
  await page.evaluate(() => {window.hold = true; document.body.append(Object.assign(document.createElement('main'), {id: 'subject', innerHTML: '<p id="ticker">Old scope</p>'}));});
  await page.waitForFunction(() => window.pending.length === 1);
  await page.evaluate(() => {window.explorer.setEnabled(false); window.explorer.setEnabled(true); window.hold = false; window.pending.shift()(); document.querySelector('#ticker').textContent = 'New scope';});
  await outline.waitFor();
  await label.click(); await expect(details).toContainText('New scope');
  await page.evaluate(() => {window.hold = true; document.querySelector('#ticker').textContent = 'Disposed stale';});
  await page.waitForFunction(() => window.pending.length === 1);
  await page.evaluate(() => {window.explorer.dispose(); window.pending.shift()();});
  assert.equal(await root.count(), 0);
  const disposedReads = await page.evaluate(() => window.reads);
  await page.evaluate(() => {document.querySelector('#ticker').textContent += ' no listeners'; window.dispatchEvent(new Event('resize'));});
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 350)));
  assert.equal(await page.evaluate(() => window.reads), disposedReads);
  checkpoints.push({phase: 'label hover/action pointer path, focus/Tab/Escape, compact, narrow, failure/recovery, removal, disable/re-enable and disposal', narrow, disposedReads});
  // Real touch input reaches the same Runtime label disclosure/actions. Late summaries stay fenced.
  const touch = await browser.newPage({viewport: {width: 390, height: 740}, hasTouch: true, isMobile: true});
  try {
    await touch.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><main>Runtime subject text is not the component identity.</main>');
    await touch.addScriptTag({type: 'module', content: `${bundle.outputFiles[0].text}\nwindow.makeRuntime=createBrowserComponentExploration;`});
    await touch.waitForFunction(() => window.makeRuntime);
    await touch.evaluate(() => {
      window.summaryReads = 0; window.focuses = []; window.runtimeBox = {x:20,y:40,width:320,height:240};
      window.explorer = window.makeRuntime({document, readInventory: async () => ({components: [{id:'runtime',displayName:'RuntimeLayout',childCount:0,meta:{role:'layout'},source:{file:'RuntimeLayout.tsx',line:17}}], boxes:[{componentId:'runtime',box:window.runtimeBox}],truncated:false}),
        readSummary: id => {window.summaryReads++; return new Promise(resolve => {window.finishSummary = () => resolve({componentId:id,state:['Obsolete summary'],events:[]});});},
        onFocus: id => window.focuses.push(id), cancel() {},
      }); window.explorer.setEnabled(true);
    });
    const runtime = touch.locator('[data-node-id="runtime"]'), name = runtime.locator('.exploration-label'), detail = runtime.getByRole('tooltip');
    await name.waitFor(); assert.equal(await name.innerText(), 'RuntimeLayout');
    await name.tap(); await expect(detail).toBeVisible();
    await expect(detail).toContainText('RuntimeLayout.tsx:17');
    await touch.waitForFunction(() => window.summaryReads === 1);
    await touch.evaluate(() => {window.touchEvents = []; for (const type of ['pointerdown','pointerup','focusin','focusout','click','scroll']) document.addEventListener(type, event => window.touchEvents.push({type, pointerType:event.pointerType, x:event.clientX, y:event.clientY, path:event.composedPath().map(el=>el.tagName+':'+el.getAttribute?.('class')+':'+el.getAttribute?.('aria-label')), related:event.relatedTarget?.getAttribute?.('aria-label')}), true);});
    await touch.screenshot({path:new URL('runtime-touch-before-action.png',evidence).pathname});
    await runtime.getByRole('button', {name:'聚焦 RuntimeLayout',exact:true}).tap();
    await writeFile(new URL('touch-events.json',evidence), JSON.stringify(await touch.evaluate(() => window.touchEvents), null, 2));
    await touch.screenshot({path:new URL('runtime-touch.png',evidence).pathname});
    await touch.evaluate(() => {
      // Keep the independently owned toolbar away from this geometry-edge fixture.
      const bar = document.querySelector('[data-dancingai-component-overview]').shadowRoot.querySelector('.bar'); bar.style.top='300px'; bar.style.bottom='auto';
      window.runtimeBox={x:360,y:720,width:60,height:30}; document.querySelector('main').textContent+=' move';
    });
    await expect.poll(()=>runtime.evaluate(el=>el.style.left)).toBe('360px');
    await name.tap(); await expect(detail).toBeVisible();
    const corner = await detail.boundingBox(), cornerLabel = await name.boundingBox();
    assert(corner.x>=0&&corner.x+corner.width<=390&&corner.y>=0&&corner.y+corner.height<=740);
    assert(cornerLabel.width>20, 'corner disclosure reserves a reachable label and action path');
    await touch.screenshot({path:new URL('runtime-touch-corner.png',evidence).pathname});
    assert.deepEqual(await touch.evaluate(() => window.focuses), ['runtime']);
    await touch.screenshot({path:new URL('runtime-touch.png',evidence).pathname});
    await touch.evaluate(() => {window.explorer.setEnabled(false); window.finishSummary();});
    assert.equal(await touch.locator('[data-dancingai-component-overview]').innerText(), '');
    await touch.evaluate(() => window.explorer.dispose());
    checkpoints.push({phase:'Runtime display name, supplied source, real touch label/action taps, delayed summary after disable', summaryReads:1});
  } finally {await touch.close();}
  await writeFile(new URL('result.json', evidence), JSON.stringify({passed: true, checkpoints}, null, 2));
  console.log(`PASS highlight continuity, bounded work, local labels/actions and stale-work authority: ${evidence.pathname}`);
} catch (error) {
  await page.screenshot({path: new URL('failure.png', evidence).pathname});
  await writeFile(new URL('result.json', evidence), JSON.stringify({passed: false, error: String(error), checkpoints, state: await page.evaluate(() => ({reads: window.reads, active: window.activeReads, maxActive: window.maxActive}))}, null, 2));
  console.error(`Highlight continuity evidence: ${evidence.pathname}`); throw error;
} finally {await browser.close();}
