/** Native library boundary checks beyond the common feedback journey. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome'});
try {
  const page = await browser.newPage({viewport: {width: 1800, height: 1300}}), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(process.env.CANVAS_ORIGIN ?? 'http://127.0.0.1:5460');
  assert.deepEqual(errors, [], 'example modules must load before native semantics');
  await page.waitForFunction(() => window.__pixiExample && window.__threeExample);
  const pixi = await page.evaluate(() => {
    const {app, rectangle, passive, group, lease} = window.__pixiExample, adapter = lease.scene.adapter;
    const inventory = adapter.inventory(), front = inventory.nodes.find(node => node.label === 'Pixi 前景图形'), text = inventory.nodes.find(node => node.label === 'Pixi 非交互文字');
    const center = node => ({x: node.box.x + node.box.width/2, y: node.box.y + node.box.height/2});
    const picked = adapter.hitTest(center(front)), nonInteractive = adapter.hitTest(center(text));
    const textRead = adapter.read(text.id);
    const eventMode = rectangle.eventMode; rectangle.eventMode = 'none'; app.render();
    const withoutInteraction = adapter.hitTest(center(front)); rectangle.eventMode = eventMode;
    group.visible = false; app.render(); const hidden = adapter.hitTest(center(front)); group.visible = true; app.render();
    const area = rectangle.hitArea; rectangle.hitArea = {contains: () => false}; app.render();
    const customArea = adapter.hitTest(center(front)); rectangle.hitArea = area; app.render();
    return {front: front.id, picked, nonInteractive, textRead, withoutInteraction, hidden, customArea};
  });
  assert.equal(pixi.picked, pixi.front); assert.equal(pixi.nonInteractive, undefined);
  assert.equal(pixi.textRead.properties.eventMode, 'none'); assert.equal(pixi.textRead.properties.text, '只读的非交互文字');
  assert.notEqual(pixi.withoutInteraction, pixi.front); assert.notEqual(pixi.hidden, pixi.front); assert.notEqual(pixi.customArea, pixi.front);
  const three = await page.evaluate(() => {
    const {scene, camera, renderer, rectangle, group, instances, lease} = window.__threeExample, adapter = lease.scene.adapter;
    function center(node) {return {x: node.box.x+node.box.width/2, y: node.box.y+node.box.height/2};}
    function render() {renderer.render(scene, camera);}
    const inventory = adapter.inventory(), front = inventory.nodes.find(node => node.businessId === rectangle.uuid), instance = inventory.nodes.find(node => node.businessId === instances.uuid);
    const point = center(front), picked = adapter.hitTest(point);
    group.visible = false; render(); const hidden = adapter.hitTest(point), hiddenBox = adapter.read(front.id).node.box;
    group.visible = true;
    rectangle.layers.set(1); render(); const wrongLayer = adapter.hitTest(point); rectangle.layers.set(0);
    rectangle.material.visible = false; render(); const invisibleMaterial = adapter.hitTest(point); rectangle.material.visible = true; render();
    const rect = renderer.domElement.getBoundingClientRect();
    const projected = rectangle.position.clone().set(1.25, .6, 0).applyMatrix4(instances.matrixWorld).project(camera);
    const instancePick = adapter.hitTest({x: rect.x+(projected.x+1)*rect.width/2, y: rect.y+(1-projected.y)*rect.height/2});
    const instanceGapPick = adapter.hitTest(center(instance));
    const count = adapter.read(instance.id).properties.instanceCount;
    const near = camera.near; camera.near = 5.9; camera.updateProjectionMatrix(); render();
    const clippedBox = adapter.read(front.id).node.box; camera.near = near; camera.updateProjectionMatrix(); render();
    camera.lookAt(0, 0, 12); render(); const behind = adapter.read(front.id).node.box, behindHit = adapter.hitTest(point);
    camera.lookAt(0, 0, 0); render();
    return {front: front.id, picked, hidden, hiddenBox, wrongLayer, invisibleMaterial, instance: instance.id, instancePick, instanceGapPick, count, clippedBox, behind, behindHit};
  });
  assert.equal(three.picked, three.front); assert.notEqual(three.hidden, three.front); assert.equal(three.hiddenBox, undefined);
  assert.notEqual(three.wrongLayer, three.front); assert.notEqual(three.invisibleMaterial, three.front);
  assert.equal(three.instancePick, three.instance); assert.notEqual(three.instanceGapPick, three.instance); assert.equal(three.count, 2);
  assert.equal(three.clippedBox, undefined); assert.equal(three.behind, undefined); assert.equal(three.behindHit, undefined);
  await page.getByRole('button', {name: '切换 Three 投影', exact: true}).click();
  const orthographic = await page.evaluate(() => {
    const {camera, rectangle, lease} = window.__threeExample, adapter = lease.scene.adapter;
    const node = adapter.inventory().nodes.find(node => node.businessId === rectangle.uuid), point = {x: node.box.x+node.box.width/2, y: node.box.y+node.box.height/2};
    return {orthographic: camera.isOrthographicCamera, id: node.id, hit: adapter.hitTest(point)};
  });
  assert.equal(orthographic.orthographic, true); assert.equal(orthographic.hit, orthographic.id);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({pixi: {nonInteractiveTree: true, nativeHitArea: true, visibility: true}, three: {occlusion: true, parentVisibility: true, layers: true, materialVisibility: true, instances: true, clipping: true, orthographic: true}}));
} finally {await browser.close();}
