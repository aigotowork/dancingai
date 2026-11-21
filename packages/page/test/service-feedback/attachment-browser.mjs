/** Real Chromium, IndexedDB, editor, and SDK with an isolated HTTP receipt fixture. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium} from 'playwright';

const root = new URL('../../../../', import.meta.url);
const bundle = await build({
  entryPoints: [fileURLToPath(new URL('attachment-browser.fixture.tsx', import.meta.url))],
  bundle: true, write: false, format: 'esm', platform: 'browser', jsx: 'automatic', target: 'chrome120',
  alias: Object.fromEntries([
    ['@dancingai/api/feedback', 'packages/api/src/feedback-service/client.ts'],
    ['@dancingai/feedback/contract', 'packages/feedback/src/contract/index.ts'],
    ['@dancingai/feedback/contract/schemas', 'packages/feedback/src/contract/schemas/index.ts'],
    ['@dancingai/inspection-contracts/context', 'packages/inspection-contracts/src/context/index.ts'],
  ].map(([id, path]) => [id, fileURLToPath(new URL(path, root))])),
});
const uploads = new Map(), submitted = [], uploadLookups = [], feedbackLookups = [];
const server = createServer((req, res) => {void route(req, res).catch(error => {console.error(error); res.writeHead(500).end();});});
const api = '/api/v1/feedback-service/';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = async request => {const parts = []; for await (const chunk of request) parts.push(chunk); return Buffer.concat(parts);};
async function route(req, res) {
  const url = new URL(req.url, origin);
  function json(value, requestId) {
    res.setHeader('content-type', 'application/json');
    res.setHeader('x-feedback-actor-id', 'actor');
    if (requestId) res.setHeader('x-feedback-request-id', requestId);
    res.end(JSON.stringify(value));
  }
  if (url.pathname === '/app.js') {res.setHeader('content-type', 'text/javascript'); res.end(bundle.outputFiles[0].contents); return;}
  if (url.pathname === '/') {res.setHeader('content-type', 'text/html'); res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><main style="height:95vh"></main><script type="module" src="/app.js"></script>'); return;}
  if (url.pathname === api + 'discovery') return json({protocol: 'feedback-service/v5', endpoint: origin + '/', profile: 'feedback-only',
    access: {mode: 'session'}, server: {id: 'server', name: 'Server'}, actor: {id: 'actor'},
    spaces: [{id: 'test', name: 'Test', capabilities: {create: true, reply: true, setStatus: true, handling: true, observeCurrent: false, attachmentUpload: true}}]});
  if (url.pathname === api + 'attachment-upload') {
    if (req.method === 'GET') {
      const id = url.searchParams.get('requestId'); uploadLookups.push(id);
      return json(uploads.has(id) ? {state: 'found', result: uploads.get(id).receipt} : {state: 'not-found'}, id);
    }
    assert.equal(req.headers['content-type'], 'application/octet-stream');
    const metadata = JSON.parse(decodeURIComponent(req.headers['x-feedback-upload']));
    const {name, mediaType, spaceId, requestId} = metadata, bytes = await encode(req);
    assert.equal(bytes.length, metadata.byteLength); assert.equal(digest(bytes), metadata.sha256);
    assert.equal(uploads.has(requestId), false, 'No original upload may be repeated');
    const resourceId = 'test/upload/' + requestId, readUrl = new URL(api + 'material', origin);
    readUrl.search = new URLSearchParams({resourceId, spaceId}).toString();
    const receipt = {state: 'saved', serverId: 'server', spaceId, requestId,
      attachment: {resourceId, name, mediaType, readUrl: readUrl.href, byteLength: bytes.length, sha256: digest(bytes)}};
    uploads.set(requestId, {receipt, bytes});
    if (uploads.size === 1) {res.setHeader('content-type', 'application/json'); res.end('{'); return;} // accepted, unreadable acknowledgement
    return json(receipt, requestId);
  }
  if (url.pathname === api + 'submit') {
    const original = JSON.parse((await encode(req)).toString()); submitted.push(original);
    assert.equal(Object.hasOwn(original.conversations[0].comments[0], 'attachments'), false);
    assert.equal(submitted.length, 1, 'No original Feedback may be repeated');
    res.setHeader('content-type', 'application/json'); res.end('{'); return; // accepted, then recovered via existing lookup
  }
  if (url.pathname === api + 'request') {
    const lookup = JSON.parse((await encode(req)).toString()); feedbackLookups.push(lookup);
    const original = submitted.find(item => item.requestId === lookup.requestId);
    if (!original) return json({state: 'not-found'}, lookup.requestId);
    const [{clientId: id, comments}] = original.conversations;
    const steps = [{kind: 'conversation', id, address: 'conv/test', effect: 'saved'}, ...comments.map((item, index) =>
      ({kind: 'annotation', id: id + '/' + item.clientId, address: 'annotation/' + index, effect: 'saved'}))];
    return json({state: 'found', result: {state: 'returned', serverId: 'server', spaceId: 'test', originalRequest: original,
      result: {ok: true, value: {requestId: original.requestId, address: 'request/test', signature: 'signature', state: 'complete', steps}}}}, lookup.requestId);
  }
  res.writeHead(404).end();
}

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
console.log('Page attachment preview:', origin);
let browser;
try {
  browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome'});
  const page = await browser.newPage({viewport: {width: 448, height: 840}});
  const errors = [];
  page.on('pageerror', error => {errors.push(error.message); console.error(error.message);});
  await page.goto(origin);
  const body = page.getByRole('textbox', {name: '反馈正文', exact: true});
  await body.fill('Original Page screenshot and file.');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WlKSl8AAAAASUVORK5CYII=', 'base64');
  await body.evaluate((element, base64) => {
    const data = new DataTransfer(), bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    data.items.add(new File([bytes], 'clipboard.png', {type: 'image/png'}));
    element.dispatchEvent(new ClipboardEvent('paste', {clipboardData: data, bubbles: true, cancelable: true}));
  }, png.toString('base64'));
  await page.waitForFunction(() => document.querySelector('[data-harness-ideas]')?.shadowRoot
    ?.querySelector('[data-harness-page-context]')?.shadowRoot?.querySelector('textarea[aria-label="反馈正文"]')?.value.includes('[#1]'));
  const large = Buffer.alloc(8 * 1024 * 1024 - 64, 0xab);
  large[large.length - 1] = 0x03;
  await page.getByLabel('选择资源文件').setInputFiles({name: 'large.bin', mimeType: 'application/octet-stream', buffer: large});
  await page.waitForFunction(() => document.querySelector('[data-harness-ideas]')?.shadowRoot
    ?.querySelector('[data-harness-page-context]')?.shadowRoot?.querySelector('textarea[aria-label="反馈正文"]')?.value.includes('[#2]'));
  const screenshot = await page.screenshot({clip: {x: 2, y: 2, width: 64, height: 48}});
  assert.equal(await page.evaluate(base64 => window.addPageScreenshot(base64), screenshot.toString('base64')), true);
  assert.equal(uploads.size, 0); assert.equal(submitted.length, 0);
  await page.getByRole('button', {name: '提交反馈', exact: true}).click();
  await page.getByLabel('提交结果').filter({hasText: '附件上传结果待核对'}).first().waitFor({state: 'attached'});
  assert.equal(uploads.size, 1); assert.equal(submitted.length, 0);
  await page.reload();
  await body.waitFor();
  assert.match(await body.inputValue(), /Original Page screenshot and file/);
  assert.equal(uploads.size, 1); assert.equal(submitted.length, 0);
  const history = () => page.getByRole('button', {name: '反馈记录', exact: true}).click();
  const closeHistory = () => page.getByRole('button', {name: '关闭反馈记录', exact: true}).click();
  await history();
  await page.getByRole('button', {name: '核对附件上传', exact: true}).click();
  await page.getByText('已核对原附件，反馈尚未发送。再次点击提交可继续。', {exact: false}).first().waitFor();
  assert.deepEqual(uploadLookups, [[...uploads.keys()][0]]); assert.equal(submitted.length, 0);
  await closeHistory();
  await page.getByRole('button', {name: '提交反馈', exact: true}).click();
  await page.getByLabel('提交结果').filter({hasText: /提交结果未确认|原提交结果待核对/}).first().waitFor({state: 'attached'});
  assert.equal(uploads.size, 4); assert.equal(submitted.length, 1);
  const [visual, context, clipboard, file] = [...uploads.values()];
  assert.deepEqual(visual.bytes, screenshot);
  const descriptor = JSON.parse(context.bytes.toString());
  assert.equal(descriptor.visual[0].name, visual.receipt.attachment.name);
  assert.equal(Object.hasOwn(descriptor.visual[0], 'base64'), false);
  assert.deepEqual(clipboard.bytes, png);
  assert.equal(file.bytes.length, large.length); assert.equal(digest(file.bytes), digest(large));
  assert.deepEqual(submitted[0].conversations[0].comments[0].attachmentRefs,
    [...uploads.values()].map(item => ({resourceId: item.receipt.attachment.resourceId})));
  assert.ok(JSON.stringify(submitted[0]).length < 4096);
  await history();
  await page.getByRole('button', {name: '核对原请求结果', exact: true}).click();
  await page.getByRole('button', {name: '核对原请求结果', exact: true}).waitFor({state: 'detached'});
  assert.deepEqual(feedbackLookups, [{spaceId: 'test', requestId: submitted[0].requestId}]);
  assert.deepEqual(errors, []);
  console.log('Page screenshot, clipboard PNG and near-8 MiB file: exact bytes, no eager upload, real IndexedDB reload recovery, once-only reference batch, original receipt verified.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
