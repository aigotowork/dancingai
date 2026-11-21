/** Verify label proximity, JSX idea editing and screenshot feedback in the real development application. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium, expect, selectors} from '@playwright/test';
import {verifyIdeaEditor} from './scenarios/idea-editor.mjs';

const repository = fileURLToPath(new URL('../../', import.meta.url));
const temporary = await mkdtemp(join(tmpdir(), 'dancingai-c100-'));
const evidence = resolve(process.env.PLAYGROUND_EVIDENCE_DIR ?? join(repository, '.local/playground-feedback', String(Date.now())));
await mkdir(evidence, {recursive: true});
let origin = process.env.C100_ORIGIN, server, browser, page, log = '';
const checks = [], errors = [], requests = [];
await selectors.register('observer', () => ({
  query(root, selector) {return this.queryAll(root, selector)[0] ?? null;},
  queryAll(_root, selector) {
    return window.__feedbackRoots.filter(root => {
      let host = root.host;
      while (host) {if (host.matches('[data-dancingai-page-tools]')) return host.isConnected; host = host.getRootNode().host;}
      return false;
    }).flatMap(root => [...root.querySelectorAll(selector)]);
  },
}));

async function readLabels(page) {
  return page.evaluate(() => {
    const roots = window.__feedbackRoots.filter(root => root.host.isConnected && root.host.matches('[data-dancingai-component-overview]'));
    return roots.flatMap(root => [...root.querySelectorAll('.exploration-boundary')]).map(region => {
      const line = region.querySelector('.exploration-label-line'), rect = line.getBoundingClientRect(), box = region.closest('.box').getBoundingClientRect();
      const anchorX = Math.max(0, Math.min(box.x, innerWidth - region.offsetWidth));
      const anchorY = Math.max(0, Math.min(box.y + 2 - rect.height, innerHeight - rect.height));
      return {name: line.textContent, visible: getComputedStyle(line).visibility === 'visible', current: region.hasAttribute('data-current'),
        x: rect.x, y: rect.y, width: rect.width, height: rect.height, anchorX, anchorY, distance: Math.hypot(rect.x - anchorX, rect.y - anchorY)};
    });
  });
}
function checkLabels(labels, viewport) {
  const visible = labels.filter(label => label.visible);
  assert(visible.length > 1, 'overview must retain useful local names');
  assert(labels.some(label => !label.visible), 'dense names should be omitted locally');
  for (const label of visible) {
    assert(label.distance <= 2 * (label.height + 2) + 0.1, `${label.name} moved ${label.distance}px from its owner`);
    assert(label.x >= 0 && label.x + label.width <= viewport.width + 0.1 && label.y >= 0 && label.y + label.height <= viewport.height + 0.1);
  }
  for (let i = 0; i < visible.length; i++) for (const b of visible.slice(i + 1)) {
    const a = visible[i];
    assert(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `${a.name} overlaps ${b.name}`);
  }
  for (const label of labels.filter(label => label.current)) assert(label.visible, 'current name has priority over overview names');
  return {shown: visible.length, omitted: labels.length - visible.length, maxDistance: Math.max(...visible.map(label => label.distance))};
}

try {
  if (!origin) {
    const reservation = createServer(); reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening');
    const port = reservation.address().port; await new Promise(resolve => reservation.close(resolve));
    origin = `http://127.0.0.1:${port}`;
    server = spawn(process.execPath, ['scripts/dev.mjs'], {cwd: repository, env: {...process.env, DANCINGAI_DEV_HOST: '127.0.0.1', DANCINGAI_DEV_PORT: String(port), DANCINGAI_DEV_ORIGIN: origin, DANCINGAI_DEV_HMR: '0', DANCINGAI_PLAYGROUND_DATA: join(temporary, 'data')}, stdio: ['ignore', 'pipe', 'pipe']});
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Playground did not start')), 60000);
      const output = chunk => {log = (log + chunk).slice(-20000); if (log.includes(`"page":"${origin}/"`)) {clearTimeout(timeout); resolve();}};
      server.stdout.on('data', output); server.stderr.on('data', output);
      server.once('exit', code => {clearTimeout(timeout); reject(Error(`Playground exited: ${code}`));});
    });
  }
  browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome'});
  page = await browser.newPage({viewport: {width: 1908, height: 962}});
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', request => requests.push({url: request.url(), error: request.failure()?.errorText}));
  page.on('response', response => {if (response.status() >= 400) requests.push({url: response.url(), status: response.status()});});
  let outdatedDependency;
  const outdated = new Promise(resolve => {outdatedDependency = resolve;});
  page.on('response', response => {if (response.status() === 504 && response.url().includes('/.vite/deps/')) outdatedDependency();});
  await page.addInitScript(() => {
    window.__feedbackRoots = [];
    const original = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function(options) {const root = original.call(this, options); window.__feedbackRoots.push(root); return root;};
  });
  const observer = selector => page.locator('observer=' + selector);
  await page.goto(origin + '/?scene=runtime');
  // With HMR disabled, a first-time Vite dependency optimization needs the same
  // explicit refresh a developer would perform. Do not retry application errors.
  const startup = await Promise.race([page.locator('.playground-scene-status').waitFor({state: 'attached', timeout: 60000}).then(() => 'ready'), outdated.then(() => 'optimized')]);
  if (startup === 'optimized') {
    if (server) await expect.poll(() => log.includes('optimized dependencies changed. reloading'), {timeout: 30000}).toBe(true);
    await page.reload();
  }
  await expect(page.locator('.playground-scene-status')).toHaveText('就绪', {timeout: 60000});
  await expect(page.getByLabel('场景视口', {exact: true})).toHaveValue('narrow');
  assert.equal((await page.locator('.playground-stage').boundingBox()).width, 390);
  checks.push('development viewport defaults to 390px');
  await page.getByLabel('场景视口', {exact: true}).selectOption('wide');
  await observer('button[aria-label="展开 Inspection"]').click();
  await observer('button[aria-label="React / Runtime Inspection"]').click();
  await observer('button[aria-label="显示结构轮廓"]').click();
  await observer('button[aria-label="全部深度"]').click();
  await observer('button[aria-label="显示全部名称"]').click();
  await expect.poll(async () => (await readLabels(page)).length).toBeGreaterThan(10);
  await page.mouse.move(900, 930);
  const desktop = await readLabels(page), desktopResult = checkLabels(desktop, page.viewportSize());
  await page.screenshot({path: join(evidence, 'desktop-labels.png')});
  checks.push({name: 'dense desktop names remain near owners, omit overflow and never overlap', ...desktopResult});
  await page.setViewportSize({width: 390, height: 844});
  await expect.poll(async () => (await readLabels(page)).filter(label => label.visible).length).toBeGreaterThan(1);
  await expect.poll(async () => (await readLabels(page)).filter(label => label.visible).every(label => label.x + label.width <= 390.1)).toBe(true);
  const narrow = await readLabels(page), narrowResult = checkLabels(narrow, page.viewportSize());
  await page.screenshot({path: join(evidence, 'narrow-labels.png')});
  checks.push({name: 'narrow viewport keeps local names and priority', ...narrowResult});
  await page.setViewportSize({width: 1908, height: 962});
  await observer('button[aria-label="关闭React / Runtime Inspection"]').click();
  await observer('button[aria-label="反馈"]').click();
  const recordsClose = observer('button[aria-label="关闭反馈记录"]').filter({visible: true});
  if (await recordsClose.count()) await recordsClose.click();
  const editor = observer('textarea[aria-label="反馈正文"]');
  await editor.fill('c100 screenshot regression');
  const references = observer('[aria-label="位置引用"] .reference-row');
  const originalCount = await references.count();
  await page.evaluate(() => {
    const host = document.createElement('div'); host.id = 'c100-unreadable-subject'; host.setAttribute('data-inspection-page-subject', '');
    host.attachShadow({mode: 'closed'}).textContent = 'Unreadable screenshot fixture'; document.body.append(host);
  });
  await observer('button[aria-label="添加页面截图"]').click();
  await expect(observer('.composer-status')).toContainText('页面截图失败：当前页面包含无法读取的内容。', {timeout: 15000});
  await expect(editor).toHaveValue('c100 screenshot regression');
  assert.equal(await references.count(), originalCount);
  await page.evaluate(() => document.getElementById('c100-unreadable-subject').remove());
  checks.push('unreadable screenshot clearly fails without changing draft or references');
  await observer('button[aria-label="添加页面截图"]').click();
  await expect(references).toHaveCount(originalCount + 1, {timeout: 20000});
  await expect(references.last()).toContainText('页面截图');
  await references.last().locator('summary').click();
  const preview = references.last().locator('img[alt^="页面截图"]');
  await expect(preview).toBeVisible();
  await expect.poll(() => preview.evaluate(image => image.naturalWidth)).toBe(1908);
  await page.screenshot({path: join(evidence, 'screenshot-preview.png')});
  const downloading = page.waitForEvent('download');
  await observer('button[aria-label="下载上下文 JSON"]').click();
  const download = await downloading, bundle = JSON.parse(await readFile(await download.path(), 'utf8'));
  await writeFile(join(evidence, 'bundle.json'), JSON.stringify(bundle, null, 2));
  const image = bundle.references.at(-1).visual.find(image => image.role === 'page');
  assert(image && image.base64.length > 1000, 'explicit screenshot must retain actual image bytes');
  const bitmap = await page.evaluate(async image => {
    const data = await (await fetch(`data:${image.mediaType};base64,${image.base64}`)).blob();
    const bitmap = await createImageBitmap(data), canvas = document.createElement('canvas');
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext('2d'); context.drawImage(bitmap, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data, colors = new Set();
    for (let i = 0; i < pixels.length; i += 400) colors.add(`${pixels[i]},${pixels[i+1]},${pixels[i+2]},${pixels[i+3]}`);
    return {width: bitmap.width, height: bitmap.height, colors: colors.size};
  }, image);
  assert(bitmap.width === 1908 && bitmap.height === 962 && bitmap.colors > 20, 'image must decode with real page content');
  await writeFile(join(evidence, 'page-image.' + image.mediaType.split('/')[1]), Buffer.from(image.base64, 'base64'));
  checks.push({name: 'explicit screenshot yields a decodable image and downloadable context', ...bitmap});
  if (server) {
    const submitted = page.waitForResponse(response => response.url().endsWith('/feedback-service/create') && response.request().method() === 'POST');
    await observer('button').filter({hasText: /^提交反馈$/}).filter({visible: true}).click();
    const saved = await (await submitted).json(); assert.equal(saved.state, 'saved');
    const query = new URLSearchParams({spaceId: saved.spaceId, feedbackId: saved.feedbackId});
    const resources = await (await page.request.get(origin + '/dancingai/api/v1/feedback-service/resources?' + query)).json();
    const resource = resources.items.find(item => item.mediaType.startsWith('image/')); assert(resource, 'saved feedback needs an image attachment');
    query.set('resourceId', resource.resourceId);
    const attachment = await (await page.request.get(origin + '/dancingai/api/v1/feedback-service/attachments?' + query)).json();
    assert.equal(attachment.bytesBase64, image.base64, 'saved attachment must match the captured page image');
    checks.push('isolated feedback submission and GET readback retain identical screenshot bytes');
  }
  await verifyIdeaEditor({page, observer, origin, evidence, checks, maySubmit: !!server});
  assert.deepEqual(errors, []);
  await writeFile(join(evidence, 'report.json'), JSON.stringify({passed: true, origin, checks, desktop, narrow, errors}, null, 2));
  console.log(JSON.stringify({passed: true, evidence, checks}));
} catch (error) {
  await page?.screenshot({path: join(evidence, 'failure.png')}).catch(() => {});
  const inspection = page ? await page.locator('observer=.dv-inspection-copy').allTextContents().catch(() => []) : [];
  await writeFile(join(evidence, 'failure.json'), JSON.stringify({error: String(error), errors, requests, checks, inspection}, null, 2));
  console.error(JSON.stringify({evidence, errors, requests, checks}));
  throw error;
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    const ended = once(server, 'exit'), timeout = setTimeout(() => server.kill('SIGKILL'), 10000); server.kill('SIGTERM'); await ended; clearTimeout(timeout);
  }
  await writeFile(join(evidence, 'server.log'), log);
  await rm(temporary, {recursive: true, force: true});
}
