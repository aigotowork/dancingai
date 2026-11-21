import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
import {chromium} from 'playwright';

const server = await createServer({configFile: false, root: process.cwd(), cacheDir: '/tmp/dancingai-lazu-react-studio-vite',
  plugins: [{name: 'react-studio-fixture', configureServer(server) {server.middlewares.use('/__react-studio', (_request, response) => {response.setHeader('Content-Type', 'text/html');response.end('<!doctype html><html><head><title>Local React Studio</title></head><body><script type="module" src="/packages/page/test/fixtures/local-react-studio.tsx"></script></body></html>');});}}],
  optimizeDeps: {entries: ['packages/page/test/fixtures/local-react-studio.tsx']}, server: {host: '127.0.0.1', port: 0, watch: null, hmr: false}});
await server.listen();
const browser = await chromium.launch({headless: true, executablePath: '/usr/bin/google-chrome'});
const page = await browser.newPage({viewport: {width: 1280, height: 800}}), errors = [];
page.on('pageerror', error => errors.push(error.message));
try {
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/__react-studio`);
  await page.getByRole('button', {name: '页面结构导航', exact: true}).click();
  await page.locator('.dv-studio-navigation').getByRole('button', {name: 'ReadingCard', exact: true}).click();
  await page.getByRole('tab', {name: '属性与状态', exact: true}).click();
  await page.getByRole('heading', {name: 'Hook 状态槽位'}).waitFor();
  await page.getByRole('button', {name: '加入当前面板上下文', exact: true}).click();
  const state = await page.evaluate(() => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(window.reactStudio.resources[0].base64), char => char.charCodeAt(0)))));
  assert.equal(state.component.displayName, 'ReadingCard'); assert.equal(state.slots[0].preview, 7); assert.equal(state.view, 'state'); assert.equal(state.scope, undefined);
  await page.getByRole('tab', {name: '结构', exact: true}).click();
  await page.getByRole('button', {name: '聚焦所选组件', exact: true}).click();
  await page.getByRole('spinbutton', {name: '向下展示层数'}).fill('0');
  assert.equal(await page.locator('.dv-studio-reader .dv-studio-tree button').count(), 1);
  await page.getByRole('button', {name: '加入当前面板上下文', exact: true}).click();
  await page.getByRole('spinbutton', {name: '向下展示层数'}).fill('1');
  assert.equal(await page.locator('.dv-studio-reader .dv-studio-tree button').count(), 2);
  await page.getByRole('button', {name: '显示结构边界', exact: true}).click();
  await page.getByRole('button', {name: '显示外部名称标签', exact: true}).click();
  await page.getByRole('button', {name: '加入当前面板上下文', exact: true}).click();
  const materials = await page.evaluate(() => window.reactStudio.resources.slice(1).map(resource => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(resource.base64), char => char.charCodeAt(0))))));
  assert.deepEqual(materials.map(value => value.structure.nodes.length), [1, 2]);
  assert.equal(materials[1].structure.nodes[1].label, 'TitleLine');
  assert.equal(await page.locator('[data-dancingai-component-overview]').count(), 1);
  await mkdir('.local/inspection-studio', {recursive: true});
  await page.screenshot({path: '.local/inspection-studio/local-react-structure.png'});
  const geometry = await page.evaluate(() => {const shadow = document.querySelector('[data-dancingai-overlay-root="react-studio-fixture"]').shadowRoot;
    const panel = shadow.querySelector('.dv-studio-panel').getBoundingClientRect(), reader = shadow.querySelector('.dv-studio-reader').getBoundingClientRect(), shelf = shadow.querySelector('.dv-studio-actions').getBoundingClientRect();
    return {panel: {height: panel.height, bottom: panel.bottom}, reader: {height: reader.height, bottom: reader.bottom}, shelf: {top: shelf.top, bottom: shelf.bottom}};});
  assert.ok(geometry.reader.height > 300); assert.ok(geometry.shelf.bottom <= geometry.panel.bottom + 1);
  await page.getByRole('button', {name: '截图并预览', exact: true}).click();
  await page.getByRole('img', {name: '当前对象截图', exact: true}).waitFor({timeout: 20000});
  await page.getByRole('button', {name: '加入反馈', exact: true}).click();
  const image = await page.evaluate(() => window.reactStudio.resources.at(-1));
  assert.equal(image.mediaType, 'image/png'); assert.ok(image.base64.length > 100); assert.ok(image.name.startsWith('react-ReadingCard'));
  const ranges = [];
  for (const [role, label, expectedName] of [['parent', '父级', 'react-ReadingRoom'], ['page', '页面', 'react-page']]) {
    await page.getByRole('button', {name: '截图并预览', exact: true}).click();
    await page.getByRole('img', {name: '当前对象截图', exact: true}).waitFor({timeout: 20000});
    await page.getByRole('button', {name: label, exact: true}).click();
    await page.getByRole('img', {name: `${label}截图`, exact: true}).waitFor({timeout: 20000});
    await page.getByRole('button', {name: '加入反馈', exact: true}).click();
    const resource = await page.evaluate(() => window.reactStudio.resources.at(-1));
    assert.ok(resource.name.startsWith(expectedName)); assert.ok(resource.base64.length > 100);
    ranges.push({role, name: resource.name, bytes: resource.base64.length});
  }
  await page.evaluate(() => history.pushState({}, '', '/__react-studio?next=1'));
  await page.waitForFunction(() => document.querySelector('[data-dancingai-overlay-root="react-studio-fixture"]').shadowRoot.querySelector('.dv-studio-subject strong').textContent === 'React 组件');
  const report = {state, structures: materials.map(value => ({depth: value.range.depth, ids: value.structure.nodes.map(node => node.id)})), geometry, image: {name: image.name, mediaType: image.mediaType, bytes: image.base64.length}, ranges, navigationClearedSelection: true, errors};
  assert.deepEqual(errors, []); await writeFile('.local/inspection-studio/local-react-report.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
} finally {await browser.close(); await server.close();}
