/** Nine portable-context outcomes in real MV3 Chrome; all data/profile writes are disposable. */
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdir, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {chromium, expect, selectors} from '@playwright/test';
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';
import {createFeedbackServiceBinding} from '@dancingai/api/feedback/node';
import {createContextBinding} from '@dancingai/api/context/node';
import {createFeedback} from '@dancingai/feedback/node';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {attachTarget} from './cdp-target.mjs';

// Deliberately no default artifact: the controller must select its final built output.
assert(process.env.BROWSER_CONTEXT_ARTIFACT, 'Set BROWSER_CONTEXT_ARTIFACT to the controller-approved final artifact.');
assert(process.env.BROWSER_PORTABLE_EVIDENCE, 'Set BROWSER_PORTABLE_EVIDENCE to a fresh evidence directory.');
const candidate = resolve(process.env.BROWSER_CONTEXT_ARTIFACT);
const evidence = resolve(process.env.BROWSER_PORTABLE_EVIDENCE);
const runtimeUrl = process.env.BROWSER_CONTEXT_URL ?? 'http://127.0.0.1:5440/?dancingai=true&surface=sidebar';
const diagnostic = process.env.BROWSER_PORTABLE_DIAGNOSTIC === 'true';
assert.equal(new URL(runtimeUrl).hostname, '127.0.0.1', 'Runtime is the existing local daily host.');
const manifest = JSON.parse(await readFile(join(candidate, 'manifest.json'), 'utf8'));
await mkdir(evidence, {recursive: true});
assert.deepEqual(await readdir(evidence), [], 'Preserve earlier attempts; use a new empty evidence directory.');
const temporary = await mkdtemp(join(tmpdir(), 'portable-context-'));
const pricingCards = [
  {id: 'basic', heading: 'Basic', price: '$9 per month', content: '1 local workspace'},
  {id: 'team', heading: 'Team', price: '$29 per month', content: '5 local workspaces'},
  {id: 'business', heading: 'Business', price: '$79 per month', content: '20 local workspaces'},
  {id: 'enterprise', heading: 'Enterprise', price: '$199 per month', content: '100 local workspaces'},
];
// Follow-up-only DOM facts and a nonsemantic pick target; the accepted base fixture is unchanged.
const followupDomFactsFixture = process.env.BROWSER_PORTABLE_FOLLOWUP === 'true' ? `
  <aside id="portable-dom-facts" aria-label="Portable business area" style="position:absolute;left:36px;top:260px;width:380px;background:white;padding:12px">
    <span id="portable-action-name" hidden>Toggle portable details</span>
    <span id="portable-action-description" hidden>Shows the local portable details.</span>
    <div id="portable-shell-wrapper"><div id="portable-layout-wrapper">
    <div id="portable-dom-action" role="button" tabindex="0" aria-labelledby="portable-action-name"
      aria-describedby="portable-action-description" aria-controls="portable-dom-details"
      aria-expanded="false" aria-pressed="mixed" style="padding:16px;border:2px solid #312e81"><span>DOM action target</span></div>
    </div></div>
    <div id="portable-dom-details" hidden>Local details</div>
    <div id="portable-content-block">Local order summary: 2 items, total 42.</div>
    <input id="portable-dom-checkbox" type="checkbox" aria-label="Portable checked option" checked disabled>
    <div id="portable-technical-target" aria-hidden="true" style="padding:16px;background:#ddd6fe"
      onclick="this.dataset.clicks=String(+(this.dataset.clicks||0)+1)">Technical DOM pick target</div>
  </aside>
  <div id="portable-pricing-fixture" style="position:absolute;left:500px;top:620px;width:870px;padding:12px;background:white">
    <h2 style="margin:0 0 12px">Local pricing options</h2>
    <div id="portable-pricing-shell"><div id="portable-pricing-layout" style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px">
      ${pricingCards.map(card => `<div id="portable-card-${card.id}" style="padding:10px;border:1px solid #6366f1">
        <h3>${card.heading}</h3><p id="portable-price-${card.id}">${card.price}</p><p id="portable-content-${card.id}">${card.content}</p>
        <button id="portable-buy-${card.id}" onclick="this.dataset.clicks=String(+(this.dataset.clicks||0)+1)">Buy ${card.heading}</button>
      </div>`).join('')}
    </div></div>
    <ul id="portable-pricing-list"><li>Monthly billing</li><li>Cancel locally</li><li>No setup fee</li></ul>
  </div>` : '';
const fixture = createServer((_request, response) => {
  response.setHeader('content-type', 'text/html; charset=utf-8');
  response.end(`<!doctype html><html><head><title>Portable ordinary HTML</title><style>
    html{background:#e0e7ff}body{margin:0;min-height:900px;font:18px system-ui;color:#172033}
    main{position:absolute;left:780px;top:230px;width:460px;background:#bbf7d0;padding:24px}
    section{padding:22px;background:#fef3c7}button{font:inherit;padding:18px;background:#fb923c;border:2px solid #9a3412}
    h1{margin:80px 36px}input{display:block;margin:24px 36px}
  </style></head><body><h1>普通网页 · 没有 Runtime 或反馈服务</h1>
  <main id="parent"><section id="selected-parent"><h2>真实捕获对象</h2>
  <button id="subject" onclick="this.dataset.clicks=String(+(this.dataset.clicks||0)+1)">检查橙色按钮</button>
  <div><span id="below-depth-three">深层节点</span></div></section></main>
  ${followupDomFactsFixture}<input aria-label="私人输入" value="DO-NOT-COPY-PORTABLE-SECRET"></body></html>`);
});
const checks = [], errors = [], blockedWrites = [], diagnosticFailures = [];
let context, cdp, extension, worker, page, sidebar, workerGuard, clipboardReader, localApi, localOrigin, feedbackOwner;
let ordinaryOrigin, ordinaryUrl, clipboardImage, ordinaryCapture, runtimeCapture;
let fixtureStarted = false;
const record = (outcome, detail) => checks.push({outcome, status: 'pass', ...detail});
const json = (name, value) => writeFile(join(evidence, name + '.json'), JSON.stringify(value, null, 2));
const launcher = () => page.locator('[data-harness-tool-launcher]');
const composer = () => page.locator('html > [data-harness-page-context], body > [data-harness-page-context]');
const button = (scope, name) => scope.getByRole('button', {name, exact: true});

