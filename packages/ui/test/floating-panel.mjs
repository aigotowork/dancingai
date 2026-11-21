/** Real pointer/capture checks through the public DOM entry; no application state or service. */
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';

const bundle = await build({stdin: {contents: "import {bindFloatingPanelDrag,createPanelPreferences} from './dist/dom/index.js'; import {installStyles} from './dist/styles/install.js'; window.dragUi={bindFloatingPanelDrag,createPanelPreferences,installStyles};", resolveDir: new URL('../', import.meta.url).pathname}, bundle: true, write: false, format: 'iife'});
assert.doesNotMatch(bundle.outputFiles[0].text, /react-dom|createRoot/);
const browser = await chromium.launch({headless: true, executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try {
  const page = await browser.newPage({viewport: {width: 1000, height: 760}});
  await page.route('https://panel-layout.test/**', route => route.fulfill({contentType: 'text/html', body: '<main>Unrelated application</main>'}));
  await page.goto('https://panel-layout.test/first');
  await page.addScriptTag({content: bundle.outputFiles[0].text});
  await page.evaluate(() => {
    const host = document.createElement('div'); document.body.append(host);
    const root = host.attachShadow({mode: 'closed'}); window.dragRoot = root;
    window.dragUi.installStyles(root);
    const surface = document.createElement('div'); surface.className = 'hui-root'; root.append(surface);
    window.panels = {};
    window.preferences = window.dragUi.createPanelPreferences(document, 'test');
    for (const [id, left] of [['a', 40], ['b', 420]]) {
      const panel = document.createElement('section'); panel.dataset.panel = id;
      panel.style.cssText = `position:fixed;left:${left}px;top:80px;width:280px;height:320px;border:1px solid;background:white;display:flex;flex-direction:column`;
      const header = document.createElement('header'); header.style.cssText = 'height:44px;flex:none;display:flex;align-items:center;gap:8px';
      const title = document.createElement('span'); title.textContent = `Panel ${id}`; header.append(title);
      const button = document.createElement('button'); button.textContent = 'Action'; const icon = document.createElement('span'); icon.textContent = 'x'; button.append(icon); header.append(button);
      const field = document.createElement('input'); field.value = id; field.style.width = '30px'; header.append(field);
      const input = document.createElement('textarea'); input.value = `draft ${id}`;
      const selected = document.createElement('p'); selected.textContent = `selected ${id}`;
      panel.append(header, input, selected); surface.append(panel);
      const drag = window.dragUi.bindFloatingPanelDrag(panel, header, {position: window.preferences.read(id).position, onPositionChange: position => window.preferences.save(id, {position})});
      window.panels[id] = {panel, header, button, field, input, selected, drag};
    }
  });
  const rect = id => page.evaluate(id => window.panels[id].panel.getBoundingClientRect().toJSON(), id);
  const heading = id => page.evaluate(id => window.panels[id].header.getBoundingClientRect().toJSON(), id);
  async function move(id, dx, dy) {
    const box = await heading(id);
    await page.mouse.move(box.x + 12, box.y + 20); await page.mouse.down();
    await page.mouse.move(box.x + 12 + dx, box.y + 20 + dy, {steps: 8}); await page.mouse.up();
  }
  const beforeA = await rect('a'), beforeB = await rect('b');
  await move('a', 140, 100);
  const movedA = await rect('a');
  assert.equal(movedA.x, beforeA.x + 140); assert.equal(movedA.y, beforeA.y + 100);
  assert.deepEqual(await page.evaluate(() => window.preferences.read('a').position), {x: movedA.x, y: movedA.y});
  assert.deepEqual(await page.evaluate(() => window.preferences.read('b')), {});
  // Recreate the binding using only persisted appearance, without restoring any live content identity.
  await page.evaluate(() => {const item = window.panels.a; item.drag.dispose(); item.drag = window.dragUi.bindFloatingPanelDrag(item.panel, item.header, {position: window.preferences.read('a').position});});
  assert.deepEqual(await rect('a'), movedA);
  assert.deepEqual(await rect('b'), beforeB);
  assert.equal(await page.evaluate(() => getComputedStyle(window.panels.a.header).cursor), 'grab');
  for (const name of ['button', 'field']) {
    const box = await page.evaluate(name => window.panels.a[name].getBoundingClientRect().toJSON(), name);
    await page.mouse.move(box.x + 4, box.y + 4); await page.mouse.down();
    await page.mouse.move(box.x + 30, box.y + 35); await page.mouse.up();
    assert.deepEqual(await rect('a'), movedA);
  }
  await page.evaluate(() => {const {panel} = window.panels.a; panel.hidden = true; panel.style.display = 'none';});
  await page.evaluate(() => {const {panel, drag} = window.panels.a; panel.hidden = false; panel.style.display = 'flex'; drag.refresh();});
  assert.deepEqual(await rect('a'), movedA);
  // Simulate a host's temporary compact picker docking, then normal content restoration.
  await page.evaluate(() => {const {panel, drag} = window.panels.a; panel.style.top = '24px'; panel.style.height = '88px'; drag.refresh();});
  assert.equal((await rect('a')).y, movedA.y);
  await page.evaluate(() => {const {panel, drag} = window.panels.a; panel.style.top = '80px'; panel.style.height = '320px'; drag.refresh();});
  assert.deepEqual(await rect('a'), movedA);
  await move('b', 500, 400);
  await page.setViewportSize({width: 460, height: 300});
  await page.waitForFunction(() => Object.values(window.panels).every(({header}) => {const rect = header.getBoundingClientRect(); return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;}));
  await page.setViewportSize({width: 1000, height: 760});
  await move('a', -1000, -1000);
  const clamped = await rect('a'); assert.equal(clamped.x, 0); assert.equal(clamped.y, 0);
  const restored = await page.evaluate(() => Object.values(window.panels).map(({input, selected}) => [input.value, selected.textContent]));
  assert.deepEqual(restored, [['draft a', 'selected a'], ['draft b', 'selected b']]);
  // Disposal during a captured drag releases pointer ownership and all future movement.
  const box = await heading('a');
  await page.mouse.move(box.x + 12, box.y + 20); await page.mouse.down();
  await page.evaluate(() => {window.panels.a.drag.dispose(); window.panels.a.drag.dispose();});
  const disposed = await rect('a');
  await page.mouse.move(300, 300); await page.mouse.up();
  assert.deepEqual(await rect('a'), disposed);
  await page.evaluate(() => {window.preferences.save('html', {open: true, compact: true}); window.preferences.save('css', {open: false});});
  await page.goto('https://panel-layout.test/another-path');
  await page.addScriptTag({content: bundle.outputFiles[0].text});
  assert.deepEqual(await page.evaluate(() => window.dragUi.createPanelPreferences(document, 'test').read('html')), {open: true, compact: true});
  assert.deepEqual(await page.evaluate(() => window.dragUi.createPanelPreferences(document, 'other-host').read('html')), {});
  await page.route('https://other-site.test/**', route => route.fulfill({contentType: 'text/html', body: '<main>Other site</main>'}));
  await page.goto('https://other-site.test/');
  await page.addScriptTag({content: bundle.outputFiles[0].text});
  assert.deepEqual(await page.evaluate(() => window.dragUi.createPanelPreferences(document, 'test').read('html')), {});
  assert.deepEqual(await page.evaluate(() => {localStorage.setItem('harness.panel-layout.v1:test:other-site.test:html', '{bad-json'); return window.dragUi.createPanelPreferences(document, 'test').read('html');}), {});
  assert.deepEqual(await page.evaluate(() => {const doc = {location, get defaultView() {throw new Error('blocked storage');}}; const store = window.dragUi.createPanelPreferences(doc, 'blocked'); store.save('html', {open: true}); return store.read('html');}), {});
  console.log(JSON.stringify({passed: true, independent: true, controlsExcluded: true, closedShadow: true, hiddenAndPickerPosition: true, resizeHeaderReachable: true, draftsAndSelectionPreserved: true, captureDisposed: true, persistedPosition: true, persistedDisclosureAcrossPaths: true, siteAndHostIsolation: true, blockedStorageFallback: true}));
} finally {await browser.close();}
