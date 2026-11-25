/** Real custom renderer, installed packages, formal Studio, and original Notes in disposable Chromium. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {cp, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {chromium, selectors} from 'playwright';
import {expect} from '@playwright/test';

const root = fileURLToPath(new URL('../../', import.meta.url));
const preinstalled = process.env.REACT_KONVA_CONSUMER;
const directory = preinstalled ?? await mkdtemp(join(tmpdir(), 'dancingai-react-konva-'));
const keep = process.argv.includes('--prepare-only');
let server, browser;
try {
  if (!preinstalled) {
    await cp(join(root, 'dist/packages'), directory, {recursive: true});
    await cp(join(root, 'examples/react-konva'), directory, {recursive: true});
    const manifestPath = join(directory, 'package.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    Object.assign(manifest.dependencies, {
      'react-konva': '19.3.2', konva: '10.9.1', vite: '8.3.1', '@vitejs/plugin-react': '6.1.1',
    });
    manifest.overrides = {'react-reconciler': '0.34.0'};
    await writeFile(manifestPath, JSON.stringify(manifest));
    execFileSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], {cwd: directory, stdio: 'inherit'});
  }
  if (keep) console.log(directory);
  else {
    const vite = await import(pathToFileURL(join(directory, 'node_modules/vite/dist/node/index.js')).href);
    await vite.build({root: directory, logLevel: 'error'});
    server = await vite.preview({root: directory, preview: {host: '127.0.0.1', port: 0}});
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    browser = await chromium.launch({executablePath: '/usr/bin/google-chrome'});
    await verify(browser, origin);
  }
} finally {
  await browser?.close();
  await server?.close();
  if (!keep && !preinstalled) await rm(directory, {recursive: true, force: true});
}

async function verify(browser, origin) {
  await selectors.register('konvaShadow', () => ({
    query(root, selector) {return this.queryAll(root, selector)[0] ?? null;},
    queryAll(root, selector) {
      return (window.__testShadowRoots ?? []).filter(item => item.host.isConnected)
        .flatMap(item => [...item.querySelectorAll(selector)])
        .filter(node => node.getClientRects().length && getComputedStyle(node).visibility === 'visible');
    },
  }));
  const context = await browser.newContext({viewport: {width: 1440, height: 1000}});
  let page = await context.newPage();
  const errors = [];
  await context.addInitScript(() => {
    window.__testShadowRoots = [];
    const original = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function(options) {
      const root = original.call(this, options);
      window.__testShadowRoots.push(root);
      return root;
    };
  });
  page.on('pageerror', error => errors.push(error.message));
  const sh = selector => page.locator(`konvaShadow=${selector}`);
  const button = label => sh(`button[aria-label="${label}"]`);
  const tab = label => sh('[role="tab"]').filter({hasText: label});
  const subject = label => sh('.dv-object-path strong').filter({hasText: label});
  const originalShape = '前景矩形';
  await page.goto(origin);
  await page.waitForFunction(() => window.dancingai?.inspection?.sources().some(source => source.label === 'React Konva') && window.dancingai?.page, {}, {timeout: 60_000});
  await page.waitForFunction(label => {
    const core = window.dancingai.inspection, scene = core.sources().find(source => source.label === 'React Konva');
    const front = core.list(scene.id, 20).items.find(item => item.label === label);
    return front && core.inspect(front.handle).relations.some(edge => edge.type === 'rendered-by');
  }, originalShape);

  const identity = await page.evaluate(() => {
    const core = window.dancingai.inspection, scene = core.sources().find(source => source.label === 'React Konva').id;
    const items = core.list(scene, 20).items;
    const front = items.find(item => item.label === '前景矩形').handle, rear = items.find(item => item.label === '后方矩形').handle;
    const owner = handle => {
      const {target} = core.inspect(handle).relations.find(edge => edge.type === 'rendered-by');
      const ref = core.reference(target.source, target.id);
      const value = core.inspect(ref);
      return {ref, label: value.label, data: JSON.stringify(value.data), sources: value.sources};
    };
    const frontOwner = owner(front), rearOwner = owner(rear);
    let hidden = false;
    try {core.objects.get(frontOwner.ref);} catch (error) {hidden = error.code === 'UNAVAILABLE';}
    const box = core.bounds(front), point = {x: box.x + 40, y: box.y + 15};
    return {front, frontOwner, rearOwner, hidden, point, hit: core.hitTest(scene, point),
      domPreserved: core.list('react', 50).items.some(item => item.label === 'Demo')};
  });
  assert.deepEqual(identity.hit, identity.front);
  assert.equal(identity.frontOwner.label, 'SceneCard');
  assert.equal(identity.rearOwner.label, identity.frontOwner.label);
  assert.notEqual(identity.frontOwner.ref.id, identity.rearOwner.ref.id);
  assert.match(identity.frontOwner.data, /front-owner/);
  assert.match(identity.rearOwner.data, /rear-owner/);
  assert.ok(identity.frontOwner.sources.some(item => item.file === 'app.jsx' && item.kind === 'definition'));
  assert.equal(identity.hidden, true);
  assert.equal(identity.domPreserved, true);
  await page.getByRole('button', {name: '更新前景组件'}).click();
  await page.waitForFunction(handle => JSON.stringify(window.dancingai.inspection.inspect(handle).data).includes('updated-owner'), identity.frontOwner.ref);

  const sourceControl = sh('select[aria-label="检查数据来源"]');
  async function openRuntime() {
    if (await button('展开 Inspection').isVisible()) await button('展开 Inspection').click();
    assert.equal(await page.evaluate(async () => (await window.dancingai.page.panels.open({panel: 'runtime'})).accepted), true);
    await expect.poll(async () => await sourceControl.isVisible() || await button('选择画布对象').isVisible()).toBe(true);
    if (await sourceControl.isVisible()) await sourceControl.selectOption(identity.front.source);
    await button('选择画布对象').waitFor();
  }
  async function pickShape() {
    await button('选择画布对象').click();
    await page.mouse.click(identity.point.x, identity.point.y);
    await subject(originalShape).waitFor();
  }
  await openRuntime();
  await pickShape();
  assert.equal(await page.getByTestId('canvas-clicks').textContent(), '0');
  assert.equal(await page.evaluate(async () => {
    const notes = window.dancingai.page.notes, draft = await notes.read({});
    return (await notes.update({requestId: 'react-konva-browser-edit', expected: draft.version, body: '保留原草稿'})).state;
  }), 'accepted');
  await tab('关系').click();
  const related = sh('.dv-object-relations button').filter({hasText: 'SceneCard'});
  await related.click();
  await subject('SceneCard').waitFor();
  assert.match(await sh('[role="tabpanel"]').textContent(), /updated-owner/);
  await button('返回原对象').click();
  await subject(originalShape).waitFor();
  assert.equal(await page.evaluate(async () => (await window.dancingai.page.notes.read({})).content.body), '保留原草稿');
  await expect(tab('关系')).toHaveAttribute('aria-selected', 'true');
  await expect(related).toBeVisible();
  await button('加入当前对象面板上下文').click();
  await expect.poll(() => page.evaluate(async () => (await window.dancingai.page.resources.list({})).items.some(item => item.name === 'inspection-object-relations.json'))).toBe(true);
  if (!await button('对象图像').isVisible()) {
    await openRuntime();
    if (!await subject(originalShape).isVisible()) await pickShape();
  }
  await button('对象图像').click();
  const preview = sh('img[alt="对象图像"]');
  await preview.waitFor();
  const base64 = (await preview.getAttribute('src')).split(',')[1];
  await sh('button').filter({hasText: /^加入反馈$/}).click();
  await page.waitForFunction(async () => (await window.dancingai.page.resources.list({})).items.some(item => item.mediaType === 'image/png'));
  const stored = await page.evaluate(async () => {
    const {notes, resources} = window.dancingai.page, {items} = await resources.list({});
    const png = items.find(item => item.mediaType === 'image/png');
    const json = items.find(item => item.name === 'inspection-object-relations.json');
    const bytes = async id => (await resources.readBytes({id, maxBytes: 1048576})).base64;
    const result = await notes.flush({requestId: 'react-konva-browser-flush'});
    return {state: result.state, image: await bytes(png.id), observation: await bytes(json.id)};
  });
  assert.equal(stored.state, 'saved');
  assert.equal(stored.image, base64);
  const observation = JSON.parse(Buffer.from(stored.observation, 'base64').toString('utf8'));
  assert.equal(observation.object.label, originalShape);
  assert.ok(observation.object.relations.some(edge => edge.target.id === identity.frontOwner.ref.id));

  await page.getByRole('button', {name: '卸载前景组件'}).click();
  const ended = handle => page.evaluate(value => {
    try {window.dancingai.inspection.inspect(value); return false;} catch {return true;}
  }, handle);
  assert.equal(await ended(identity.front), true);
  assert.equal(await ended(identity.frontOwner.ref), true);
  await page.getByRole('button', {name: '挂载前景组件'}).click();
  const remounted = await page.evaluate(() => {
    const core = window.dancingai.inspection, scene = core.sources().find(source => source.label === 'React Konva');
    const front = core.list(scene.id, 20).items.find(item => item.label === '前景矩形');
    const {target} = core.inspect(front.handle).relations.find(edge => edge.type === 'rendered-by');
    return core.reference(target.source, target.id);
  });
  assert.notEqual(remounted.id, identity.frontOwner.ref.id);
  await page.getByRole('button', {name: '注销画布'}).click();
  assert.equal(await ended(remounted), true);
  await page.getByRole('button', {name: '注册画布'}).click();
  const registered = await page.evaluate(() => {
    const core = window.dancingai.inspection, scene = core.sources().find(source => source.label === 'React Konva');
    const front = core.list(scene.id, 20).items.find(item => item.label === '前景矩形');
    const {target} = core.inspect(front.handle).relations.find(edge => edge.type === 'rendered-by');
    return core.reference(target.source, target.id);
  });
  assert.notEqual(registered.id, remounted.id);
  await page.getByRole('button', {name: 'React 关联'}).click();
  const inactive = await page.evaluate(() => {
    const core = window.dancingai.inspection, scene = core.sources().find(source => source.label === 'React Konva');
    const front = core.list(scene.id, 20).items.find(item => item.label === '前景矩形');
    return !!core.inspect(front.handle).relations.find(edge => edge.type === 'rendered-by');
  });
  assert.equal(inactive, false);
  assert.equal(await ended(registered), true);
  await page.reload();
  await expect.poll(() => page.evaluate(async () => {
    const resources = window.dancingai?.page?.resources;
    const rows = resources && (await resources.list({})).items;
    return !!(rows?.some(row => row.name === 'inspection-object-relations.json') && rows.some(row => row.mediaType === 'image/png'));
  }), {timeout: 15_000}).toBe(true);
  const restored = await page.evaluate(async () => {
    const {resources, notes} = window.dancingai.page;
    const {items} = await resources.list({});
    const bytes = async id => (await resources.readBytes({id, maxBytes: 1048576})).base64;
    return {png: await bytes(items.find(row => row.mediaType === 'image/png').id),
      json: await bytes(items.find(row => row.name === 'inspection-object-relations.json').id), note: (await notes.read({})).content};
  });
  assert.equal(restored.png, stored.image);
  assert.equal(restored.json, stored.observation);
  assert.match(JSON.stringify(restored.note), /保留原草稿/);

  // Start with a portrait viewport instead of resizing a live developer panel.
  page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({width: 390, height: 900});
  await page.goto(origin);
  await page.waitForFunction(() => window.dancingai?.page?.panels && window.dancingai?.inspection?.sources().some(item => item.label === 'React Konva'));
  await page.evaluate(() => window.dancingai.page.panels.open({panel: 'objects'}));
  const sources = sh('select[aria-label="对象来源"]');
  const source = await page.evaluate(() => window.dancingai.inspection.sources().find(item => item.label === 'React Konva').id);
  await sources.selectOption(source);
  await sh('.dv-object-browser button').filter({hasText: originalShape}).click();
  await tab('关系').click();
  await sh('.dv-object-relations button').filter({hasText: 'SceneCard'}).click();
  await subject('SceneCard').waitFor();
  await button('返回原对象').click();
  await subject(originalShape).waitFor();
  const bounds = await sh('.dv-tool-panels').boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 390);
  assert.deepEqual(errors, []);
  console.log('Passed: installed Vite/React Konva, exact overlaps and same-name owners, read-only relation, Studio return and original Notes bytes, 390px, unmount/re-registration/opt-out, zero page errors.');
}