async function nativeAction() {
  await page.bringToFront();
  const {targetInfos} = await cdp.send('Target.getTargets', {filter: [{type: 'tab', exclude: false}, {exclude: true}]});
  const target = targetInfos.find(item => item.url === page.url());
  assert(target, 'Original Chrome tab exists.');
  await cdp.send('Extensions.triggerAction', {id: extension.id, targetId: target.targetId});
  await expect(launcher()).toBeVisible();
}
async function openPage(url) {
  page = await context.newPage();
  page.on('pageerror', error => errors.push({url: page.url(), message: error.message}));
  await page.goto(url);
  if (new URL(url).hostname === '127.0.0.1') await context.grantPermissions(['clipboard-read', 'clipboard-write'], {origin: new URL(url).origin});
  await nativeAction();
}
async function checkpoint(name, scope, state = {}) {
  await page.screenshot({path: join(evidence, name + '.png')});
  await writeFile(join(evidence, name + '.aria.yml'), await scope.ariaSnapshot());
  await json(name, {url: page.url(), at: new Date().toISOString(), viewport: page.viewportSize(), state});
}
async function drag(scope, label) {
  const handle = scope.locator('[data-harness-panel-drag-handle]').first();
  const before = await scope.boundingBox(), grip = await handle.boundingBox();
  assert(before && grip, label + ' has a visible drag grip.');
  const x = grip.x + Math.min(35, grip.width / 3), y = grip.y + grip.height / 2;
  const dx = before.x < 300 ? 170 : -150, dy = before.y < 160 ? 110 : -100;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, {steps: 8}); await page.mouse.up();
  const after = await scope.boundingBox(); assert(after);
  assert(Math.abs(after.x - before.x) > 50 && Math.abs(after.y - before.y) > 50, label + ' moves by actual pointer drag.');
  assert(after.x >= 0 && after.y >= 0 && after.x + after.width <= 1441 && after.y + after.height <= 901, label + ' remains reachable.');
  return {before, after};
}
async function selectHtml() {
  await button(launcher(), 'HTML Inspection').click();
  const html = page.locator('[data-harness-inspection-panel="html"]');
  await button(html, '选择元素').click();
  await expect(button(html, '取消选择')).toBeVisible();
  const box = await page.locator('#subject').boundingBox(); assert(box);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(html.locator('[aria-label="节点详情"]')).toContainText('<button>');
  assert.equal(await page.locator('#subject').getAttribute('data-clicks'), null, 'Picking intercepts the business click.');
  return html;
}
async function more() {
  const details = composer().locator('details.more-actions');
  if (!await details.evaluate(element => element.open)) await details.locator(':scope > summary').click();
}
async function downloadBundle(name) {
  await more();
  const downloading = page.waitForEvent('download');
  await button(composer(), '下载上下文 JSON').click();
  const path = join(evidence, name + '.json'); await (await downloading).saveAs(path);
  return JSON.parse(await readFile(path, 'utf8'));
}
async function messages() {return worker.evaluate(() => globalThis.__portableAcceptanceMessages);}
async function readClipboard(operation) {
  // inspection.test is intentionally insecure; read the real system clipboard in a secure local tab.
  const reader = await page.evaluate(() => !!navigator.clipboard) ? page : clipboardReader;
  await reader.bringToFront();
  try {return await reader.evaluate(operation);} finally {await page.bringToFront();}
}
async function noContextOrFeedbackWrites(label) {
  const effects = (await messages()).filter(item => ['retain-context', 'submit-composition', 'recover-composition'].includes(item.operation));
  assert.deepEqual(effects, [], label + ': copy/local add/quick actions never request retention or submission.');
  assert.deepEqual(blockedWrites, [], label + ': no forbidden HTTP mutation was attempted.');
}
async function clipboardPng(name) {
  const result = await readClipboard(async () => {
    for (const item of await navigator.clipboard.read()) if (item.types.includes('image/png')) {
      const bytes = new Uint8Array(await (await item.getType('image/png')).arrayBuffer());
      let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
      return {mediaType: 'image/png', base64: btoa(binary)};
    }
    throw Error('Clipboard has no actual image/png bytes.');
  });
  await writeFile(join(evidence, name + '.png'), Buffer.from(result.base64, 'base64'));
  return result;
}
async function imageFacts(image) {
  assert.equal(Buffer.from(image.base64, 'base64').subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'Actual PNG signature.');
  return page.evaluate(async image => {
    const bitmap = await createImageBitmap(await (await fetch(`data:${image.mediaType};base64,${image.base64}`)).blob());
    const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
    const draw = canvas.getContext('2d'); draw.drawImage(bitmap, 0, 0);
    const pixels = draw.getImageData(0, 0, bitmap.width, bitmap.height).data;
    const colors = new Set(); for (let i = 0; i < pixels.length; i += 16) colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`);
    const result = {width: bitmap.width, height: bitmap.height, colors: colors.size}; bitmap.close(); return result;
  }, image);
}
async function samePixels(left, right) {
  const result = await page.evaluate(async ({left, right}) => {
    const decode = async image => {
      const bitmap = await createImageBitmap(await (await fetch(`data:${image.mediaType};base64,${image.base64}`)).blob());
      const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
      const draw = canvas.getContext('2d'); draw.drawImage(bitmap, 0, 0);
      const result = {width: bitmap.width, height: bitmap.height, data: draw.getImageData(0, 0, bitmap.width, bitmap.height).data};
      bitmap.close(); return result;
    };
    const a = await decode(left), b = await decode(right);
    if (a.width !== b.width || a.height !== b.height) return {equal: false, dimensions: [a.width, a.height, b.width, b.height]};
    let different = 0; for (let i = 0; i < a.data.length; i++) if (a.data[i] !== b.data[i]) different++;
    return {equal: different === 0, different, width: a.width, height: a.height};
  }, {left, right});
  assert(result.equal, 'Decoded PNG pixels survive clipboard/export: ' + JSON.stringify(result));
  return result;
}
function portableText(text, selectedTag) {
  if (selectedTag) assert(new RegExp(`<${selectedTag}(?:\\s|>|/)`).test(text), 'Portable tags include the actual selected node.');
  assert(!/context-\d+(?:-[\w-]+)?\.(?:json|png|jpe?g|webp)\b/i.test(text), 'Text copy does not claim an unaccompanied local JSON/image file.');
  assert(!/\bid="(?:component_[^"]+|[^"]*:html:\d+)"/.test(text), 'Default tags stay compact; structured data retains exact IDs.');
}
function checkDepth(structure) {
  assert(structure?.nodes.length, 'Frozen page structure contains actual nodes.');
  const nodes = new Map(structure.nodes.map(node => [node.id, node]));
  const selectedPath = new Set(); let selected = nodes.get(structure.selectedId);
  while (selected) {assert(!selectedPath.has(selected.id)); selectedPath.add(selected.id); selected = nodes.get(selected.parentId);}
  let maximum = 0, overviewMaximum = 0, selectedBranchMaximum = 0;
  for (const node of nodes.values()) {
    const chain = [node], seen = new Set([node.id]); let ancestor = node.parentId;
    while (nodes.has(ancestor)) {assert(!seen.has(ancestor)); seen.add(ancestor); chain.push(nodes.get(ancestor)); ancestor = nodes.get(ancestor).parentId;}
    const visible = item => item.semantic !== false || item.id === structure.selectedId;
    const depth = chain.filter(visible).length, selectedIndex = chain.findIndex(item => item.id === structure.selectedId);
    const branchDepth = selectedIndex < 0 ? Infinity : chain.slice(0, selectedIndex + 1).filter(visible).length;
    assert(depth <= 3 || branchDepth <= 3 || selectedPath.has(node.id), 'Graph retains semantic overview3 plus original selected ancestry/subtree3.');
    maximum = Math.max(maximum, depth);
    if (depth <= 3) overviewMaximum = Math.max(overviewMaximum, depth);
    if (branchDepth <= 3) selectedBranchMaximum = Math.max(selectedBranchMaximum, branchDepth);
  }
  return {count: nodes.size, maximum, overviewMaximum, selectedBranchMaximum, selectedId: structure.selectedId};
}
async function checkCapture(name, reference) {
  const capture = {snapshot: reference.context, structure: reference.structure, visual: reference.visual};
  const depth = checkDepth(capture.structure);
  assert(capture.structure.selectedId, 'Selected capture retains the original selected ID separately from compact text.');
  const selectedNode = capture.structure.nodes.find(node => node.id === capture.structure.selectedId); assert(selectedNode);
  if (capture.snapshot.kind === 'component') assert.equal(selectedNode.id, capture.snapshot.component.id);
  else assert.equal(selectedNode.tag, capture.snapshot.element.tag, 'Structured DOM tag is independent from the rich display label.');
  const roles = capture.visual?.map(image => image.role);
  const expected = capture.snapshot.kind === 'component' && !capture.snapshot.component.parentId ? ['page', 'selected'] : ['page', 'parent', 'selected'];
  assert.deepEqual([...(roles ?? [])].sort(), expected, name + ': every available screenshot has its original role.');
  if (!expected.includes('parent')) assert(capture.snapshot.gaps.some(gap => /parent.*(?:unavailable|missing)/i.test(gap)), 'A root component reports its absent parent image truthfully.');
  const images = {};
  for (const image of capture.visual) {
    assert.equal(image.mediaType, 'image/png');
    await writeFile(join(evidence, `${name}-${image.role}.png`), Buffer.from(image.base64, 'base64'));
    images[image.role] = await imageFacts(image); assert(images[image.role].colors > 2, 'Capture is not a blank placeholder.');
  }
  if (images.parent) {
    assert(images.selected.width <= images.parent.width && images.selected.height <= images.parent.height, 'Parent image contains a wider original region.');
    assert(images.parent.width <= images.page.width && images.parent.height <= images.page.height);
  }
  await json(name + '-capture-facts', {snapshot: capture.snapshot, structure: capture.structure, depth, images});
  return capture;
}
async function copyImages(scope, name, capture) {
  const copied = {};
  // Role-specific copy controls share the existing frozen thumbnail observation.
  for (const [role, label] of [['parent', '父对象'], ['page', '可见页面'], ['selected', '所选对象']]) {
    const copy = button(scope, `复制${label}截图`);
    if (!await copy.count()) continue;
    await copy.click();
    await expect(copy).toBeEnabled({timeout: 30000});
    try {await expect(scope).toContainText('PNG 截图已复制。');}
    catch (error) {
      if (!diagnostic) throw error;
      const failure = {name, role, feature: 'image-copy', error: String(error), actual: await scope.innerText()}; diagnosticFailures.push(failure);
      await checkpoint(name + '-clipboard-failure', scope, failure); break;
    }
    copied[role] = await clipboardPng(`${name}-clipboard-${role}`);
    if (capture) await samePixels(copied[role], capture.visual.find(image => image.role === role));
  }
  return copied;
}
function forbiddenWrite(method, address) {
  const url = new URL(address);
  const mutation = !['GET', 'HEAD', 'OPTIONS'].includes(method);
  const domainWrite = /\/api\/v1\/(?:context\/import|feedback(?:\/|$)|resources?(?:\/|$))/.test(url.pathname);
  const external = !['127.0.0.1', 'localhost', '[::1]', 'inspection.test'].includes(url.hostname);
  return mutation && url.origin !== localOrigin && (domainWrite || external) && /^https?:$/.test(url.protocol);
}
async function sidebarPointer(label) {
  const matching = `[...document.querySelectorAll('button')].find(el=>(el.innerText.trim()===${JSON.stringify(label)}||el.getAttribute('aria-label')===${JSON.stringify(label)})&&!el.disabled&&el.getBoundingClientRect().height)`;
  await sidebar.wait(matching, label);
  const point = await sidebar.evaluate(`(()=>{const el=${matching};el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await sidebar.send('Input.dispatchMouseEvent', {type: 'mousePressed', button: 'left', clickCount: 1, ...point});
  await sidebar.send('Input.dispatchMouseEvent', {type: 'mouseReleased', button: 'left', clickCount: 1, ...point});
}
async function openSettings() {
  await button(launcher(), '连接与设置').click();
  let target;
  await expect.poll(async () => !!(target = (await cdp.send('Target.getTargets')).targetInfos.find(item => item.url === `chrome-extension://${extension.id}/sidepanel/index.html`))).toBe(true);
  await sidebar?.close(); sidebar = await attachTarget(cdp, target.targetId);
  await sidebar.wait(`document.querySelector('[aria-label="设置"], [aria-label="服务地址"]')`, 'sidebar settings entry');
}
async function readBack(reference, name) {
  assert.equal(new URL(reference.readUrl).origin, localOrigin, 'Only the disposable API may retain contexts.');
  const lanes = {};
  for (const lane of ['summary', 'snapshot', 'structure', 'source', 'state', 'visual']) {
    const url = new URL(reference.readUrl); url.searchParams.set('lane', lane);
    const response = await fetch(url); assert.equal(response.status, 200);
    lanes[lane] = await response.json();
  }
  assert.equal(lanes.snapshot.state, 'available'); assert.equal(lanes.structure.state, 'available'); assert.equal(lanes.visual.state, 'available');
  await json(name + '-readback', {reference, lanes}); return lanes;
}
async function followCopiedLinks(text, reference, visuals, name) {
  const links = [...new Set(text.match(/https?:\/\/[^\s<>）)]+/g) ?? [])].filter(value => /\/api\/v1\/context\/(?:read|image)\?/.test(value));
  const expectedLanes = reference.summary.lanes.filter(lane => ['snapshot', 'source', 'state', 'structure'].includes(lane));
  const actualLanes = links.filter(value => new URL(value).pathname.endsWith('/read')).map(value => new URL(value).searchParams.get('lane')).filter(Boolean);
  assert.deepEqual(actualLanes.sort(), expectedLanes.sort(), 'Copied reference exposes each original available detail lane.');
  assert.equal(links.filter(value => new URL(value).pathname.endsWith('/image')).length, visuals.length, 'Copied text links every original retained image.');
  const reads = [];
  for (const link of links) {
    const url = new URL(link); assert.equal(url.origin, localOrigin, 'Every copied context link stays on the same admitted disposable service.');
    const response = await fetch(url, {headers: {origin: `chrome-extension://${extension.id}`}}); assert.equal(response.status, 200);
    if (url.pathname.endsWith('/image')) {
      const index = Number(url.searchParams.get('index')), original = visuals[index]; assert(original);
      assert.equal(response.headers.get('content-type'), original.mediaType);
      const bytes = Buffer.from(await response.arrayBuffer());
      await writeFile(join(evidence, `${name}-direct-${original.role}.png`), bytes);
      const pixels = await samePixels({mediaType: original.mediaType, base64: bytes.toString('base64')}, original);
      reads.push({link, mediaType: original.mediaType, role: original.role, pixels});
    } else {
      const result = await response.json(); assert.equal(result.state, 'available');
      reads.push({link, lane: result.lane, resourceAddress: result.resourceAddress});
    }
  }
  await json(name + '-copied-link-reads', reads);
}

/** Focused follow-up; the controller must release the artifact hold before invocation. */
async function runResourceFollowup() {
  const {projectExplorationComponents} = await import('@dancingai/inspection/overlay');
  const resourcesOnly = process.env.BROWSER_PORTABLE_RESOURCES_ONLY === 'true';
  const bridgeOnly = process.env.BROWSER_PORTABLE_BRIDGE_ONLY === 'true';
  const scopeName = bridgeOnly ? 'same-document-bridge-observation' : resourcesOnly ? 'resource-only-followup' : 'resource-followup';
  const followupChecks = [], followupErrors = [], followupBlocked = [], requests = [], inventories = [], runtimeReads = [], domainRequests = [];
  const expectedErrors = new Set(['portable-followup-rejection', 'portable-followup-runtime-rejection']);
  // Controller #37540 includes credential recovery in every focused follow-up.
  const workerRecovery = true;
  const disposableCredential = workerRecovery ? 'portable-disposable-acceptance-' + Date.now() : undefined;
  const messageHistory = [], observedServiceRequests = new WeakSet(); let discoveryCount = 0, domainAuthorizationChecks = 0;
  let followupContext, followupCdp, followupExtension, followupWorker, followupWorkerGuard, followupPage, followupSidebar, followupClipboardReader, followupApi, followupOrigin, followupOwner;
  let followupFixtureStarted = false, step = 'preparing';
  const followupRecord = (name, detail = {}) => followupChecks.push({name, status: 'pass', ...detail});
  const followupJson = (name, value) => writeFile(join(evidence, name + '.json'), JSON.stringify(value, null, 2));
  const observe = selector => followupPage.locator('portablepage=' + selector);
  const pageLauncher = () => observe('.dv-tool-launcher');
  const pageInspection = () => observe('.dv-tool-panel[aria-label="Runtime Inspection"]');
  const followupComposer = (embedded = false) => embedded ? observe('[data-harness-page-context]') : followupPage.locator('html > [data-harness-page-context], body > [data-harness-page-context]');
  const followupLauncher = () => followupPage.locator('[data-harness-tool-launcher]');
  const followupButton = (scope, name) => scope.getByRole('button', {name, exact: true});
  const followupMessages = async () => [...messageHistory, ...(followupWorker ? await followupWorker.evaluate(() => globalThis.__portableFollowupMessages ?? []) : [])];
  const mutations = new Set(['save', 'submitFeedback', 'createAnnotation', 'importResource', 'attachResource', 'detachResource', 'reply', 'setStatus', 'createReview', 'setReviewMembers', 'submitShare', 'reportHandling', 'decideHandling']);
  const forbiddenFollowupWrite = (method, address, body) => {
    const url = new URL(address);
    if (url.origin === followupOrigin || ['GET', 'HEAD', 'OPTIONS'].includes(method)) return false;
    if (forbiddenWrite(method, address) || /\/api\/v1\/feedback-service\/(?:create|reply|status)$/.test(url.pathname)) return true;
    if (url.pathname === '/api/v1/local-feedback/rpc') {
      try {return mutations.has(JSON.parse(body ?? '{}').method);} catch {return true;}
    }
    return false;
  };
  const followupDownload = async (name, embedded = false) => {
    const downloading = followupPage.waitForEvent('download');
    await followupButton(followupComposer(embedded), '下载上下文 JSON').click();
    const path = join(evidence, name + '.json'); await (await downloading).saveAs(path);
    return JSON.parse(await readFile(path, 'utf8'));
  };
  const followupCheckpoint = async (name, scope, state = {}) => {
    await followupPage.screenshot({path: join(evidence, name + '.png')});
    await writeFile(join(evidence, name + '.aria.yml'), await scope.ariaSnapshot());
    await followupJson(name, {step, url: followupPage.url(), state});
  };
  const followupNewPage = async url => {
    followupPage = await followupContext.newPage(); await followupPage.goto(url); await followupPage.bringToFront();
  };
  const followupNativeAction = async () => {
    await followupPage.bringToFront();
    const targets = await followupCdp.send('Target.getTargets', {filter: [{type: 'tab', exclude: false}, {exclude: true}]});
    const target = targets.targetInfos.find(item => item.url === followupPage.url()); assert(target);
    await followupCdp.send('Extensions.triggerAction', {id: followupExtension.id, targetId: target.targetId});
    await expect(followupLauncher()).toBeVisible();
  };
  const followupAttachSidebar = async () => {
    let target;
    await expect.poll(async () => !!(target = (await followupCdp.send('Target.getTargets')).targetInfos.find(item => item.url === `chrome-extension://${followupExtension.id}/sidepanel/index.html`)), {timeout: 30000}).toBe(true);
    await followupSidebar?.close().catch(() => {});
    followupSidebar = await attachTarget(followupCdp, target.targetId);
    await followupSidebar.wait('document.body && document.body.innerText.length > 0', 'follow-up Sidebar mount');
    return followupSidebar;
  };
  const followupSidebarPointer = async expression => {
    await followupSidebar.wait(expression, 'visible enabled Sidebar control');
    const point = await followupSidebar.evaluate(`(()=>{const el=${expression};el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await followupSidebar.send('Input.dispatchMouseEvent', {type: 'mousePressed', button: 'left', clickCount: 1, ...point});
    await followupSidebar.send('Input.dispatchMouseEvent', {type: 'mouseReleased', button: 'left', clickCount: 1, ...point});
  };
  const followupSidebarTextClick = label => followupSidebarPointer(`[...document.querySelectorAll('button')].find(el=>(el.innerText.trim()===${JSON.stringify(label)}||el.getAttribute('aria-label')===${JSON.stringify(label)})&&!el.disabled&&el.checkVisibility())`);
  const followupSetService = async (credential) => {
    if (!await followupSidebar.evaluate(`!![...document.querySelectorAll('[aria-label="服务地址"]')].find(el=>el.checkVisibility())`)) await followupSidebarTextClick('设置');
    await followupSidebarPointer(`document.querySelector('[aria-label="服务地址"]')`);
    await followupSidebar.send('Input.dispatchKeyEvent', {type: 'rawKeyDown', key: 'a', code: 'KeyA', modifiers: process.platform === 'darwin' ? 4 : 2, windowsVirtualKeyCode: 65, commands: ['selectAll']});
    await followupSidebar.send('Input.dispatchKeyEvent', {type: 'keyUp', key: 'a', code: 'KeyA', modifiers: process.platform === 'darwin' ? 4 : 2, windowsVirtualKeyCode: 65});
    await followupSidebar.send('Input.insertText', {text: followupOrigin + '/'});
    if (credential) {await followupSidebarPointer(`document.querySelector('[aria-label="访问凭据"]')`); await followupSidebar.send('Input.insertText', {text: credential});}
    else assert.equal(await followupSidebar.evaluate(`document.querySelector('[aria-label="访问凭据"]').value`), '', 'Same-origin reconnect supplies no new credential.');
    await followupSidebarTextClick('连接服务');
    await expect.poll(async () => {
      const reply = await followupSidebar.evaluate(`chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})`);
      return reply.state?.connected && reply.state.origin === followupOrigin && reply.state.spaceId === 'followup';
    }, {timeout: 30000}).toBe(true);
  };
  const followupObserveWorker = async () => {
    await expect.poll(() => !!(followupWorker = followupContext.serviceWorkers().find(item => item.url().startsWith(`chrome-extension://${followupExtension.id}/`))), {timeout: 30000}).toBe(true);
    await expect.poll(() => followupWorker.evaluate(() => chrome.action.onClicked.hasListeners()), {timeout: 30000}).toBe(true);
    const workerTarget = (await followupCdp.send('Target.getTargets')).targetInfos.find(item => item.type === 'service_worker' && item.url === followupWorker.url()); assert(workerTarget);
    followupWorkerGuard = await attachTarget(followupCdp, workerTarget.targetId);
    followupWorkerGuard.on('Fetch.requestPaused', event => {
      const blocked = forbiddenFollowupWrite(event.request.method, event.request.url, event.request.postData);
      if (blocked) followupBlocked.push({method: event.request.method, url: event.request.url, surface: 'extension-worker'});
      void followupWorkerGuard.send(blocked ? 'Fetch.failRequest' : 'Fetch.continueRequest', {requestId: event.requestId, ...(blocked ? {errorReason: 'BlockedByClient'} : {})}).catch(error => followupErrors.push({message: String(error), expected: false}));
    });
    await followupWorkerGuard.send('Fetch.enable', {patterns: [{urlPattern: '*', requestStage: 'Request'}]});
    await followupWorker.evaluate(() => {
      globalThis.__portableFollowupMessages = [];
      chrome.runtime.onMessage.addListener((message, sender) => {
        if (typeof message?.channel === 'string' && /page-context|page-picker|console-context|feedback-service/.test(message.channel)) globalThis.__portableFollowupMessages.push({channel: message.channel, operation: message.operation, action: message.action, tabId: sender.tab?.id});
      });
    });
  };
  const followupNoWrites = async label => {
    assert.deepEqual((await followupMessages()).filter(item => ['retain-context', 'submit-composition', 'recover-composition'].includes(item.operation)), [], label);
    assert.deepEqual(domainRequests, [], label + ': no domain mutation reaches the temporary API.');
    const records = await followupOwner.listDirectory({directory: '.', recursive: true, schema: 'feedback-annotation', limit: 100});
    assert('items' in records); assert.equal(records.items.length, 0, label + ': no feedback record exists.');
    assert.deepEqual(followupBlocked, []);
  };
  const readOriginalInventory = async () => {
    const snapshot = await followupPage.evaluate(() => {
      const client = Reflect.get(window, Symbol.for('@dancingai/client/installation'));
      const lease = client?.acquireLocalComponents(document);
      if (!lease) return undefined;
      try {const snapshot = lease.getSnapshot(); return {status: snapshot.status, records: snapshot.records.map(record => ({...record, childCount: record.childrenIds.length}))};}
      finally {lease.dispose();}
    });
    assert.equal(snapshot?.status, 'ready', 'Read-only lease borrows the original ready Client component producer.');
    assert(snapshot.records.length && snapshot.records.length < 2000, 'Original daily fixture fits the public inventory budget.');
    return snapshot.records;
  };
  const verifyStructure = (structure, original, selectedId) => {
    assert.equal(structure.basis, 'runtime'); assert.equal(structure.selectedId, selectedId);
    const raw = new Map(original.map(node => [node.id, node]));
    const semantic = new Set(projectExplorationComponents(original, false).map(node => node.id));
    const chain = id => {
      const result = [], seen = new Set(); let node = raw.get(id);
      while (node) {assert(!seen.has(node.id), 'Original fixture has acyclic ancestry.'); seen.add(node.id); result.push(node); node = raw.get(node.parentId);}
      return result;
    };
    let expected;
    if (selectedId) {
      assert(semantic.has(selectedId));
      const ancestors = chain(selectedId).slice(1).filter(node => semantic.has(node.id)).slice(0, 2);
      assert.equal(ancestors.length, 2, 'Fixture exercises two real semantic ancestors.');
      const ceiling = ancestors.at(-1).id;
      expected = new Set([selectedId, ...ancestors.map(node => node.id)]);
      let deepest = 0;
      for (const node of original.filter(node => semantic.has(node.id))) {
        const lineage = chain(node.id), selectedIndex = lineage.findIndex(item => item.id === selectedId);
        if (selectedIndex < 0) continue;
        const distance = lineage.slice(0, selectedIndex).filter(item => semantic.has(item.id)).length;
        if (distance <= 2) {expected.add(node.id); deepest = Math.max(deepest, distance);}
      }
      assert.equal(deepest, 2, 'Fixture exercises two real semantic descendant layers.');
      const withPaths = new Set();
      for (const id of expected) for (const node of chain(id)) {withPaths.add(node.id); if (node.id === ceiling) break;}
      expected = withPaths;
    } else {
      expected = new Set(); let deepest = 0;
      for (const node of original.filter(node => semantic.has(node.id))) {
        const lineage = chain(node.id), depth = lineage.filter(item => semantic.has(item.id)).length;
        if (depth <= 3) {deepest = Math.max(deepest, depth); for (const item of lineage) expected.add(item.id);}
      }
      assert.equal(deepest, 3, 'Page fixture exercises three semantic levels.');
    }
    assert.deepEqual(structure.nodes.map(node => node.id).sort(), [...expected].sort(), 'Exact original semantic coverage and technical ancestor paths.');
    for (const node of structure.nodes) {assert.equal(node.parentId, raw.get(node.id).parentId); assert.equal(node.label, raw.get(node.id).displayName); assert.equal(node.semantic !== false, semantic.has(node.id));}
    if (expected.size < original.length) assert(structure.gaps.length, 'Omission is disclosed.');
    return {nodes: structure.nodes.length, semantic: structure.nodes.filter(node => node.semantic !== false).length, originalNodes: original.length, selectedId};
  };
  const selectTreeNode = async (scope, original, selected) => {
    const byId = new Map(original.map(node => [node.id, node]));
    const semantic = new Set(projectExplorationComponents(original, false).map(node => node.id));
    const ancestors = []; let cursor = byId.get(selected.parentId);
    while (cursor) {ancestors.unshift(cursor); cursor = byId.get(cursor.parentId);}
    for (const node of ancestors) {
      if (!semantic.has(node.id)) continue;
      const row = scope.locator(`[data-tree-component-id=${JSON.stringify(node.id)}]`);
      await expect(row).toBeVisible({timeout: 30000});
      const expand = row.getByRole('button', {name: '展开', exact: true});
      if (await expand.count()) await expand.click();
    }
    const row = scope.locator(`[data-tree-component-id=${JSON.stringify(selected.id)}]`);
    await followupButton(row, selected.displayName).click();
    await expect(followupButton(row, selected.displayName)).toHaveAttribute('aria-current', 'true');
  };
  const verifyToolPanelDetails = async scope => {
    const original = await readOriginalInventory();
    const target = await followupPage.evaluate(candidates => {
      const lease = Reflect.get(window, Symbol.for('@dancingai/client/installation')).acquireLocalComponents(document);
      if (!lease) return undefined;
      try {
        for (const candidate of candidates) {
          const roots = [];
          const result = lease.withComponentDomRoots(candidate.id, root => {
            if (root.checkVisibility()) roots.push({tag: root.localName, name: root.getAttribute('aria-label')});
          });
          if (result.status === 'ok' && roots.length) return {...candidate, roots};
        }
      } finally {lease.dispose();}
    }, original.filter(node => node.displayName === 'ToolPanel'));
    assert(target, 'The actual daily Runtime has a visible ToolPanel associated with its original DOM.');
    const before = runtimeReads.length;
    await selectTreeNode(scope, original, target);
    const read = kind => runtimeReads.slice(before).find(item => item.componentId === target.id && item.kind === kind);
    await expect.poll(() => !!read('summary') && !!read('detail'), {timeout: 30000}).toBe(true);
    const summary = read('summary'), detail = read('detail');
    await followupJson('followup-browser-toolpanel-native', {target, summary, detail});
    assert.equal(summary.ok, true); assert.equal(detail.ok, true);
    assert.equal(summary.result.componentId, target.id); assert.equal(detail.result.componentId, target.id);
    assert(summary.result.state.some(line => /^height:/.test(line)), 'ToolPanel exposes its actual named height Hook after the producer repair.');
    assert(!summary.result.state.some(line => /状态暂不可读|未提供状态|已离开|unsupported|source-map-incomplete|map-marked-incomplete/i.test(line)), 'ToolPanel state cannot pass with its original unsupported mapping failure.');
    await expect(scope.locator('.inspection-detail-state')).toHaveText(summary.result.state.join('\n'));
    const props = scope.locator('[aria-label="组件 Props"]'), dom = scope.locator('[aria-label="组件渲染内容"]');
    const disclosure = scope.locator('details:has([aria-label="组件 Props"])'), propsToggle = disclosure.locator(':scope > summary');
    await expect(propsToggle).toHaveText('Props'); await expect(disclosure).toHaveJSProperty('open', false);
    await expect(props).toBeHidden(); await expect(dom).toBeVisible(); await expect(scope.locator('.inspection-detail-state')).toBeVisible();
    assert.equal(detail.result.props.status, 'found'); assert.equal(detail.result.dom.status, 'found');
    await propsToggle.click(); await expect(disclosure).toHaveJSProperty('open', true); await expect(props).toBeVisible();
    await expect.poll(async () => {try {return JSON.parse(await props.innerText());} catch {return undefined;}}).toEqual(detail.result.props.value);
    await propsToggle.click(); await expect(disclosure).toHaveJSProperty('open', false); await expect(props).toBeHidden();
    const rendered = detail.result.dom.value; assert(rendered.roots.length);
    for (const root of target.roots) assert(rendered.roots.some(observed => observed.tag === root.tag && (!root.name || observed.name === root.name)), 'Rendered facts retain the original ToolPanel root tag and supplied name.');
    for (const root of rendered.roots) for (const text of ['<' + root.tag + '>', root.role, root.name, root.description, root.text].filter(Boolean)) await expect(dom).toContainText(text);
    for (const gap of rendered.gaps) await expect(dom).toContainText(gap);
    if (rendered.truncated) await expect(dom).toContainText('渲染内容读取达到上限。');
    await scope.locator('.inspection-detail-state').scrollIntoViewIfNeeded();
    await followupCheckpoint('followup-browser-toolpanel-details', scope, {target, summary, detail, propsDefaultCollapsed: true, propsPayloadComparedAfterOpen: true, propsClosedForScreenshot: true});
    return {componentId: target.id, state: summary.result.state, propsStatus: detail.result.props.status, domStatus: detail.result.dom.status, roots: rendered.roots.length, propsDefaultCollapsed: true};
  };
  const readConsoleOwner = () => followupPage.evaluate(() => Reflect.get(window, Symbol.for('harness:console-context/1'))?.read(location.href));
  const verifyMenuIdle = async (popup, name) => {
    const samples = await popup.evaluate(panel => new Promise(resolve => {
      const started = performance.now(), samples = [];
      const sample = () => {
        const elapsedMs = performance.now() - started;
        samples.push({elapsedMs, connected: panel.isConnected, open: panel.matches(':popover-open')});
        if (elapsedMs >= 1200) resolve(samples); else setTimeout(sample, 50);
      };
      sample();
    }));
    await followupJson('followup-' + name + '-idle', {samples});
    assert(samples.every(sample => sample.connected && sample.open), 'The original native row menu remains open for 1200ms without pointer or keyboard input.');
    return samples;
  };
  const runMenuCheck = async (name, scope, check) => {
    try {const detail = await check(); followupRecord(name, detail); return detail;}
    catch (error) {
      followupChecks.push({name, status: 'fail', error: String(error)});
      await followupCheckpoint('followup-' + name + '-failure', scope, {error: String(error)});
      await followupPage.keyboard.press('Escape');
    }
  };
  const verifyAnchoredPopup = async (scope, name, label = '工作状态', role = 'dialog') => {
    const trigger = followupButton(scope, label), grip = scope.locator('[data-harness-panel-drag-handle]');
    const original = await grip.boundingBox(), anchor = await trigger.boundingBox(); assert(original && anchor);
    const viewport = followupPage.viewportSize(), delta = viewport.height - 16 - anchor.y - anchor.height;
    const move = async (from, dy) => {
      await followupPage.mouse.move(from.x + 80, from.y + from.height / 2); await followupPage.mouse.down();
      await followupPage.mouse.move(from.x + 80, from.y + from.height / 2 + dy, {steps: 8}); await followupPage.mouse.up();
    };
    try {
    await move(original, delta); await trigger.click();
    const popup = scope.getByRole(role, {name: label, exact: true}); await expect(popup).toBeVisible();
    await expect(popup).toHaveAttribute('popover', 'auto'); await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const facts = await popup.evaluate(panel => {
      const root = panel.getRootNode(), anchor = root.querySelector(`[aria-controls="${panel.id}"]`), rect = panel.getBoundingClientRect();
      const hit = root.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return {rect: rect.toJSON(), anchor: anchor?.getBoundingClientRect().toJSON(), placement: panel.getAttribute('data-hui-placement'), topLayer: panel.matches(':popover-open'), sameRoot: anchor?.getRootNode() === root, hit: hit === panel || panel.contains(hit)};
    });
    assert(facts.topLayer && facts.sameRoot && facts.hit);
    assert(facts.rect.x >= 7 && facts.rect.y >= 7 && facts.rect.right <= viewport.width - 7 && facts.rect.bottom <= viewport.height - 7);
    assert(facts.rect.height > viewport.height - facts.anchor.bottom - 14, 'Fixture forces insufficient space below the actual anchor.');
    assert(facts.placement.startsWith('top-'), 'Popup flips above its lower-edge anchor.');
    await followupCheckpoint('followup-' + name, popup, facts);
    if (role === 'menu') facts.idleSamples = await verifyMenuIdle(popup, name);
    await followupPage.keyboard.press('Escape'); await expect(trigger).toHaveAttribute('aria-expanded', 'false'); await expect(trigger).toBeFocused();
    await followupPage.keyboard.press('ArrowDown'); await expect(popup).toBeVisible();
    assert(await popup.evaluate(panel => panel.contains(panel.getRootNode().activeElement) || panel.getRootNode().activeElement === panel));
    if (role === 'menu') {
      const items = popup.getByRole('menuitem');
      await expect(items.first()).toBeFocused(); await followupPage.keyboard.press('End'); await expect(items.last()).toBeFocused();
      await followupPage.keyboard.press('Home'); await expect(items.first()).toBeFocused();
    }
    await followupPage.keyboard.press('Escape'); await expect(trigger).toBeFocused();
    await trigger.click(); await expect(popup).toBeVisible();
    await followupPage.mouse.click(viewport.width - 12, 12); await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    const moved = await grip.boundingBox(); assert(moved); await move(moved, original.y - moved.y);
    if (role === 'menu') {
      await trigger.click(); await expect(popup).toBeVisible();
      const before = (await followupMessages()).filter(item => item.action === 'locate').length;
      const second = popup.getByRole('menuitem').nth(1); facts.secondItem = await second.getAttribute('aria-label');
      await second.click();
      await expect.poll(async () => (await followupMessages()).filter(item => item.action === 'locate').length).toBeGreaterThan(before);
      await expect(popup).toBeHidden(); facts.secondItemCallbackObserved = true;
    }
    return facts;
    } finally {
      await followupPage.keyboard.press('Escape');
      const current = await grip.boundingBox();
      if (current && Math.abs(current.y - original.y) > 1) await move(current, original.y - current.y);
    }
  };
  const verifyCopyNotice = async (scope, action, name) => {
    await action.click();
    const notice = scope.locator('.hui-transient-notice'); await expect(notice).toBeVisible();
    const shownAt = Date.now();
    await expect(notice).toHaveAttribute('role', 'status'); await expect(notice).toHaveAttribute('aria-live', 'polite'); await expect(notice).toHaveAttribute('popover', 'manual');
    assert(await notice.evaluate(element => element.matches(':popover-open')));
    const message = await notice.innerText(); assert(message.trim()); await expect(action).toBeFocused();
    await followupCheckpoint(name, notice, {message, defaultDurationMs: 2000});
    await expect(notice).toHaveCount(0, {timeout: 3500});
    await followupJson(name + '-lifetime', {message, observedRemovalWithinMs: Date.now() - shownAt, defaultDurationMs: 2000});
  };
  const verifyBrowserShortcut = async runtime => {
    await followupButton(followupLauncher(), 'HTML Inspection').click();
    const html = followupPage.locator('[data-harness-inspection-panel="html"]'); await expect(html).toBeVisible();
    for (const [panel, other, pickLabel] of [[html, runtime, '选择元素'], [runtime, html, '选择组件']]) {
      await followupButton(followupLauncher(), panel === html ? 'HTML Inspection' : 'Runtime Inspection').click();
      await expect(followupButton(panel, pickLabel)).toHaveAttribute('aria-keyshortcuts', 'Alt+Shift+C');
      await panel.locator('[data-harness-panel-drag-handle]').click({position: {x: 80, y: 18}});
      await followupPage.keyboard.press('Alt+Shift+C');
      await expect(followupButton(panel, '取消选择')).toBeVisible(); await expect(followupButton(other, '取消选择')).toHaveCount(0);
      await followupPage.keyboard.press('Escape'); await expect(followupButton(panel, pickLabel)).toBeVisible();
    }
    await followupButton(followupLauncher(), 'Feedback').click();
    const editor = followupComposer().getByRole('textbox', {name: '反馈正文', exact: true}), before = await editor.inputValue();
    await editor.click(); await followupPage.keyboard.press('Alt+Shift+C'); await expect(editor).toHaveValue(before);
    for (const panel of [html, runtime]) await expect(followupButton(panel, '取消选择')).toHaveCount(0);
    await followupButton(followupLauncher(), 'Runtime Inspection').click();
  };
  const verifyDomFacts = async () => {
    await followupButton(followupLauncher(), 'Feedback').click(); await expect(followupComposer()).toBeVisible();
    await expect(followupButton(followupComposer(), '上传文件')).toBeEnabled();
    if (await followupButton(followupComposer(), '新建草稿').isEnabled()) await followupButton(followupComposer(), '新建草稿').click();
    await expect(followupComposer().getByRole('textbox', {name: '反馈正文', exact: true})).toHaveValue('');
    await followupButton(followupLauncher(), 'HTML Inspection').click();
    const html = followupPage.locator('[data-harness-inspection-panel="html"]'); await expect(html).toBeVisible();
    await expect(html.getByRole('tab', {name: /状态|源码/})).toHaveCount(0);
    const cases = [
      {selector: '#portable-dom-action', role: 'button', name: 'Toggle portable details', description: 'Shows the local portable details.', hidden: false, focusable: true,
        attributes: {'role': 'button', 'aria-labelledby': 'portable-action-name', 'aria-describedby': 'portable-action-description', 'aria-controls': 'portable-dom-details', 'aria-expanded': 'false', 'aria-pressed': 'mixed'}},
      {selector: '#portable-dom-checkbox', role: 'checkbox', name: 'Portable checked option', hidden: false, focusable: false, attributes: {'aria-label': 'Portable checked option'}},
      {selector: '#portable-technical-target', hidden: true, focusable: false, attributes: {'aria-hidden': 'true'}},
    ];
    for (const [index, expected] of cases.entries()) {
      await followupButton(followupLauncher(), 'HTML Inspection').click();
      await followupButton(html, '选择元素').click(); await expect(followupButton(html, '取消选择')).toBeVisible();
      const target = followupPage.locator(expected.selector), rect = await target.boundingBox(); assert(rect);
      // Pick the intended original container's padding, including when it has text-summary children.
      await followupPage.mouse.click(rect.x + Math.min(5, rect.width / 2), rect.y + Math.min(5, rect.height / 2));
      await expect(followupButton(html, '选择元素')).toBeVisible();
      assert.equal(await target.getAttribute('data-clicks'), null, 'Picking the exact DOM object intercepts its business action.');
      const selectedRow = html.locator('[data-tree-node-id][data-selected="true"]');
      await expect(selectedRow).toHaveCount(1); await expect(selectedRow).toBeInViewport();
      const selectedTreeId = await selectedRow.getAttribute('data-tree-node-id'); assert(selectedTreeId);
      await expect(selectedRow.locator('[aria-current="true"]')).toHaveCount(1);
      const selectedTreeLabel = await selectedRow.locator('[aria-current="true"]').innerText();
      await followupCheckpoint('followup-dom-selected-' + index, html, {originalSelector: expected.selector, selectedTreeId, selectedTreeLabel});
      const detail = html.locator('[aria-label="节点详情"]');
      for (const text of [expected.role, expected.name, expected.description].filter(Boolean)) await expect(detail).toContainText(text);
      await verifyCopyNotice(html, followupButton(html, '复制文本'), 'followup-dom-copy-' + index);
      await followupClipboardReader.bringToFront(); const copied = await followupClipboardReader.evaluate(() => navigator.clipboard.readText()); await followupPage.bringToFront();
      for (const text of [expected.name, expected.description].filter(Boolean)) assert(copied.includes(text));
      assert(!copied.includes('DO-NOT-COPY-PORTABLE-SECRET'));
      await followupButton(html, '添加到反馈').click(); await expect(followupComposer()).toBeVisible();
      await expect(followupComposer().locator('[aria-label="位置引用"]')).toContainText(`[#${index + 1}]`, {timeout: 30000});
      const bundle = await followupDownload('followup-dom-facts-' + index), snapshot = bundle.references.find(item => item.id === index + 1).context;
      const structure = bundle.references.find(item => item.id === index + 1).structure;
      assert.equal(structure.selectedId, selectedTreeId, 'Promoted selected tree row keeps the captured original node ID.');
      const selectedNode = structure.nodes.find(node => node.id === selectedTreeId); assert(selectedNode);
      assert.equal(selectedNode.tag, await target.evaluate(element => element.localName));
      assert.equal(selectedNode.label, selectedTreeLabel, 'The UI and frozen copy/export consume the same public rich projection.');
      for (const text of [expected.role, expected.name].filter(Boolean)) assert(selectedNode.label.includes(text));
      assert.equal(snapshot.kind, 'element'); assert.equal(snapshot.page.url, ordinaryUrl);
      assert(snapshot.element.text.length <= 4000);
      for (const child of snapshot.children) if (child.text !== undefined) {assert.equal(typeof child.text, 'string'); assert(child.text.length <= 256);}
      if (index === 0) assert(snapshot.children.some(child => child.tag === 'span' && child.text === 'DOM action target'));
      assert.equal(snapshot.element.role, expected.role); assert.equal(snapshot.element.name, expected.name);
      assert.deepEqual(snapshot.accessibility, {...(expected.description ? {description: expected.description} : {}), attributes: expected.attributes, hidden: expected.hidden, focusable: expected.focusable});
      assert(snapshot.gaps.some(gap => /bounded DOM facts.*not.*native browser accessibility tree/.test(gap)), 'The bounded DOM observation discloses its actual semantic limit.');
      assert(await target.evaluate((element, locators) => locators.some(locator => locator.kind === 'css' && element.matches(locator.value) && document.querySelectorAll(locator.value).length === 1), snapshot.locators), 'Exported original locator resolves the exact pointer-picked element.');
      await followupJson('followup-dom-facts-' + index + '-comparison', {expected, snapshot, copied});
    }
    await followupButton(followupLauncher(), 'HTML Inspection').click(); await followupButton(html, '关闭 Inspection').click();
  };
  const verifyPricingProjection = async () => {
    const original = await followupPage.evaluate(ids => {
      const list = document.querySelector('#portable-pricing-list');
      return {cards: ids.map(id => {
        const selector = '#portable-card-' + id, element = document.querySelector(selector), buySelector = '#portable-buy-' + id, buy = document.querySelector(buySelector);
        return {selector, tag: element.localName, heading: element.querySelector('h3').innerText,
          price: document.querySelector('#portable-price-' + id).innerText, content: document.querySelector('#portable-content-' + id).innerText,
          buySelector, buyTag: buy.localName, buyName: buy.innerText};
      }), list: {selector: '#portable-pricing-list', tag: list.localName, itemTag: list.firstElementChild.localName, texts: [...list.children].map(item => item.innerText)}};
    }, pricingCards.map(card => card.id));
    await followupButton(followupLauncher(), 'HTML Inspection').click();
    const html = followupPage.locator('[data-harness-inspection-panel="html"]'); await expect(html).toBeVisible();
    await expect(followupButton(html, '显示全部节点')).toHaveAttribute('aria-pressed', 'false');
    await followupButton(html, '选择元素').click(); await expect(followupButton(html, '取消选择')).toBeVisible();
    const target = followupPage.locator('#portable-pricing-fixture'), rect = await target.boundingBox(); assert(rect);
    await followupPage.mouse.click(rect.x + 5, rect.y + 5);
    await expect(followupButton(html, '选择元素')).toBeVisible();
    const selected = html.locator('[data-tree-node-id][data-selected="true"]');
    await expect(selected).toHaveCount(1); await expect(selected).toBeInViewport();
    const selectedId = await selected.getAttribute('data-tree-node-id'); assert(selectedId);
    await followupButton(html, '添加到反馈').click(); await expect(followupComposer()).toBeVisible();
    await expect(followupComposer().locator('[aria-label="位置引用"]')).toContainText('[#4]', {timeout: 30000});
    const bundle = await followupDownload('followup-pricing-projection'), reference = bundle.references.find(item => item.id === 4); assert(reference);
    assert.equal(reference.structure.selectedId, selectedId);
    assert(await target.evaluate((element, locators) => locators.some(locator => locator.kind === 'css' && element.matches(locator.value) && document.querySelectorAll(locator.value).length === 1), reference.context.locators));
    const nodes = new Map(reference.structure.nodes.map(node => [node.id, node]));
    assert.equal(nodes.get(selectedId).tag, await target.evaluate(element => element.localName));
    const semantic = node => node.semantic !== false || node.id === selectedId;
    const lineage = id => {
      const result = [], seen = new Set(); let node = nodes.get(id);
      while (node) {assert(!seen.has(node.id)); seen.add(node.id); result.push(node); node = nodes.get(node.parentId);}
      return result;
    };
    const relationships = [];
    for (const card of original.cards) {
      const candidates = [...nodes.values()].filter(node => semantic(node) && node.tag === card.buyTag && node.label.includes(card.buyName));
      assert.equal(candidates.length, 1, card.buySelector + ': one original named buy action survives.');
      const buy = candidates[0];
      const ancestor = lineage(buy.id).slice(1).find(node => node.id !== selectedId && node.tag === card.tag && [card.heading, card.price, card.content].every(text => node.label.includes(text)));
      assert(ancestor, card.selector + ': heading, price and content remain one card above its own buy action.');
      assert.equal(lineage(ancestor.id).slice(1).find(semantic)?.id, selectedId, 'The two generic wrappers do not become extra business-tree levels.');
      assert.equal(lineage(buy.id).slice(1).find(semantic)?.id, ancestor.id, 'Each buy action remains attached to its own original card.');
      relationships.push({...card, cardId: ancestor.id, cardLabel: ancestor.label, buyId: buy.id, buyLabel: buy.label});
    }
    assert.equal(new Set(relationships.map(item => item.cardId)).size, 4, 'Four distinct cards survive; a shared wrapper cannot substitute for them.');
    const lists = [...nodes.values()].filter(node => semantic(node) && node.tag === original.list.tag && original.list.texts.every(text => node.label.includes(text)));
    assert.equal(lists.length, 1, 'The plain text list retains its useful item content in one summary.');
    const list = lists[0];
    assert(![...nodes.values()].some(node => semantic(node) && node.tag === original.list.itemTag && lineage(node.id).some(parent => parent.id === list.id)), 'Plain text items do not become redundant semantic li rows.');
    await followupButton(followupLauncher(), 'HTML Inspection').click();
    for (const relation of relationships) {
      for (const ancestor of lineage(relation.buyId).slice(1).reverse()) {
        const row = html.locator(`[data-tree-node-id=${JSON.stringify(ancestor.id)}]`);
        if (!await row.count()) continue;
        const expand = row.getByRole('button', {name: '展开', exact: true}); if (await expand.count()) await expand.click();
      }
      const cardRow = html.locator(`[data-tree-node-id=${JSON.stringify(relation.cardId)}]`), buyRow = html.locator(`[data-tree-node-id=${JSON.stringify(relation.buyId)}]`);
      await expect(followupButton(cardRow, relation.cardLabel)).toBeVisible();
      await followupButton(buyRow, relation.buyLabel).click();
      await expect(buyRow).toHaveAttribute('data-selected', 'true'); await expect(buyRow).toBeInViewport();
      await expect(html.locator('[aria-label="节点详情"]')).toContainText(relation.buyName);
      assert.equal(await followupPage.locator(relation.buySelector).getAttribute('data-clicks'), null, 'Tree inspection does not invoke a pricing business action.');
    }
    await followupJson('followup-pricing-projection-comparison', {original, selectedId, relationships, compactList: {id: list.id, label: list.label}, reference});
    await followupCheckpoint('followup-pricing-cards-and-list', html, {relationships, compactList: {id: list.id, label: list.label}});
    await runMenuCheck('html-row-menu-stability', html, async () => {
      const relation = relationships.at(-1), label = relation.buyLabel + ' 操作';
      const trigger = followupButton(html, label), popup = html.getByRole('menu', {name: label, exact: true});
      await trigger.click(); await expect(popup).toBeVisible();
      await followupCheckpoint('followup-html-row-menu-open', popup, {componentId: relation.buyId, label});
      const samples = await verifyMenuIdle(popup, 'html-row-menu');
      const target = followupPage.locator(relation.buySelector), before = await target.evaluate(element => element.getAnimations().length);
      await popup.getByRole('menuitem', {name: '定位 ' + relation.buyLabel, exact: true}).click();
      await expect.poll(() => target.evaluate(element => element.getAnimations().length)).toBeGreaterThan(before);
      await expect(popup).toBeHidden();
      assert.equal(await target.getAttribute('data-clicks'), null);
      return {componentId: relation.buyId, idleSamples: samples, locateAnimationObserved: true};
    });
    await followupButton(html, '关闭 Inspection').click();
    return {cardCount: relationships.length, distinctBuyCount: new Set(relationships.map(item => item.buyId)).size, listId: list.id};
  };
  const verifyBrowserPreviews = async scope => {
    const captureMessages = async () => (await followupMessages()).filter(item => ['reference', 'capture-context-page'].includes(item.action));
    const before = await captureMessages();
    assert(before.some(item => item.action === 'reference') && before.some(item => item.action === 'capture-context-page'), 'A real Runtime/native image capture precedes preview.');
    const images = scope.getByRole('region', {name: '已采集截图', exact: true});
    await expect(images).toBeVisible();
    const facts = [];
    for (const [role, label] of [['selected', '所选对象'], ['parent', '父对象'], ['page', '可见页面']]) {
      const opener = followupButton(scope, '预览' + label), thumbnail = opener.getByRole('img', {name: label + '截图缩略图', exact: true});
      await expect(opener).toBeVisible();
      await expect.poll(() => thumbnail.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
      const src = await thumbnail.getAttribute('src'); assert(src?.startsWith('data:image/png;base64,'));
      const original = Buffer.from(src.split(',')[1], 'base64');
      const dimensions = await thumbnail.evaluate(image => ({width: image.naturalWidth, height: image.naturalHeight}));
      assert(dimensions.width > 1 && dimensions.height > 1);
      const link = scope.getByRole('link', {name: '下载' + label + '原图', exact: true});
      await expect(link).toHaveAttribute('href', src);
      await opener.click();
      const dialog = scope.getByRole('dialog', {name: label + '原图', exact: true});
      await expect(dialog).toBeVisible();
      const full = dialog.getByRole('img', {name: label + '原图', exact: true});
      await expect(full).toHaveAttribute('src', src);
      await expect.poll(() => full.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
      assert.deepEqual(await full.evaluate(image => ({width: image.naturalWidth, height: image.naturalHeight})), dimensions);
      assert(await full.evaluate(image => image.ownerDocument === document), 'Preview stays in the original captured Document.');
      await followupCheckpoint('followup-browser-preview-' + role, dialog, {role, ...dimensions, byteLength: original.length});
      await followupButton(dialog, '关闭').click(); await expect(dialog).toHaveCount(0); await expect(opener).toBeFocused();
      const downloading = followupPage.waitForEvent('download'); await link.click();
      const path = join(evidence, 'followup-browser-original-' + role + '.png'); await (await downloading).saveAs(path);
      assert.deepEqual(await readFile(path), original, 'Original-image download preserves the exact displayed PNG bytes.');
      assert.deepEqual(await captureMessages(), before, 'Opening, closing and downloading the frozen preview never recaptures.');
      facts.push({role, ...dimensions, byteLength: original.length, thumbnailDialogAndDownloadBytesEqual: true});
    }
    await followupJson('followup-browser-preview', {images: facts, captureMessagesBefore: before.length, captureMessagesAfter: (await captureMessages()).length, sameDocument: true});
    return facts;
  };
  const assertConsoleResource = async (resource, producer, originalRead, ordinary) => {
    assert.equal(resource.source, 'console'); assert.equal(resource.mediaType, 'text/plain'); assert.equal(resource.page.url, followupPage.url());
    assert.equal(originalRead.status, 'read');
    const text = Buffer.from(resource.base64, 'base64').toString('utf8');
    for (const [source, marker] of [['console-error', producer + '-console-error'], ['unhandled-rejection', producer + '-rejection']]) {
      assert(originalRead.records.some(record => record.source === source && record.message.includes(marker)));
      assert(text.includes(marker) && text.includes('[' + source + ']'));
    }
    if (ordinary) {assert(originalRead.startedAt); assert(originalRead.limitations.includes('earlier-console-history-unavailable')); assert(resource.gaps.includes('earlier-console-history-unavailable'));}
    await followupJson(ordinary ? 'followup-console-resource' : 'followup-runtime-console-resource', {resource: {...resource, base64: undefined}, text, originalRead});
    return text;
  };
  try {
    await selectors.register('portablepage', () => ({
      query(root, selector) {return this.queryAll(root, selector)[0] ?? null;},
      queryAll(_root, selector) {const root = globalThis.__portableFollowupRoots.find(root => root.host.isConnected && root.host.matches('[data-dancingai-page-tools]')); return root ? [...root.querySelectorAll(selector)] : [];},
    }));
    fixture.listen(0, '127.0.0.1'); await once(fixture, 'listening'); followupFixtureStarted = true;
    ordinaryOrigin = `http://127.0.0.1:${fixture.address().port}`; ordinaryUrl = `http://inspection.test:${fixture.address().port}/`;
    followupContext = await chromium.launchPersistentContext(join(temporary, 'followup-chrome'), {
      executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      headless: false, viewport: {width: 1440, height: 1100}, deviceScaleFactor: 1,
      args: ['--enable-unsafe-extension-debugging', '--disable-background-networking', '--no-proxy-server', '--host-resolver-rules=MAP inspection.test 127.0.0.1'],
      ignoreDefaultArgs: ['--disable-extensions'],
    });
    await followupContext.addInitScript(() => {
      globalThis.__portableFollowupRoots = [];
      const attach = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function(options) {const root = attach.call(this, options); globalThis.__portableFollowupRoots.push(root); return root;};
    });
    if (bridgeOnly) await followupContext.addInitScript(() => {
      // Observe original protocol traffic only; do not connect a candidate or claim ownership.
      const trace = globalThis.__portableBridgeTrace = [], ports = new WeakMap(); let nextPort = 1;
      const portId = port => {if (!ports.has(port)) ports.set(port, nextPort++); return ports.get(port);};
      function record(direction, data, port) {
        if (data?.protocol !== 'harness:feedback-session/1') return;
        trace.push({time: performance.now(), direction, port: port && portId(port), type: data.type, connectionId: data.connectionId,
          owner: data.owner, scope: data.scope, callId: data.callId, call: data.call && {operation: data.call.operation,
            requestId: data.call.requestId, input: data.call.input && {requestId: data.call.input.requestId, operation: data.call.input.operation}},
          input: data.input && {requestId: data.input.requestId, operation: data.input.operation}, value: data.value,
          accepted: data.accepted, error: data.error});
      }
      const post = MessagePort.prototype.postMessage;
      MessagePort.prototype.postMessage = function(...args) {record('send', args[0], this); return Reflect.apply(post, this, args);};
      window.addEventListener('message', event => {
        if (event.source !== window || event.data?.protocol !== 'harness:feedback-session/1') return;
        record('window-receive', event.data, event.ports[0]);
        for (const port of event.ports) port.addEventListener('message', message => record('receive', message.data, port));
      });
    });
    followupContext.on('page', observed => {
      observed.on('pageerror', error => followupErrors.push({url: observed.url(), message: error.message, expected: expectedErrors.has(error.message) || expectedErrors.has(error.message.replace(/^Error: /, ''))}));
      observed.on('websocket', socket => {
        const pending = new Map();
        const frame = direction => frame => {try {
          const value = JSON.parse(String(frame.payload));
          if (value.type === 'request') {pending.set(direction + ':' + value.id, value); requests.push({method: value.method, componentId: value.params?.componentId, technical: value.params?.technical});}
          if (value.type === 'response') {
            const key = (direction === 'sent' ? 'received' : 'sent') + ':' + value.id, request = pending.get(key);
            pending.delete(key);
            if (request?.method === 'get_component_exploration') {
              if (value.result?.kind === 'inventory') inventories.push({technical: request.params?.technical ?? false, truncated: value.result.truncated, components: value.result.components});
              if (['summary', 'detail'].includes(request.params?.kind)) runtimeReads.push({componentId: request.params.componentId, kind: request.params.kind, ok: value.ok, ...(value.ok ? {result: value.result} : {error: value.error})});
            }
          }
        } catch {}};
        socket.on('framesent', frame('sent'));
        socket.on('framereceived', frame('received'));
      });
    });
    followupCdp = await followupContext.browser().newBrowserCDPSession();
    followupExtension = await followupCdp.send('Extensions.loadUnpacked', {path: candidate});
    const extensionOrigin = `chrome-extension://${followupExtension.id}`;
    const resources = join(temporary, 'followup-resources'); await mkdir(join(resources, 'contexts'), {recursive: true});
    followupOwner = await createFeedback({cwd: resources, workspaceRoot: resources, configFile: false, storage: {kind: 'files'}});
    const allowedOrigins = [extensionOrigin];
    const feedbackService = createFeedbackServiceBinding({server: {id: 'portable-context-followup', name: 'Portable follow-up'},
      actor: async request => {
        const path = new URL(request.url, 'http://localhost').pathname;
        const firstObservation = !observedServiceRequests.has(request);
        observedServiceRequests.add(request);
        if (/\/feedback-service\/(?:create|reply|status)$/.test(path)) {
          domainAuthorizationChecks++;
          if (firstObservation) domainRequests.push({method: request.method, path: request.url});
        }
        if (firstObservation && path.endsWith('/discovery')) discoveryCount++;
        return allowedOrigins.includes(request.headers.origin) && (!disposableCredential || request.headers.authorization === 'Bearer ' + disposableCredential) ? {id: 'followup', spaceIds: ['followup']} : undefined;
      }, allowedOrigins, inspection: {clientPath: '/client', contextPath: '/api/v1/context'},
      spaces: [{id: 'followup', name: 'Portable follow-up', feedback: followupOwner, directory: '.', existingRecords: {access: 'read-write'}}]});
    const contextBinding = createContextBinding({resources: followupOwner, directory: 'contexts', allowedOrigins}, () => followupOrigin);
    followupApi = await createLocalFeedbackApplication({roots: [{directory: resources}], extensionOrigins: allowedOrigins, contextBinding, feedbackService});
    followupOrigin = await followupApi.start(); localOrigin = followupOrigin;
    await followupContext.route('**/*', async route => {
      const request = route.request();
      if (forbiddenFollowupWrite(request.method(), request.url(), request.postData())) {followupBlocked.push({method: request.method(), url: request.url()}); await route.abort('blockedbyclient');}
      else await route.continue();
    });
    await followupObserveWorker();
    followupClipboardReader = await followupContext.newPage(); await followupClipboardReader.goto(ordinaryOrigin);
    await followupContext.grantPermissions(['clipboard-read', 'clipboard-write'], {origin: ordinaryOrigin});
    await followupContext.grantPermissions(['clipboard-read', 'clipboard-write'], {origin: new URL(runtimeUrl).origin});

    if (bridgeOnly) {
      step = 'Original same-Document Page-owner close and Browser Feedback reopen observation';
      await followupNewPage(runtimeUrl); await followupPage.setViewportSize({width: 1440, height: 1600});
      await expect(pageLauncher()).toBeAttached({timeout: 60000});
      if (!await pageLauncher().isVisible()) await followupPage.locator('#feedback').click();
      await followupNativeAction();
      const grip = await followupLauncher().locator('[data-harness-panel-drag-handle]').boundingBox(); assert(grip);
      await followupPage.mouse.move(grip.x + 8, grip.y + grip.height / 2); await followupPage.mouse.down();
      await followupPage.mouse.move(80, 130, {steps: 8}); await followupPage.mouse.up();
      const snapshots = [];
      const snapshot = async name => {
        const state = await followupPage.evaluate(() => {
          const roots = [document, ...globalThis.__portableFollowupRoots.filter(root => root.host.isConnected)];
          const nodes = selector => roots.flatMap(root => [...root.querySelectorAll(selector)]).map(el => {
            const r = el.getBoundingClientRect(); return {label: el.getAttribute('aria-label'), visible: el.checkVisibility(),
              hidden: el.hidden, rect: {x:r.x,y:r.y,width:r.width,height:r.height}, text: el.innerText?.slice(0,1200)};
          });
          return {pagePanels: nodes('.dv-tool-panel'), composers: nodes('[data-harness-page-context]'),
            nativePanels: nodes('[data-harness-inspection-panel]'), nativeLaunchers: nodes('[data-harness-tool-launcher]'),
            pageLaunchers: nodes('.dv-tool-launcher'), trace: globalThis.__portableBridgeTrace};
        });
        snapshots.push({name, state}); await followupJson(name + '-traffic', state);
        await followupCheckpoint(name, observe('.dv-tools'), {pagePanels: state.pagePanels, composers: state.composers});
        return state;
      };
      await followupButton(pageLauncher(), 'Feedback').click(); await expect(followupComposer(true)).toBeVisible();
      await snapshot('bridge-page-owner-open');
      await followupButton(pageLauncher(), 'Runtime Inspection').click(); await expect(pageInspection()).toBeVisible();
      await followupButton(observe('.dv-tool-panel[aria-label="反馈"]'), '关闭反馈').click();
      await followupButton(pageInspection(), '关闭Runtime Inspection').click();
      await snapshot('bridge-page-panels-closed');
      await followupButton(followupLauncher(), 'Runtime Inspection').click();
      const runtimePanel = followupPage.locator('[data-harness-inspection-panel="runtime"]');
      await expect(runtimePanel).toBeVisible({timeout: 60000}); await expect(followupButton(runtimePanel, '选择组件')).toBeEnabled({timeout:30000});
      const before = await snapshot('bridge-browser-runtime-open');
      await followupButton(followupLauncher(), 'Feedback').click();
      await expect.poll(async () => (await followupPage.evaluate(() => globalThis.__portableBridgeTrace)).slice(before.trace.length).some(entry => entry.type === 'reply' && entry.value?.requestId && entry.value?.state), {timeout: 15000}).toBe(true);
      const after = await snapshot('bridge-browser-feedback-reply');
      const reply = after.trace.slice(before.trace.length).find(entry => entry.type === 'reply' && entry.value?.requestId && entry.value?.state)?.value;
      const originalOwner = after.trace.find(entry => entry.direction === 'window-receive' && entry.type === 'connect' && entry.owner?.ownerId === reply?.ownerId)?.owner;
      const visibleComposers = after.composers.filter(item => item.visible);
      await followupNoWrites(step);
      await followupJson('result', {status: visibleComposers.length === 1 ? 'pass' : 'fail', scope: scopeName, artifact:candidate,
        reply, originalOwner, visibleComposers: visibleComposers.length, snapshots: snapshots.map(item => item.name),
        screenshots:(await readdir(evidence)).filter(name=>name.endsWith('.png')).sort(), requests, blockedWrites:followupBlocked,
        errors:followupErrors, domainRequests, messages:await followupMessages(), limitations:['Passive original MessagePort traffic; no additional candidate, owner mutation, context capture or submission.','This diagnostic does not repeat accepted Page, base or resource gates.']});
      console.log(JSON.stringify({scope:scopeName, reply, originalOwner, visibleComposers:visibleComposers.length, evidence}));
      return;
    }

    // Read the actual daily Runtime before connecting the extension to the disposable Feedback-only service.
    if (!resourcesOnly) {
    step = 'Page navigation, editable embedded title, and native Sidebar bridge';
    await followupNewPage(runtimeUrl);
    await followupPage.setViewportSize({width: 1440, height: 1600});
    await expect(pageLauncher()).toBeAttached({timeout: 60000});
    if (!await pageLauncher().isVisible()) await followupPage.locator('#feedback').click();
    for (const label of ['Feedback', 'HTML Inspection', 'Runtime Inspection', 'Open Sidebar']) await expect(followupButton(pageLauncher(), label)).toBeVisible({timeout: 60000});
    await followupNativeAction();
    // Keep the two independently owned launchers reachable with an actual pointer drag.
    const grip = await followupLauncher().locator('[data-harness-panel-drag-handle]').boundingBox(); assert(grip);
    await followupPage.mouse.move(grip.x + 8, grip.y + grip.height / 2); await followupPage.mouse.down();
    await followupPage.mouse.move(80, 130, {steps: 8}); await followupPage.mouse.up();
    await followupButton(pageLauncher(), 'Open Sidebar').click(); await followupAttachSidebar();
    await followupSidebar.screenshot(join(evidence, 'followup-sidebar-bridge.png'));
    await followupJson('followup-sidebar-bridge', {opened: true, originalUrl: runtimeUrl, body: await followupSidebar.evaluate('document.body.innerText')});
    await followupPage.bringToFront(); await followupButton(pageLauncher(), 'Feedback').click();
    const embedded = followupComposer(true); await expect(embedded).toBeVisible();
    await followupButton(embedded, '编辑反馈标题').click();
    await embedded.getByRole('textbox', {name: '反馈标题', exact: true}).fill('Portable Page title');
    await embedded.getByRole('textbox', {name: '反馈正文', exact: true}).fill('Page unsent context');
    const titleAboveBody = await embedded.evaluate(host => {
      const root = host.shadowRoot, title = root.querySelector('[aria-label="编辑反馈标题"]'), body = root.querySelector('[aria-label="反馈正文"]');
      return title.getBoundingClientRect().bottom <= body.getBoundingClientRect().top;
    }); assert(titleAboveBody, 'Editable title is above the embedded writing area.');
    assert.equal((await followupDownload('followup-page-title-bundle', true)).title, 'Portable Page title');
    await followupCheckpoint('followup-page-title', embedded, {titleAboveBody});
    followupRecord(step);

    step = 'Page HTML controls and selection-free Runtime component depth3';
    await followupButton(embedded, '添加页面结构').click();
    await expect(embedded.locator('[aria-label="位置引用"]')).toContainText('[#1]', {timeout: 30000});
    const htmlBundle = await followupDownload('followup-page-html-structure', true);
    assert.equal(htmlBundle.references[0].structure.basis, 'dom-derived');
    await followupButton(embedded, '添加组件结构').click();
    await expect(embedded.locator('[aria-label="位置引用"]')).toContainText('[#2]', {timeout: 30000});
    const pageBundle = await followupDownload('followup-page-component3', true);
    const original = await readOriginalInventory();
    const pageReference = pageBundle.references.find(item => item.id === 2); assert.equal(pageReference.context.kind, 'element');
    const pageDepth = verifyStructure(pageReference.structure, original);
    await followupJson('followup-original-runtime-inventory', {components: original});
    await followupCheckpoint('followup-page-component3', embedded, pageDepth); followupRecord(step, pageDepth);

    step = 'Page selected details, original source, automatic state, and semantic local2';
    await followupButton(pageLauncher(), 'Runtime Inspection').click(); await expect(pageInspection()).toBeVisible();
    const byId = new Map(original.map(node => [node.id, node]));
    const selected = original.find(node => {
      if (node.displayName !== 'ServiceSidebar') return false;
      let parent = byId.get(node.parentId);
      for (let depth = 0; parent && depth < 100; depth++, parent = byId.get(parent.parentId)) if (parent.displayName === 'ReviewWorkspaceView') return true;
      return false;
    });
    assert(selected, 'Real nested ServiceSidebar exercises two semantic ancestors and descendants.');
    await selectTreeNode(pageInspection(), original, selected);
    await expect(pageInspection().getByRole('heading', {name: '状态', exact: true})).toBeVisible();
    await expect(pageInspection().getByRole('tab', {name: /概览|源码/})).toHaveCount(0);
    const sourceControl = pageInspection().getByRole('button', {name: /^复制源码位置 /});
    const expectedSource = `${selected.source.file}:${selected.source.line}${selected.source.column === undefined ? '' : ':' + selected.source.column}`;
    await expect(sourceControl).toHaveAttribute('aria-label', '复制源码位置 ' + expectedSource); await sourceControl.click();
    await expect.poll(() => followupPage.evaluate(() => navigator.clipboard.readText())).toBe(expectedSource);
    await followupButton(pageInspection(), '添加选中组件结构').click(); await expect(embedded).toBeVisible();
    await expect(embedded.locator('[aria-label="位置引用"]')).toContainText('[#3]', {timeout: 30000});
    const localBundle = await followupDownload('followup-page-local2', true), localReference = localBundle.references.find(item => item.id === 3);
    assert.equal(localReference.context.component.id, selected.id); assert.equal(localReference.visual, undefined);
    const localDepth = verifyStructure(localReference.structure, await readOriginalInventory(), selected.id);
    await followupCheckpoint('followup-page-local2', embedded, localDepth); followupRecord(step, {source: expectedSource, ...localDepth});

    step = 'Runtime console borrows the existing Client timeline and remains local';
    await followupPage.evaluate(() => {console.error('portable-followup-runtime-console-error'); Promise.reject(new Error('portable-followup-runtime-rejection'));});
    await expect.poll(async () => (await readConsoleOwner())?.records?.some(record => record.message.includes('portable-followup-runtime-rejection'))).toBe(true);
    const originalConsole = await followupPage.evaluate(() => Reflect.get(window, Symbol.for('@dancingai/client/installation')).readConsoleErrors(document, 20));
    await followupButton(embedded, '添加控制台错误').click();
    await expect(embedded.locator('[aria-label="反馈资源"]')).toContainText('console-errors.txt', {timeout: 30000});
    const runtimeConsoleBundle = await followupDownload('followup-runtime-console-bundle', true);
    const runtimeConsoleResource = runtimeConsoleBundle.resources.find(item => item.source === 'console'); assert(runtimeConsoleResource);
    await assertConsoleResource(runtimeConsoleResource, 'portable-followup-runtime', originalConsole, false);
    await followupButton(embedded, '复制给 AI').click();
    await expect(embedded).toContainText('已复制，可粘贴给 AI。');
    const runtimeText = await followupPage.evaluate(() => navigator.clipboard.readText());
    assert(runtimeText.includes('Portable Page title') && runtimeText.includes('[#3]') && runtimeText.includes('portable-followup-runtime-console-error'));
    await writeFile(join(evidence, 'followup-runtime-unsent.txt'), runtimeText);
    await followupCheckpoint('followup-runtime-console', embedded); await followupNoWrites(step); followupRecord(step);
    await followupButton(observe('.dv-tool-panel[aria-label="反馈"]'), '关闭反馈').click();
    if (await pageInspection().isVisible()) await followupButton(pageInspection(), '关闭Runtime Inspection').click();

    step = 'Browser Runtime component3, source/state details, and local2 without retain';
    await followupButton(followupLauncher(), 'Runtime Inspection').click();
    const runtimePanel = followupPage.locator('[data-harness-inspection-panel="runtime"]'); await expect(runtimePanel).toBeVisible({timeout: 60000});
    await expect(followupButton(runtimePanel, '选择组件')).toBeEnabled({timeout: 30000});
    await followupButton(followupLauncher(), 'Feedback').click();
    await expect(followupComposer()).toBeVisible();
    await followupButton(followupComposer(), '添加组件结构').click();
    await expect(followupComposer().locator('[aria-label="位置引用"]')).toContainText('[#1]', {timeout: 30000});
    const browserPageBundle = await followupDownload('followup-browser-component3');
    verifyStructure(browserPageBundle.references[0].structure, await readOriginalInventory());
    await followupButton(followupLauncher(), 'Runtime Inspection').click();
    await selectTreeNode(runtimePanel, original, selected);
    await expect(runtimePanel.getByRole('tab', {name: /概览|源码/})).toHaveCount(0);
    await expect(runtimePanel.locator('.inspection-detail-state')).not.toHaveText('正在读取当前状态…');
    await expect(runtimePanel.locator('.inspection-detail-state')).not.toBeEmpty();
    await followupButton(runtimePanel, '复制源码位置').click(); await expect.poll(() => followupPage.evaluate(() => navigator.clipboard.readText())).toBe(expectedSource);
    await verifyBrowserShortcut(runtimePanel);
    followupRecord('Alt+Shift+C selects only the foreground Browser Inspection and ignores the Feedback editor');
    await selectTreeNode(runtimePanel, await readOriginalInventory(), selected);
    const statusGeometry = await verifyAnchoredPopup(runtimePanel, 'runtime-work-status');
    followupRecord('Browser work-status native popover flips, escapes clipping, and supports keyboard/outside close', statusGeometry);
    await runMenuCheck('runtime-row-menu-stability', runtimePanel, () => verifyAnchoredPopup(runtimePanel, 'runtime-row-menu', selected.displayName + ' 操作', 'menu'));
    await followupButton(runtimePanel, '采集上下文').click();
    await expect(followupButton(runtimePanel, '预览所选对象')).toBeVisible({timeout: 30000});
    const previewFacts = await verifyBrowserPreviews(runtimePanel);
    followupRecord('Browser three-role thumbnails, same-Document original Dialog/download, and no preview recapture', {images: previewFacts});
    await followupButton(runtimePanel, '添加局部结构').click(); await expect(followupComposer()).toBeVisible();
    await expect(followupComposer().locator('[aria-label="位置引用"]')).toContainText('[#2]', {timeout: 30000});
    const browserLocalBundle = await followupDownload('followup-browser-local2'), browserLocal = browserLocalBundle.references.find(item => item.id === 2);
    assert.equal(browserLocal.context.component.id, selected.id); assert.equal(browserLocal.visual, undefined);
    const browserDepth = verifyStructure(browserLocal.structure, await readOriginalInventory(), selected.id);
    await followupCheckpoint('followup-browser-local2', followupComposer(), browserDepth); await followupNoWrites(step); followupRecord(step, browserDepth);
    step = 'Browser ToolPanel state and independent details in the real Runtime example';
    await followupPage.getByRole('link', {name: 'Runtime 页内工具', exact: true}).click();
    await followupPage.waitForURL(url => url.searchParams.get('surface') === 'runtime');
    await expect.poll(async () => {try {return (await readOriginalInventory()).some(node => node.displayName === 'ToolPanel');} catch {return false;}}, {timeout: 60000}).toBe(true);
    await followupNativeAction(); await followupButton(followupLauncher(), 'Runtime Inspection').click();
    await expect(runtimePanel).toBeVisible(); await expect(followupButton(runtimePanel, '选择组件')).toBeEnabled({timeout: 30000});
    const toolPanelDetails = await verifyToolPanelDetails(runtimePanel);
    await followupNoWrites(step); followupRecord(step, toolPanelDetails);
    await followupPage.close();
    }

    step = 'Ordinary HTML resources and explicit disposable-service connection';
    await followupNewPage(ordinaryUrl); await followupNativeAction();
    assert.equal(await followupPage.evaluate(() => isSecureContext), false);
    await followupButton(followupLauncher(), '连接与设置').click(); await followupAttachSidebar(); await followupSetService(disposableCredential);
    await followupSidebar.screenshot(join(evidence, 'followup-sidebar-settings.png'));
    await followupJson('followup-sidebar-settings', {connected: true, origin: followupOrigin, body: await followupSidebar.evaluate('document.body.innerText')});
    await followupPage.bringToFront();
    if (!resourcesOnly) {
      step = 'Computed DOM facts, exact nonsemantic picking, and transient copy notices';
      await verifyDomFacts(); await followupNoWrites(step); followupRecord(step);
      step = 'Four bare-div pricing cards, original buy relationships, compact text list, and wrapper compression';
      const pricingProjection = await verifyPricingProjection(); await followupNoWrites(step); followupRecord(step, pricingProjection);
    }
    step = 'Ordinary HTML resources and explicit disposable-service connection';
    await followupButton(followupLauncher(), 'Feedback').click();
    const compose = followupComposer(); await expect(compose).toBeVisible();
    if (await followupButton(compose, '新建草稿').isEnabled()) await followupButton(compose, '新建草稿').click();
    await followupButton(compose, '编辑反馈标题').click();
    await compose.getByRole('textbox', {name: '反馈标题', exact: true}).fill('Portable resources');
    const body = compose.getByRole('textbox', {name: '反馈正文', exact: true}); await body.fill('Uploaded materials');
    const markdown = join(temporary, 'portable-notes.md'), image = join(temporary, 'portable-upload.png');
    const markdownBytes = Buffer.from('# Portable upload\n\nActual Markdown bytes: café\n', 'utf8');
    const uploadPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    await writeFile(markdown, markdownBytes); await writeFile(image, Buffer.from(uploadPng, 'base64'));
    const upload = async paths => {const chooser = followupPage.waitForEvent('filechooser'); await followupButton(compose, '上传文件').click(); await (await chooser).setFiles(paths);};
    await upload([markdown, image]); await expect(body).toHaveValue(/\[#1\][\s\S]*\[#2\]/);
    const firstBundle = await followupDownload('followup-upload-bundle');
    assert.deepEqual(firstBundle.resources.map(item => item.id), [1, 2]);
    assert.deepEqual(Buffer.from(firstBundle.resources[0].base64, 'base64'), markdownBytes);
    assert.deepEqual(Buffer.from(firstBundle.resources[1].base64, 'base64'), Buffer.from(uploadPng, 'base64'));
    await compose.locator('[aria-label="反馈资源"] summary').filter({hasText: '[#2]'}).click();
    const preview = compose.getByRole('img', {name: '图片 #2：portable-upload.png', exact: true});
    await expect(preview).toBeVisible();
    assert.deepEqual(await preview.evaluate(image => ({width: image.naturalWidth, height: image.naturalHeight})), {width: 1, height: 1});
    await followupButton(compose, '移除 #1').click(); await expect(body).not.toHaveValue(/\[#1\]/);
    await upload([markdown]); await expect(body).toHaveValue(/\[#3\]/);
    await followupClipboardReader.bringToFront();
    // Independent real clipboard input; the accepted base already verifies product screenshot-copy pixels.
    const pastePixels = await followupClipboardReader.evaluate(async base64 => {
      const blob = await (await fetch('data:image/png;base64,' + base64)).blob();
      await navigator.clipboard.write([new ClipboardItem({'image/png': blob})]);
      const item = (await navigator.clipboard.read()).find(item => item.types.includes('image/png'));
      const bitmap = await createImageBitmap(await item.getType('image/png'));
      const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      const pixels = [...canvas.getContext('2d').getImageData(0, 0, bitmap.width, bitmap.height).data]; bitmap.close();
      return {width: canvas.width, height: canvas.height, pixels};
    }, uploadPng);
    await followupPage.bringToFront(); await body.click(); await body.press('End'); await body.press(process.platform === 'darwin' ? 'Meta+v' : 'Control+v');
    await expect(body).toHaveValue(/\[#4\]/);
    const pasteBundle = await followupDownload('followup-paste-resource-bundle');
    assert.deepEqual(pasteBundle.resources.map(item => item.id), [2, 3, 4]);
    const pasted = pasteBundle.resources.find(item => item.id === 4); assert.equal(pasted.source, 'clipboard');
    const exportedPixels = await followupPage.evaluate(async resource => {
      const bitmap = await createImageBitmap(await (await fetch(`data:${resource.mediaType};base64,${resource.base64}`)).blob());
      const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      const pixels = [...canvas.getContext('2d').getImageData(0, 0, bitmap.width, bitmap.height).data]; bitmap.close();
      return {width: canvas.width, height: canvas.height, pixels};
    }, pasted); assert.deepEqual(exportedPixels, pastePixels);
    await followupJson('followup-paste-pixels', {clipboard: pastePixels, exported: exportedPixels});
    await followupButton(compose, '复制给 AI').click(); await expect(compose).toContainText('已复制，可粘贴给 AI。'); await followupClipboardReader.bringToFront();
    const summary = await followupClipboardReader.evaluate(() => navigator.clipboard.readText()); await followupPage.bringToFront();
    assert(summary.includes('Portable resources') && summary.includes('Actual Markdown bytes: café'));
    for (const id of [2, 3, 4]) assert(summary.includes(`[#${id}]`)); assert(!summary.includes(uploadPng));
    await writeFile(join(evidence, 'followup-upload-summary.txt'), summary);
    await followupCheckpoint('followup-upload-title', compose, {ids: [2, 3, 4], pastedPixels: exportedPixels});
    await expect(compose).toContainText('草稿已保存', {timeout: 15000});
    await followupPage.reload(); await followupNativeAction(); await followupButton(followupLauncher(), 'Feedback').click();
    const restoredBundle = await followupDownload('followup-upload-restored-bundle');
    assert.equal(restoredBundle.title, 'Portable resources'); assert.equal(restoredBundle.body, pasteBundle.body);
    assert.deepEqual(restoredBundle.resources, pasteBundle.resources); assert.equal(restoredBundle.nextId, 5);
    await followupNoWrites(step); followupRecord(step, {ids: [2, 3, 4], nextId: 5});

    step = 'Ordinary console acquisition shares stable resources and stays local';
    await followupPage.evaluate(() => {console.error('portable-followup-console-error'); Promise.reject(new Error('portable-followup-rejection'));});
    await expect.poll(async () => (await readConsoleOwner())?.records?.some(record => record.message.includes('portable-followup-rejection'))).toBe(true);
    const ordinaryRead = await readConsoleOwner();
    await followupButton(followupComposer(), '添加控制台错误').click();
    await expect(followupComposer().locator('[aria-label="反馈资源"]')).toContainText('console-errors.txt', {timeout: 30000});
    const consoleBundle = await followupDownload('followup-console-bundle');
    const consoleResource = consoleBundle.resources.find(item => item.source === 'console'); assert.equal(consoleResource.id, 5);
    await assertConsoleResource(consoleResource, 'portable-followup', ordinaryRead, true);
    await followupCheckpoint('followup-console-local', followupComposer()); await followupNoWrites(step); followupRecord(step, {resourceId: consoleResource.id});

    step = 'One explicit submit transfers each original resource exactly once';
    const submittedBody = await followupComposer().getByRole('textbox', {name: '反馈正文', exact: true}).inputValue();
    await followupButton(followupComposer(), '提交反馈').click();
    await expect.poll(async () => (await followupSidebar.evaluate(`chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})`)).state?.attempt?.result?.state, {timeout: 30000}).toBe('saved');
    const serviceState = (await followupSidebar.evaluate(`chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})`)).state;
    const client = await openFeedbackClient({origin: followupOrigin, serverId: serviceState.discovery.server.id, headers: {origin: extensionOrigin, ...(disposableCredential ? {authorization: 'Bearer ' + disposableCredential} : {})}});
    const scope = {spaceId: serviceState.attempt.result.spaceId, feedbackId: serviceState.attempt.result.feedbackId};
    const saved = await client.readFeedback(scope), records = await client.listFeedback({spaceId: scope.spaceId});
    assert.equal(records.items.length, 1); assert.equal(records.complete, true);
    const expectedAttachments = new Map(consoleBundle.resources.map(item => [`[#${item.id}] ${item.name}`, item]));
    const attachmentRows = saved.attachments.items.filter(item => item.resourceId);
    assert.equal(attachmentRows.length, expectedAttachments.size); const submitted = [], seenNames = new Set();
    for (const row of attachmentRows) {
      const file = await client.readAttachment({...scope, resourceId: row.resourceId}), expected = expectedAttachments.get(file.name); assert(expected, 'Attachment retains its numbered original name.');
      assert(!seenNames.has(file.name)); seenNames.add(file.name); assert.equal(file.mediaType, expected.mediaType);
      const bytes = Buffer.from(file.bytesBase64, 'base64'); assert.deepEqual(bytes, Buffer.from(expected.base64, 'base64'));
      submitted.push({name: file.name, byteLength: bytes.length, mediaType: file.mediaType, originalBytesEqual: true});
    }
    const effects = (await followupMessages()).filter(item => ['retain-context', 'submit-composition'].includes(item.operation));
    await followupJson('followup-submitted-resources', {body: submittedBody, saved, submitted, recordCount: records.items.length, domainRequests, domainAuthorizationChecks});
    assert.deepEqual(effects.map(item => item.operation), ['submit-composition']);
    assert.deepEqual(domainRequests.map(item => item.path), ['/api/v1/feedback-service/create']);
    await followupCheckpoint('followup-submitted-resources', followupComposer(), {attachments: submitted}); followupRecord(step, {attachments: submitted});
    if (workerRecovery) {
      step = 'Cold Worker recovers the saved disposable credential through fresh discovery without replay';
      const oldWorker = followupWorker, beforeRestartDiscovery = discoveryCount;
      const oldBoot = await oldWorker.evaluate(() => globalThis.__portableFollowupBoot ??= crypto.randomUUID());
      messageHistory.push(...await oldWorker.evaluate(() => globalThis.__portableFollowupMessages ?? []));
      await followupWorkerGuard.close(); followupWorkerGuard = undefined;
      const lifecycle = await followupContext.newCDPSession(followupPage), versions = new Map(), stopped = new Set(); let stopping = false;
      lifecycle.on('ServiceWorker.workerVersionUpdated', event => {
        for (const version of event.versions) {versions.set(version.versionId, version); if (stopping && version.runningStatus === 'stopped') stopped.add(version.versionId);}
      });
      await lifecycle.send('ServiceWorker.enable');
      const activeVersion = () => [...versions.values()].find(version => version.scriptURL.startsWith(extensionOrigin + '/') && version.runningStatus === 'running');
      await expect.poll(() => !!activeVersion(), {timeout: 15000}).toBe(true);
      const version = activeVersion(); stopping = true;
      await lifecycle.send('ServiceWorker.stopWorker', {versionId: version.versionId});
      await expect.poll(() => stopped.has(version.versionId), {timeout: 15000}).toBe(true);
      await followupJson('followup-worker-stop', {versionId: version.versionId, scriptURL: version.scriptURL, stoppedObserved: true});
      followupWorker = undefined;
      await followupSidebar.send('Page.reload');
      await followupSidebar.wait(`document.querySelector('button')`, 'cold Sidebar mount');
      await followupObserveWorker();
      const newBoot = await followupWorker.evaluate(() => globalThis.__portableFollowupBoot ??= crypto.randomUUID());
      assert.notEqual(newBoot, oldBoot, 'Actual Worker global execution changed after the observed stopped lifecycle.');
      await lifecycle.detach();
      let recovered;
      await expect.poll(async () => {
        recovered = (await followupSidebar.evaluate(`chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})`)).state;
        return recovered?.connected && recovered.origin === followupOrigin && recovered.spaceId === scope.spaceId;
      }, {timeout: 30000}).toBe(true);
      assert(discoveryCount > beforeRestartDiscovery, 'Recovery performs an actual new authenticated discovery.');
      assert.equal(recovered.discovery.server.id, serviceState.discovery.server.id); assert.equal(recovered.discovery.actor.id, serviceState.discovery.actor.id);
      assert.equal(recovered.attempt.result.feedbackId, scope.feedbackId); assert.equal(domainRequests.length, 1);
      assert.equal((await client.listFeedback({spaceId: scope.spaceId})).items.length, 1);
      await followupJson('followup-worker-recovery', {coldWorkerChanged: true, beforeRestartDiscovery, afterRestartDiscovery: discoveryCount, origin: recovered.origin, serverId: recovered.discovery.server.id, actorId: recovered.discovery.actor.id, feedbackId: scope.feedbackId, createCount: domainRequests.length});
      await followupSidebar.screenshot(join(evidence, 'followup-worker-recovery.png'));
      followupRecord(step);
      step = 'Explicit disconnect pauses recovery and blank same-origin reconnect reuses the saved credential';
      if (!await followupSidebar.evaluate(`!![...document.querySelectorAll('button')].find(el=>el.innerText.trim()==='断开连接'&&el.checkVisibility())`)) await followupSidebarTextClick('设置');
      await followupSidebarTextClick('断开连接');
      await expect.poll(async () => (await followupSidebar.evaluate(`chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})`)).state?.connected).toBe(false);
      const beforePausedOpen = discoveryCount;
      await followupSidebar.send('Page.reload'); await followupSidebar.wait(`document.body && document.querySelector('button')`, 'disconnected Sidebar mount');
      let paused;
      await expect.poll(async () => {
        paused = (await followupSidebar.evaluate(`chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})`)).state;
        return paused?.connected === false && !!paused.connectionError;
      }).toBe(true);
      assert.equal(await followupSidebar.evaluate(`chrome.storage.local.get('harness.feedback-service-disconnected.v1').then(value=>value['harness.feedback-service-disconnected.v1'])`), true);
      assert.equal(discoveryCount, beforePausedOpen, 'Mounting after explicit disconnect performs no discovery.');
      await followupSidebar.screenshot(join(evidence, 'followup-worker-disconnected.png'));
      await followupSetService();
      const reconnected = (await followupSidebar.evaluate(`chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})`)).state;
      assert.equal(reconnected.discovery.server.id, recovered.discovery.server.id); assert.equal(reconnected.discovery.actor.id, recovered.discovery.actor.id);
      assert(discoveryCount > beforePausedOpen); assert.equal(domainRequests.length, 1); followupRecord(step);
      step = 'Explicit clear removes only the disposable saved credential';
      await followupSidebarTextClick('清除已保存的访问凭据');
      await expect.poll(async () => (await followupSidebar.evaluate(`chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})`)).state?.connected).toBe(false);
      assert.equal(await followupSidebar.evaluate(`chrome.storage.local.get('harness.feedback-service-credential.v1').then(value=>value['harness.feedback-service-credential.v1']===null)`), true, 'Explicit clear removes the saved credential.');
      await followupSidebarTextClick('连接服务');
      await expect.poll(async () => {
        const state = (await followupSidebar.evaluate(`chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})`)).state;
        return state?.connected === false && !!state.connectionError;
      }).toBe(true);
      const cleared = (await followupSidebar.evaluate(`chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})`)).state;
      assert.equal(cleared.connected, false); assert(cleared.connectionError); assert.equal(domainRequests.length, 1);
      await followupSidebar.screenshot(join(evidence, 'followup-worker-cleared.png'));
      await followupJson('followup-worker-disconnect-clear', {pausedDiscoveryCount: beforePausedOpen, pausedConnected: paused.connected, persistedDisconnected: true, sameOriginBlankReused: true, reconnectedServerId: reconnected.discovery.server.id, reconnectedActorId: reconnected.discovery.actor.id, credentialCleared: true, clearedConnected: cleared.connected, createCount: domainRequests.length});
      followupRecord(step);
    }
    assert.deepEqual(followupBlocked, []); assert.deepEqual(followupErrors.filter(error => !error.expected), []);
    const pngFiles = (await readdir(evidence)).filter(name => name.endsWith('.png')).sort();
    const status = followupChecks.every(check => check.status === 'pass') ? 'pass' : 'fail';
    await followupJson('result', {status, scope: scopeName, artifact: candidate, manifest, evidence, resourcesOnly, deferred: resourcesOnly ? ['Daily Runtime/Page scenes', 'Browser Inspection details, popovers and previews', 'HTML DOM facts, pricing projection and native row menu'] : [], screenshots: pngFiles.filter(name => !name.startsWith('followup-browser-original-')), originalImages: pngFiles.filter(name => name.startsWith('followup-browser-original-')), checks: followupChecks, errors: followupErrors, blockedWrites: followupBlocked, requests, domainRequests, workerRecovery, messages: await followupMessages(), limitations: ['Page closed roots are observed without changing their mode or providers.', 'Runtime console uses the original Client; ordinary HTML reports its activation start and unavailable earlier history.', 'Clipboard paste uses explicit independent PNG input; actual product screenshot-copy/decoded-pixel equality remains in accepted base attempt10.', 'All Runtime context resources remain local; no context retain is requested.', 'The sole Feedback create is admitted only to this run-owned temporary API.']});
    console.log(JSON.stringify({status, scope: scopeName, evidence, checks: followupChecks.length}));
    if (status === 'fail') process.exitCode = 1;
  } catch (error) {
    await followupPage?.screenshot({path: join(evidence, 'failure.png')}).catch(() => {});
    await followupSidebar?.screenshot(join(evidence, 'failure-sidebar.png')).catch(() => {});
    await followupJson('failure', {step, error: String(error), stack: error.stack, screenshots: (await readdir(evidence)).filter(name => name.endsWith('.png')).sort(), checks: followupChecks, errors: followupErrors, blockedWrites: followupBlocked, requests, domainRequests, messages: await followupMessages().catch(() => []), page: await followupPage?.locator('body').innerText().catch(() => null), pageHost: followupPage ? await observe('.dv-tools').innerText().catch(() => null) : null, sidebar: await followupSidebar?.evaluate('document.body.innerText').catch(() => null)});
    throw error;
  } finally {
    await followupSidebar?.close().catch(() => {}); await followupWorkerGuard?.close().catch(() => {}); await followupContext?.close().catch(() => {}); await followupApi?.close().catch(() => {}); await followupApi?.whenClosed?.().catch(() => {}); await followupOwner?.close().catch(() => {});
    if (followupFixtureStarted) await new Promise(done => fixture.close(done));
  }
}

if (process.env.BROWSER_PORTABLE_FOLLOWUP === 'true') {
  try {await runResourceFollowup();}
  finally {await rm(temporary, {recursive: true, force: true});}
  process.exit(process.exitCode ?? 0);
}

try {
  fixture.listen(0, '127.0.0.1'); await once(fixture, 'listening'); fixtureStarted = true;
  ordinaryOrigin = `http://127.0.0.1:${fixture.address().port}`;
  ordinaryUrl = `http://inspection.test:${fixture.address().port}/`;
  context = await chromium.launchPersistentContext(join(temporary, 'chrome'), {
    executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: false, viewport: {width: 1440, height: 900}, deviceScaleFactor: 1,
    args: ['--enable-unsafe-extension-debugging', '--disable-background-networking', '--no-proxy-server', '--host-resolver-rules=MAP inspection.test 127.0.0.1'],
    ignoreDefaultArgs: ['--disable-extensions'],
  });
  // No domain mutation may leave the disposable API. Reads, proof and Runtime transport keep their native contracts.
  await context.route('**/*', async route => {
    const request = route.request();
    if (forbiddenWrite(request.method(), request.url())) {
      blockedWrites.push({method: request.method(), url: request.url()}); await route.abort('blockedbyclient');
    } else await route.continue();
  });
  cdp = await context.browser().newBrowserCDPSession();
  extension = await cdp.send('Extensions.loadUnpacked', {path: candidate});
  await expect.poll(() => context.serviceWorkers().some(item => item.url().startsWith(`chrome-extension://${extension.id}/`))).toBe(true);
  worker = context.serviceWorkers().find(item => item.url().startsWith(`chrome-extension://${extension.id}/`));
  await expect.poll(() => worker.evaluate(() => chrome.action.onClicked.hasListeners())).toBe(true);
  const workerTarget = (await cdp.send('Target.getTargets')).targetInfos.find(item => item.type === 'service_worker' && item.url === worker.url()); assert(workerTarget);
  workerGuard = await attachTarget(cdp, workerTarget.targetId);
  workerGuard.on('Fetch.requestPaused', event => {
    const blocked = forbiddenWrite(event.request.method, event.request.url);
    if (blocked) blockedWrites.push({method: event.request.method, url: event.request.url, surface: 'extension-worker'});
    void workerGuard.send(blocked ? 'Fetch.failRequest' : 'Fetch.continueRequest', {requestId: event.requestId, ...(blocked ? {errorReason: 'BlockedByClient'} : {})}).catch(error => errors.push({surface: 'worker-guard', message: String(error)}));
  });
  await workerGuard.send('Fetch.enable', {patterns: [{urlPattern: '*', requestStage: 'Request'}]});
  // Passive observation only: no test replacement for copy, capture, clipboard or persistence.
  await worker.evaluate(() => {
    globalThis.__portableAcceptanceMessages = [];
    chrome.runtime.onMessage.addListener((message, sender) => {
      if (typeof message?.channel === 'string' && /page-context|file-feedback|page-picker/.test(message.channel))
        globalThis.__portableAcceptanceMessages.push({channel: message.channel, operation: message.operation, action: message.action, tabId: sender.tab?.id});
    });
  });

  clipboardReader = await context.newPage(); await clipboardReader.goto(ordinaryOrigin);
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {origin: ordinaryOrigin});
  await openPage(ordinaryUrl);
  assert.equal(await page.evaluate(() => isSecureContext), false, 'Ordinary HTTP exercises privileged clipboard fallback.');
  const toolbarBox = await launcher().boundingBox();
  const toolbarState = await launcher().evaluate(element => {
    const style = getComputedStyle(element);
    return {inline: element.getAttribute('style'), width: style.width, height: style.height, maxWidth: style.maxWidth, flexDirection: style.flexDirection, display: style.display, children: [...element.children].map(child => ({label: child.getAttribute('aria-label') || child.textContent, rect: child.getBoundingClientRect().toJSON()}))};
  });
  await json('ordinary-launcher-geometry', {box: toolbarBox, ...toolbarState});
  const compact = !!toolbarBox && toolbarBox.width <= 360 && toolbarBox.height <= 80;
  await expect(launcher()).toHaveAttribute('role', 'toolbar');
  for (const label of ['Feedback', 'HTML Inspection', '连接与设置', '关闭页面工具'])
    await expect(button(launcher(), label)).toHaveAttribute('aria-label', label);
  const movedLauncher = await drag(launcher(), 'Ordinary launcher');
  await button(launcher(), '关闭页面工具').click(); await expect(launcher()).toBeHidden();
  await nativeAction(); await expect(launcher()).toBeVisible();
  await expect(button(launcher(), 'Runtime Inspection')).toBeHidden();
  const html = await selectHtml();
  await expect(html.getByRole('tab', {name: '状态', exact: true})).toHaveCount(0);
  await expect(html.getByRole('tab', {name: '源码', exact: true})).toHaveCount(0);
  await expect(html.getByRole('tab', {name: '概览', exact: true})).toBeVisible();
  record(1, {status: compact ? 'pass' : 'fail', label: 'Compact launcher drags, closes and reopens through the native action', ordinary: movedLauncher, toolbarBox});
  record(2, {label: 'Ordinary HTML has no unavailable Runtime, source or state controls'});
  await checkpoint('ordinary-truthful-details', html, {selection: '#subject', businessClicks: 0});

  await button(html, '复制文本').click(); await expect(html).toContainText('上下文文本已复制');
  const htmlText = await readClipboard(() => navigator.clipboard.readText());
  assert.match(htmlText, /检查橙色按钮/); portableText(htmlText, 'button');
  assert(!htmlText.includes('DO-NOT-COPY-PORTABLE-SECRET'));
  await writeFile(join(evidence, 'ordinary-context.txt'), htmlText);
  const ordinaryClipboard = await copyImages(html, 'ordinary'); clipboardImage = ordinaryClipboard.selected;
  await button(html, '添加到反馈').click();
  await expect(composer()).toBeVisible();
  const body = composer().getByRole('textbox', {name: '反馈正文', exact: true});
  await expect(body).toHaveValue(/\[#1\]/);
  const initial = await downloadBundle('ordinary-local-bundle');
  assert.equal(initial.references.length, 1); assert.equal(initial.references[0].retention, undefined);
  ordinaryCapture = await checkCapture('ordinary', initial.references[0]);
  assert.equal(checkDepth(ordinaryCapture.structure).overviewMaximum, 3, 'The ordinary fixture actually exercises all three overview levels.');
  for (const image of ordinaryCapture.visual) if (ordinaryClipboard[image.role]) await samePixels(ordinaryClipboard[image.role], image);
  if (!clipboardImage && diagnostic) {
    // Independent paste-input fixture, explicitly not a successful product copy roundtrip.
    clipboardImage = ordinaryCapture.visual.find(image => image.role === 'selected');
    await clipboardReader.bringToFront();
    await clipboardReader.evaluate(async image => {
      const blob = await (await fetch(`data:${image.mediaType};base64,${image.base64}`)).blob();
      await navigator.clipboard.write([new ClipboardItem({'image/png': blob})]);
    }, clipboardImage);
    await page.bringToFront();
  }
  await noContextOrFeedbackWrites('Offline inspection copy and local add');
  record(6, {status: Object.keys(ordinaryClipboard).length === 3 ? 'pass' : 'fail', label: 'No-server text/PNG copy and local add work without a context save', text: 'ordinary-context.txt', bundle: 'ordinary-local-bundle.json', diagnosticPasteInput: diagnosticFailures.length ? 'actual captured selected PNG seeded through secure clipboard input fixture' : undefined});

  // A trusted keyboard paste uses the actual PNG placed on the system clipboard by Inspection.
  await body.click(); await page.keyboard.press('End'); await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
  await expect(body).toHaveValue(/\[#2\]/);
  let pasted = await downloadBundle('pasted-image-bundle');
  assert.equal(pasted.images.length, 1); assert.equal(pasted.images[0].id, 2); assert.equal(pasted.images[0].mediaType, 'image/png');
  await samePixels(clipboardImage, pasted.images[0]);
  await button(composer(), '移除 #1').click();
  await expect(body).not.toHaveValue(/\[#1\]/); await expect(body).toHaveValue(/\[#2\]/);
  await expect(composer()).toContainText('草稿已保存', {timeout: 12000});
  await checkpoint('pasted-image-local-draft', composer(), {imageId: 2, removedReference: 1});
  await page.reload(); await nativeAction(); await button(launcher(), 'Feedback').click();
  pasted = await downloadBundle('restored-image-bundle');
  assert.equal(pasted.images[0].id, 2); assert.equal(pasted.nextId, 3);
  await samePixels(clipboardImage, pasted.images[0]);
  record(7, {label: 'Actual image paste keeps bytes and stable numeric marker through removal, draft reload and export', imageId: 2});

  if (process.env.BROWSER_PORTABLE_STOP_AFTER === 'clipboard') {
    await noContextOrFeedbackWrites('Focused ordinary HTTP clipboard roundtrip');
    await json('result', {status: checks.every(check => check.status === 'pass') && !diagnosticFailures.length ? 'pass' : 'fail', scope: 'ordinary-clipboard', candidate, checks, diagnosticFailures, errors, blockedWrites});
    assert(checks.every(check => check.status === 'pass') && !diagnosticFailures.length, 'Focused clipboard acceptance contains failed outcomes.');
    console.log(JSON.stringify({status: 'pass', scope: 'ordinary-clipboard', evidence}));
  } else {
  // Passive native-input evidence distinguishes product marker updates from external editing.
  await composer().getByRole('textbox', {name: '反馈正文', exact: true}).evaluate(element => {
    const trace = globalThis.__portableComposerInputTrace = [];
    const note = (event, value = element.value) => trace.push({at: performance.now(), type: event?.type ?? 'value', key: event?.key, inputType: event?.inputType, trusted: event?.isTrusted, value, start: element.selectionStart, end: element.selectionEnd});
    for (const type of ['beforeinput', 'input', 'keydown', 'keyup']) element.addEventListener(type, note);
    let previous = element.value; const deadline = performance.now() + 15000; note();
    const observe = () => {if (element.value !== previous) {previous = element.value; note();} if (performance.now() < deadline && element.isConnected) requestAnimationFrame(observe);};
    requestAnimationFrame(observe);
  });
  await button(composer(), '添加页面结构').click();
  await expect(composer().getByRole('textbox', {name: '反馈正文', exact: true})).toHaveValue(/\[#3\]/);
  await button(composer(), '添加页面截图').click();
  await expect(composer().getByRole('textbox', {name: '反馈正文', exact: true})).toHaveValue(/\[#4\]/);
  const quick = await downloadBundle('quick-actions-bundle');
  await json('quick-actions-input-trace', await page.evaluate(() => globalThis.__portableComposerInputTrace));
  assert.deepEqual(quick.references.map(item => item.id), [3, 4]); assert.equal(quick.images[0].id, 2);
  checkDepth(quick.references[0].structure);
  const pageImage = quick.references[1].visual.find(image => image.role === 'page'); assert(pageImage);
  await imageFacts(pageImage); await writeFile(join(evidence, 'quick-page.png'), Buffer.from(pageImage.base64, 'base64'));
  assert(quick.references.every(item => item.retention === undefined));
  assert.equal(await page.locator('[data-file-feedback-picker]').count(), 0, 'Quick actions require no selection.');
  record(8, {label: 'Quick page structure and screenshot acquire current page without selection or retention', referenceIds: [3, 4]});

  const unsent = '尚未提交的当前正文 [#2] [#3] [#4]';
  await composer().getByRole('textbox', {name: '反馈正文', exact: true}).fill(unsent);
  await more(); await button(composer(), '复制给 AI').click();
  await expect(composer()).toContainText('已复制，可粘贴给 AI。');
  const copied = await readClipboard(() => navigator.clipboard.readText());
  portableText(copied);
  assert.match(copied, /\[#3\] (?:页面结构|Page structure)/, 'Selection-free structure identifies itself as page structure.');
  assert.match(copied, /未展开|省略|omitted|truncat/i, 'The depth-limited page overview reports omitted descendants.');
  assert(copied.includes(unsent)); assert.match(copied, /\[#2\].*(?:图片|image)/i); assert(copied.includes('[#3]') && copied.includes('[#4]'));
  await writeFile(join(evidence, 'unsent-feedback.txt'), copied);
  const finalDraft = await downloadBundle('unsent-feedback-bundle');
  assert.equal(finalDraft.body, unsent); assert.equal(finalDraft.images[0].id, 2);
  await noContextOrFeedbackWrites('Pasted image, quick actions and unsent feedback copy');
  await checkpoint('unsent-feedback', composer(), {body: unsent, imageId: 2, referenceIds: [3, 4], submitted: false});
  record(9, {label: 'Copy uses current unsent writing and associates every stable marker with its material'});

  await page.close(); await openPage(runtimeUrl);
  // Fit the real 800px Sidebar preview and its parent inside the captured viewport.
  await page.setViewportSize({width: 1440, height: 1600});
  await expect(page.locator('#sample button')).toBeVisible({timeout: 60000});
  await expect(button(launcher(), 'Runtime Inspection')).toBeVisible();
  await button(launcher(), 'Runtime Inspection').click();
  const runtime = page.locator('[data-harness-inspection-panel="runtime"]');
  await expect(button(runtime, '选择组件')).toBeEnabled({timeout: 30000});
  const runtimeRow = runtime.locator('[data-tree-component-id]').filter({has: page.getByRole('button', {name: 'ExampleOrder', exact: true})});
  await expect(runtimeRow).toHaveCount(1, {timeout: 30000});
  const componentId = await runtimeRow.getAttribute('data-tree-component-id'); assert(componentId);
  await button(runtimeRow, 'ExampleOrder').click();
  await expect(button(runtimeRow, 'ExampleOrder')).toHaveAttribute('aria-current', 'true');
  const outline = page.locator('[data-harness-locate]');
  await expect(outline).toHaveAttribute('data-harness-locate', componentId);
  const mark = await outline.boundingBox(), original = await page.locator('#sample section').boundingBox(); assert(mark && original);
  for (const key of ['x', 'y', 'width', 'height']) assert(Math.abs(mark[key] - original[key]) <= 2, 'Highlight follows the original selected component: ' + key);
  await expect(runtime.locator('[aria-label="节点详情"]')).toContainText(componentId);
  await checkpoint('runtime-tree-highlight', runtime, {componentId, outline: mark, original});
  record(3, {label: 'Runtime tree click visibly highlights the original component', componentId, mark, original});

  await runtime.getByRole('tab', {name: '状态', exact: true}).click();
  const statePanel = runtime.getByRole('tabpanel').filter({visible: true});
  await expect(statePanel).not.toContainText('正在读取当前状态', {timeout: 15000});
  const beforeState = await statePanel.innerText();
  await runtime.getByRole('tab', {name: '概览', exact: true}).click();
  const sample = page.locator('#sample button');
  const initialCount = Number((await sample.innerText()).match(/\d+$/)?.[0]); assert(Number.isFinite(initialCount));
  await sample.click(); await expect(sample).toContainText(String(initialCount + 1));
  await runtime.getByRole('tab', {name: '状态', exact: true}).click();
  await expect(statePanel).not.toContainText('正在读取当前状态', {timeout: 15000});
  const afterState = await statePanel.innerText();
  assert.notEqual(afterState, beforeState, 'Entering State reads the changed original Runtime state.');
  assert(afterState.includes(String(initialCount + 1)));
  await checkpoint('runtime-fresh-state', runtime, {componentId, beforeState, afterState, initialCount});
  record(4, {label: 'State tab automatically reads fresh data on every entry', beforeState, afterState});

  await button(runtime, '复制文本').click(); await expect(runtime).toContainText('上下文文本已复制');
  const runtimeText = await readClipboard(() => navigator.clipboard.readText());
  assert(runtimeText.includes('ExampleOrder')); assert.match(runtimeText, /sample\.tsx/); portableText(runtimeText, 'ExampleOrder');
  assert.match(runtimeText, /["']?count["']?\s*[:=：]\s*1/, 'Copy contains compact current named state.');
  assert(!/adapterErrors|cacheStatus|"componentId"/.test(runtimeText), 'Default state text excludes raw transport metadata.');
  await writeFile(join(evidence, 'runtime-context.txt'), runtimeText);
  const runtimeClipboard = await copyImages(runtime, 'runtime');
  await button(runtime, '添加到反馈').click(); await expect(composer()).toBeVisible();
  const runtimeBundle = await downloadBundle('runtime-local-bundle');
  const runtimeReference = runtimeBundle.references.find(item => item.context.kind === 'component' && item.context.component.id === componentId); assert(runtimeReference);
  assert.equal(runtimeReference.retention, undefined);
  runtimeCapture = await checkCapture('runtime', runtimeReference);
  for (const image of runtimeCapture.visual) if (runtimeClipboard[image.role]) await samePixels(runtimeClipboard[image.role], image);
  assert(runtimeCapture.snapshot.component.source.file.includes('sample.tsx'));
  assert(runtimeCapture.snapshot.state !== undefined);
  await noContextOrFeedbackWrites('Daily Runtime copy and local transfer');
  await checkpoint('runtime-local-capture', composer(), {componentId, roles: runtimeCapture.visual.map(image => image.role)});

  // Root absence is a truthful gap; a real nested preview component must supply all three roles.
  await button(composer(), '关闭').click();
  const byId = new Map(runtimeCapture.structure.nodes.map(node => [node.id, node]));
  const nested = runtimeCapture.structure.nodes.find(node => node.label === 'ReviewWorkspaceView' && byId.has(node.parentId));
  assert(nested, 'The actual daily Sidebar preview exposes a nested ReviewWorkspaceView and original parent.');
  const technical = button(runtime, '显示全部节点'); if (await technical.count()) await technical.click();
  const ancestry = []; let ancestor = byId.get(nested.parentId);
  while (ancestor) {ancestry.unshift(ancestor); ancestor = byId.get(ancestor.parentId);}
  const rowById = id => runtime.locator(`[data-tree-component-id=${JSON.stringify(id)}]`);
  for (const parent of ancestry) {
    const row = rowById(parent.id); await expect(row).toBeVisible();
    const expand = button(row, '展开'); if (await expand.count()) await expand.click();
  }
  const nestedRow = rowById(nested.id); await button(nestedRow, nested.label).click();
  await expect(button(nestedRow, nested.label)).toHaveAttribute('aria-current', 'true');
  await expect(runtime.locator('[aria-label="节点详情"]')).toContainText(nested.parentId);
  await button(runtime, '复制文本').click(); await expect(runtime).toContainText('上下文文本已复制');
  const nestedText = await readClipboard(() => navigator.clipboard.readText());
  portableText(nestedText, 'ReviewWorkspaceView');
  await writeFile(join(evidence, 'runtime-nested-context.txt'), nestedText);
  const nestedClipboard = await copyImages(runtime, 'runtime-nested');
  if (!diagnostic) assert.deepEqual(Object.keys(nestedClipboard).sort(), ['page', 'parent', 'selected']);
  await button(runtime, '添加到反馈').click(); await expect(composer()).toBeVisible();
  const nestedBundle = await downloadBundle('runtime-nested-bundle');
  const nestedReference = nestedBundle.references.find(item => item.context.kind === 'component' && item.context.component.id === nested.id); assert(nestedReference);
  assert.equal(nestedReference.retention, undefined);
  runtimeCapture = await checkCapture('runtime-nested', nestedReference);
  for (const image of runtimeCapture.visual) if (nestedClipboard[image.role]) await samePixels(nestedClipboard[image.role], image);
  await noContextOrFeedbackWrites('Nested Runtime three-role capture');
  await checkpoint('runtime-nested-local-capture', composer(), {componentId: nested.id, parentId: nested.parentId, roles: runtimeCapture.visual.map(image => image.role)});
  await page.close();

  // Explicit save/readback is confined to a new filesystem-backed API, never daily6440.
  const resources = join(temporary, 'resources'); await mkdir(join(resources, 'contexts'), {recursive: true});
  const extensionOrigin = `chrome-extension://${extension.id}`;
  feedbackOwner = await createFeedback({cwd: resources, workspaceRoot: resources, configFile: false, storage: {kind: 'files'}});
  const allowedOrigins = [extensionOrigin];
  const feedbackService = createFeedbackServiceBinding({server: {id: 'portable-context-acceptance', name: 'Disposable acceptance'},
    actor: async request => allowedOrigins.includes(request.headers.origin) ? {id: 'acceptance', spaceIds: ['acceptance']} : undefined,
    allowedOrigins, inspection: {clientPath: '/client', contextPath: '/api/v1/context'},
    spaces: [{id: 'acceptance', name: 'Disposable acceptance', feedback: feedbackOwner, directory: '.', existingRecords: {access: 'read-write'}}]});
  const contextBinding = createContextBinding({resources: feedbackOwner, directory: 'contexts', allowedOrigins}, () => localOrigin);
  localApi = await createLocalFeedbackApplication({roots: [{directory: resources}], extensionOrigins: allowedOrigins, contextBinding, feedbackService});
  localOrigin = await localApi.start();
  await openPage(ordinaryUrl);
  const savingHtml = await selectHtml();
  await openSettings();
  if (!await sidebar.evaluate(`!![...document.querySelectorAll('[aria-label="服务地址"]')].find(el=>el.getBoundingClientRect().height)`)) await sidebarPointer('设置');
  await sidebar.wait(`[...document.querySelectorAll('[aria-label="服务地址"]')].some(el=>el.getBoundingClientRect().height)`, 'local connection form');
  const field = await sidebar.evaluate(`(()=>{const el=document.querySelector('[aria-label="服务地址"]');const r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await sidebar.send('Input.dispatchMouseEvent', {type: 'mousePressed', button: 'left', clickCount: 1, ...field});
  await sidebar.send('Input.dispatchMouseEvent', {type: 'mouseReleased', button: 'left', clickCount: 1, ...field});
  await sidebar.send('Input.dispatchKeyEvent', {type: 'rawKeyDown', key: 'a', code: 'KeyA', modifiers: process.platform === 'darwin' ? 4 : 2, windowsVirtualKeyCode: 65, commands: ['selectAll']});
  await sidebar.send('Input.dispatchKeyEvent', {type: 'keyUp', key: 'a', code: 'KeyA', modifiers: process.platform === 'darwin' ? 4 : 2, windowsVirtualKeyCode: 65});
  await sidebar.send('Input.insertText', {text: localOrigin}); await sidebarPointer('连接服务');
  await expect.poll(async () => {
    const state = (await sidebar.evaluate(`chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})`)).state;
    return state?.connected && state.origin === localOrigin && state.spaceId === 'acceptance';
  }).toBe(true);
  await sidebar.screenshot(join(evidence, 'disposable-service-connected.png'));
  await page.bringToFront();
  await button(savingHtml, '保存上下文').click();
  await expect(button(savingHtml, '复制引用')).toBeEnabled({timeout: 30000});
  await savingHtml.locator('summary').filter({hasText: '保存详情'}).click();
  const receipt = JSON.parse(await savingHtml.locator('[aria-label="上下文留存"] pre:visible').innerText());
  assert.equal(receipt.state, 'saved'); const read = await readBack(receipt.reference, 'ordinary-saved');
  assert.deepEqual(read.visual.value.map(image => image.role).sort(), ['page', 'parent', 'selected']); checkDepth(read.structure.value);
  await button(savingHtml, '复制引用').click(); await expect(savingHtml).toContainText('引用已复制。');
  assert.equal(await readClipboard(() => navigator.clipboard.readText()), receipt.reference.readUrl);
  await checkpoint('ordinary-saved-readback', savingHtml, {reference: receipt.reference, lanes: Object.keys(read)});
  await button(savingHtml, '添加到反馈').click(); await expect(composer()).toBeVisible();
  const savedBundle = await downloadBundle('retained-feedback-bundle');
  const originalSaved = savedBundle.references.find(item => item.retention?.state === 'saved' && item.retention.reference.resourceAddress === receipt.reference.resourceAddress); assert(originalSaved);
  assert.deepEqual(read.visual.value, originalSaved.visual, 'Saved image lane preserves the Browser original capture.');
  await button(composer(), '复制给 AI').click(); await expect(composer()).toContainText('已复制，可粘贴给 AI。');
  const retainedText = await readClipboard(() => navigator.clipboard.readText()); portableText(retainedText);
  await writeFile(join(evidence, 'retained-feedback.txt'), retainedText);
  await followCopiedLinks(retainedText, receipt.reference, originalSaved.visual, 'ordinary-saved');

  // The Runtime capture came from daily5440; its persistence uses only these disposable resources.
  const response = await fetch(localOrigin + '/api/v1/context/import', {method: 'POST', headers: {'content-type': 'application/json', origin: extensionOrigin}, body: JSON.stringify({capture: runtimeCapture})});
  assert.equal(response.status, 200); const imported = await response.json(); assert.equal(imported.result.state, 'saved');
  const runtimeRead = await readBack({...imported.result.reference, readUrl: imported.readUrl}, 'runtime-saved');
  assert.deepEqual(runtimeRead.snapshot.value, runtimeCapture.snapshot);
  assert.deepEqual(runtimeRead.structure.value, runtimeCapture.structure);
  assert.deepEqual(runtimeRead.visual.value, runtimeCapture.visual);
  checkDepth(runtimeRead.structure.value);
  assert.deepEqual(runtimeRead.visual.value.map(image => image.role).sort(), ['page', 'parent', 'selected']);
  const effects = (await messages()).filter(item => ['retain-context', 'submit-composition'].includes(item.operation));
  assert.deepEqual(effects.map(item => item.operation), ['retain-context'], 'One explicit Browser context save, no feedback submission.');
  record(5, {label: 'Depth3 tags and labelled PNG roles survive independent local save/readback', html: 'ordinary-saved-readback.json', runtime: 'runtime-saved-readback.json', htmlRoles: ordinaryCapture.visual.map(image => image.role), runtimeRoles: runtimeCapture.visual.map(image => image.role), runtimeGaps: runtimeCapture.snapshot.gaps, persistence: 'temporary API/filesystem only'});
  assert.deepEqual(checks.map(check => check.outcome).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(blockedWrites, []);
  assert.deepEqual(errors, []);
  await json('result', {status: checks.every(check => check.status === 'pass') && !diagnosticFailures.length ? 'pass' : 'fail', diagnostic, diagnosticFailures, candidate, manifest: {name: manifest.name, version: manifest.version}, extensionId: extension.id, runtimeUrl, ordinaryUrl, clipboardReaderOrigin: ordinaryOrigin, localOrigin, checks: checks.sort((a, b) => a.outcome - b.outcome), errors, blockedWrites, messages: await messages(), limitations: ['Insecure HTTP clipboard writes use the real product fallback; independent clipboard reads use a secure loopback tab before returning focus.', 'Diagnostic mode may seed a real captured PNG as independent paste input after a recorded product copy failure; it never changes that copy verdict to pass.', 'Runtime state mutation is the disposable tab local ExampleOrder counter only.', 'Runtime persistence uses the public API on disposable resources; daily feedback/context storage is never written.', 'Controller reviews saved screenshots separately; automated geometry and decoded PNG comparisons support the recorded assertions.']});
  assert(checks.every(check => check.status === 'pass') && !diagnosticFailures.length, 'Acceptance contains failed outcomes; see result.json.');
  console.log(JSON.stringify({status: 'pass', evidence, outcomes: checks.length}));
  }
} catch (error) {
  await page?.screenshot({path: join(evidence, 'failure.png')}).catch(() => {});
  await sidebar?.screenshot(join(evidence, 'failure-sidebar.png')).catch(() => {});
  if (sidebar) await json('failure-sidebar', {body: await sidebar.evaluate('document.body.innerText').catch(() => null)});
  await json('failure', {error: String(error), stack: error.stack, diagnostic, diagnosticFailures, candidate, runtimeUrl, checks, errors, blockedWrites, messages: await messages().catch(() => []), inputTrace: await page?.evaluate(() => globalThis.__portableComposerInputTrace).catch(() => null), page: await page?.locator('body').innerText().catch(() => null)});
  console.error(JSON.stringify({status: 'fail', evidence, error: String(error)}));
  throw error;
} finally {
  await sidebar?.close().catch(() => {}); await workerGuard?.close().catch(() => {}); await context?.close(); await localApi?.close(); await localApi?.whenClosed(); await feedbackOwner?.close();
  if (fixtureStarted) await new Promise(done => fixture.close(done));
  await rm(temporary, {recursive: true, force: true});
}
