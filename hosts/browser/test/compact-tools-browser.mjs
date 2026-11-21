import {observeSharedShell} from './page-tools/shared-shell.mjs';
/** @aiPurpose Observe the real Browser compact HTML/CSS host with a disposable Document/profile and an explicitly built candidate. */
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {chromium, expect} from '@playwright/test';

assert(process.env.BROWSER_COMPACT_ARTIFACT, 'Set BROWSER_COMPACT_ARTIFACT to the fresh Browser candidate; this runner never builds.');
const candidate = resolve(process.env.BROWSER_COMPACT_ARTIFACT);
const evidence = resolve(process.env.BROWSER_COMPACT_EVIDENCE ?? `.artifacts/compact-tools-${Date.now()}`);
await mkdir(evidence, {recursive: false});
const profile = await mkdtemp(join(tmpdir(), 'browser-compact-'));
const server = createServer((_request, response) => {
  response.setHeader('content-type', 'text/html; charset=utf-8');
  response.end(`<!doctype html><title>Compact Browser tools</title><style>
    :root{--fixture-ink:#172033;--fixture-font:serif;--fixture-radius:12px;--fixture-image:url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3v8AAAAASUVORK5CYII=")}body{margin:0;padding:100px 32px;font:16px system-ui;color:var(--fixture-ink);background:#f8fafc}
    h1{font-size:24px;margin:0 0 24px}button{padding:12px;border:1px solid #64748b;background:white}
    #subject{max-width:260px;text-align:left;font-family:var(--fixture-font);border-radius:var(--fixture-radius);background-image:var(--fixture-image)}section{margin-top:24px}
    </style><main><h1 id="heading">Original CSS subject</h1><section><button id="subject" onclick="window.businessClicks=(window.businessClicks||0)+1">A long original HTML selection label with enough text to exercise compact layout and the supplied tooltip</button></section></main>`);
});
server.listen(0, '127.0.0.1'); await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}`;
const checks = [], checkpoints = [];
let context, page, pageDebugger, shell;const debugContexts=[];
async function checkpoint(name) {
  const state = await page.evaluate(() => ({url: location.href, viewport: {width: innerWidth, height: innerHeight}, businessClicks: window.businessClicks ?? 0,
    panels: [...document.querySelectorAll('[data-harness-inspection-panel]')].map(host => {
      const root = host.shadowRoot, rect = host.getBoundingClientRect();
      return {source: host.getAttribute('data-harness-inspection-panel'), presentation: host.getAttribute('data-presentation'), hidden: host.hidden,
        bounds: {x: rect.x, y: rect.y, width: rect.width, height: rect.height},
        selection: root.querySelector('[data-selected="true"]')?.getAttribute('data-tree-node-id'),
        detail: root.querySelector('[aria-label="节点详情"]')?.textContent,
        controls: [...root.querySelectorAll('button')].filter(button => button.getClientRects().length).map(button => ({name: button.getAttribute('aria-label') || button.textContent, disabled: button.disabled, pressed: button.getAttribute('aria-pressed')})),
        focused: root.activeElement?.getAttribute('aria-label'), cssReads: root.querySelector('[data-css-workspace]')?.getAttribute('data-css-read-count')};
    }), feedbackMounted: !!document.querySelector('[data-harness-page-context]'), headingStyle: document.querySelector('#heading').getAttribute('style')}));
  checkpoints.push({name, ...state});
  await writeFile(join(evidence, `${name}.json`), JSON.stringify(state, null, 2));
  await page.screenshot({path: join(evidence, `${name}.png`)});
}
try {
  context = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.BROWSER_CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: false, viewport: {width: 1280, height: 900},
    args: ['--enable-unsafe-extension-debugging', '--disable-background-networking'], ignoreDefaultArgs: ['--disable-extensions'],
  });
  const cdp = await context.browser().newBrowserCDPSession();
  const extension = await cdp.send('Extensions.loadUnpacked', {path: candidate});
  page = await context.newPage(); await page.goto(origin);
  pageDebugger=await context.newCDPSession(page);pageDebugger.on('Runtime.executionContextCreated',event=>debugContexts.push(event.context));await pageDebugger.send('Runtime.enable');
  await expect.poll(() => context.serviceWorkers().find(worker => worker.url().includes(extension.id))?.evaluate('chrome.action.onClicked.hasListeners()')).toBe(true);
  async function native() {
    await page.bringToFront();
    const targets = await cdp.send('Target.getTargets', {filter: [{type: 'tab', exclude: false}, {exclude: true}]});
    const target = targets.targetInfos.find(target => target.url === page.url()); assert(target);
    await cdp.send('Extensions.triggerAction', {id: extension.id, targetId: target.targetId});
    await page.locator('[data-dancingai-page-tools="extension"]').waitFor();
    shell = await observeSharedShell(page, pageDebugger);
    await shell.wait('.dv-tool-launcher button');
    if ((await shell.query(shell.button('展开 Inspection')))?.visible) await shell.click('展开 Inspection');
    if ((await shell.query(shell.button('切换标准模式')))?.visible) await shell.click('切换标准模式');
  }
  await native();
  await shell.click('HTML Inspection');
  const html = page.locator('[data-harness-inspection-panel="html"]');
  await expect(html.locator('[data-tree-node-id]').first()).toBeAttached();
  await shell.click('收起HTML Inspection');
  await html.getByRole('button', {name: '选择元素', exact: true}).click(); await page.locator('#subject').click();
  await expect(html.locator('[data-selected="true"]')).toHaveCount(1);
  const selected = await html.locator('[data-selected="true"]').getAttribute('data-tree-node-id');
  await html.getByRole('button', {name: '深度 +', exact: true}).click();
  await html.getByRole('button', {name: '聚焦所选对象', exact: true}).click();
  await expect(html.getByRole('button', {name: '返回整页结构', exact: true})).toBeVisible();
  await expect(html.locator('.html-inspection-details')).toHaveCount(0);
  const labels = page.locator('[data-dancingai-component-overview] .exploration-label');
  await expect(labels.first()).toBeVisible();
  assert((await labels.first().innerText()).length < 49);
  const continuous = await page.evaluate(async () => {
    const samples = [], start = performance.now(); let revision = 0;
    const timer = setInterval(() => {document.querySelector('#heading').textContent = `Original CSS subject ${++revision}`;}, 20);
    try {while (performance.now() - start < 900) {
      samples.push([...document.querySelectorAll('[data-dancingai-component-overview]')].some(host => host.shadowRoot.querySelector('.exploration-label')));
      await new Promise(requestAnimationFrame);
    }} finally {clearInterval(timer);}
    return {samples: samples.length, missing: samples.filter(value => !value).length, revisions: revision};
  });
  assert(continuous.samples > 5 && continuous.revisions > 5); assert.equal(continuous.missing, 0);
  checks.push({name: 'built extension retains short structure labels during continuous ordinary-page mutations', ...continuous});
  await checkpoint('compact-html-wide');
  await shell.click('展开HTML Inspection');
  await expect(html.locator('[data-selected="true"]')).toHaveAttribute('data-tree-node-id', selected);
  await expect(html.locator('.html-inspection-details')).toBeVisible();
  await expect(html.getByRole('button', {name: '返回整页结构', exact: true})).toBeVisible();
  await shell.click('收起HTML Inspection');
  checks.push('compact pick/depth/focus retain selection and browsing state; HTML facts mount only on expansion');

  await shell.click('CSS');
  const css = page.locator('[data-harness-inspection-panel="css"]');
  await expect(css.locator('.css-color-swatch').first()).toBeVisible();
  await expect(css.locator('[data-css-sample="font"]').first()).toBeVisible();
  await expect(css.locator('[data-css-sample="radius"]').first()).toBeVisible();
  await expect(css.locator('.css-row').filter({hasText: '--hui-'})).toHaveCount(0);
  await expect(css.getByRole('button', {name: '预览图片 --fixture-image', exact: true})).toBeVisible();
  await css.getByRole('button', {name: '预览图片 --fixture-image', exact: true}).click();
  await expect(css.getByRole('img', {name: '--fixture-image 图片', exact: true})).toBeVisible();
  await page.keyboard.press('Escape');
  await checkpoint('typed-page-variables');
  await expect(css.getByRole('button', {name: '选择 Runtime 组件', exact: true})).toHaveCount(0);
  await css.getByRole('button', {name: '选择 HTML 元素', exact: true}).click(); await page.locator('#heading').click();
  await expect(css.getByRole('tab', {name: '选中样式', exact: true})).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => css.evaluate(host => host.shadowRoot.activeElement?.getAttribute('aria-label'))).toBe('选择 HTML 元素');
  const cssSelected = await html.locator('[data-selected="true"]').getAttribute('data-tree-node-id');
  assert.notEqual(cssSelected, selected); await expect(html).toHaveAttribute('data-presentation', 'compact');
  await css.getByRole('button', {name: '选择 HTML 元素', exact: true}).click(); await page.keyboard.press('Escape');
  await expect(page.locator('[data-file-feedback-picker]')).toHaveCount(0);
  await expect(html.locator('[data-selected="true"]')).toHaveAttribute('data-tree-node-id', cssSelected);
  await expect.poll(() => css.evaluate(host => host.shadowRoot.activeElement?.getAttribute('aria-label'))).toBe('选择 HTML 元素');
  checks.push('CSS borrows the original HTML picker, activates selected CSS, restores focus and keeps target on Escape');

  let colorEdits=0;
  async function editColor(value) {
    const before=await page.locator('#heading').evaluate(node=>getComputedStyle(node).color);
    await css.getByRole('button', {name: '编辑 color', exact: true}).click();
    const editor = css.locator('.css-editor');
    await expect(editor.locator('.css-color-picker[data-color-ready=true]')).toBeVisible();
    await editor.locator('.css-color-picker[data-color-ready=true]').locator('[data-color-part="saturation"]').click({position:{x:130,y:35}});
    await expect(page.locator('#heading')).toHaveCSS('color',before);
    if(++colorEdits===1){
      await editor.locator('[data-color-part="hue"]').press('ArrowRight');
      const draft=await editor.locator('[data-css-property="color"] .css-draft-value').textContent();
      const expected=await page.evaluate(value=>{const sample=document.createElement('i');sample.style.color=value;document.body.append(sample);const color=getComputedStyle(sample).color;sample.remove();return color;},draft);
      assert.notEqual(expected,before);await checkpoint('visual-color-editing');
      await editor.getByRole('button',{name:'应用',exact:true}).click();
      await expect(page.locator('#heading')).toHaveCSS('color',expected);
      await css.getByRole('button',{name:'编辑 color',exact:true}).click();
      await expect(editor.locator('.css-color-picker[data-color-ready=true]')).toBeVisible();
      checks.push('real isolated-world color pointer and keyboard edits apply the exact visually selected draft');
    }
    await editor.getByText('颜色通道',{exact:true}).click();
    await editor.getByLabel('color sRGB 选色', {exact: true}).fill(value);
    await editor.getByRole('button', {name: '应用', exact: true}).click();
  }
  await editColor('#780078');
  await expect(css).toContainText('本地预览已应用');
  const reads = await css.locator('[data-css-workspace]').getAttribute('data-css-read-count');
  await css.getByRole('searchbox', {name: '搜索 CSS', exact: true}).fill('color');
  await page.evaluate(() => {const hint = document.createElement('script'); hint.id = 'runtime-display-hint'; hint.setAttribute('data-dancingai-client-entry', ''); document.body.append(hint);});
  await expect(css.getByRole('button', {name: '选择 Runtime 组件', exact: true})).toBeVisible();
  await expect(css.getByRole('searchbox', {name: '搜索 CSS', exact: true})).toHaveValue('color');
  await expect(page.locator('#heading')).toHaveCSS('color', 'rgb(120, 0, 120)');
  await page.locator('#runtime-display-hint').evaluate(node => node.remove());
  await expect(css.getByRole('button', {name: '选择 Runtime 组件', exact: true})).toHaveCount(0);
  await expect(css.getByRole('tab', {name: '选中样式', exact: true})).toHaveAttribute('aria-selected', 'true');
  await expect(css.locator('[data-css-workspace]')).toHaveAttribute('data-css-read-count', reads);
  await shell.click('收起CSS');
  await expect(css.locator('[data-css-workspace]')).toHaveAttribute('data-css-read-count', reads);
  await expect(page.locator('#heading')).toHaveCSS('color', 'rgb(120, 0, 120)');
  await checkpoint('compact-css-wide');
  await page.setViewportSize({width: 390, height: 844});
  await checkpoint('compact-css-narrow');
  await expect(html).toBeHidden();
  const narrow = await shell.query('[data-surface="css"]');
  assert(narrow.visible && narrow.x - narrow.width / 2 >= 0 && narrow.x + narrow.width / 2 <= 390 && narrow.height < 100);
  await css.getByRole('button', {name: '还原 CSS 预览', exact: true}).click();
  await expect(page.locator('#heading')).toHaveCSS('color', 'rgb(23, 32, 51)');
  await shell.click('展开CSS');
  await editColor('#005000');
  await shell.click('收起CSS');
  await shell.click('关闭CSS');
  await expect(page.locator('#heading')).toHaveCSS('color', 'rgb(23, 32, 51)');
  assert.equal(await page.evaluate(() => window.businessClicks ?? 0), 0);
  await expect(page.locator('[data-harness-page-context]')).toHaveCount(0);
  checks.push('CSS compact and picker-availability changes preserve preview/tab/search without reads; reset and close restore owned values at wide/narrow sizes; no Feedback or business click');

  await shell.click('关闭HTML Inspection');
  await page.reload(); await native();
  await shell.click('CSS');
  if (await css.getAttribute('data-presentation') === 'compact') await shell.click('展开CSS');
  await css.getByRole('button', {name: '选择 HTML 元素', exact: true}).click(); await page.locator('#subject').click();
  await expect(html).toBeHidden(); await expect(css.getByRole('tab', {name: '选中样式', exact: true})).toHaveAttribute('aria-selected', 'true');
  await expect(html.locator('.html-inspection-details')).toHaveCount(0);
  await checkpoint('css-first-hidden-html');
  checks.push('first-use CSS selection mounts only a hidden HTML provider and never opens the full inspector');
  await page.setViewportSize({width: 1280, height: 900});
  await shell.click('HTML Inspection');
  await expect(html).toHaveAttribute('data-presentation', 'compact');
  if (await css.getAttribute('data-presentation') !== 'compact') await shell.click('收起CSS');
  async function move(panel, dx, dy) {
    const surface = await panel.getAttribute('data-harness-inspection-panel');
    const grip = await shell.query(`[data-surface="${surface}"] [data-harness-panel-drag-handle]`); assert(grip?.visible);
    await page.mouse.move(grip.x, grip.y); await page.mouse.down();
    await page.mouse.move(grip.x + dx, grip.y + dy, {steps: 8}); await page.mouse.up();
  }
  await move(html, 180, -120); await move(css, -160, 180);
  const retained = {html: await html.boundingBox(), css: await css.boundingBox()};
  await checkpoint('before-position-navigation');
  await page.goto(`${origin}/another-path`); await native();
  await expect(html).toHaveAttribute('data-presentation', 'compact');
  await expect(css).toHaveAttribute('data-presentation', 'compact');
  for (const [name, panel] of [['html', html], ['css', css]]) {
    await expect(panel).toBeVisible(); const bounds = await panel.boundingBox(); assert(bounds);
    assert(Math.abs(bounds.x - retained[name].x) < 2 && Math.abs(bounds.y - retained[name].y) < 2, `${name} persisted drag: ${JSON.stringify({retained: retained[name], restored: bounds})}`);
  }
  await checkpoint('same-site-restored');
  await shell.click('关闭HTML Inspection');
  await shell.click('关闭CSS');
  await page.reload(); await native();
  await expect(html).toHaveCount(0); await expect(css).toHaveCount(0);
  checks.push('actual dragged positions and compact/open states restore on same-site navigation; explicit close persists on reload');
  await writeFile(join(evidence, 'result.json'), JSON.stringify({status: 'pass', candidate, checks, checkpoints: checkpoints.map(item => item.name), limitations: ['Runtime grant integration is covered by focused controlled host tests; this actual ordinary-page fixture has no Runtime.', 'Exact detail-read counts use focused host tests; browser checkpoints retain actual lazy detail mounting and CSS read counts.']}, null, 2));
  console.log(JSON.stringify({evidence, checks}, null, 2));
} catch (error) {
  if (page && !page.isClosed()) await checkpoint('failure').catch(() => {});
  const realms=[];for(const realm of debugContexts){try{realms.push({name:realm.name,origin:realm.origin,result:await pageDebugger.send('Runtime.evaluate',{contextId:realm.id,expression:'({customElements:typeof customElements,registry:!!window.customElements,HTMLElement:typeof HTMLElement})',returnByValue:true})});}catch{}}
  await writeFile(join(evidence,'realms.json'),JSON.stringify(realms,null,2));
  await writeFile(join(evidence, 'result.json'), JSON.stringify({status: 'fail', candidate, checks, error: String(error)}, null, 2)); throw error;
} finally {
  await context?.close(); await new Promise(resolve => server.close(resolve)); await rm(profile, {recursive: true, force: true});
  await writeFile(join(evidence, 'cleanup.json'), JSON.stringify({contextClosed: true, serverClosed: true, profileRemoved: profile, installedProfileChanged: false}, null, 2));
}
