/** Scoped actual Page acceptance: disposable Chrome, local draft/clipboard only. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
const require = createRequire(new URL('../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium, expect, selectors} = require('@playwright/test');
await selectors.register('observer', () => ({
  query(root, selector) {return this.queryAll(root, selector)[0] ?? null;},
  queryAll(_root, selector) {const root = globalThis.__portableRoots.find(root => root.host.isConnected && root.host.matches('[data-dancingai-page-tools]')); return root ? [...root.querySelectorAll(selector)] : [];},
}));
const evidence = process.env.PAGE_PORTABLE_EVIDENCE ?? 'apps/inspection-page/.local/portable-host-' + Date.now();
await mkdir(evidence, {recursive: true});
const url = process.env.PAGE_PORTABLE_URL ?? 'http://127.0.0.1:5440/?dancingai=true&surface=runtime';
const browser = await chromium.launch({headless: true, executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const context = await browser.newContext({viewport: {width: 1600, height: 1100}, permissions: ['clipboard-read', 'clipboard-write']});
const page = await context.newPage(), checks = [], errors = [], requests = [], forbidden = [], gaps = [];
const detailResponses = [];
let step = 'opening';
page.setDefaultTimeout(15000);
page.on('pageerror', error => errors.push(error.message));
page.on('websocket', socket => {
  const detailRequests = new Map();
  socket.on('framesent', frame => {
    try {
      const value = JSON.parse(String(frame.payload));
      if (typeof value.method === 'string') requests.push({method: value.method, ...(value.params?.componentId ? {componentId: value.params.componentId} : {}), ...(value.params?.selection?.target ? {target: value.params.selection.target} : {})});
      if (value.method === 'get_component_exploration' && value.params?.kind === 'detail') detailRequests.set(value.id,value.params);
      else if(process.env.PAGE_PORTABLE_GEOMETRY_CAPTURE==='1'&&value.method==='get_component_exploration')detailRequests.set(value.id,value.params);
    } catch {}
  });
  socket.on('framereceived', frame => {
    try {
      const value = JSON.parse(String(frame.payload)), request = detailRequests.get(value.id);
      if (request) {detailResponses.push({request,response:value}); detailRequests.delete(value.id);}
    } catch {}
  });
});
await page.route('**/api/v1/context/import', route => {forbidden.push('context import'); return route.abort();});
await page.route('**/api/v1/local-feedback/rpc', route => {
  const method = route.request().postDataJSON()?.method;
  if (['save', 'submitFeedback', 'importResource', 'importMaterial'].includes(method)) {forbidden.push(method); return route.abort();}
  return route.continue();
});
await context.addInitScript(trace => {
  globalThis.__portableRoots = [];
  const attach = Element.prototype.attachShadow;
  if(trace)window.__portableStyleEvents=[];
  Element.prototype.attachShadow = function(options) {
    const root = attach.call(this, options); globalThis.__portableRoots.push(root);
    if(trace)new MutationObserver(records=>{
      for(const record of records){const node=record.target;if(node instanceof Element&&node.matches('.dv-tool-panel,.dv-tool-launcher'))window.__portableStyleEvents.push({at:performance.now(),surface:node.getAttribute('data-surface')??'launcher',before:record.oldValue,style:node.getAttribute('style'),viewport:{width:innerWidth,height:innerHeight},sameDocument:node.ownerDocument===document,rect:node.getBoundingClientRect().toJSON()});}
    }).observe(root,{subtree:true,attributes:true,attributeOldValue:true,attributeFilter:['style']});
    return root;
  };
},process.env.PAGE_PORTABLE_GEOMETRY_TRACE==='1');
const observer = selector => page.locator('observer=' + selector);
const launcher = observer('.dv-tool-launcher');
const inspection = observer('.dv-tool-panel[aria-label="Runtime Inspection"]');
const htmlInspection = observer('.dv-tool-panel[aria-label="HTML Inspection"]');
const feedback = observer('.dv-tool-panel[aria-label="反馈"]');
const composer = observer('[data-harness-page-context]');
const readText = () => page.evaluate(() => navigator.clipboard.readText());
const materials = bundle => [...(bundle.images ?? []), ...(bundle.resources ?? [])];
async function checkpoint(name, state = {}) {
  await page.screenshot({path: `${evidence}/${name}.png`, fullPage: true});
  await writeFile(`${evidence}/${name}.json`, JSON.stringify({step, state, regions: await observer('.dv-tools').evaluate(node => ({text: node.innerText, controls: [...node.querySelectorAll('button')].map(button => ({name: button.getAttribute('aria-label') || button.textContent, hidden: !button.getClientRects().length, disabled: button.disabled}))})), requests}, null, 2));
}
async function downloadBundle(name) {
  const more = composer.locator('details.more-actions');
  if (await more.count() && await more.getAttribute('open') === null) await more.locator(':scope > summary').click();
  const [download] = await Promise.all([page.waitForEvent('download'), composer.getByRole('button', {name: '下载上下文 JSON', exact: true}).click()]);
  const path = `${evidence}/${name}.json`; await download.saveAs(path); return JSON.parse(await readFile(path, 'utf8'));
}
async function layoutGeometry(panel) {
  return panel.evaluate(node => {
    const describe = element => {
      if (!element) return null;
      const style = getComputedStyle(element);
      return {rect: element.getBoundingClientRect().toJSON(), overflowY: style.overflowY, maxHeight: style.maxHeight, scrollHeight: element.scrollHeight, clientHeight: element.clientHeight, scrollTop: element.scrollTop};
    };
    return {panel: describe(node), tree: describe(node.querySelector('.dv-inspection-tree')), details: describe(node.querySelector('.dv-inspection-details')), checks: describe(node.querySelector('.dv-inspection-checks')), checksSection: describe(node.querySelector('.dv-inspection-checks .dv-section')), rows: node.querySelectorAll('[data-tree-node-id],[data-tree-component-id]').length};
  });
}
function assertDetailGeometry(geometry) {
  assert(geometry.rows > 0, 'The actual structure tree must contain rows.');
  assert(geometry.tree.rect.height >= 96 && geometry.details.rect.height >= 200, 'Tree and selected details must both retain usable height.');
  assert(geometry.tree.rect.bottom <= geometry.details.rect.top + 1, 'Tree and details must occupy separate vertical regions.');
  assert(geometry.details.rect.bottom <= geometry.panel.rect.bottom + 1, 'Selected details must remain bounded by the panel.');
  assert.equal(geometry.details.overflowY, 'auto');
}
async function checkThumbnails(panel, name) {
  step = name + ' capture and persistent thumbnails';
  await panel.getByRole('button', {name: '读取截图', exact: true}).click();
  const roles = [['selected', '选中对象'], ['parent', '父级'], ['page', '可见页面']];
  await expect(panel.locator('.dv-inspection-image-preview')).toHaveCount(3, {timeout: 30000});
  const images = [];
  for (const [role, label] of roles) {
    const thumbnail = panel.getByRole('button', {name: '预览' + label, exact: true});
    await thumbnail.scrollIntoViewIfNeeded();
    await expect(thumbnail.locator('img')).toBeVisible();
    const src = await thumbnail.locator('img').getAttribute('src');
    assert(src?.startsWith('data:image/'));
    assert.equal(await panel.getByRole('link', {name: '下载' + label + '原图', exact: true}).getAttribute('href'), src);
    await expect(panel.getByRole('button', {name: '复制' + label, exact: true})).toBeVisible();
    const capturesBefore = requests.filter(request => request.method === 'capture_review_preview').length;
    await thumbnail.click();
    const dialog = observer('dialog[open]');
    const original = dialog.getByRole('img', {name: label + '原图', exact: true});
    await expect(original).toBeVisible();
    assert.equal(await original.getAttribute('src'), src);
    await expect.poll(() => original.evaluate(image => image.complete && image.naturalWidth > 0 && image.naturalHeight > 0)).toBe(true);
    const geometry = await original.evaluate(image => ({width: image.naturalWidth, height: image.naturalHeight, rect: image.getBoundingClientRect().toJSON(), dialog: image.closest('dialog').getBoundingClientRect().toJSON()}));
    await checkpoint(name + '-preview-' + role, {role, geometry, sameOriginal: true});
    await dialog.getByRole('button', {name: '关闭', exact: true}).click();
    await expect(dialog).toHaveCount(0);
    await expect(thumbnail).toBeFocused();
    assert.equal(requests.filter(request => request.method === 'capture_review_preview').length, capturesBefore, 'Preview and close must not recapture.');
    await expect(thumbnail.locator('img')).toBeVisible();
    images.push({role, ...geometry, sameOriginal: true, focusRestored: true, noRecapture: true});
  }
  checks.push({name: step, images});
  await checkpoint(name + '-persistent-thumbnails', {images, geometry: await layoutGeometry(panel)});
}
async function checkChangedLayout() {
  step = 'HTML actual tree before selection';
  await launcher.getByRole('button', {name: 'HTML Inspection', exact: true}).click();
  await expect(htmlInspection).toBeVisible();
  const tree = htmlInspection.locator('[aria-label="HTML 结构树"]');
  await expect(tree.locator('[data-tree-node-id]').first()).toBeVisible();
  const before = await layoutGeometry(htmlInspection);
  assert(before.rows > 0 && before.tree.rect.height >= 96);
  await checkpoint('layout-01-html-before-selection', before);
  step = 'HTML selection highlight and tree detail geometry';
  await htmlInspection.getByRole('button', {name: '选择 HTML 元素', exact: true}).click();
  await expect(htmlInspection.getByRole('button', {name: '取消 HTML 选择', exact: true})).toBeVisible();
  const target = page.locator('#sample section h2').first();
  const targetBox = await target.boundingBox(); assert(targetBox);
  await checkpoint('layout-01b-html-picker-input', {targetBox, hit: await page.evaluate(box => {
    const element = document.elementFromPoint(box.x + 12, box.y + 12);
    return {tag: element?.tagName, html: element?.outerHTML.slice(0, 800)};
  }, targetBox)});
  await page.mouse.click(targetBox.x + 12, targetBox.y + 12);
  await expect(htmlInspection.getByRole('region', {name: 'HTML 元素详情', exact: true}).locator('h3')).toContainText('<h2>');
  await expect(tree.locator('[data-tree-node-id]').first()).toBeVisible();
  const paint = page.locator('[data-dancingai-overlay-root="html-selection"]');
  await expect(paint).toBeVisible();
  const paintBox = await paint.boundingBox();
  for (const key of ['x', 'y', 'width', 'height']) assert(Math.abs(targetBox[key] - paintBox[key]) < 2);
  const selected = await layoutGeometry(htmlInspection); assertDetailGeometry(selected);
  checks.push({name: step, before, selected, targetBox, paintBox});
  await checkpoint('layout-02-html-selected', {selected, targetBox, paintBox});
  await checkThumbnails(htmlInspection, 'layout-03-html');
  await htmlInspection.getByRole('button', {name: '关闭HTML Inspection', exact: true}).click();
  step = 'Runtime selected details and checks share one scroll';
  await launcher.getByRole('button', {name: 'Runtime Inspection', exact: true}).click();
  await expect(inspection).toBeVisible();
  const heading = await inspection.locator('[data-harness-panel-drag-handle]').boundingBox(); assert(heading);
  await page.mouse.move(heading.x + 40, heading.y + 18); await page.mouse.down();
  await page.mouse.move(heading.x - 460, heading.y + 18, {steps: 8}); await page.mouse.up();
  const runtimeTree = inspection.locator('[data-dancingai-exploration-section]');
  for (const label of ['Surface', 'Workspace', 'TwoPanelLayout']) {
    const select = runtimeTree.getByRole('button', {name: label, exact: true}).first();
    await expect(select).toBeVisible();
    const expand = select.locator('..').getByRole('button', {name: '展开', exact: true});
    if (await expand.count()) await expand.click();
  }
  await runtimeTree.getByRole('button', {name: 'ToolPanel', exact: true}).first().click();
  await expect(inspection.getByRole('region', {name: '选中组件详情', exact: true}).locator(':scope > header h3')).toHaveText('ToolPanel');
  await expect(inspection.getByRole('button', {name: '复制当前状态', exact: true})).toBeEnabled();
  await inspection.locator('.dv-inspection-checks > summary').click();
  await expect(inspection.getByRole('button', {name: '检查此组件', exact: true})).toBeVisible();
  const runtime = await layoutGeometry(inspection); assertDetailGeometry(runtime);
  assert.equal(runtime.checks.maxHeight, 'none'); assert.equal(runtime.checks.overflowY, 'visible');
  assert(runtime.checks.rect.height > 180, 'Expanded checks must use their natural height, beyond the former 180px cap.');
  await inspection.getByRole('button', {name: '读取已有结果', exact: true}).scrollIntoViewIfNeeded();
  const reached = await inspection.getByRole('button', {name: '读取已有结果', exact: true}).evaluate(button => {
    const details = button.closest('.dv-inspection-details'), rect = button.getBoundingClientRect(), region = details.getBoundingClientRect();
    return {button: rect.toJSON(), details: region.toJSON(), detailsScrollTop: details.scrollTop, checksScrollTop: button.closest('.dv-inspection-checks').scrollTop};
  });
  assert(reached.button.top >= reached.details.top - 1 && reached.button.bottom <= reached.details.bottom + 1);
  assert.equal(reached.checksScrollTop, 0);
  checks.push({name: step, geometry: runtime, reached, checksExecuted: false});
  await checkpoint('layout-04-runtime-checks', {geometry: runtime, reached});
  await checkThumbnails(inspection, 'layout-05-runtime');
}
async function checkPanelPosition() {
  const positions = () => observer('.dv-tools').evaluate(tools => {
    const describe = node => {
      const style = getComputedStyle(node);
      return {rect: node.getBoundingClientRect().toJSON(), translate: style.translate, position: style.position, top: style.top, right: style.right, display: style.display, hidden: node.hidden};
    };
    return {tools: describe(tools), launcher: describe(tools.querySelector('.dv-tool-launcher')), panel: describe(tools.querySelector('[data-surface="html"]')), heading: describe(tools.querySelector('[data-surface="html"] > header')), viewport: {width: innerWidth, height: innerHeight}};
  });
  const samePosition = (before, after, label) => {
    for (const field of ['panel', 'launcher']) for (const axis of ['x', 'y']) assert(Math.abs(before[field].rect[axis] - after[field].rect[axis]) < 2, label + ': ' + field + ' ' + axis + ' must be retained');
  };
  const record = async name => {
    const state = await positions(); checks.push({name, state}); await checkpoint(name, state); return state;
  };
  step = 'HTML picker position retention';
  await launcher.getByRole('button', {name: 'HTML Inspection', exact: true}).click();
  await expect(htmlInspection.locator('[data-tree-node-id]').first()).toBeVisible();
  const original = await record('position-01-before-pick');
  await htmlInspection.getByRole('button', {name: '选择 HTML 元素', exact: true}).click();
  await expect(htmlInspection.getByRole('button', {name: '取消 HTML 选择', exact: true})).toBeVisible();
  const picking = await record('position-02-picking');
  samePosition(original, picking, 'enter picking');
  await page.locator('#sample section h2').click({position: {x: 12, y: 12}});
  await expect(htmlInspection.getByRole('region', {name: 'HTML 元素详情', exact: true}).locator('h3')).toContainText('<h2>');
  samePosition(original, await record('position-03-after-selection'), 'select');
  step = 'user moved HTML position retention';
  const handle = await htmlInspection.locator('[data-harness-panel-drag-handle]').boundingBox(); assert(handle);
  await page.mouse.move(handle.x + 100, handle.y + 20); await page.mouse.down();
  await page.mouse.move(handle.x - 140, handle.y + 100, {steps: 8}); await page.mouse.up();
  const moved = await record('position-04-user-moved');
  assert(Math.abs(moved.panel.rect.x - original.panel.rect.x + 240) < 2);
  assert(Math.abs(moved.panel.rect.y - original.panel.rect.y - 80) < 2);
  await htmlInspection.getByRole('button', {name: '选择 HTML 元素', exact: true}).click();
  await expect(htmlInspection.getByRole('button', {name: '取消 HTML 选择', exact: true})).toBeVisible();
  samePosition(moved, await record('position-05-moved-picking'), 'moved picker');
  await page.keyboard.press('Escape');
  await expect(htmlInspection.getByRole('button', {name: '选择 HTML 元素', exact: true})).toBeVisible();
  samePosition(moved, await record('position-06-after-escape'), 'Escape');
  await launcher.getByRole('button', {name: 'Runtime Inspection', exact: true}).click();
  await expect(inspection).toBeVisible();
  samePosition(moved, await record('position-07-runtime-mode'), 'Runtime switch');
  await launcher.getByRole('button', {name: 'HTML Inspection', exact: true}).click();
  await expect(htmlInspection.getByRole('button', {name: '选择 HTML 元素', exact: true})).toBeVisible();
  samePosition(moved, await record('position-08-html-mode'), 'HTML switch');
  await expect(htmlInspection.getByRole('region', {name: 'HTML 元素详情', exact: true}).locator('h3')).toContainText('<h2>');
  await expect(htmlInspection.getByRole('button', {name: '读取截图', exact: true})).toBeVisible();
  await htmlInspection.getByRole('button', {name: '读取截图', exact: true}).click();
  await expect(htmlInspection.locator('.dv-inspection-image-preview')).toHaveCount(3, {timeout: 30000});
  samePosition(moved, await record('position-09-after-capture'), 'capture');
  await htmlInspection.getByRole('button', {name: '关闭HTML Inspection', exact: true}).click();
  await launcher.getByRole('button', {name: 'HTML Inspection', exact: true}).click();
  samePosition(moved, await record('position-10-reopened'), 'reopen');
  const final = await positions();
  const overlap = Math.min(final.heading.rect.right, final.launcher.rect.right) > Math.max(final.heading.rect.left, final.launcher.rect.left) && Math.min(final.heading.rect.bottom, final.launcher.rect.bottom) > Math.max(final.heading.rect.top, final.launcher.rect.top);
  assert.equal(overlap, false, 'Launcher must not overlap the retained panel header.');
}
async function checkChangedInteractions() {
  step = 'HTML active shortcut preserves hover and ignores an editable target';
  await page.evaluate(() => {
    const fixture = document.createElement('section'); fixture.id = 'portable-hover-fixture';
    fixture.style.cssText = 'position:absolute;left:80px;top:200px;z-index:100;width:260px;padding:12px;background:white;border:1px solid gray';
    fixture.innerHTML = '<style>#portable-hover-fixture .hover-menu{display:none}#portable-hover-fixture:hover .hover-menu{display:block}</style><span>Isolated shortcut fixture</span><input aria-label="Shortcut input"><div class="hover-menu"><button role="menuitem" aria-describedby="portable-description" aria-expanded="false">Hover menu action</button><span id="portable-description">Actual DOM description</span></div>';
    document.body.append(fixture); window.__portableBusinessClicks = 0;
    fixture.querySelector('button').addEventListener('click', () => window.__portableBusinessClicks++);
    window.__portableDomCaptures = 0;
    new MutationObserver(records => {for (const record of records) for (const node of record.addedNodes) if (node instanceof Element && node.matches('[data-dancingai-screenshot-sandbox]')) window.__portableDomCaptures++;}).observe(document.documentElement, {childList:true,subtree:true});
  });
  await launcher.getByRole('button', {name:'HTML Inspection',exact:true}).click();
  await expect(htmlInspection.getByRole('button',{name:'选择 HTML 元素',exact:true})).toHaveAttribute('aria-keyshortcuts','Alt+Shift+C');
  await page.getByRole('textbox',{name:'Shortcut input',exact:true}).focus();
  await page.keyboard.press('Alt+Shift+C');
  await expect(htmlInspection.getByRole('button',{name:'选择 HTML 元素',exact:true})).toBeVisible();
  await page.getByRole('textbox',{name:'Shortcut input',exact:true}).evaluate(input => input.blur());
  const hover = page.getByRole('menuitem',{name:'Hover menu action',exact:true});
  await page.locator('#portable-hover-fixture').hover(); await hover.hover();
  await page.keyboard.press('Alt+Shift+C');
  await expect(htmlInspection.getByRole('button',{name:'取消 HTML 选择',exact:true})).toBeVisible();
  await expect(hover).toBeVisible();
  await checkpoint('interaction-01-hover-picker');
  await hover.click();
  await expect(htmlInspection.locator('[aria-label="HTML DOM 语义"]')).toContainText('角色：menuitem');
  await expect(htmlInspection.locator('[aria-label="HTML DOM 语义"]')).toContainText('Actual DOM description');
  await expect(htmlInspection.locator('[aria-label="HTML DOM 语义"]')).toContainText('可聚焦：是');
  assert.equal(await page.evaluate(() => window.__portableBusinessClicks),0);
  checks.push({name:step, hoverRemains:true, businessClickConsumed:true, editableIgnored:true});
  step = 'HTML canonical facts and one frozen local action block';
  await htmlInspection.getByRole('button',{name:'读取截图',exact:true}).click();
  // Moving to the tool closes this intentionally hover-only target; only page pixels remain measurable.
  await expect(htmlInspection.getByRole('button',{name:'预览可见页面',exact:true})).toBeVisible({timeout:30000});
  await expect(htmlInspection.locator('.dv-inspection-image-preview')).toHaveCount(1);
  const captures = await page.evaluate(() => window.__portableDomCaptures);
  await htmlInspection.getByRole('button',{name:'复制现场',exact:true}).click();
  await expect.poll(readText).toContain('Hover menu action');
  const copied = await readText(); await writeFile(`${evidence}/interaction-html-copy.txt`,copied);
  const toast = observer('.hui-transient-notice'); await expect(toast).toHaveText('已复制');
  await checkpoint('interaction-02-html-facts-actions-copy-bubble');
  await expect(toast).toHaveCount(0,{timeout:4000});
  await htmlInspection.getByRole('button',{name:'复制结构',exact:true}).click();
  await htmlInspection.getByRole('button',{name:'添加到反馈',exact:true}).click();
  await expect(composer.getByRole('textbox',{name:'反馈正文',exact:true})).toHaveValue(/\[#1\]/);
  const bundle = await downloadBundle('interaction-local-html-bundle');
  assert.equal(bundle.references.length,1); assert.equal(bundle.references[0].context.kind,'element');
  assert.equal(bundle.references[0].context.element.role,'menuitem');
  assert.equal(bundle.references[0].context.accessibility.description,'Actual DOM description');
  assert.deepEqual(bundle.references[0].visual.map(image => image.role),['page']);
  assert(bundle.references[0].context.gaps.length>0,'The hidden hover target must retain a truthful capture gap.');
  assert.equal(bundle.references[0].retention,undefined);
  assert.equal(await page.evaluate(() => window.__portableDomCaptures),captures,'Copy/add must reuse the original capture.');
  const prose = composer.getByRole('textbox',{name:'反馈正文',exact:true}); await prose.focus(); await page.keyboard.press('Alt+Shift+C');
  await expect(htmlInspection.getByRole('button',{name:'选择 HTML 元素',exact:true})).toBeVisible();
  checks.push({name:step, canonicalFacts:true, originalFrozenLocal:true, noRetain:true, noRecapture:true, foregroundFeedbackIgnored:true,hiddenTargetGaps:bundle.references[0].context.gaps});
  await feedback.getByRole('button',{name:'关闭反馈',exact:true}).click();
  step = 'Runtime native workstatus popover and transient state copy';
  await launcher.getByRole('button',{name:'Runtime Inspection',exact:true}).click();
  await expect(htmlInspection).toBeVisible();
  const status = inspection.getByRole('button',{name:'Runtime 连接状态',exact:true});
  await status.click();
  const popup = observer('[aria-label="Runtime 连接详情"]:popover-open');
  await expect(popup).toBeVisible(); await popup.locator('p').first().click(); await expect(popup).toBeVisible();
  const box = await popup.boundingBox(); assert(box && box.x >= 0 && box.y >= 0 && box.x+box.width <= 1600 && box.y+box.height <= 1100);
  await checkpoint('interaction-03-runtime-workstatus-popover',{box});
  await page.keyboard.press('Escape'); await expect(popup).toHaveCount(0);
  await inspection.locator('[data-dancingai-exploration-section]').getByRole('button',{name:'ExampleOrder',exact:true}).click();
  await inspection.getByRole('button',{name:'复制当前状态',exact:true}).click();
  const stateToast = observer('.hui-transient-notice').filter({hasText:/^状态已复制$/});
  await expect(stateToast).toHaveText('状态已复制'); await checkpoint('interaction-04-runtime-copy-bubble');
  await expect(stateToast).toHaveCount(0,{timeout:4000});
  await page.keyboard.press('Alt+Shift+C'); await expect(inspection.getByRole('button',{name:'取消选择',exact:true})).toBeVisible();
  await page.keyboard.press('Escape'); await expect(inspection.getByRole('button',{name:/^(选择组件|重新选择组件)$/})).toBeVisible();
  checks.push({name:step, nativeTopLayer:true, contentClickable:true, viewportBounded:true, closesOnEscape:true, successBubbleExpires:true, runtimeShortcut:true});
  await checkpoint('interaction-05-runtime-shortcut-cancelled');
  step = 'independent inspectors retain selection, frozen capture and position';
  const htmlImages = await htmlInspection.locator('.dv-inspection-image-preview img').evaluateAll(images => images.map(image => image.src));
  const htmlSelectedId = await htmlInspection.locator('[data-tree-node-id][data-selected="true"]').getAttribute('data-tree-node-id'); assert(htmlSelectedId);
  await inspection.getByRole('button',{name:'读取截图',exact:true}).click();
  await expect(inspection.getByRole('button',{name:'预览选中对象',exact:true})).toBeVisible({timeout:30000});
  await expect(inspection.getByRole('button',{name:'预览可见页面',exact:true})).toBeVisible();
  await expect(inspection.locator('.dv-inspection-image-preview')).toHaveCount(2);
  await inspection.getByRole('button',{name:'复制现场',exact:true}).click();
  await expect.poll(readText).toContain('parent-unavailable');
  const runtimeImages = await inspection.locator('.dv-inspection-image-preview img').evaluateAll(images => images.map(image => image.src));
  const capturesBeforeClose = await page.evaluate(() => window.__portableDomCaptures), runtimeCaptures = requests.filter(request => request.method === 'capture_review_preview').length;
  const movePanel = async (panel, dx, dy) => {
    const header = await panel.locator(':scope > header').boundingBox(); assert(header);
    const before=await panel.boundingBox();
    const domBefore=await panel.evaluate(node=>({rect:node.getBoundingClientRect().toJSON(),style:node.getAttribute('style'),sameDocument:node.ownerDocument===document,location:node.ownerDocument.defaultView?.location.href,rootHost:node.getRootNode().host.outerHTML.slice(0,150)}));
    await page.mouse.move(header.x+100,header.y+20); await page.mouse.down();
    assert.equal(await panel.locator(':scope > header').getAttribute('data-hui-dragging'),'','The exact named panel header must admit the gesture.');
    await page.mouse.move(header.x+100+dx,header.y+20+dy,{steps:8}); await page.mouse.up();
    const moved=await panel.boundingBox();
    const domAfter=await panel.evaluate(node=>({rect:node.getBoundingClientRect().toJSON(),style:node.getAttribute('style'),sameDocument:node.ownerDocument===document,location:node.ownerDocument.defaultView?.location.href}));
    await writeFile(`${evidence}/named-drag-${await panel.getAttribute('data-surface')}.json`,JSON.stringify({header,before,domBefore,moved,domAfter,roots:await page.evaluate(()=>window.__portableRoots.map(root=>({host:root.host.outerHTML.slice(0,150),connected:root.host.isConnected,sameDocument:root.host.ownerDocument===document,location:root.host.ownerDocument.defaultView?.location.href})))},null,2));
    assert(Math.abs(moved.x-before.x-dx)<2&&Math.abs(moved.y-before.y-dy)<2,'The named panel must actually move by the requested in-viewport delta.');
  };
  await movePanel(htmlInspection,-40,80); await movePanel(inspection,-40,160);
  const panelPositions = async () => ({html:await htmlInspection.boundingBox(),runtime:await inspection.boundingBox()});
  const before = await panelPositions();
  await inspection.getByRole('button',{name:'关闭Runtime Inspection',exact:true}).click();
  await expect(htmlInspection).toBeVisible();
  await launcher.getByRole('button',{name:'Runtime Inspection',exact:true}).click();
  await expect(inspection.locator('[aria-label="选中组件详情"] > header h3')).toHaveText('ExampleOrder');
  await htmlInspection.getByRole('button',{name:'关闭HTML Inspection',exact:true}).click(); await expect(inspection).toBeVisible();
  await launcher.getByRole('button',{name:'HTML Inspection',exact:true}).click();
  await expect(htmlInspection.locator('[data-tree-node-id][data-selected="true"]')).toHaveAttribute('data-tree-node-id',htmlSelectedId);
  assert.deepEqual(await htmlInspection.locator('.dv-inspection-image-preview img').evaluateAll(images => images.map(image => image.src)),htmlImages);
  assert.deepEqual(await inspection.locator('.dv-inspection-image-preview img').evaluateAll(images => images.map(image => image.src)),runtimeImages);
  const after = await panelPositions();
  for (const kind of ['html','runtime']) for (const axis of ['x','y']) assert(Math.abs(before[kind][axis]-after[kind][axis])<2,kind+' retains '+axis);
  assert.equal(await page.evaluate(() => window.__portableDomCaptures),capturesBeforeClose,'Opening and closing other sources must preserve frozen captures.');
  assert.equal(requests.filter(request => request.method === 'capture_review_preview').length,runtimeCaptures);
  checks.push({name:step,before,after,bothFrozenPreserved:true,separateSelections:true,htmlSelectedId}); await checkpoint('interaction-06-independent-inspectors',{before,after,htmlSelectedId});
  if (process.env.PAGE_PORTABLE_SKIP_DETAILS !== '1') await checkToolPanelDetails();
}
async function checkToolPanelDetails() {
  step = 'ToolPanel native props, rendered DOM and imported Hook state';
  await launcher.getByRole('button',{name:'Runtime Inspection',exact:true}).click();
  const tree = inspection.locator('[data-dancingai-exploration-section]');
  for (const label of ['Surface','Workspace','TwoPanelLayout']) {
    const select = tree.getByRole('button',{name:label,exact:true}).first(); await expect(select).toBeVisible();
    const expand = select.locator('..').getByRole('button',{name:'展开',exact:true}); if (await expand.count()) await expand.click();
  }
  const toolPanels = tree.getByRole('button',{name:'ToolPanel',exact:true});
  let selectedProps;
  for (let index=0;index<await toolPanels.count();index++) {
    await toolPanels.nth(index).click();
    const props = inspection.locator('[aria-label="组件属性与渲染内容"] details').filter({hasText:/^Props/}).first();
    await expect(props).toBeVisible(); await props.locator(':scope > summary').click();
    selectedProps = JSON.parse(await props.locator('pre').innerText());
    if (selectedProps.name === '反馈' && selectedProps.open === true) break;
  }
  assert(selectedProps?.name === '反馈' && selectedProps.open === true,'Select the actual visible Feedback ToolPanel, not a hidden sibling of the same component type.');
  await writeFile(`${evidence}/interaction-toolpanel-props.json`,JSON.stringify(selectedProps,null,2));
  await inspection.getByRole('button',{name:'复制当前状态',exact:true}).click();
  const stateText = await readText(), state = JSON.parse(stateText); await writeFile(`${evidence}/interaction-toolpanel-state.json`,stateText);
  assert.equal(state.status,'found','Supported imported usePanelLayout must supply actual Hook state.'); assert(state.snapshot.hooks.length>0);
  const details = inspection.locator('[aria-label="组件属性与渲染内容"]');
  const props = details.locator('details').filter({hasText:/^Props/}).first();
  await expect(props.locator('pre')).toContainText('surface');
  await props.locator(':scope > summary').click();
  const dom = details.locator('[aria-label="Runtime DOM 语义"]'); await expect(dom.locator('code').first()).toContainText('<div>');
  const content = dom.locator('details').filter({hasText:/^渲染内容/}).first();
  await expect(content).toBeVisible(); await content.locator(':scope > summary').click();
  await expect(content.locator('p')).toContainText('反馈');
  const facts = await details.innerText(); await writeFile(`${evidence}/interaction-toolpanel-details.txt`,facts);
  checks.push({name:step,actualProps:true,actualDom:true,actualRenderedContent:true,state}); await checkpoint('interaction-07-toolpanel-native-details',{state,facts});
}
async function checkHtmlDetails() {
  step = 'isolated supplied HTML properties and nested content';
  await page.evaluate(() => {
    const fixture = document.createElement('main'); fixture.id = 'portable-html-fixture';
    fixture.setAttribute('aria-label', 'Long original ancestor with meaningful content and a deliberately lengthy breadcrumb label for native menu geometry');
    fixture.style.cssText = 'position:absolute;left:36px;top:170px;z-index:100;width:620px;padding:16px;background:white;color:#172033;border:1px solid #94a3b8;font:14px/1.5 sans-serif';
    fixture.innerHTML = `<h2>Isolated HTML details scene</h2>
      <section aria-label="Another long ancestor preserving original nested content relationships and its complete accessible breadcrumb name">
        <h3>Original content hierarchy</h3>
        <section id="portable-selected-html" role="region" aria-label="Selected HTML content" title="Supplied selected title" data-testid="portable-details" data-component="PortableDetails" data-section="inspection" aria-expanded="false" style="padding:16px;border:1px solid #64748b">
          <h4>Selected content heading</h4>
          <div><p>Unique included leaf text.</p><section aria-label="Nested content group"><h5>Nested heading</h5><article aria-label="Fourth level content"><h6>Depth four heading</h6><p>Deep leaf content.</p><button>Deep action</button></article></section></div>
          <a href="https://example.test/docs?private=not-copied#private">Documentation</a>
        </section>
      </section>`;
    document.body.append(fixture);
    window.__portableHtmlReads = [];
    const toolRoot = window.__portableRoots.find(root => root.host.isConnected && root.host.matches('[data-dancingai-page-tools]'));
    new MutationObserver(records => {for (const record of records) if (record.type === 'attributes' && record.attributeName === 'aria-busy' && record.target.matches('[aria-label="HTML 内容结构"]')) window.__portableHtmlReads.push({old:record.oldValue,value:record.target.getAttribute('aria-busy'),at:performance.now()});}).observe(toolRoot,{subtree:true,attributes:true,attributeOldValue:true,attributeFilter:['aria-busy']});
  });
  await launcher.getByRole('button', {name:'HTML Inspection',exact:true}).click();
  await htmlInspection.getByRole('button',{name:'选择 HTML 元素',exact:true}).click();
  const selectedElement = page.locator('#portable-selected-html'), target = await selectedElement.boundingBox(); assert(target);
  const hit = await page.evaluate(box => document.elementFromPoint(box.x+6,box.y+6)?.id,target); assert.equal(hit,'portable-selected-html');
  await page.mouse.click(target.x+6,target.y+6);
  const details = htmlInspection.getByRole('region',{name:'HTML 元素详情',exact:true});
  const block = details.locator('[data-html-inspection-details]');
  const properties = block.locator('[aria-label="HTML 属性"]');
  const content = block.locator('[aria-label="HTML 内容结构文本"]');
  const depth = block.locator('.html-content-depth');
  const copy = block.getByRole('button',{name:'复制属性与内容结构',exact:true});
  await expect(copy).toBeEnabled(); await expect(depth).toHaveText('深度 3');
  const supplied = await properties.evaluate(node => [...node.querySelectorAll('dt')].map(term=>({key:term.textContent,value:term.nextElementSibling.textContent})));
  for (const [key,value] of [['role','region'],['name','Selected HTML content'],['description','Supplied selected title'],['id','portable-selected-html'],['data-testid','portable-details'],['data-component','PortableDetails'],['data-section','inspection'],['aria-expanded','false']]) assert(supplied.some(property=>property.key===key&&property.value===value),`Meaningful supplied property ${key} must be visible.`);
  assert(!supplied.some(property=>['hidden','focusable'].includes(property.key)), 'Default false properties must be omitted.');
  assert.equal(supplied.filter(property=>property.value==='Selected HTML content').length,1,'Accessible name aliases must not duplicate the name.');
  const text = await block.innerText();
  assert(!/DOM 事实与读取限制|有界子元素|未提供|未读取|HTML DOM 语义|直接子元素|选中元素文本/.test(text));
  assert.equal(await block.locator('pre').count(),1,'One nested content block replaces flat text and child dumps.');
  await block.evaluate(node=>{window.__portableOriginalHtmlBlock=node;});
  const depth3 = await content.textContent(); await writeFile(`${evidence}/html-depth3.txt`,depth3);
  await properties.scrollIntoViewIfNeeded(); await checkpoint('html-01-supplied-properties',{supplied,depth:3,target});
  await block.getByRole('button',{name:'增加内容深度',exact:true}).click();
  await expect(depth).toHaveText('深度 4'); await expect(copy).toBeEnabled();
  const depth4 = await content.textContent(); await writeFile(`${evidence}/html-depth4.txt`,depth4);
  assert.notEqual(depth4,depth3,'Increasing depth must reveal a deeper actual content result.');
  assert.equal((depth4.match(/Unique included leaf text\./g)??[]).length,1,'Included child text must not repeat in ancestor aggregate labels.');
  const expected = ['属性',...supplied.map(({key,value})=>`${key}: ${value}`),'','内容结构 · 深度 4',depth4].join('\n');
  const readsBeforeCopy = await page.evaluate(()=>window.__portableHtmlReads.length);
  await copy.click(); await expect.poll(readText).toBe(expected);
  await expect(observer('.hui-transient-notice').filter({hasText:'已复制属性与内容结构'})).toBeVisible();
  assert.equal(await page.evaluate(()=>window.__portableHtmlReads.length),readsBeforeCopy,'Copy must not start another displayed structure observation.');
  await writeFile(`${evidence}/html-exact-displayed-copy.txt`,await readText());
  checks.push({name:step,supplied,depth3,depth4,exactCopy:true,noCopyRead:true,readsBeforeCopy});
  await content.scrollIntoViewIfNeeded(); await checkpoint('html-02-depth4-copy',{depth:4,readsBeforeCopy});

  step = 'selected content depth survives foreground and frozen capture';
  await launcher.getByRole('button',{name:'Feedback',exact:true}).click(); await expect(feedback).toBeVisible();
  await launcher.getByRole('button',{name:'HTML Inspection',exact:true}).click();
  await expect(depth).toHaveText('深度 4');
  await htmlInspection.getByRole('button',{name:'读取截图',exact:true}).click();
  await expect(htmlInspection.getByRole('button',{name:'预览可见页面',exact:true})).toBeVisible({timeout:30000});
  await expect(depth).toHaveText('深度 4'); await expect(content).toHaveText(depth4);
  assert(await block.evaluate(node=>node===window.__portableOriginalHtmlBlock),'Foreground and capture must preserve the original detail block.');
  assert.equal(await page.evaluate(()=>window.__portableHtmlReads.length),readsBeforeCopy,'Foreground and capture must not re-read the displayed subtree.');
  const geometry = await layoutGeometry(htmlInspection); assertDetailGeometry(geometry);
  await content.scrollIntoViewIfNeeded(); await checkpoint('html-03-retained-depth-after-capture',{geometry,depth:4,images:await htmlInspection.locator('.dv-inspection-image-preview').count()});
  checks.push({name:step,geometry,depth:4,sameBlock:true,sameDisplayedResult:true});

  step = 'long breadcrumb row-menu native hit and original callbacks';
  const tree = htmlInspection.locator('[aria-label="HTML 结构树"]');
  const selectedRow = tree.locator('[data-tree-node-id][data-selected="true"]');
  await expect(selectedRow).toHaveCount(1); const selectedId = await selectedRow.getAttribute('data-tree-node-id');
  const openMenu = async () => {
    await selectedRow.getByRole('button',{name:/ 操作$/}).click();
    const menu = selectedRow.locator('[role="menu"]:popover-open'); await expect(menu).toBeVisible(); return menu;
  };
  let menu = await openMenu();
  await menu.getByRole('menuitem',{name:/^聚焦 /}).click(); await page.keyboard.press('Escape');
  const crumbs = tree.locator('.exploration-breadcrumbs');
  await expect(crumbs.getByRole('button').last()).toContainText('Selected HTML content');
  const crumbGeometry = await crumbs.evaluate(node=>({rect:node.getBoundingClientRect().toJSON(),height:node.clientHeight,scrollHeight:node.scrollHeight,scrollWidth:node.scrollWidth,clientWidth:node.clientWidth,buttons:[...node.children].map(button=>({text:button.textContent,title:button.title,rect:button.getBoundingClientRect().toJSON(),whiteSpace:getComputedStyle(button).whiteSpace}))}));
  assert.equal(crumbGeometry.rect.height,44); assert(crumbGeometry.scrollHeight<=44);
  assert(crumbGeometry.buttons.some(button=>button.text.length>80&&button.title===button.text));
  assert(crumbGeometry.buttons.every(button=>button.rect.width<=181&&button.whiteSpace==='nowrap'));
  const expand = selectedRow.getByRole('button',{name:'展开',exact:true}); if(await expand.count()) await expand.click();
  menu = await openMenu();
  await selectedElement.evaluate(node=>{const button=document.createElement('button');button.textContent='Unrelated refresh marker';node.append(button);});
  await expect(tree.locator('.exploration-name').filter({hasText:'Unrelated refresh marker'})).toBeVisible();
  await expect(menu).toBeVisible();
  const locate = menu.getByRole('menuitem',{name:/^定位 /});
  const menuHit = await locate.evaluate(node=>{const box=node.getBoundingClientRect(),hit=node.getRootNode().elementFromPoint(box.x+box.width/2,box.y+box.height/2);return {box:box.toJSON(),hit:hit?.textContent,inside:hit===node||node.contains(hit)};});
  assert(menuHit.inside,'The visible row-menu action must receive its native pointer hit.');
  await checkpoint('html-04-long-breadcrumb-menu',{crumbGeometry,menuHit,selectedId});
  await locate.click();
  const paint = page.locator('[data-dancingai-overlay-root="html-selection"]'); await expect(paint).toBeVisible();
  const painted = await paint.boundingBox(), original = await selectedElement.boundingBox();
  for(const key of ['x','y','width','height']) assert(Math.abs(painted[key]-original[key])<2);
  await page.keyboard.press('Escape'); await expect(selectedRow.locator('[role="menu"]:popover-open')).toHaveCount(0);
  menu = await openMenu(); await page.mouse.click(710,980); await expect(selectedRow.locator('[role="menu"]:popover-open')).toHaveCount(0);
  menu = await openMenu(); await menu.getByRole('menuitem',{name:'引用',exact:true}).click();
  await expect(composer.getByRole('textbox',{name:'反馈正文',exact:true})).toHaveValue(/\[#1\]/);
  const bundle = await downloadBundle('html-row-reference-local-bundle');
  assert.equal(bundle.references.length,1); assert.equal(bundle.references[0].context.element.name,'Selected HTML content'); assert.equal(bundle.references[0].retention,undefined);
  await page.keyboard.press('Escape');
  await expect(depth).toHaveText('深度 4'); await expect(content).toHaveText(depth4);
  checks.push({name:step,selectedId,crumbGeometry,menuHit,callbacks:['focus','locate','local reference'],sameOriginalHighlight:true,outsideDismiss:true,escapeDismiss:true});
  await launcher.getByRole('button',{name:'HTML Inspection',exact:true}).click();
  await content.scrollIntoViewIfNeeded(); await checkpoint('html-05-final-depth-and-local-reference',{selectedId,depth:4,localMarker:1});
}
async function checkGeometrySeam() {
  step = 'native geometry around selection, screenshot and named-panel drag';
  const samples = [];
  const record = async name => {
    const value = await observer('.dv-tools').evaluate(tools => {
      const describe = node => {
        const style = getComputedStyle(node);
        return {rect:node.getBoundingClientRect().toJSON(),inline:node.getAttribute('style'),translate:style.translate,position:style.position,top:style.top,right:style.right,display:style.display};
      };
      return {viewport:{width:innerWidth,height:innerHeight,scrollX,scrollY},tools:describe(tools),host:describe(tools.getRootNode().host),launcher:describe(tools.querySelector('.dv-tool-launcher')),panels:[...tools.querySelectorAll('.dv-tool-panel')].map(panel=>({surface:panel.dataset.surface,hidden:panel.hidden,...describe(panel),heading:describe(panel.querySelector('header'))})),events:window.__portablePointerEvents??[],selection:String(getSelection())};
    });
    samples.push({name,...value}); await writeFile(`${evidence}/geometry-samples.json`,JSON.stringify(samples,null,2)); return value;
  };
  await page.evaluate(() => {
    window.__portablePointerEvents=[];
    for (const type of ['pointerdown','pointerup']) window.addEventListener(type,event=>window.__portablePointerEvents.push({type,x:event.clientX,y:event.clientY,prevented:event.defaultPrevented,path:event.composedPath().slice(0,7).map(node=>node instanceof Element?{tag:node.localName,class:node.className,label:node.getAttribute('aria-label')}:node.constructor.name)}),true);
  });
  await launcher.getByRole('button',{name:'HTML Inspection',exact:true}).click();
  await launcher.getByRole('button',{name:'Runtime Inspection',exact:true}).click();
  await record('initial-before-fullpage'); await page.screenshot({path:`${evidence}/geometry-01-initial.png`,fullPage:true}); await record('initial-after-fullpage');
  if(process.env.PAGE_PORTABLE_GEOMETRY_CAPTURE==='1') {
    await launcher.getByRole('button',{name:'HTML Inspection',exact:true}).click();
    await htmlInspection.getByRole('button',{name:'选择 HTML 元素',exact:true}).click();
    await page.locator('#sample section h2').click({position:{x:12,y:12}});
    await record('before-html-capture'); await htmlInspection.getByRole('button',{name:'读取截图',exact:true}).click();
    await expect(htmlInspection.getByRole('button',{name:'预览可见页面',exact:true})).toBeVisible({timeout:30000});
    await record('after-html-capture'); await page.screenshot({path:`${evidence}/geometry-capture.png`,fullPage:true}); await record('after-html-capture-screenshot');
    await launcher.getByRole('button',{name:'Runtime Inspection',exact:true}).click();
  }
  await inspection.locator('[data-dancingai-exploration-section]').getByRole('button',{name:'ExampleOrder',exact:true}).click();
  await expect(inspection.getByRole('button',{name:'复制当前状态',exact:true})).toBeEnabled();
  await record('selected-before-fullpage'); await page.screenshot({path:`${evidence}/geometry-02-selected.png`,fullPage:true}); await record('selected-after-fullpage');
  await inspection.getByRole('button',{name:'复制当前状态',exact:true}).click();
  await record('state-copy-before-fullpage'); await page.screenshot({path:`${evidence}/geometry-03-state-copy.png`,fullPage:true}); await record('state-copy-after-fullpage');
  await page.screenshot({path:`${evidence}/geometry-04-viewport.png`,fullPage:false}); await record('after-viewport-screenshot');
  const header=await inspection.locator(':scope > header').boundingBox(); assert(header);
  const x=header.x+100,y=header.y+20;
  const hit=await observer('.dv-tools').evaluate((tools,{x,y})=>{const node=tools.getRootNode().elementFromPoint(x,y);return node?{tag:node.localName,class:node.className,label:node.getAttribute('aria-label'),panel:node.closest('[data-surface]')?.getAttribute('data-surface')}:null;},{x,y});
  await page.mouse.move(x,y); await page.mouse.down();
  const dragActive=await inspection.locator(':scope > header').getAttribute('data-hui-dragging');
  await record('after-named-header-down'); await page.mouse.move(x-40,y+80,{steps:8}); await page.mouse.up();
  const after=await record('after-named-header-drag');
  await page.screenshot({path:`${evidence}/geometry-05-dragged.png`,fullPage:false}); await record('after-dragged-viewport-screenshot');
  checks.push({name:step,hit,dragActive,header,after});
}
try {
  await page.goto(url);
  await expect(launcher.getByRole('button', {name: 'Feedback', exact: true})).toBeVisible({timeout: 45000});
  await expect(launcher.getByRole('button', {name: 'HTML Inspection', exact: true})).toBeVisible();
  await expect(launcher.getByRole('button', {name: 'Runtime Inspection', exact: true})).toBeVisible();
  if (process.env.PAGE_PORTABLE_HTML_ONLY === '1') {
    await checkHtmlDetails();
  } else if (process.env.PAGE_PORTABLE_GEOMETRY_ONLY === '1') {
    await checkGeometrySeam();
  } else if (process.env.PAGE_PORTABLE_DETAILS_ONLY === '1') {
    await checkToolPanelDetails();
  } else if (process.env.PAGE_PORTABLE_INTERACTION_ONLY === '1') {
    await checkChangedInteractions();
  } else if (process.env.PAGE_PORTABLE_POSITION_ONLY === '1') {
    await checkPanelPosition();
  } else if (process.env.PAGE_PORTABLE_LAYOUT_ONLY === '1') {
    await checkChangedLayout();
  } else {
  const compact = await launcher.evaluate(node => ({width: node.getBoundingClientRect().width, actions: [...node.querySelectorAll('button')].map(button => ({name: button.getAttribute('aria-label'), tooltip: button.title, text: button.textContent.trim()}))}));
  assert(compact.width < 260 && compact.actions.every(action => action.name && action.tooltip && !action.text));
  checks.push({name: 'compact icon launcher', ...compact});
  step = 'launcher movement';
  const initial = await launcher.boundingBox(), handle = await observer('[data-harness-launcher-drag-handle]').boundingBox(); assert(initial && handle);
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2); await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 - 200, handle.y + handle.height / 2 + 30, {steps: 8}); await page.mouse.up();
  const moved = await launcher.boundingBox(); assert(Math.abs(moved.x - initial.x + 200) < 2 && Math.abs(moved.y - initial.y - 30) < 2);
  checks.push({name: step, initial, moved}); await checkpoint('01-launcher-moved');
  step = 'native close and reopen';
  await launcher.getByRole('button', {name: 'Feedback', exact: true}).click();
  const originalDraft = 'Before close: original unsent draft survives.';
  await composer.getByRole('textbox', {name: '反馈正文', exact: true}).fill(originalDraft);
  await composer.evaluate(node => {window.__portableOriginalComposer = node;});
  if (process.env.BROWSER_PORTABLE_FOLLOWUP === '1') {
    step = 'title and Sidebar host bridge';
    await composer.getByRole('button', {name: '编辑反馈标题', exact: true}).click();
    await composer.getByRole('textbox', {name: '反馈标题', exact: true}).fill('Portable follow-up title');
    const titleBundle = await downloadBundle('followup-title-bundle');
    assert.equal(titleBundle.title, 'Portable follow-up title');
    const sidebarRequest = page.evaluate(() => new Promise(resolve => {
      document.addEventListener('harness:page-sidebar:request:1', event => resolve(event instanceof CustomEvent ? event.detail : null), {once: true});
    }));
    await launcher.getByRole('button', {name: 'Open Sidebar', exact: true}).click();
    const request = await Promise.race([sidebarRequest, new Promise(resolve => setTimeout(() => resolve(null), 1800))]);
    checks.push({name: step, title: titleBundle.title, sidebarRequest: request});
  }
  await launcher.getByRole('button', {name: '关闭页面工具', exact: true}).click();
  await expect(launcher).toBeHidden();
  const native = page.getByRole('button', {name: '打开页面工具', exact: true});
  if (await native.count()) {
    await expect(native).toBeVisible(); await expect(native).toBeEnabled(); await native.click();
    await expect(launcher.getByRole('button', {name: 'Runtime Inspection', exact: true})).toBeVisible({timeout: 45000});
    checks.push({name: step, restored: true});
  } else {
    await page.locator('#feedback').click();
    const restored = await launcher.isVisible();
    checks.push({name: step, restored, nativeEntry: 'self-feedback #feedback'});
    if (!restored) {
      gaps.push('daily5440 has no native reopen button; self-feedback #feedback calls the disposed observer mount and does not reopen. Remaining journey restarts by explicit reload.');
      await page.screenshot({path: `${evidence}/native-reopen-unavailable.png`, fullPage: true});
      await page.reload();
      await expect(launcher.getByRole('button', {name: 'Runtime Inspection', exact: true})).toBeVisible({timeout: 45000});
    }
  }
  await expect(composer.getByRole('textbox', {name: '反馈正文', exact: true})).toHaveValue(originalDraft);
  assert(await composer.evaluate(node => node === window.__portableOriginalComposer), 'Close/reopen must preserve the same composer owner and DOM.');
  await feedback.getByRole('button', {name: '关闭反馈', exact: true}).click();
  await checkpoint('01b-native-reopened', {sameComposer: true, originalDraft});
  step = 'HTML inspection mode and DOM selection';
  await launcher.getByRole('button', {name: 'HTML Inspection', exact: true}).click();
  await expect(htmlInspection).toBeVisible();
  const htmlTree = htmlInspection.locator('[aria-label="HTML 结构树"]');
  await expect(htmlTree.locator('[data-tree-node-id]').first()).toBeVisible();
  await expect(htmlInspection.getByRole('region', {name: 'HTML 元素详情', exact: true})).toBeVisible();
  await expect(htmlInspection.getByRole('button', {name: '选择 HTML 元素', exact: true})).toBeVisible();
  await htmlInspection.getByRole('button', {name: '选择 HTML 元素', exact: true}).click();
  const htmlTarget = page.locator('#sample section').first();
  const htmlBox = await htmlTarget.boundingBox(); assert(htmlBox);
  await page.mouse.click(htmlBox.x + Math.min(12, htmlBox.width / 2), htmlBox.y + Math.min(12, htmlBox.height / 2));
  await expect(htmlInspection.locator('[aria-label="HTML 元素详情"]')).toBeVisible();
  await expect(htmlTree.locator('[data-tree-node-id]').first()).toBeVisible();
  const htmlGeometry = await htmlInspection.evaluate(panel => ({panel: panel.getBoundingClientRect().toJSON(), tree: panel.querySelector('.dv-inspection-tree').getBoundingClientRect().toJSON(), details: panel.querySelector('.dv-inspection-details').getBoundingClientRect().toJSON()}));
  assert(htmlGeometry.tree.height >= 96 && htmlGeometry.details.height >= 60 && htmlGeometry.tree.bottom <= htmlGeometry.details.top + 1);
  checks.push({name: step, selectedTag: await htmlInspection.locator('[aria-label="HTML 元素详情"] h3').textContent(), geometry: htmlGeometry});
  await checkpoint('01c-html-tree-details', htmlGeometry);
  await htmlInspection.getByRole('button', {name: '关闭HTML Inspection', exact: true}).click();
  step = 'Runtime tree selection and highlight';
  const beforeState = requests.filter(request => request.method === 'get_component_state').length;
  await launcher.getByRole('button', {name: 'Runtime Inspection', exact: true}).click();
  await expect(inspection).toBeVisible();
  const heading = await inspection.locator('[data-harness-panel-drag-handle]').boundingBox(); assert(heading);
  await page.mouse.move(heading.x + 40, heading.y + 18); await page.mouse.down();
  await page.mouse.move(heading.x - 460, heading.y + 18, {steps: 8}); await page.mouse.up();
  const tree = inspection.locator('[data-dancingai-exploration-section]');
  await tree.getByRole('button', {name: 'ExampleOrder', exact: true}).click();
  const selectedId = await tree.locator('[data-tree-component-id][data-selected]').getAttribute('data-tree-component-id'); assert(selectedId);
  const painted = page.locator(`[data-dancingai-overlay-root]`).locator(`[data-dancingai-component-id="${selectedId}"]`);
  await expect(painted.first()).toBeVisible();
  const target = page.locator('#sample section');
  const targetBox = await target.boundingBox(), paintBoxes = await painted.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
  assert(targetBox && paintBoxes.some(box => Math.abs(box.x-targetBox.x) < 3 && Math.abs(box.y-targetBox.y) < 3));
  checks.push({name: step, selectedId, targetBox, paintBoxes}); await checkpoint('02-selected-highlight', {selectedId, targetBox, paintBoxes});
  step = 'automatic state entry';
  await expect(inspection.getByRole('heading', {name: '状态', exact: true})).toBeVisible();
  await expect(inspection.getByRole('button', {name: '复制当前状态', exact: true})).toBeEnabled();
  const afterState = requests.filter(request => request.method === 'get_component_state').length; assert(afterState > beforeState);
  await inspection.getByRole('button', {name: '复制当前状态', exact: true}).click();
  const stateText = await readText(); assert(JSON.parse(stateText).componentId === selectedId);
  await writeFile(`${evidence}/state-copy.json`, stateText);
  checks.push({name: step, readsBefore: beforeState, readsAfterSelection: afterState, state: JSON.parse(stateText)});
  await checkpoint('03-automatic-state');
  step = 'copy original source and nested structure';
  await inspection.getByRole('button', {name: /复制源码位置/}).click();
  const source = await readText(); assert(/sample\.tsx:\d+/.test(source));
  await inspection.getByRole('button', {name: '复制结构', exact: true}).click();
  await expect.poll(readText).toContain('<ExampleOrder');
  const structure = await readText(); await writeFile(`${evidence}/structure-copy.txt`, structure);
  await inspection.getByRole('button', {name: '复制现场', exact: true}).click();
  await expect.poll(readText, {timeout: 30000}).toContain('Component: ExampleOrder');
  const portable = await readText(); assert(portable.includes(source) && portable.includes('State:') && portable.includes('<ExampleOrder'));
  await writeFile(`${evidence}/portable-copy.txt`, portable); checks.push({name: step, source, nestedTags: true});
  step = 'read and copy real selected PNG';
  await inspection.getByRole('button', {name: '读取截图', exact: true}).click();
  await expect(inspection.getByRole('button', {name: '复制选中对象', exact: true})).toBeVisible({timeout: 30000});
  const imageRoles = await inspection.locator('.dv-inspection-image-actions button').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label')));
  assert(imageRoles.includes('复制选中对象') && imageRoles.includes('复制可见页面'));
  if (!imageRoles.includes('复制父级')) {
    assert(portable.includes('parent image unavailable: parent-unavailable'), 'A missing parent image must retain the actual provider gap.');
    checks.push({name: 'root-component parent coverage', expectedGap: 'parent-unavailable', reason: 'ExampleOrder is a Runtime root with no parent component'});
  }
  const selectedImage = await inspection.locator('a[download="inspection-selected.png"]').getAttribute('href'); assert(selectedImage?.startsWith('data:image/png;base64,'));
  await writeFile(`${evidence}/selected-capture.png`, Buffer.from(selectedImage.split(',')[1], 'base64'));
  await inspection.getByRole('button', {name: '复制选中对象', exact: true}).click();
  await expect(observer('.hui-transient-notice').filter({hasText: '选中对象图片已复制'})).toBeVisible();
  const clipboardImage = await page.evaluate(async original => {
    const items = await navigator.clipboard.read(), blob = await items.find(item => item.types.includes('image/png')).getType('image/png');
    const decode = async image => {const bitmap = await createImageBitmap(image), canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height; const context = canvas.getContext('2d'); context.drawImage(bitmap, 0, 0); bitmap.close(); return {width: canvas.width, height: canvas.height, data: context.getImageData(0,0,canvas.width,canvas.height).data};};
    const a = await decode(blob), b = await decode(await (await fetch(original)).blob());
    const bytes = new Uint8Array(await blob.arrayBuffer()); let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
    return {width: a.width, height: a.height, size: blob.size, base64: btoa(binary), samePixels: a.width === b.width && a.height === b.height && a.data.every((value, index) => value === b.data[index]), colors: new Set(Array.from({length: a.data.length/4}, (_,index) => a.data.slice(index*4,index*4+4).join(','))).size};
  }, selectedImage);
  assert(clipboardImage.samePixels && clipboardImage.width > 1 && clipboardImage.height > 1 && clipboardImage.colors > 1);
  await writeFile(`${evidence}/clipboard-selected.png`, Buffer.from(clipboardImage.base64, 'base64'));
  const {base64: _clipboardBytes, ...imageMetadata} = clipboardImage; checks.push({name: step, imageRoles, ...imageMetadata});
  await checkpoint('04-real-images', imageMetadata);
  step = 'persistent screenshot thumbnail and original preview';
  const thumbnail = inspection.getByRole('button', {name: '预览选中对象', exact: true});
  await expect(thumbnail.locator('img')).toBeVisible();
  const capturesBeforePreview = requests.filter(request => request.method === 'capture_review_preview').length;
  await thumbnail.click();
  const preview = observer('dialog[open]');
  await expect(preview.getByRole('img', {name: '选中对象原图', exact: true})).toBeVisible();
  assert.equal(await preview.getByRole('img').getAttribute('src'), selectedImage);
  assert.equal(requests.filter(request => request.method === 'capture_review_preview').length, capturesBeforePreview);
  await checkpoint('04b-original-image-preview');
  await preview.getByRole('button', {name: '关闭', exact: true}).click();
  await expect(thumbnail.locator('img')).toBeVisible();
  checks.push({name: step, originalBytes: true, noRecapture: true});
  step = 'local add and native image paste into shared Feedback';
  await inspection.getByRole('button', {name: '添加到反馈', exact: true}).click();
  const prose = composer.getByRole('textbox', {name: '反馈正文', exact: true});
  await expect(prose).toBeVisible({timeout: 30000}); await expect(prose).toHaveValue(/\[#1\]/);
  await prose.fill('Portable Page unsent draft [#1]\n'); await prose.focus(); await prose.press('End');
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
  await expect(prose).toHaveValue(/\[#2\]/); await expect(composer.locator('[aria-label="反馈资源"]')).toContainText('[#2]');
  const bundle = await downloadBundle('pasted-local-bundle');
  const pastedImage = materials(bundle).find(item => item.id === 2);
  assert.equal(bundle.references[0].id, 1); assert.equal(bundle.references[0].retention, undefined); assert.equal(pastedImage?.id, 2); assert.equal(pastedImage.mediaType, 'image/png');
  const pastedPixels = await page.evaluate(async base64 => {const blob = await (await fetch('data:image/png;base64,' + base64)).blob(), bitmap = await createImageBitmap(blob); const result = {width: bitmap.width, height: bitmap.height}; bitmap.close(); return result;}, pastedImage.base64);
  assert.deepEqual(pastedPixels, {width: imageMetadata.width, height: imageMetadata.height});
  checks.push({name: step, contextId: 1, imageId: 2, pastedPixels}); await checkpoint('05-pasted-image');
  step = 'selection-free quick material and unsent copy';
  await composer.getByRole('button', {name: '添加页面结构', exact: true}).click(); await expect(prose).toHaveValue(/\[#3\]/);
  await composer.getByRole('button', {name: '添加页面截图', exact: true}).click(); await expect(prose).toHaveValue(/\[#4\]/, {timeout: 30000});
  if (process.env.BROWSER_PORTABLE_FOLLOWUP === '1') {
    step = 'uploaded local text resource';
    const fileText = '# Portable Page material\nActual local UTF-8 file bytes.\n';
    await composer.getByLabel('选择资源文件', {exact: true}).setInputFiles({name: 'portable-page.md', mimeType: 'text/markdown', buffer: Buffer.from(fileText)});
    await expect(composer.locator('[aria-label="反馈资源"]')).toContainText('portable-page.md');
    const fileBundle = await downloadBundle('uploaded-file-bundle');
    const file = materials(fileBundle).find(item => item.name === 'portable-page.md');
    assert(file && Buffer.from(file.base64, 'base64').toString('utf8') === fileText);
    checks.push({name: step, id: file.id, mediaType: file.mediaType, originalBytes: true});
    step = 'console error local resource';
    const sentinel = 'Portable Page console observation ' + Date.now();
    await page.evaluate(message => console.error(message), sentinel);
    await composer.getByRole('button', {name: '添加控制台错误', exact: true}).click();
    await expect(composer.locator('[aria-label="反馈资源"]')).toContainText('console-errors');
    const consoleBundle = await downloadBundle('console-resource-bundle');
    const consoleResource = consoleBundle.resources?.find(resource => resource.source === 'console');
    assert(consoleResource);
    const consoleText = Buffer.from(consoleResource.base64, 'base64').toString('utf8');
    assert(consoleText.includes('Page:') && consoleText.includes('Records:') && consoleText.includes(sentinel));
    checks.push({name: step, resource: {id: consoleResource.id, mediaType: consoleResource.mediaType}, actualPostActivationError: true});
  }
  const finalBundle = await downloadBundle('final-unsent-bundle');
  assert.deepEqual(finalBundle.references.map(item => item.id), [1,3,4]); assert.equal(materials(finalBundle).find(item => item.id === 2)?.id, 2);
  assert(finalBundle.references.find(item => item.id === 3).structure.nodes.length > 0);
  assert.equal(finalBundle.references.find(item => item.id === 4).visual[0].role, 'page');
  await composer.getByRole('button', {name: '复制给 AI', exact: true}).click();
  await expect.poll(readText).toContain('Portable Page unsent draft');
  const finalText = await readText(); for (const id of [1,2,3,4]) assert(finalText.includes(`[#${id}]`)); assert(finalText.includes('<ExampleOrder'));
  await writeFile(`${evidence}/unsent-copy.txt`, finalText);
  checks.push({name: step, ids: [1,2,3,4], references: finalBundle.references.length, materials: materials(finalBundle).length, remoteWrites: forbidden.length});
  await checkpoint('06-unsent-feedback', {body: await prose.inputValue(), references: finalBundle.references.map(({id, context}) => ({id, kind: context.kind})), materials: materials(finalBundle).map(({id, mediaType, name}) => ({id, mediaType, name}))});
  step = 'close and reopen populated draft';
  const beforeClose = await prose.inputValue();
  await launcher.getByRole('button', {name: '关闭页面工具', exact: true}).click(); await expect(launcher).toBeHidden();
  await page.locator('#feedback').click(); await expect(prose).toHaveValue(beforeClose);
  assert(await composer.evaluate(node => node === window.__portableOriginalComposer));
  const reopenedBundle = await downloadBundle('reopened-unsent-bundle');
  assert.deepEqual(reopenedBundle, finalBundle);
  checks.push({name: step, sameComposer: true, sameBundle: true, ids: [1,2,3,4]});
  step = 'ToolPanel actual state and selected internal subtree copy';
  await launcher.getByRole('button', {name: 'Runtime Inspection', exact: true}).click();
  for (const label of ['Surface', 'Workspace', 'TwoPanelLayout']) {
    const select = tree.getByRole('button', {name: label, exact: true}).first(); await expect(select).toBeVisible();
    const expand = select.locator('..').getByRole('button', {name: '展开', exact: true});
    if (await expand.count()) await expand.click();
  }
  await tree.getByRole('button', {name: 'ToolPanel', exact: true}).first().click();
  await expect(inspection.getByRole('heading', {name: '状态', exact: true})).toBeVisible();
  await expect(inspection.getByRole('button', {name: '复制当前状态', exact: true})).toBeEnabled();
  await inspection.getByRole('button', {name: '复制当前状态', exact: true}).click();
  const toolStateText = await readText(), toolState = JSON.parse(toolStateText);
  await writeFile(`${evidence}/toolpanel-state.json`, toolStateText);
  await inspection.getByRole('button', {name: /复制源码位置/}).click();
  const toolSource = await readText(); assert(toolSource.includes('two-panel-layout.tsx:'));
  await inspection.getByRole('button', {name: '复制现场', exact: true}).click();
  await expect.poll(readText, {timeout: 30000}).toContain('Component: ToolPanel');
  const toolCopy = await readText(); await writeFile(`${evidence}/toolpanel-copy.txt`, toolCopy);
  assert(toolCopy.includes(toolSource) && toolCopy.includes('State:'));
  if (toolState.error?.providerReason) assert(toolCopy.includes(toolState.error.providerReason));
  const subtreeStart = toolCopy.indexOf('<ToolPanel'), subtreeEnd = toolCopy.indexOf('</ToolPanel>', subtreeStart);
  assert(subtreeStart >= 0 && subtreeEnd > subtreeStart, 'Selected ToolPanel must retain an expanded internal subtree.');
  assert((toolCopy.slice(subtreeStart, subtreeEnd).match(/<[A-Za-z_][\w.:-]*(?:\s|\/|>)/g) ?? []).length > 1);
  const toolImageRoles = await inspection.locator('.dv-inspection-image-actions button').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label')));
  assert.deepEqual(toolImageRoles, ['复制选中对象', '复制父级', '复制可见页面']);
  checks.push({name: step, state: toolState, source: toolSource, internalSubtree: true, imageRoles: toolImageRoles});
  await checkpoint('07-toolpanel-state-subtree', {state: toolState, source: toolSource, imageRoles: toolImageRoles});
  if (process.env.BROWSER_PORTABLE_FOLLOWUP === '1') {
    step = 'selected component local two-level structure';
    await inspection.getByRole('button', {name: '添加选中组件结构', exact: true}).click();
    await expect(composer.getByRole('textbox', {name: '反馈正文', exact: true})).toBeVisible();
    await expect(composer.getByRole('textbox', {name: '反馈正文', exact: true})).toHaveValue(new RegExp(`\\[#${finalBundle.nextId}\\]`));
    const selectedBundle = await downloadBundle('selected-component-structure-bundle');
    const selected = selectedBundle.references.at(-1), graph = selected.structure;
    assert(selected.context.component.displayName === 'ToolPanel' && graph?.selectedId === selected.context.component.id);
    assert(!selected.visual?.length && !selected.retention);
    const byId = new Map(graph.nodes.map(node => [node.id, node]));
    let ancestors = 0, parent = byId.get(graph.selectedId)?.parentId;
    while (parent && byId.has(parent)) {ancestors++; parent = byId.get(parent).parentId; assert(ancestors <= 2);}
    checks.push({name: step, id: selected.id, ancestors, nodes: graph.nodes.length});
    step = 'Runtime whole-page component structure';
    await composer.getByRole('button', {name: '添加组件结构', exact: true}).click();
    await expect(composer.getByRole('textbox', {name: '反馈正文', exact: true})).toHaveValue(new RegExp(`\\[#${selectedBundle.nextId}\\]`));
    const pageBundle = await downloadBundle('page-component-structure-bundle');
    const pageStructure = pageBundle.references.at(-1);
    assert(pageStructure.id > selected.id && pageStructure.structure.basis === 'runtime' && pageStructure.structure.selectedId === undefined);
    checks.push({name: step, id: pageStructure.id, nodes: pageStructure.structure.nodes.length});
  }
  }
  assert.deepEqual(forbidden, []); assert.deepEqual(errors, []);
  const report = {status: gaps.length ? 'partial' : 'pass', url: page.url(), artifact: process.env.PAGE_PORTABLE_ARTIFACT ?? 'controller release record required', basis: 'daily5440 live development source with adopted public shared outputs', checks, gaps, errors, forbidden, requests};
  await writeFile(`${evidence}/result.json`, JSON.stringify(report, null, 2)); console.log(JSON.stringify({status: report.status, evidence, checks: checks.map(check => check.name)}));
} catch (error) {
  await page.screenshot({path: `${evidence}/failure.png`, fullPage: true}).catch(() => {});
  await writeFile(`${evidence}/failure.json`, JSON.stringify({step, error: String(error), checks, gaps, errors, forbidden, requests, dom: await page.locator('body').innerText().catch(() => ''), observerText: await observer('.dv-tools').innerText().catch(() => '')}, null, 2));
  console.error(JSON.stringify({evidence, step, error: String(error)})); throw error;
} finally {
  await writeFile(`${evidence}/native-detail-responses.json`,JSON.stringify(detailResponses,null,2));
  if(process.env.PAGE_PORTABLE_GEOMETRY_TRACE==='1') {
    await writeFile(`${evidence}/native-style-events.json`,JSON.stringify(await page.evaluate(()=>window.__portableStyleEvents??[]),null,2));
    await writeFile(`${evidence}/observer-roots.json`,JSON.stringify(await page.evaluate(()=>window.__portableRoots.map(root=>({host:root.host.outerHTML.slice(0,150),connected:root.host.isConnected,sameDocument:root.host.ownerDocument===document,location:root.host.ownerDocument.defaultView?.location.href}))),null,2));
  }
  await context.close(); await browser.close();
}
