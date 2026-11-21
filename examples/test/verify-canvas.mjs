/** Real Konva/Fabric consumers: exact pick, transforms, original Notes and revocation. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium, selectors} from 'playwright';

await selectors.register('shadow', () => ({query(root, selector) {return this.queryAll(root, selector)[0] ?? null;}, queryAll(root, selector) {return (window.__roots ?? []).filter(item => item.host.isConnected).flatMap(item => [...item.querySelectorAll(selector)]);}}));
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome'});
const debug = (...value) => {if (process.env.CANVAS_DEBUG) console.log(...value);};
const origin = process.env.CANVAS_ORIGIN ?? 'http://127.0.0.1:5460';
try {
  for (const library of (process.env.CANVAS_LIBRARIES ?? 'konva,fabric,pixi,three').split(',')) {
    const context = await browser.newContext({viewport: {width: 1800, height: 1100}}), page = await context.newPage();
    const errors = [], serviceTraffic = [], label = ({konva:'Konva', fabric:'Fabric', pixi:'Pixi', three:'Three'})[library];
    page.on('pageerror', error => {errors.push(error.message); console.error(library + ' pageerror:', error.message);});
    page.on('request', request => {if (/\/dancingai\/(?:api\/|service\.json|runtime)/.test(request.url())) serviceTraffic.push(request.url());});
    await page.addInitScript(() => {window.__roots = []; const original = Element.prototype.attachShadow; Element.prototype.attachShadow = function(options) {const root = original.call(this, options); window.__roots.push(root); return root;};});
    await page.goto(origin); assert.deepEqual(errors, [], 'example modules must load before inspection'); debug(library, 'loaded');
    const shadow = selector => page.locator('shadow=' + selector);
    const details = shadow('[aria-label="画布对象详情"]');
    const objectLabel = `${label} 前景${library === 'three' ? '模型' : library === 'pixi' ? '图形' : '矩形'}`;
    const source = () => shadow('[aria-label="检查数据来源"] button').filter({hasText: `${label} 画布`}).click();
    const point = () => page.evaluate(library => {
      const example = window[`__${library}Example`];
      const inventory = example.lease.scene.adapter.inventory(), node = inventory.nodes.find(node => node.label === ({konva:'Konva 前景矩形',fabric:'Fabric 前景矩形',pixi:'Pixi 前景图形',three:'Three 前景模型'})[library]);
      if (!node?.box) throw Error('No object geometry');
      return {x: node.box.x + node.box.width / 2, y: node.box.y + node.box.height / 2, id: node.id};
    }, library);
    await shadow('button[aria-label="展开 Inspection"]').click();
    if (!await shadow('[aria-label="检查数据来源"] button').filter({hasText: `${label} 画布`}).isVisible()) await shadow('button[aria-label="React / Runtime Inspection"]').click(); await source();
    const original = await point(); debug(library, 'source');
    await shadow('button[aria-label="选择画布对象"]').click(); await page.mouse.click(original.x, original.y);
    await details.filter({hasText: objectLabel}).waitFor();
    assert.equal(await page.getByTestId(`${library}-clicks`).textContent(), '0', 'picker blocks business handlers');
    assert.equal(await details.getByRole('button', {name: '检查', exact: true}).isDisabled(), true);
    assert.equal(await details.getByRole('button', {name: '操作', exact: true}).isDisabled(), true);
    debug(library, 'picked');
    // Normal interactions resume after selection.
    await page.mouse.click(original.x, original.y);
    assert.equal(await page.getByTestId(`${library}-clicks`).textContent(), '1');
    await page.getByRole('button', {name: library === 'three' ? '移动 Three 相机' : `缩放 ${label}`, exact: true}).click();
    const zoomed = await point(); debug(library, 'zoom'); assert.notEqual(zoomed.x, original.x);
    await shadow('button[aria-label="选择画布对象"]').click(); await page.mouse.click(zoomed.x, zoomed.y);
    await details.filter({hasText: objectLabel}).waitFor();
    const selected = await page.evaluate(({library, point}) => window[`__${library}Example`].lease.scene.adapter.hitTest(point), {library, point: zoomed});
    assert.equal(selected, original.id, 'transform does not change identity or topmost hit');
    await page.getByRole('button', {name: `修改 ${label} 属性`, exact: true}).click();
    await details.filter({hasText: library === 'pixi' ? '11097947' : '#a9575b'}).waitFor();
    debug(library, 'updated'); await details.getByRole('button', {name: '添加到反馈', exact: true}).click(); debug(library, 'add clicked');
    await shadow('textarea[aria-label="反馈正文"]').waitFor(); debug(library, 'notes'); await shadow('textarea[aria-label="反馈正文"]').fill(`Canvas ${library} verification`);
    const downloadPromise = page.waitForEvent('download'); await shadow('button[aria-label="下载上下文 JSON"]').click();
    const download = await downloadPromise, bundle = JSON.parse(await readFile(await download.path(), 'utf8'));
    const resource = bundle.resources.find(item => item.name === `${library}-${original.id}.json`); assert.ok(resource);
    debug(library, 'download');
    // Preview and send the same frozen PNG through the native raster resource path.
    await shadow('button[aria-label="React / Runtime Inspection"]').click(); await source();
    const imagePoint = await point(); await shadow('button[aria-label="选择画布对象"]').click(); await page.mouse.click(imagePoint.x, imagePoint.y);
    await details.getByRole('button', {name: '读取截图', exact: true}).click();
    const thumbnail = details.getByAltText('对象截图缩略图'); await thumbnail.waitFor();
    const frozenPng = (await thumbnail.getAttribute('src')).split(',')[1];
    assert.ok(frozenPng.length > 100);
    await details.getByRole('button', {name:'预览对象截图',exact:true}).click();
    await shadow('img[alt="对象截图原图"]').waitFor();
    await page.keyboard.press('Escape');
    await details.getByRole('button', {name:'截图到反馈',exact:true}).click();
    await shadow('[aria-label="想法资源"] img').waitFor();
    const imageDownload = page.waitForEvent('download'); await shadow('button[aria-label="下载上下文 JSON"]').click();
    const imageBundle = JSON.parse(await readFile(await (await imageDownload).path(),'utf8'));
    const imageResource = imageBundle.resources.find(item => item.mediaType === 'image/png');
    assert.equal(imageResource.base64, frozenPng, 'send exactly the previewed raster');
    assert.equal(imageResource.page.url, origin+'/');
    const snapshot = JSON.parse(Buffer.from(resource.base64, 'base64').toString());
    assert.equal(snapshot.kind, 'canvas-object'); assert.equal(snapshot.basis, 'scene-object');
    assert.equal(snapshot.node.label, objectLabel);
    if (library === 'three') assert.equal(snapshot.properties.materials[0].color, '#a9575b');
    else if (library === 'pixi') assert.equal(snapshot.properties.tint, 11097947);
    else assert.equal(snapshot.properties.fill, '#a9575b');
    assert.equal(snapshot.page.url, origin + '/'); assert.ok(snapshot.screenshot.startsWith('data:image/png;base64,'));
    assert.equal(Buffer.from(snapshot.screenshot.split(',')[1], 'base64').subarray(1, 4).toString(), 'PNG');
    const screenshotColors = await page.evaluate(async data => {
      const bitmap = await createImageBitmap(await (await fetch(data)).blob()), canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
      const context = canvas.getContext('2d'); context.drawImage(bitmap, 0, 0); bitmap.close();
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data, colors = new Set();
      for (let index=0; index<pixels.length; index+=64) colors.add(`${pixels[index]},${pixels[index+1]},${pixels[index+2]},${pixels[index+3]}`);
      return colors.size;
    }, snapshot.screenshot);
    assert.ok(screenshotColors > 2, 'scene screenshot must contain rendered objects, not an empty drawing buffer');
    // Original persisted Notes restore the frozen resource, not a fresh scene capture.
    await shadow('[role="tab"]').filter({hasText:'反馈记录'}).click(); await shadow('.ideas-row-open').filter({hasText:`Canvas ${library} verification`}).waitFor(); debug(library, 'reload'); await page.reload(); await shadow('button[aria-label="反馈"],button[aria-label="展开 Inspection"]').first().waitFor(); if (await shadow('button[aria-label="展开 Inspection"]').count()) await shadow('button[aria-label="展开 Inspection"]').click();
    await shadow('button[aria-label="反馈"]').click(); if (!await shadow('textarea[aria-label="反馈正文"]').isVisible()) await shadow('.ideas-row-open').filter({hasText:`Canvas ${library} verification`}).click();
    const restoredDownload = page.waitForEvent('download'); await shadow('button[aria-label="下载上下文 JSON"]').click();
    const restoredFile = await restoredDownload, restored = JSON.parse(await readFile(await restoredFile.path(), 'utf8'));
    debug(library, 'restored'); assert.equal(restored.resources.find(item => item.name === imageResource.name).base64, frozenPng); assert.equal(restored.resources.find(item => item.name === resource.name).base64, resource.base64);
    await shadow('button[aria-label="反馈"]').click();
    if (!await shadow('[aria-label="检查数据来源"] button').filter({hasText: `${label} 画布`}).isVisible()) await shadow('button[aria-label="React / Runtime Inspection"]').click(); await source();
    const fresh = await point(); await shadow('button[aria-label="选择画布对象"]').click(); await page.mouse.click(fresh.x, fresh.y);
    await details.filter({hasText: objectLabel}).waitFor();
    await page.getByRole('button', {name: `删除 ${label} 对象`, exact: true}).click();
    await details.filter({hasText: '原对象已删除'}).waitFor();
    assert.equal(await page.evaluate(({library, id}) => window[`__${library}Example`].lease.scene.adapter.read(id), {library, id: fresh.id}), undefined);
    await page.getByRole('button', {name: `注销 ${label}`, exact: true}).click();
    assert.equal(await shadow('[aria-label="检查数据来源"] button').filter({hasText: `${label} 画布`}).count(), 0);
    assert.equal(await page.evaluate(library => window[`__${library}Example`].lease.scene.isCurrent(), library), false);
    assert.deepEqual(errors, []); assert.deepEqual(serviceTraffic, []);
    console.log(JSON.stringify({library, pick: true, transform: true, props: true, feedbackExport: true, screenshotPreviewAndSend: true, exactRasterPersistence: true, persistence: true, revocation: true, noServiceTraffic: true}));
    await context.close();
  }
} finally {await browser.close();}
