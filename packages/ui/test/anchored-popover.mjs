/** Public-artifact Chrome gate: clipped row menus, ShadowRoot, dismissal and success feedback. */
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {chromium} from 'playwright';

const evidence = new URL(`../.local/anchored-popover-${Date.now()}/`, import.meta.url);
await mkdir(evidence, {recursive: true});
const bundle = await build({stdin: {
  contents: "import * as ui from './dist/dom/index.js'; import {installStyles} from './dist/styles/install.js'; window.ui={...ui,installStyles};",
  resolveDir: new URL('../', import.meta.url).pathname,
}, bundle: true, write: false, format: 'iife'});
assert.doesNotMatch(bundle.outputFiles[0].text, /react\/|react-dom|createRoot/);
const browser = await chromium.launch({headless: true, executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const page = await browser.newPage({viewport: {width: 800, height: 520}});
try {
  await page.setContent('<button id="outside">Outside menu</button>');
  await page.addScriptTag({content: bundle.outputFiles[0].text});
  await page.evaluate(() => {
    const host = document.createElement('div'); document.body.append(host);
    const root = host.attachShadow({mode: 'closed'});
    const styles = window.ui.installStyles(root);
    const surface = window.ui.createSurface(document, {density: 'compact'}); root.append(surface);
    const clipped = document.createElement('div');
    clipped.style.cssText = 'position:fixed;right:12px;bottom:8px;width:200px;height:40px;overflow:hidden';
    const tree = document.createElement('div'); tree.style.cssText = 'height:36px;overflow:auto';
    const spacer = document.createElement('div'); spacer.style.height = '80px';
    const row = document.createElement('div'); row.style.textAlign = 'right';
    const trigger = window.ui.createButton(document, {label: 'Row actions'});
    const panel = document.createElement('div'); panel.setAttribute('role', 'menu'); panel.setAttribute('aria-label', 'Row actions');
    const disabled = window.ui.createButton(document, {label: 'Unavailable', disabled: true});
    const first = window.ui.createButton(document, {label: 'Focus object'});
    const last = window.ui.createButton(document, {label: 'Reference object', onClick: () => window.selections++});
    for (const node of [disabled, first, last]) node.setAttribute('role', 'menuitem');
    panel.append(disabled, first, last); row.append(trigger, panel); tree.append(spacer, row); clipped.append(tree); surface.append(clipped);
    tree.scrollTop = tree.scrollHeight;
    window.selections = 0; window.transitions = [];
    const binding = window.ui.bindAnchoredPopover(trigger, panel, {onOpenChange: open => window.transitions.push(open)});
    const notice = window.ui.createTransientNotice(trigger);
    window.scene = {host, root, surface, clipped, tree, trigger, panel, first, last, binding, notice, styles};
    window.scene.click = node => {const r = node.getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2};};
  });
  await page.evaluate(() => window.scene.trigger.focus());
  await page.keyboard.press('ArrowDown');
  const checkpoint = await page.evaluate(() => {
    const s = window.scene, r = s.panel.getBoundingClientRect(), a = s.trigger.getBoundingClientRect(), c = s.clipped.getBoundingClientRect();
    return {
      open: s.panel.matches(':popover-open'), expanded: s.trigger.getAttribute('aria-expanded'),
      placement: s.panel.dataset.huiPlacement, firstFocused: s.root.activeElement === s.first,
      outsideClip: r.top < c.top, aboveAnchor: r.bottom <= a.top,
      hit: s.panel.contains(s.root.elementFromPoint(r.x + 8, r.y + 8)),
      scoped: s.panel.getRootNode() === s.root && s.panel.closest('.hui-root') === s.surface,
      withinViewport: r.left >= 8 && r.right <= innerWidth - 8 && r.top >= 8 && r.bottom <= innerHeight - 8,
      panel: r.toJSON(), trigger: a.toJSON(), clip: c.toJSON(), role: s.panel.getAttribute('role'),
    };
  });
  for (const key of ['open', 'firstFocused', 'outsideClip', 'aboveAnchor', 'hit', 'scoped', 'withinViewport']) assert.equal(checkpoint[key], true, key);
  assert.equal(checkpoint.expanded, 'true'); assert.equal(checkpoint.placement, 'top-end');
  await writeFile(new URL('clipped-menu.json', evidence), JSON.stringify(checkpoint, null, 2));
  await page.screenshot({path: new URL('clipped-menu.png', evidence).pathname});
  await page.keyboard.press('End'); assert.equal(await page.evaluate(() => window.scene.root.activeElement === window.scene.last), true);
  await page.keyboard.press('ArrowDown'); assert.equal(await page.evaluate(() => window.scene.root.activeElement === window.scene.first), true);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => !window.scene.panel.matches(':popover-open') && window.scene.root.activeElement === window.scene.trigger), true);
  await page.keyboard.press('ArrowUp'); assert.equal(await page.evaluate(() => window.scene.root.activeElement === window.scene.last), true);
  await page.keyboard.press('Home');
  const referencePoint = await page.evaluate(() => window.scene.click(window.scene.last));
  await page.mouse.click(referencePoint.x, referencePoint.y);
  assert.equal(await page.evaluate(() => window.selections), 1);
  assert.equal(await page.evaluate(() => window.scene.panel.matches(':popover-open')), false);
  await page.keyboard.press('Enter');
  await page.locator('#outside').click();
  await page.waitForFunction(() => window.scene.trigger.getAttribute('aria-expanded') === 'false');
  assert.equal(await page.evaluate(() => window.scene.panel.matches(':popover-open')), false);

  await page.evaluate(() => {window.scene.binding.open(); window.scene.tree.scrollTop -= 4;});
  await page.waitForFunction(() => {
    const {panel, trigger} = window.scene; return Math.abs(panel.getBoundingClientRect().bottom + 6 - trigger.getBoundingClientRect().top) < 1;
  });
  await page.setViewportSize({width: 300, height: 230});
  await page.waitForFunction(() => {const r = window.scene.panel.getBoundingClientRect(); return r.left >= 8 && r.right <= innerWidth - 8 && r.top >= 8 && r.bottom <= innerHeight - 8;});
  await page.evaluate(() => window.scene.binding.close());
  await page.evaluate(() => {window.scene.binding.open(); document.querySelector('#outside').focus();});
  await page.waitForFunction(() => !window.scene.panel.matches(':popover-open'));

  const noticeStart = await page.evaluate(() => {
    const s = window.scene; s.trigger.focus(); s.notice.show('Copied');
    const bubble = s.surface.querySelector('.hui-transient-notice');
    return {time: performance.now(), focusKept: s.root.activeElement === s.trigger, role: bubble.getAttribute('role'), live: bubble.getAttribute('aria-live'), open: bubble.matches(':popover-open')};
  });
  assert.deepEqual({...noticeStart, time: 0}, {time: 0, focusKept: true, role: 'status', live: 'polite', open: true});
  await page.evaluate(() => window.scene.notice.show('Copied latest'));
  assert.equal(await page.evaluate(() => window.scene.surface.querySelectorAll('.hui-transient-notice').length), 1);
  await page.waitForFunction(() => !window.scene.surface.querySelector('.hui-transient-notice'));
  const elapsed = await page.evaluate(() => performance.now()) - noticeStart.time;
  assert.ok(elapsed >= 1900 && elapsed < 5000, `default notice duration ${elapsed}ms`);

  await page.evaluate(() => {
    const s = window.scene; s.notice.show('Then removed'); s.trigger.remove();
    s.notice.clear(); s.notice.dispose(); s.notice.dispose(); s.notice.show('Ignored');
    s.binding.dispose(); s.binding.dispose();
  });
  assert.deepEqual(await page.evaluate(() => {
    const s = window.scene; return {bubbles: s.surface.querySelectorAll('.hui-transient-notice').length, popover: s.panel.getAttribute('popover'), expanded: s.trigger.getAttribute('aria-expanded'), controls: s.trigger.getAttribute('aria-controls'), left: s.panel.style.left, maxWidth: s.panel.style.getPropertyValue('--hui-anchor-width')};
  }), {bubbles: 0, popover: null, expanded: null, controls: null, left: '', maxWidth: ''});
  await page.evaluate(() => {
    const s = window.scene; s.surface.append(s.trigger); s.binding = window.ui.bindAnchoredPopover(s.trigger, s.panel);
    s.binding.open(); s.host.remove(); s.binding.dispose(); s.styles.release();
  });
  // Separate module copies communicate through presentation attributes, including a closed Page root.
  await page.setViewportSize({width: 800, height: 520});
  await page.evaluate(() => {
    window.shortcuts = {};
    window.makeShortcut = (id, ui) => {
      const host = document.createElement('div'); document.body.append(host);
      const root = host.attachShadow({mode: 'closed'}), surface = document.createElement('section'); root.append(surface);
      const button = document.createElement('button'); button.textContent = `${id} action`;
      const input = document.createElement('input'); input.value = `${id} draft`; surface.append(button, input);
      const scene = {host, root, surface, button, input, active: true, triggers: 0};
      scene.shortcut = ui.bindPanelShortcut(surface, {isActive: () => scene.active, onTrigger: () => scene.triggers++});
      window.shortcuts[id] = scene;
    };
    window.makeShortcut('page', window.ui);
  });
  await page.addScriptTag({content: bundle.outputFiles[0].text});
  await page.evaluate(() => window.makeShortcut('browser', window.ui));
  await page.keyboard.press('Alt+Shift+C');
  assert.deepEqual(await page.evaluate(() => Object.values(window.shortcuts).map(s => s.triggers)), [0, 1]);
  await page.evaluate(() => window.shortcuts.page.button.focus());
  await page.keyboard.press('Alt+Shift+C');
  assert.deepEqual(await page.evaluate(() => Object.values(window.shortcuts).map(s => s.triggers)), [1, 1]);
  await page.evaluate(() => window.shortcuts.page.input.focus());
  await page.keyboard.press('Alt+Shift+C');
  assert.deepEqual(await page.evaluate(() => Object.values(window.shortcuts).map(s => s.triggers)), [1, 1]);
  await page.evaluate(() => {
    window.shortcuts.page.button.focus();
    for (const flags of [{repeat: true}, {isComposing: true}, {ctrlKey: true}, {metaKey: true}]) {
      window.dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyC', altKey: true, shiftKey: true, cancelable: true, ...flags}));
    }
    const prevented = new KeyboardEvent('keydown', {code: 'KeyC', altKey: true, shiftKey: true, cancelable: true}); prevented.preventDefault(); window.dispatchEvent(prevented);
  });
  assert.deepEqual(await page.evaluate(() => Object.values(window.shortcuts).map(s => s.triggers)), [1, 1]);
  await page.evaluate(() => {const s = window.shortcuts.page; s.active = false; s.shortcut.refresh(); document.querySelector('#outside').focus();});
  await page.keyboard.press('Alt+Shift+C');
  assert.deepEqual(await page.evaluate(() => Object.values(window.shortcuts).map(s => s.triggers)), [1, 2]);
  await page.evaluate(() => {window.shortcuts.browser.host.hidden = true;});
  await page.keyboard.press('Alt+Shift+C');
  assert.deepEqual(await page.evaluate(() => Object.values(window.shortcuts).map(s => s.triggers)), [1, 2]);
  await page.evaluate(() => {for (const s of Object.values(window.shortcuts)) {s.shortcut.dispose(); s.shortcut.dispose(); s.host.remove();}});
  assert.equal(await page.locator('[data-hui-panel-shortcut-active]').count(), 0);
  const result = {passed: true, clippedMenu: checkpoint, nativeDismissal: true, keyboardAndFocus: true, closedShadow: true, scrollResize: true, noticeDurationMs: elapsed, detachedCleanup: true, shortcutRecencyAndEditable: true};
  await writeFile(new URL('result.json', evidence), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({evidence: evidence.pathname, ...result}));
} catch (error) {
  await page.screenshot({path: new URL('failure.png', evidence).pathname});
  await writeFile(new URL('result.json', evidence), JSON.stringify({passed: false, error: String(error)}, null, 2));
  console.error(`Retained failed attempt: ${evidence.pathname}`); throw error;
} finally {await browser.close();}
