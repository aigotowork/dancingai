/** Verify the packaged current entry in a disposable MV3 profile without any business owner or write. */
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, cp, readFile, writeFile, rm, realpath} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {chromium, expect} from '@playwright/test';
import {attachTarget} from '../cdp-target.mjs';

const artifact = resolve(process.env.BROWSER_CURRENT_ARTIFACT ?? '');
const evidence = process.env.BROWSER_CURRENT_EVIDENCE;
if (!process.env.BROWSER_CURRENT_ARTIFACT || !evidence) throw Error('Supply BROWSER_CURRENT_ARTIFACT and a new BROWSER_CURRENT_EVIDENCE directory');
await mkdir(evidence, {recursive: false});
const stage = await realpath(await mkdtemp(join(tmpdir(), 'page-first-browser-')));
const channels = ['harness:journeyx-workspace/1', 'harness:journeyx-recording/1', 'harness:journeyx-story-control/1', 'harness:journeyx-execution/1', 'harness:journeyx-handoff/1', 'harness:file-feedback/1'];
const checks = [], errors = [], requests = [];
let context, panel, server, result;
try {
  await cp(artifact, join(stage, 'extension'), {recursive: true});
  server = createServer((request, response) => {
    requests.push({method: request.method, url: request.url});
    response.writeHead(200, {'content-type': 'text/html; charset=utf-8'});
    response.end('<!doctype html><title>Page-first Browser</title><h1>Plain original Document</h1><button>Inert button</button>');
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  context = await chromium.launchPersistentContext(join(stage, 'profile'), {executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: false, viewport: null,
    args: ['--enable-unsafe-extension-debugging', '--disable-background-networking'], ignoreDefaultArgs: ['--disable-extensions']});
  const cdp = await context.browser().newBrowserCDPSession();
  const extension = await cdp.send('Extensions.loadUnpacked', {path: join(stage, 'extension')});
  const extensionOrigin = `chrome-extension://${extension.id}`;
  const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message)); await page.goto(origin);
  await expect.poll(() => context.serviceWorkers().some(worker => worker.url().startsWith(extensionOrigin))).toBe(true);
  let worker = context.serviceWorkers().find(worker => worker.url().startsWith(extensionOrigin));
  await expect.poll(() => worker.evaluate(() => chrome.action.onClicked.hasListeners())).toBe(true);
  const tab = (await cdp.send('Target.getTargets', {filter: [{type: 'tab', exclude: false}, {exclude: true}]})).targetInfos.find(target => target.url === page.url());
  assert(tab); await cdp.send('Extensions.triggerAction', {id: extension.id, targetId: tab.targetId});
  let panelTarget;
  await expect.poll(async () => !!(panelTarget = (await cdp.send('Target.getTargets')).targetInfos.find(target => target.url === `${extensionOrigin}/sidepanel/index.html`))).toBe(true);
  panel = await attachTarget(cdp, panelTarget.targetId);
  panel.on('Runtime.exceptionThrown', error => errors.push(JSON.stringify(error))); await panel.send('Runtime.enable');
  await panel.wait('document.querySelector(".v2")', 'current v2 shell');
  const send = message => panel.evaluate(`chrome.runtime.sendMessage(${JSON.stringify(message)}).then(value=>value??null,()=>null)`);
  for (const channel of channels.slice(0, -1)) assert.equal(await send({channel, operation: 'state'}), null, channel);
  const feedback = await send({channel: channels.at(-1), operation: 'state'});
  assert.equal(feedback.ok, true); assert(feedback.state.workerId); assert.equal(feedback.state.session, undefined);
  assert.equal(await panel.evaluate(`!!document.querySelector('[aria-label="打开场景工具"]')`), false);
  checks.push('All five retired JourneyX channels have no responder; file Feedback retains its ungranted state; no scene-tools entry is mounted.');
  for (const channel of ['harness:journey/1', 'harness:unrelated-test/1']) assert.equal(await send({channel, operation: 'state'}), null);
  const connection = await send({type: 'dancingai.connection.request', action: 'snapshot', requestId: 'inspection-read'});
  assert.equal(connection.type, 'dancingai.connection.result');
  const registry = await send({type: 'dancingai.sidepanel.targets.request', action: 'snapshot', requestId: 'registry-read'});
  assert.equal(registry.type, 'dancingai.sidepanel.targets.result'); assert.equal(registry.state.registry.targets.length, 0);
  checks.push('Original unchannelled Inspection connection and registry reads retain their own responder; native action does not fabricate a Runtime.');
  const pageMessages = await worker.evaluate(async channels => {
    const tabs = await chrome.tabs.query({}); const tab = tabs.find(value => value.url?.includes('127.0.0.1'));
    return chrome.scripting.executeScript({target: {tabId: tab.id, frameIds: [0]}, func: async values => Promise.all(values.map(async channel => {
      try {return await chrome.runtime.sendMessage({channel, operation: 'state'}) ?? null;} catch {return null;}
    })), args: [channels]});
  }, channels);
  assert.deepEqual(pageMessages[0].result, channels.map(() => null));
  checks.push('Actual page content sender receives no JourneyX or file Feedback authority.');
  for (const id of ['opinions', 'inspect', 'feedback']) await panel.click(`#v2-tab-${id}`);
  await panel.click('[aria-label="连接与设置"]');
  assert.equal(await panel.evaluate(`document.body.innerText.includes('Journey')`), false);
  await panel.click('[aria-label="连接与设置"]');
  await panel.send('Emulation.setDeviceMetricsOverride', {width: 384, height: 900, deviceScaleFactor: 1, mobile: false});
  const semantic = await panel.evaluate(`({text:document.body.innerText, width:innerWidth, overflow:document.documentElement.scrollWidth>innerWidth, tabs:[...document.querySelectorAll('[role=tab]')].map(e=>e.textContent)})`);
  assert.equal(semantic.overflow, false);
  await writeFile(join(evidence, 'current-scene.json'), JSON.stringify(semantic, null, 2));
  await panel.screenshot(join(evidence, 'current-scene.png'));
  await page.reload();
  const observer = await worker.evaluate(async () => {
    const tabs = await chrome.tabs.query({}); const tab = tabs.find(value => value.url?.includes('127.0.0.1'));
    return chrome.scripting.executeScript({target: {tabId: tab.id, frameIds: [0]}, func: () => !!globalThis.__journeyxObservation});
  });
  assert.equal(observer[0].result, false);
  checks.push('Feedback/discussion/Inspection/settings navigation works without Journey; page reload installs no recording observer; 384px workspace has no horizontal overflow.');
  const storage = await worker.evaluate(async () => ({local: await chrome.storage.local.get(null), session: await chrome.storage.session.get(null)}));
  assert(!JSON.stringify(storage).includes('token')); assert(!JSON.stringify(storage).includes('grant'));
  assert(requests.every(request => request.method === 'GET'));
  assert.equal(errors.length, 0, errors.join('\n'));
  result = {status: 'passed', artifact, extensionId: extension.id, origin, feedback, storage, checks, requests, errors,
    boundary: 'No invitations, business service, Run, Issue, Annotation, capture or submit. Actual Document proof/effect races remain covered by original controlled Worker checks.'};
} catch (error) {
  result = {status: 'failed', error: error.stack ?? String(error), checks, requests, errors}; process.exitCode = 1;
} finally {
  await panel?.close().catch(() => {}); await context?.close();
  if (server?.listening) await new Promise(done => server.close(done));
  await rm(stage, {recursive: true, force: true});
  result = {...result, cleanup: {profileAndCopiedArtifactRemoved: stage, ownedChromeClosed: true, ownedServerClosed: true}};
  await writeFile(join(evidence, 'result.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
}
