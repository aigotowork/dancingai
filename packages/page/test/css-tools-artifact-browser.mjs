/** Public Page artifact acceptance with a waiting Runtime bridge and real HTML/CSS leases. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {dirname, resolve} from 'node:path';
import {mkdir, writeFile} from 'node:fs/promises';
const ui = createRequire(new URL('../../ui/package.json', import.meta.url));
const host = createRequire(new URL('../package.json', import.meta.url));
const dev = createRequire(new URL('../../../.tools/inspection-development/package.json', import.meta.url));
const {build} = ui('esbuild'), {chromium, expect, selectors} = dev('@playwright/test');
const artifact = resolve(process.env.PAGE_CSS_ARTIFACT ?? 'apps/inspection-page/dist/index.js');
const evidence = resolve(process.env.PAGE_CSS_EVIDENCE ?? `apps/inspection-page/.local/css-artifact-${Date.now()}`);
await mkdir(evidence, {recursive: false});
const bundled = await build({stdin: {resolveDir: dirname(artifact), contents: `
import {mountInspectionPage} from ${JSON.stringify(artifact)};
window.mountArtifact = async () => {
  window.bridgeActions = 0;
  const bridge = {getSnapshot: () => ({status:'waiting',sessionEpoch:0}),subscribe: () => () => {},
    acquireInteractionControl() {window.bridgeActions++;throw Error('Unexpected Runtime operation');},
    releaseInteractionControl() {window.bridgeActions++;throw Error('Unexpected Runtime operation');}};
  window.mount = mountInspectionPage(bridge,{document,frames:false,closeHost(){},webSocketFactory(){throw Error('Unexpected socket');}});
  await window.mount.ready;
  window.artifactRoot = window.closedRoots.find(root => root.host.matches('[data-dancingai-page-tools]'));
};`}, bundle: true, write: false, format: 'esm', nodePaths: [new URL('../node_modules', import.meta.url).pathname], alias: {
  react: dirname(host.resolve('react/package.json')), 'react-dom': dirname(host.resolve('react-dom/package.json')),
}});
await selectors.register('artifact', () => ({query(root, selector) {return this.queryAll(root, selector)[0] ?? null;}, queryAll(_root, selector) {return [...(window.artifactRoot?.querySelectorAll(selector) ?? [])];}}));
const browser = await chromium.launch({channel: 'chrome', headless: true});
const page = await browser.newPage({viewport: {width: 1280, height: 900}}), checks = [], errors = [];
page.on('pageerror', error => errors.push(error.message));
const html = '<style>:root{--ink:#172033;--face:serif;--radius:12px;--space:8px}body{padding:80px 24px;font:16px system-ui}#subject{color:var(--ink);font-family:var(--face);border-radius:var(--radius);padding:var(--space);width:240px;border:1px solid}</style><main><h1 id="subject">Page CSS subject</h1><p>Original business content</p></main>';
await page.route('https://page-tools.test/**', route => route.fulfill({contentType: 'text/html', body: html}));
await page.addInitScript(() => {window.closedRoots = []; const original = Element.prototype.attachShadow; Element.prototype.attachShadow = function(options) {const root = original.call(this, options); window.closedRoots.push(root); return root;};});
const panel = name => page.locator(`artifact=[data-surface="${name}"]`);
const launcher = name => page.locator('artifact=.dv-tool-launcher').getByRole('button', {name, exact: true});
const button = (name, label) => panel(name).getByRole('button', {name: label, exact: true});
async function mount(path = '/') {await page.goto(`https://page-tools.test${path}`); await page.addScriptTag({type: 'module', content: bundled.outputFiles[0].text}); await page.waitForFunction(() => window.mountArtifact); await page.evaluate(() => window.mountArtifact()); await expect(page.locator('artifact=.dv-tool-launcher')).toBeVisible();}
async function checkpoint(name) {
  const state = await page.evaluate(() => ({subject: document.querySelector('#subject').getAttribute('style'),bridgeActions: window.bridgeActions,
    panels: [...window.artifactRoot.querySelectorAll('[data-surface]')].map(node => ({surface: node.dataset.surface,hidden: node.hidden,compact: node.dataset.compact,rect: node.getBoundingClientRect().toJSON()}))}));
  await writeFile(`${evidence}/${name}.json`, JSON.stringify(state, null, 2)); await page.screenshot({path: `${evidence}/${name}.png`});
}
try {
  await mount(); await launcher('CSS').click();
  await expect(panel('css').locator('[data-css-sample="font"]')).toBeVisible();
  await expect(panel('css').locator('[data-css-sample="radius"]')).toBeVisible();
  await expect(panel('css').locator('[data-css-sample="spacing"]')).toBeVisible();
  await checkpoint('page-variable-samples');
  await panel('css').locator('[data-css-sample="radius"]').hover();
  await expect(panel('css').locator('.css-sample-popover')).toBeVisible();
  const enlarged=await panel('css').locator('.css-sample-popover .css-value-preview').boundingBox();assert(enlarged&&enlarged.width>200&&enlarged.height>100);
  await checkpoint('enlarged-variable-radius');await page.keyboard.press('Escape');
  await button('css', '选择 HTML 元素').click(); await page.locator('#subject').click();
  await button('css', '编辑 color').click();
  const editor = panel('css').locator('.css-editor');
  const picker=editor.locator('.css-color-picker[data-color-ready=true]');await expect(picker).toBeVisible();
  await picker.locator('[data-color-part="saturation"]').click({position:{x:140,y:45}});
  await picker.locator('[data-color-part="hue"]').click({position:{x:120,y:8}});
  const expectedColor=await page.evaluate(value=>{const sample=document.createElement('i');sample.style.color=value;document.body.append(sample);const computed=getComputedStyle(sample).color;sample.remove();return computed;},await editor.locator('[data-css-property="color"] .css-draft-value').textContent());
  await expect(page.locator('#subject')).toHaveCSS('color', 'rgb(23, 32, 51)');
  await checkpoint('visual-color-local-draft');
  await editor.getByRole('button', {name: '应用', exact: true}).click();
  await expect(page.locator('#subject')).toHaveCSS('color', expectedColor);
  await button('css', '编辑 border-top-left-radius').click();
  await editor.getByLabel('border-top-left-radius 滑块', {exact:true}).press('ArrowRight');
  await expect(page.locator('#subject')).toHaveCSS('border-top-left-radius', '12px');
  await checkpoint('radius-local-draft');
  await editor.getByRole('button', {name: '取消', exact: true}).click();
  await expect(page.locator('#subject')).toHaveCSS('color', expectedColor);
  await button('css','编辑 display').click();await editor.getByRole('radio',{name:'display: flex',exact:true}).click();
  await expect(page.locator('#subject')).toHaveCSS('display','block');await checkpoint('visual-layout-draft');await editor.getByRole('button',{name:'取消',exact:true}).click();
  await button('css','显示默认值').click();
  await button('css','编辑 transition-timing-function').click();await editor.locator('[data-handle="1"]').press('ArrowRight');await editor.getByRole('button',{name:'transition-timing-function 播放',exact:true}).click();
  assert.equal(await page.locator('#subject').evaluate(node=>node.getAnimations().length),0);await checkpoint('draggable-easing-draft');await editor.getByRole('button',{name:'取消',exact:true}).click();
  checks.push('public artifact has enlarged previews, direct 2D color editing, scalar drag, visual layout choices and easing handles; apply changes exact Element, cancel retains earlier effect');
  const grip = await panel('css').locator('.dv-tool-heading>div').first().boundingBox(); assert(grip);
  await page.mouse.move(grip.x + 12, grip.y + grip.height / 2); await page.mouse.down();
  await page.mouse.move(grip.x - 168, grip.y + grip.height / 2 + 90, {steps: 8}); await page.mouse.up();
  await button('css', '收起CSS').click(); const retained = await panel('css').boundingBox(); assert(retained);
  await checkpoint('compact-position');
  await mount('/another-path'); await expect(panel('css')).toBeVisible();
  await expect(panel('css')).toHaveAttribute('data-compact', 'true');
  const restored = await panel('css').boundingBox(); assert(restored);
  assert(Math.abs(retained.x - restored.x) < 2 && Math.abs(retained.y - restored.y) < 2);
  await expect(page.locator('#subject')).toHaveCSS('color', 'rgb(23, 32, 51)');
  await page.setViewportSize({width: 390, height: 844});
  await expect.poll(async () => {const box = await panel('css').boundingBox();return box && box.x >= 0 && box.x + box.width <= 390;}).toBe(true);
  await checkpoint('restored-narrow');
  await button('css', '关闭CSS').click(); await mount('/closed'); await expect(panel('css')).toBeHidden();
  checks.push('same-site navigation restores explicit compact/open state and actual dragged position; narrow viewport clamps; explicit close persists');
  assert.deepEqual(errors, []); assert.equal(await page.evaluate(() => window.bridgeActions), 0);
  await writeFile(`${evidence}/result.json`, JSON.stringify({status: 'pass', artifact, checks, errors, limitations: ['Runtime bridge is deliberately waiting; native Runtime producer and scope are verified independently.']}, null, 2));
  console.log(JSON.stringify({status: 'pass', artifact, evidence, checks}));
} catch (error) {await checkpoint('failure').catch(() => {}); await writeFile(`${evidence}/result.json`, JSON.stringify({status: 'fail', artifact, checks, errors, error: String(error)}, null, 2)); throw error;}
finally {await page.evaluate(() => window.mount?.dispose()).catch(() => {}); await browser.close(); await writeFile(`${evidence}/cleanup.json`, JSON.stringify({browserClosed: true, subjectWrites: 'temporary owned inline CSS only', serviceWrites: false, userProfileChanged: false}, null, 2));}
