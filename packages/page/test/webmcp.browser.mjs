/** Run against Chrome with native WebMCP (see browser automation guide); all effects use disposable browser storage. */
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile, mkdtemp, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {chromium, expect} from '@playwright/test';
import {createFeedback} from '@dancingai/feedback/node';
import {createFeedbackServiceBinding} from '@dancingai/api/feedback/node';

const artifact = process.env.DANCINGAI_BROWSER_ASSET
  ? await readFile(process.env.DANCINGAI_BROWSER_ASSET)
  : await readFile(new URL('../../api/assets/browser/dancingai.js', import.meta.url));
let binding, submissions = 0;
const server = createServer((request, response) => {
  if (request.url === '/dancingai.js') {
    response.writeHead(200, {'content-type': 'text/javascript'}).end(artifact);
    return;
  }
  if (request.url === '/service.json' && binding) {
    response.writeHead(200, {'content-type':'application/json'}).end(JSON.stringify({
      protocol: 'feedback-service/v5', endpoint: url, server: {id:'webmcp-fixture',name:'WebMCP fixture'},
      profile: 'feedback-only', capabilities: {feedback:true,context:true,inspection:false,observeCurrent:false},
    }));
    return;
  }
  if (request.url?.startsWith('/api/') && binding) {
    if (request.url.endsWith('/submit')) submissions++;
    void binding.handle(request, response).then(handled => {if (!handled) response.writeHead(404).end();}).catch(error => response.destroy(error));
    return;
  }
  const attributes = ['/connected', '/collision'].includes(request.url) ? '' : ' data-mode="html" data-service="false" data-frames="false"';
  response.writeHead(200, {'content-type': 'text/html'}).end(`<!doctype html><title>WebMCP fixture</title>
    <main><button id="fixture-target">Fixture button</button></main>
    <script src="/dancingai.js"${attributes}></script>`);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const url = `http://127.0.0.1:${server.address().port}/`;
const executablePath = process.env.CHROME_EXECUTABLE || undefined;
let browser, fallback, fixtureDirectory, feedback;

async function invoke(page, name, input = {}) {
  return page.evaluate(async ({name, input}) => {
    const context = document.modelContext;
    const found = (await context.getTools()).find(tool => tool.name === name);
    if (!found) throw Error('Tool is not registered: ' + name);
    const response = await context.executeTool(found, input);
    return typeof response === 'string' ? JSON.parse(response) : response;
  }, {name, input});
}

try {
  fallback = await chromium.launch({executablePath});
  const ordinaryPage = await fallback.newPage();
  await ordinaryPage.addInitScript(() => Object.defineProperty(document, 'modelContext', {value: undefined}));
  await ordinaryPage.goto(url);
  await expect.poll(() => ordinaryPage.evaluate(() => window.dancingai?.discover?.().page?.webMcp)).toBe('unsupported');
  assert.equal(await ordinaryPage.evaluate(async () => (await window.dancingai.page.html.query({selector:'#fixture-target'})).items.length), 1);
  await fallback.close(); fallback = undefined;

  browser = await chromium.launch({executablePath, args: ['--enable-features=WebMCP,WebMCPTesting', '--enable-blink-features=WebMCP,WebMCPTesting']});
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  assert.equal(await page.evaluate(() => typeof document.modelContext?.executeTool), 'function', 'Use a Chrome build with native WebMCP testing enabled');
  await expect.poll(() => page.evaluate(() => window.dancingai?.discover?.().page?.webMcp)).toBe('ready');

  const catalog = await invoke(page, 'dancingai_catalog');
  const discovery = await page.evaluate(() => window.dancingai.discover());
  assert(catalog.ok && discovery.inspection && discovery.page.current);
  assert.deepEqual(catalog.result, discovery.page);
  assert.equal(discovery.document.url, url);
  const complete = [];
  for (const {name} of catalog.result.catalog) {
    let offset = 0;
    do {
      const result = await invoke(page, 'dancingai_catalog', {capability: name, offset, limit: 10});
      assert(result.ok);
      complete.push(...result.result.operations.map(operation => operation.id));
      offset = result.result.nextOffset;
    } while (offset !== null);
  }
  const ids = await page.evaluate(() => window.dancingai.page.describe().operations.map(op => op.id));
  assert.deepEqual(complete.sort(), ids.sort(), 'Discovery covers every installed native method, not a read-only subset');
  assert.equal((await invoke(page, 'dancingai_prepare', {method:'unknown.method'})).error.code, 'METHOD_NOT_FOUND');
  assert.equal((await invoke(page, 'dancingai_call', {method:'html.query', input: {limit:-1}})).ok, false);

  const first = await invoke(page, 'dancingai_prepare', {method:'html.query', register:true, include:['output','errors']});
  assert(first.ok && first.result.inputSchema && first.result.outputSchema && first.result.errors.length);
  const {name: queryTool, status} = first.result.tool;
  assert.equal(status, 'registered', JSON.stringify(first.result.tool));
  assert.equal((await invoke(page, 'dancingai_prepare', {method:'html.query', register:true})).result.tool.name, queryTool);
  const input = {selector:'#fixture-target'};
  const typed = await invoke(page, queryTool, input);
  assert(typed.ok && typed.result.items.length === 1);
  assert.deepEqual(typed, await invoke(page, 'dancingai_call', {method:'html.query', input}));

  const ui = page.locator('#dancingai-page-tools'), state = name => ui.locator(`#dancingai-${name}`);
  await expect(state('toolbar-expand')).toBeVisible();
  const open = await invoke(page, 'dancingai_call', {method:'panels.open', input:{panel:'html'}});
  assert.deepEqual(open, {ok:true,result:{accepted:true}});
  await expect(state('panel-html')).toBeVisible();
  await expect(state('toolbar-html')).toHaveAttribute('aria-expanded','true');
  await state('toolbar-automation-help').click();
  await expect(ui.getByRole('dialog', {name:'浏览器自动化'})).toContainText('window.dancingai?.discover?.()');
  await page.keyboard.press('Escape');

  const notes = input => invoke(page, 'dancingai_call', input);
  assert((await notes({method:'panels.open',input:{panel:'notes'}})).result.accepted);
  const before = (await notes({method:'notes.read'})).result;
  const write = await invoke(page, 'dancingai_prepare', {method:'notes.appendText', register:true});
  assert.equal(write.result.tool.status, 'registered');
  const request = {requestId:'webmcp-fixture-write', expected:before.version, text:'A draft through WebMCP.'};
  const receipt = await invoke(page, write.result.tool.name, request);
  assert.equal(receipt.result.state, 'accepted');
  assert.deepEqual(await notes({method:'notes.appendText',input:request}), receipt, 'Original request retains its native receipt without repeating the write');
  await expect(state('feedback-body')).toHaveValue(request.text);
  const saved = await notes({method:'notes.flush',input:{requestId:'webmcp-fixture-flush'}});
  assert.equal(saved.result.state, 'saved');
  assert.equal((await notes({method:'feedback.discover',input:{}})).error.code, 'UNAVAILABLE');

  await page.evaluate(() => {
    window.beforeNavigation = window.dancingai.page;
    history.pushState({}, '', '/next');
  });
  await expect.poll(() => page.evaluate(async name => {
    const names = (await document.modelContext.getTools()).map(tool => tool.name);
    return !names.includes(name) && names.includes('dancingai_call') && window.dancingai.page !== window.beforeNavigation;
  }, queryTool)).toBe(true);
  const current = await invoke(page, 'dancingai_call', {method:'html.query',input});
  assert(current.ok && current.result.items.length === 1);
  assert.notEqual(current.result.items[0].target.scopeId, typed.result.items[0].target.scopeId);
  await page.evaluate(() => document.querySelector('script[data-service]').dancingai.dispose());
  await expect.poll(() => page.evaluate(async () => (await document.modelContext.getTools()).filter(tool => tool.name.startsWith('dancingai_')).length)).toBe(0);
  const collision = await browser.newPage();
  await collision.goto(url + 'collision');
  await collision.evaluate(async () => {
    await document.modelContext.registerTool({
      name:'dancingai_catalog',description:'Foreign fixture owned by the embedding page',inputSchema:{type:'object'},
      execute:async () => ({owner:'foreign'}),
    });
    window.collisionMount = window.DancingAI.mount({service:false,mode:'html',frames:false});
    await window.collisionMount.ready;
  });
  await expect.poll(() => collision.evaluate(() => window.dancingai.discover().page.webMcp)).toBe('partial');
  assert.deepEqual(await invoke(collision, 'dancingai_catalog'), {owner:'foreign'});
  assert.equal((await invoke(collision, 'dancingai_call', {method:'html.query',input})).result.items.length, 1);
  await collision.evaluate(() => window.collisionMount.dispose());
  await expect.poll(() => collision.evaluate(async () => (await document.modelContext.getTools()).map(tool => tool.name))).toEqual(['dancingai_catalog']);
  await collision.close();

  fixtureDirectory = await mkdtemp(join(tmpdir(), 'dancingai-webmcp-feedback-'));
  feedback = await createFeedback({cwd: fixtureDirectory, workspaceRoot: fixtureDirectory, configFile:false,
    storage: {kind:'sqlite', database:join(fixtureDirectory, 'feedback.db')}});
  binding = createFeedbackServiceBinding({endpoint:url, server:{id:'webmcp-fixture',name:'WebMCP fixture'},
    spaces:[{id:'one',name:'One',feedback,directory:'.'}], actor:async () => ({id:'fixture-actor',spaceIds:['one']})});

  const connected = await browser.newPage();
  connected.on('pageerror', error => errors.push(error.message));
  await connected.goto(url + 'connected');
  await connected.evaluate(async endpoint => {
    const mount = window.DancingAI.mount({endpoint,mode:'html',frames:false,initiallyOpen:true});
    await mount.ready;
  }, url);
  await connected.waitForFunction(() => window.dancingai?.discover?.().page?.webMcp === 'ready' &&
    window.dancingai.page.describe({method:'feedback.readConversation'}).operations[0].availability.status === 'available');
  const onService = (method, input) => invoke(connected, 'dancingai_call', {method, input});
  const original = (await onService('notes.read', {})).result;
  const appended = (await onService('notes.appendText', {requestId:'webmcp-submit-draft',expected:original.version,text:'Disposable WebMCP feedback'})).result;
  assert.equal(appended.state, 'accepted');
  const submission = {requestId:'webmcp-submit-once',expected:appended.version};
  const submit = await invoke(connected, 'dancingai_prepare', {method:'notes.submission.submit',register:true});
  assert.equal(submit.result.tool.status, 'registered');
  const sent = await invoke(connected, submit.result.tool.name, submission);
  assert.equal(sent.result.state, 'saved', JSON.stringify(sent));
  assert.deepEqual(await onService('notes.submission.submit', submission), sent);
  const originalConversation = await onService('feedback.readConversation', {spaceId:'one',conversationId:sent.result.conversationIds[0]});
  assert(originalConversation.ok && originalConversation.result.ok, JSON.stringify(originalConversation));
  assert.equal(originalConversation.result.value.members.items.length, 1);
  assert.equal(submissions, 1);
  assert.deepEqual(errors, []);
  console.log(`WebMCP: discovered ${ids.length} methods, typed/generic reads and writes, original receipt, visible panel, navigation, disposal and SQLite feedback readback passed.`);
} finally {
  await fallback?.close();
  await browser?.close();
  await binding?.dispose();
  await new Promise(resolve => server.close(resolve));
  await feedback?.close();
  if (fixtureDirectory) await rm(fixtureDirectory, {recursive:true,force:true});
}
