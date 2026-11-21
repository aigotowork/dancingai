import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {writeFile, mkdir, rm} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {workspace} from '../integration/current-files-fixture.mjs';

const output = resolve(process.argv[2] ?? 'products/.controller/inspection-feedback-experience/evidence/commands-adoption');
await mkdir(output, {recursive: true});
const cleanup = [];
const f = await workspace({after: callback => cleanup.push(callback)});
await f.create('note.md', {schema: 'feedback-annotation', target: {kind: 'file', ref: 'report.md'}, status: 'open'}, 'Original requirement <script>globalThis.pwned=true</script>');
await f.create('proof.yaml', {schema: 'feedback-resource', location: {file: './proof.txt'}, mediaType: 'text/plain', name: 'Proof'}, 'Original saved descriptor');
await writeFile(join(f.root, 'proof.txt'), 'Original independently readable attachment');
f.run(['resource', 'attach', 'note.md', 'proof.yaml']);
f.run(['reply', 'note.md', '--body', 'Original saved reply', '--path', 'reply.md']);
f.run(['share', 'submit', '--member', 'note.md', '--member', 'missing.md', '--output', 'share.json', '--title', 'Fixed review: original requirement'], {code: 2});
f.run(['share', 'html', 'share.json', '--output', 'review.html'], {code: 2});
for (const name of ['note.md', 'proof.yaml', 'proof.txt', 'reply.md', 'share.json', 'share.json.assets']) await rm(join(f.root, name), {recursive: true, force: true});
const browser = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-pipe', '--user-data-dir=' + join(f.base, 'chrome'), '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND', '--password-store=basic', '--use-mock-keychain', 'about:blank'], {stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe']});
const exit = new Promise(resolve => browser.once('exit', resolve));
const pending = new Map(), events = [], requests = [], exceptions = [];
let id = 0, buffer = Buffer.alloc(0), session;
browser.stderr.resume();
browser.stdio[4].on('data', chunk => {
  buffer = Buffer.concat([buffer, chunk]);
  let end;
  while ((end = buffer.indexOf(0)) >= 0) {
    const message = JSON.parse(buffer.subarray(0, end)); buffer = buffer.subarray(end + 1);
    if (message.id) {const item = pending.get(message.id); if (item) {pending.delete(message.id); clearTimeout(item.timer); message.error ? item.reject(new Error(JSON.stringify(message.error))) : item.resolve(message.result);}}
    else {
      if (message.method === 'Network.requestWillBeSent') requests.push(message.params.request.url);
      if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails);
      for (const event of [...events]) if (event.method === message.method) {events.splice(events.indexOf(event), 1); clearTimeout(event.timer); event.resolve(message.params);}
    }
  }
});
function send(method, params = {}, target = session) {
  const next = ++id;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {pending.delete(next); reject(new Error('CDP timeout ' + method));}, 10000);
    pending.set(next, {resolve, reject, timer});
    browser.stdio[3].write(JSON.stringify({id: next, method, params, ...(target ? {sessionId: target} : {})}) + '\0');
  });
}
function event(method) {return new Promise((resolve, reject) => {const timer = setTimeout(() => reject(new Error('Missing ' + method)), 10000); events.push({method, resolve, timer});});}
async function evaluate(expression) {const result = await send('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true}); if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails)); return result.result.value;}
async function click(selector) {
  const point = await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView();const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', {type, ...point, button: 'left', clickCount: 1});
}
const checks = [];
try {
  const version = await send('Browser.getVersion');
  const target = await send('Target.createTarget', {url: 'about:blank'});
  session = (await send('Target.attachToTarget', {targetId: target.targetId, flatten: true})).sessionId;
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false});
  const loaded = event('Page.loadEventFired');
  await send('Page.navigate', {url: pathToFileURL(join(f.root, 'review.html')).href}); await loaded;
  assert.equal(await evaluate('globalThis.pwned === undefined'), true);
  assert.match(await evaluate('document.body.innerText'), /Original requirement/);
  assert.match(await evaluate('document.body.innerText'), /Original independently readable attachment/);
  assert.match(await evaluate('document.body.innerText'), /Original saved reply/);
  assert.match(await evaluate('document.body.innerText'), /Unavailable: missing.md/);
  assert.equal(await evaluate("document.querySelectorAll('.filter-item:not([hidden])').length"), 4);
  checks.push('standalone file remains readable after deleting original records, fixed manifest and assets; escaped source script cannot run');
  const wide = await send('Page.captureScreenshot', {format: 'png'}); await writeFile(join(output, 'offline-wide.png'), Buffer.from(wide.data, 'base64'));
  await click('#search'); await send('Input.insertText', {text: 'independently readable'});
  assert.equal(await evaluate("document.querySelectorAll('.filter-item:not([hidden])').length"), 1);
  assert.equal(await evaluate("document.querySelector('.filter-item:not([hidden])').dataset.kind"), 'materials');
  await click('#reset'); assert.equal(await evaluate('document.activeElement.id'), 'search');
  await send('Input.insertText', {text: 'no-such-text'});
  assert.equal(await evaluate("document.querySelector('#empty').hidden"), false);
  await click('#reset'); await click('#gaps');
  assert.equal(await evaluate("document.querySelectorAll('.filter-item:not([hidden])').length"), 1);
  assert.match(await evaluate("document.querySelector('.filter-item:not([hidden])').innerText"), /missing.md/);
  await click('#reset');
  await evaluate("document.querySelector('#kind').value='materials';document.querySelector('#kind').dispatchEvent(new Event('change',{bubbles:true}))");
  assert.equal(await evaluate("document.querySelectorAll('.filter-item:not([hidden])').length"), 1);
  assert.equal(await evaluate("document.querySelector('a[download]').getAttribute('href').startsWith('data:application/octet-stream;base64,')"), true);
  checks.push('real input search, empty result, reset focus, gaps and resource filters; embedded verified attachment download');
  await click('#reset'); await send('Emulation.setDeviceMetricsOverride', {width: 390, height: 844, deviceScaleFactor: 1, mobile: true});
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
  await evaluate('window.scrollTo(0,0)');
  const narrow = await send('Page.captureScreenshot', {format: 'png'}); await writeFile(join(output, 'offline-narrow.png'), Buffer.from(narrow.data, 'base64'));
  checks.push('390px reading and filter controls have no horizontal overflow');
  assert.equal(requests.some(url => /^https?:/.test(url)), false); assert.deepEqual(exceptions, []);
  const semantics = await evaluate("({title:document.title, headings:[...document.querySelectorAll('h1,h2')].map(x=>x.textContent), controls:[...document.querySelectorAll('input,select,button')].map(x=>({tag:x.tagName,id:x.id})), state:{query:document.querySelector('#search').value,kind:document.querySelector('#kind').value,gaps:document.querySelector('#gaps').checked}, text:document.body.innerText})");
  await writeFile(join(output, 'browser.json'), JSON.stringify({version, checks, requests, exceptions, semantics, sourceDeleted: true, viewport: {width: 390, height: 844}}, null, 2) + '\n');
  process.stdout.write(JSON.stringify({checks, output}) + '\n');
} finally {
  await send('Browser.close', {}, undefined).catch(() => browser.kill('SIGTERM'));
  await exit;
  for (const item of pending.values()) clearTimeout(item.timer);
  for (const item of events) clearTimeout(item.timer);
  for (const callback of cleanup) await callback();
}
