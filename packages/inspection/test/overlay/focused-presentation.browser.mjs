/** Native source interaction cases. Integration owns execution and real-host adoption. */
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const requireTool = createRequire(new URL('../../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium, expect} = requireTool('@playwright/test');
const requireUi = createRequire(new URL('../../../ui/package.json', import.meta.url));
const {build} = requireUi('esbuild');
const source = new URL('../../src/overlay/', import.meta.url);
const bundle = await build({stdin: {contents: `
  export {createBrowserComponentExploration} from ${JSON.stringify(new URL('exploration/adapters.ts', source).pathname)};
  export {BrowserOverlaySurface} from ${JSON.stringify(new URL('browser/browser-overlay-surface.ts', source).pathname)};
  export {INSPECTION_LAYERS} from ${JSON.stringify(new URL('browser/presentation.ts', source).pathname)};
`, resolveDir: source.pathname}, bundle: true, write: false, format: 'esm', platform: 'browser',
  alias: {'@dancingai/ui/dom': new URL('../../../ui/src/dom/index.js', import.meta.url).pathname}});
const evidence = new URL(`../.local/focused-presentation-${Date.now()}/`, import.meta.url);
await mkdir(evidence, {recursive: true});
const browser = await chromium.launch({headless: true, channel: 'chrome'});
const page = await browser.newPage({viewport: {width: 1080, height: 760}});
page.setDefaultTimeout(6000);
const checkpoints = [];
try {
  await page.setContent(`<style>body{margin:0;font:14px system-ui;background:#fafbf9}main{position:absolute;left:40px;top:80px;width:960px;height:520px;background:white}#first{position:absolute;left:40px;top:60px;width:720px;height:100px;background:#e7eef8}#second{position:absolute;left:40px;top:250px;width:720px;height:150px;background:#e7eef8}#business{position:absolute;left:70px;top:190px}h1{margin:10px}</style><main><h1>Nested / fragment subject</h1><section id="first">First fragment root</section><button id="business">Business action</button><section id="second">Second fragment root</section></main>`);
  await page.addScriptTag({type: 'module', content: `${bundle.outputFiles[0].text}\nwindow.factories={createBrowserComponentExploration,BrowserOverlaySurface,INSPECTION_LAYERS};`});
  await page.waitForFunction(() => window.factories);
  await page.evaluate(() => {
    const {createBrowserComponentExploration, BrowserOverlaySurface, INSPECTION_LAYERS} = window.factories;
    window.businessClicks = 0; window.panelClicks = 0; window.summaries = []; window.pending = []; window.focuses = []; window.selections = []; window.references = [];
    document.querySelector('#business').onclick = () => window.businessClicks++;
    const tool = document.createElement('div'); tool.dataset.dancingaiPageTools = 'fixture';
    tool.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:${INSPECTION_LAYERS.tools}`;
    const shadow = tool.attachShadow({mode: 'open'});
    shadow.innerHTML = `<style>#panel{position:fixed;left:690px;top:120px;width:320px;height:360px;box-sizing:border-box;background:white;border:1px solid #315c37;border-radius:8px;pointer-events:auto;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 4px 16px #0003}button{font:14px system-ui;min-height:28px}#drag{min-height:40px;cursor:move;touch-action:none;background:#edf4e9}#tree{overflow:auto;flex:1;min-height:0}#resize{min-height:10px;height:10px;cursor:ns-resize;touch-action:none}</style><section id="panel"><button id="drag">Move Runtime panel</button><button id="action">Panel action</button><div id="tree"></div><button id="resize" aria-label="Resize panel"></button></section>`;
    document.body.append(tool); window.tool = tool; window.panel = shadow.querySelector('#panel');
    shadow.querySelector('#action').onclick = () => window.panelClicks++;
    for (const name of ['drag', 'resize']) {
      const handle = shadow.querySelector('#' + name);
      let start;
      handle.onpointerdown = event => {const r = window.panel.getBoundingClientRect(); start = {x: event.clientX, y: event.clientY, left: r.left, top: r.top, height: r.height}; handle.setPointerCapture(event.pointerId);};
      handle.onpointermove = event => {
        if (!start) return;
        if (name === 'drag') {window.panel.style.left = `${start.left + event.clientX - start.x}px`; window.panel.style.top = `${start.top + event.clientY - start.y}px`;}
        else window.panel.style.height = `${Math.max(240, start.height + event.clientY - start.y)}px`;
      };
      handle.onpointerup = () => {start = undefined;};
    }
    const box = id => document.querySelector(id).getBoundingClientRect().toJSON();
    const components = [
      {id: 'app', displayName: 'App', childCount: 1},
      {id: 'wrapper', displayName: 'Wrapper', parentId: 'app', childCount: 1},
      {id: 'fragment', displayName: 'FragmentGroup', parentId: 'wrapper', childCount: 2},
      {id: 'first', displayName: 'FirstRoot', parentId: 'fragment', childCount: 0},
      {id: 'second', displayName: 'SecondRoot', parentId: 'fragment', childCount: 0},
    ];
    const union = {x:80, y:140, width:720, height:340};
    window.explorer = createBrowserComponentExploration({document, container: shadow.querySelector('#tree'), initialTechnical: true,
      selectedId: 'fragment', selectedHighlight: 'host', cancel() {}, onFocus: id => window.focuses.push(id),
      onSelect: id => window.selections.push(id), onReference: id => window.references.push(id),
      readInventory: async () => ({components, boxes: [
        {componentId:'app', box:box('main')}, {componentId:'wrapper', box:box('main')},
        {componentId:'fragment', box:union, basis:'descendant-dom'},
        {componentId:'first', box:box('#first')}, {componentId:'second', box:box('#second')},
      ], truncated:false}),
      readSummary: async id => {
        window.summaries.push(id);
        if (window.holdSummary) return new Promise(resolve => window.pending.push({id, resolve}));
        return {componentId:id, state:[`State ${id}`], events:[`Event ${id}`]};
      },
    });
    window.selected = new BrowserOverlaySurface({document});
    window.selected.highlightComponent({componentId:'fragment', label:'FragmentGroup', boxes:[box('#first'),box('#second')]});
    window.explorer.setEnabled(true);
  });
  const paint = page.locator('[data-dancingai-component-overview]');
  const tool = page.locator('[data-dancingai-page-tools]');
  const tree = tool.locator('#tree');
  const current = paint.locator('.exploration-boundary[data-current]');
  await tree.locator('[data-tree-component-id="fragment"]').waitFor();
  await expect(paint.locator('[data-component-id]')).toHaveCount(0);
  await tree.getByRole('button', {name:'显示结构轮廓', exact:true}).click();
  await tree.getByRole('button', {name:'全部深度', exact:true}).click();
  await expect(paint.locator('[data-component-id]')).toHaveCount(5);
  assert.equal(await current.count(), 0, 'global hierarchy starts without a pile of identity labels');
  assert.equal(await page.locator('[data-dancingai-overlay-box="component"]').count(), 2, 'exact selected fragments stay separate');
  assert.equal(await paint.locator('[data-node-id="fragment"]').evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)', 'merged overview does not repaint selected fragments');
  assert.equal(await paint.locator('[data-coincident]').count(), 1, 'coincident nested wrappers share one quiet stroke');
  await page.screenshot({path:new URL('selected-and-global.png', evidence).pathname});
  // A fragment union gap remains a normal business hit target and never opens a summary.
  await page.getByRole('button', {name:'Business action', exact:true}).click();
  assert.equal(await page.evaluate(() => window.businessClicks), 1);
  assert.equal(await current.count(), 0);
  // Stroke hover exposes exactly one label; body hover does not.
  await page.mouse.move(82, 180);
  await expect(current.locator('.exploration-label')).toHaveText('FirstRoot');
  await expect(current.getByRole('tooltip')).toContainText('State first');
  assert.equal(await paint.locator('.exploration-label:visible').count(), 1);
  const activeBadge = await current.locator('.exploration-label-line').boundingBox();
  const selectedBadge = await page.locator('[data-dancingai-overlay-label]').first().boundingBox();
  checkpoints.push({phase:'coincident badge geometry', activeBadge, selectedBadge,
    firstOutline:await paint.locator('[data-node-id="first"]').boundingBox()});
  assert.equal(activeBadge.height, selectedBadge.height, 'preview actions share the precise selected badge height');
  assert.equal(activeBadge.y, selectedBadge.y, 'coincident active and selected badges share one identity anchor');
  assert(activeBadge.width >= selectedBadge.width, 'the active identity/action surface covers the coincident badge');
  const summary = await current.getByRole('tooltip').boundingBox();
  assert(summary, 'hover summary has an operable local region');
  await page.mouse.move(summary.x + summary.width / 2, summary.y + summary.height / 2);
  await expect(current.getByRole('tooltip')).toBeVisible();
  await page.mouse.move(550, 200);
  assert.equal(await current.count(), 0);
  // Tree keyboard focus reveals the same identity/source/state/event presentation.
  const appRow = tree.locator('[data-tree-component-id="app"]');
  await appRow.getByRole('button', {name:'App', exact:true}).focus();
  assert.equal(await appRow.getByRole('button', {name:'App', exact:true}).evaluate(el => el === el.getRootNode().activeElement), true);
  await expect(current.getByRole('tooltip')).toContainText('Event app');
  assert.equal(await current.locator('.exploration-label').innerText(), 'App');
  assert.deepEqual(await page.evaluate(() => window.selections), []);
  assert.deepEqual(await page.evaluate(() => window.references), []);
  assert.deepEqual(await page.evaluate(() => window.focuses), []);
  await page.screenshot({path:new URL('keyboard-hover-summary.png', evidence).pathname});
  await page.evaluate(() => {window.explorer.focus('fragment');});
  await tree.getByRole('button', {name:'全部深度', exact:true}).focus();
  await expect(current.locator('.exploration-label')).toHaveText('FragmentGroup');
  assert.deepEqual(await page.evaluate(() => window.focuses), ['fragment']);
  assert.deepEqual(await page.evaluate(() => window.selections), []);
  // Every control stays above both selected roots and the current boundary disclosure.
  const hit = async () => page.evaluate(() => ['drag','action','resize'].map(id => {
    const el = window.tool.shadowRoot.querySelector('#'+id), r = el.getBoundingClientRect();
    const outer = document.elementFromPoint(r.x+r.width/2, r.y+r.height/2);
    const inner = window.tool.shadowRoot.elementFromPoint(r.x+r.width/2, r.y+r.height/2);
    return {id, outer:outer === window.tool, inner:inner === el || el.contains(inner)};
  }));
  for (const row of await hit()) assert(row.outer && row.inner, `tool control ${row.id} wins hit testing`);
  await tool.getByRole('button', {name:'Panel action', exact:true}).click();
  assert.equal(await page.evaluate(() => window.panelClicks), 1);
  const before = await tool.locator('#panel').boundingBox();
  const drag = await tool.locator('#drag').boundingBox();
  await page.mouse.move(drag.x+drag.width/2, drag.y+drag.height/2); await page.mouse.down();
  for (const [dx,dy] of [[-150,40],[-240,130],[-100,20]]) {
    await page.mouse.move(drag.x+drag.width/2+dx,drag.y+drag.height/2+dy,{steps:5});
    for (const row of await hit()) assert(row.outer && row.inner, `drag: ${row.id} wins hit testing`);
  }
  await page.mouse.up();
  const moved = await tool.locator('#panel').boundingBox();
  assert(Math.abs(moved.x-before.x)>50 && Math.abs(moved.y-before.y)>10);
  const resize = await tool.locator('#resize').boundingBox();
  await page.mouse.move(resize.x+resize.width/2,resize.y+resize.height/2); await page.mouse.down();
  await page.mouse.move(resize.x+resize.width/2,resize.y+resize.height/2+70,{steps:6});
  for (const row of await hit()) assert(row.outer && row.inner, `resize: ${row.id} wins hit testing`);
  await page.mouse.up();
  assert((await tool.locator('#panel').boundingBox()).height > moved.height + 60);
  checkpoints.push({controls:await hit(), selectedRoots:await page.locator('[data-dancingai-overlay-box="component"]').count(), labels:await paint.locator('.exploration-label:visible').count()});
  await page.screenshot({path:new URL('panel-moved-and-resized.png', evidence).pathname});
  // Original enable/dispose fences reject a late summary, without another input owner.
  await page.evaluate(() => {window.holdSummary=true; window.explorer.focus(undefined);});
  await appRow.hover();
  await page.waitForFunction(() => window.pending.length>0);
  await page.evaluate(() => {
    window.explorer.setEnabled(false);
    for (const pending of window.pending) pending.resolve({componentId:pending.id,state:['LATE SUMMARY'],events:[]});
  });
  await expect(current).toHaveCount(0);
  await page.evaluate(() => {window.explorer.dispose();window.selected.dispose();});
  assert.equal(await paint.count(),0);
  assert.equal(await page.locator('[data-dancingai-overlay-root]').count(),0);
  await tool.getByRole('button', {name:'Panel action',exact:true}).click();
  assert.equal(await page.evaluate(() => window.panelClicks),2,'disposing paint preserves borrowed host controls');
  await writeFile(new URL('result.json',evidence),JSON.stringify({passed:true,basis:'native source; host fixture uses public layer contract; actual5312 adoption separate',checkpoints},null,2));
  console.log(`PASS focused component presentation and panel hit testing: ${evidence.pathname}`);
} catch(error) {
  await page.screenshot({path:new URL('failure.png',evidence).pathname});
  await writeFile(new URL('result.json',evidence),JSON.stringify({passed:false,error:String(error),checkpoints},null,2));
  console.error(`Focused presentation evidence: ${evidence.pathname}`); throw error;
} finally {await browser.close();}
