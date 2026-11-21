/** Real isolated examples: capture on selection, retain frozen facts/bytes, and automatically read saved images. */
import assert from 'node:assert/strict';
import {cp, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {createRequire} from 'node:module';
import {attachTarget} from '../../../apps/browser/test/cdp-target.mjs';
import {createExampleFixture, chromium, expect, repository, readJson, writeJson, settleExamplePage} from './product-usability-fixture.mjs';

const live = false; // This runner always owns disposable projects; no writes to daily examples.
const {selectors} = createRequire(join(repository, 'apps/browser/package.json'))('@playwright/test');
await selectors.register('pagev2', () => ({
  query(_root, selector) {return globalThis.exampleClosedRoots?.find(root => root.host.isConnected && root.querySelector('.dv-shell'))?.querySelector(selector) ?? null;},
  queryAll(_root, selector) {return [...(globalThis.exampleClosedRoots?.find(root => root.host.isConnected && root.querySelector('.dv-shell'))?.querySelectorAll(selector) ?? [])];},
}));
const fixture = live ? undefined : await createExampleFixture('selection-preview');
const evidence = fixture?.evidence ?? resolve(process.env.EXAMPLES_EVIDENCE);
if (live) await mkdir(evidence);
await cp(import.meta.filename, join(evidence, 'driver.mjs'));
const report = fixture?.report ?? {mode: 'live-read-only', checks: [], errors: [], userProfilesModified: false};
let chrome, panel, cdp, profile, failure;
const v = (page, selector) => page.locator('pagev2=' + selector);
const button = (page, text) => v(page, 'button').filter({visible: true}).filter({hasText: new RegExp('^' + text + '$')});
const panelClick = async text => {
  const found = `[...document.querySelectorAll('button')].find(el=>el.checkVisibility()&&!el.disabled&&el.textContent.trim()===${JSON.stringify(text)})`;
  await panel.wait(found, text); await panel.evaluate(found + '.click()');
};
const panelInput = (selector, value) => panel.evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});const proto=el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
async function shot(page, name) {
  await page.screenshot({path: join(evidence, name + '.png')});
  await writeJson(join(evidence, name + '.json'), {url: page.url(), page: await page.locator('body').innerText(),
    tools: await v(page, '.dv-shell').innerText(), object: await v(page, '.dv-object-title').allTextContents()});
}
async function panelShot(name) {
  await panel.screenshot(join(evidence, name + '.png'));
  await writeFile(join(evidence, name + '.txt'), await panel.evaluate('document.body.innerText'));
}
async function retained(api, origin, projectId, texts) {
  const directory = api.createProjectDirectoryClient({origin}), admitted = await directory.get(projectId);
  const transport = api.projectTransport(admitted, origin, (input, init) => {const request = new Request(input, init); request.headers.set('Origin', origin); return fetch(request);});
  const reader = await api.openPageReviewClient(transport);
  let records;
  await expect.poll(async () => {
    records = [];
    const sessions = await reader.listRetainedSessions({limit: 20});
    for (const session of sessions.sessions) {
      const listed = await reader.listRetainedIssues({retainedSessionId: session.sessionId, limit: 20});
      for (const issue of listed.issues.filter(item => texts.includes(item.content))) {
        const result = await reader.readRetainedTrace({retainedSessionId: session.sessionId, issueId: issue.id, expectedRevision: issue.revision});
        records.push(result.trace.issue);
      }
    }
    return texts.every(text => records.filter(issue => issue.annotation.content === text).length === 1);
  }, {timeout: 15000}).toBe(true);
  return records;
}

try {
  let deployment, origin;
  if (live) {
    deployment = await readJson(join(repository, 'examples/harness/.local/deployment.json')); origin = deployment.serverOrigin;
    profile = await mkdtemp(join(repository, 'examples/harness/.local/v2-live-chrome-'));
    chrome = await chromium.launchPersistentContext(profile, {headless: false, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', viewport: null,
      args: ['--enable-unsafe-extension-debugging', '--disable-background-networking', '--window-size=1440,1000'], ignoreDefaultArgs: ['--disable-extensions']});
    await chrome.addInitScript(() => {
      const original = Element.prototype.attachShadow; globalThis.exampleClosedRoots = [];
      Element.prototype.attachShadow = function(options) {const root = original.call(this, options); if (options.mode === 'closed') exampleClosedRoots.push(root); return root;};
    });
    chrome.on('page', page => page.on('pageerror', error => report.errors.push({url: page.url(), message: error.message})));
  } else ({deployment, origin, chrome} = await fixture.start({extension: true}));
  chrome.setDefaultTimeout(20000);
  cdp = await chrome.browser().newBrowserCDPSession();
  const artifact = resolve(process.env.EXAMPLES_BROWSER_ARTIFACT ?? join(repository, 'examples/extensions/browser/dist'));
  assert.equal((await readJson(join(artifact, 'manifest.json'))).name, 'DancingAI v2');
  const extension = await cdp.send('Extensions.loadUnpacked', {path: artifact});
  report.extension = {id: extension.id, artifact, provenance: await readJson(join(artifact, 'example-provenance.json'), null)};
  report.adoption = [];
  for (const project of deployment.projects) {
    const page = await chrome.newPage(), component = project.key === 'admin' ? 'Orders' : 'ArticleReader';
    await page.goto(project.website + (project.key === 'admin' ? '/tasks' : '/'));
    await page.getByRole('button', {name: '打开页面工具', exact: true}).waitFor();
    await settleExamplePage(page, project.key);
    await page.bringToFront();
    const tab = (await cdp.send('Target.getTargets', {filter: [{type: 'tab', exclude: false}, {exclude: true}]})).targetInfos.find(target => target.url === page.url());
    assert(tab); await cdp.send('Extensions.triggerAction', {id: extension.id, targetId: tab.targetId});
    let target;
    await expect.poll(async () => !!(target = (await cdp.send('Target.getTargets')).targetInfos.find(item => item.url === `chrome-extension://${extension.id}/sidepanel/index.html`))).toBe(true);
    await panel?.close(); panel = await attachTarget(cdp, target.targetId);
    await panel.wait('document.querySelector(".v2")', 'v2 panel');
    const current = await panel.evaluate(`chrome.runtime.sendMessage({channel:'harness:local-server/1',operation:'state'})`);
    if (current.state?.status !== 'ready' || current.state?.preferences.origin !== origin) {
      await panel.click('[aria-label="连接与设置"]');
      await panelInput('.v2-settings input[type="url"]', origin);
      await panel.evaluate('document.querySelector(".v2-settings form").requestSubmit()');
      await panelClick('返回工作区');
    }
    await expect.poll(async () => (await panel.evaluate(`chrome.runtime.sendMessage({channel:'harness:local-server/1',operation:'state'})`)).state.page?.binding.projectId, {timeout: 30000}).toBe(project.projectId);
    await panel.wait('document.querySelector(".v2-context").textContent.includes("Runtime 在线")', 'admitted Runtime');
    await panel.send('Emulation.setDeviceMetricsOverride', {width: 320, height: 800, deviceScaleFactor: 1, mobile: false});
    await panel.evaluate(`(()=>{globalThis.previewWire=[];globalThis.clicks=[];if(globalThis.previewHooked)return;globalThis.previewHooked=true;document.addEventListener("click",event=>clicks.push({text:event.target.closest("button")?.textContent,trusted:event.isTrusted,path:event.composedPath().map(x=>x.tagName).filter(Boolean)}),true);const original=chrome.runtime.sendMessage.bind(chrome.runtime);chrome.runtime.sendMessage=async(message,...args)=>{const selected=message?.type==='dancingai.sidepanel.inspection-feature.request'&&message.command?.method==='capture_review_preview'||message?.type==='dancingai.sidepanel.workflow.request'&&['create','submission'].includes(message.action);if(!selected)return original(message,...args);const value=await original(message,...args);previewWire.push({message:structuredClone(message),value:structuredClone(value)});return value;};})()`);
    await panel.click('#v2-tab-inspect');
    await panel.wait('document.querySelectorAll(".inspect-tree-name").length>0', 'actual component tree');
    await panelClick('在页面上点选');
    const selected = project.key === 'admin' ? page.locator('[data-sidebar="group-label"]').filter({hasText: 'Other'}) : page.locator('.article-reader h2');
    await selected.click();
    await panel.wait('document.querySelector(".selection-preview .selection-image-grid img")', 'selected image before feedback');
    await panel.wait('!document.querySelector(".selection-preview button").disabled', 'capture finished');
    const captured = await panel.evaluate('previewWire.find(entry=>entry.message.command?.method==="capture_review_preview").value.result.preview');
    assert(captured, 'Actual canonical preview response');
    if(project.key==='reading-room') assert.equal(captured.facts.state.status,'captured','ArticleReader named state available before editing');
    const images = captured.screenshots.filter(image => image.status === 'captured');
    assert.deepEqual(images.map(image => image.role), ['component', 'parent', 'page']);
    assert(images[1].width * images[1].height >= images[0].width * images[0].height);
    assert.equal(await panel.evaluate('previewWire.filter(entry=>entry.message.action==="create").length'), 0);
    await panelShot(project.key + '-selected-preview');
    await writeJson(join(evidence, project.key + '-preview.json'), captured);
    for (const image of images) await writeFile(join(evidence, project.key + '-' + image.role + (image.mimeType === 'image/png' ? '.png' : '.webp')), Buffer.from(image.base64, 'base64'));
    if (project.key === 'admin') await selected.evaluate(element => {element.textContent = 'Changed after selection';});
    else await page.locator('.article-reader textarea').fill('Changed after selection');
    await panelClick('对此组件评论');
    const text = `${project.key} selection-time evidence kept after live change`;
    await panelInput('.inspect-label textarea', text);
    await panel.evaluate(`(()=>{const canvas=document.createElement('canvas');canvas.width=120;canvas.height=1800;const ctx=canvas.getContext('2d');ctx.fillStyle='#6366f1';ctx.fillRect(0,0,120,1800);ctx.fillStyle='white';ctx.fillText('Reference',10,30);const bytes=Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]),c=>c.charCodeAt(0));const dt=new DataTransfer();dt.items.add(new File([bytes],'tall-reference.png',{type:'image/png'}));dt.items.add(new File([bytes],'second-reference.png',{type:'image/png'}));const input=document.querySelector('.inspect-references input[type="file"]');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await panel.wait('document.querySelectorAll(".inspect-references summary img").length===2', 'two reference images');
    assert.equal(await panel.evaluate('document.querySelectorAll(".inspect-gap-consent input").length'),0);
    await panelClick('保存意见');
    await panel.wait('document.querySelector(".inspect-success")?.textContent.includes("检查意见已保存")', 'saved frozen evidence');
    assert.equal(await panel.evaluate('previewWire.filter(entry=>entry.message.command?.method==="capture_review_preview").length'), 1);
    const records = await retained(fixture.api, origin, project.projectId, [text]), issue = records[0];
    assert.equal(issue.previewId, captured.id);
    assert.deepEqual(issue.previewFacts, captured.facts, 'Saved state/visual/timeline equal selection-time facts');
    assert.equal(issue.evidence.screenshot.status, 'captured');
    assert.deepEqual(issue.evidence.screenshot.references.map(ref=>ref.role), ['component', 'parent', 'page']);
    const admitted = await fixture.api.createProjectDirectoryClient({origin}).get(project.projectId);
    const reader = await fixture.api.openPageReviewClient(fixture.api.projectTransport(admitted, origin));
    for (const ref of issue.evidence.screenshot.references) {
      const image = await reader.readRetainedScreenshot({retainedSessionId: issue.scope.sessionId,issueId: issue.id,expectedRevision: issue.revision,referenceId: ref.id});
      const original = images.find(image => image.role === ref.role);
      assert.equal(image.status, 'found'); assert.equal(image.base64, original.base64); assert.equal(image.capturedAt, original.capturedAt);
    }
    assert.equal(issue.referenceImages.length,2);
    await writeJson(join(evidence, project.key + '-retained.json'), issue);
    const workbench = await chrome.newPage();
    await workbench.goto(`${origin}/#/projects/${project.projectId}/observations?` + new URLSearchParams({view:'history',session:issue.scope.sessionId,issue:issue.id,version:String(issue.revision)}));
    await workbench.getByText(text,{exact:true}).first().waitFor();
    await fixture.checkpoint(workbench, project.key + '-workbench-original-record');
    await workbench.close(); await page.bringToFront();

    await panelClick('查看意见与讨论');
    await panel.wait('document.querySelector(".op-row")?.textContent.includes("selection-time")', 'saved opinion in original project');
    await panel.click('.op-row');
    await panel.wait('document.querySelectorAll(".op-detail .v2-image-thumbnail").length===5', 'screenshots and references load by default');
    assert(await panel.evaluate('[...document.querySelectorAll(".op-detail .v2-image-thumbnail img")].every(image=>image.getBoundingClientRect().height<=180&&image.getBoundingClientRect().width<=innerWidth)'));
    assert(await panel.evaluate('document.documentElement.scrollWidth<=innerWidth'));
    await panelShot(project.key + '-opinion-images');
    await panel.click('.op-detail .v2-image-thumbnail');
    await panel.wait('document.querySelector("dialog[open]")', 'image detail');
    await panelShot(project.key + '-image-detail');
    await panel.send('Input.dispatchKeyEvent', {type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await panel.send('Input.dispatchKeyEvent', {type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await panel.wait('!document.querySelector("dialog[open]")', 'image closed with Escape');
    await panel.wait('document.activeElement.classList.contains("v2-image-thumbnail")', 'focus restored after native close event');
    await panel.evaluate(`document.querySelector(${JSON.stringify('.op-detail section[aria-label="保存的图片"] details')}).open=false`);
    await panel.wait('!document.querySelector(".op-detail .v2-image-thumbnail").checkVisibility()', 'images collapsed');
    report.checks.push(`${project.key}: selected component/parent/page + data before create, live change, exactly original bytes/times retained; five saved thumbnails automatic/bounded, detail Escape/focus and collapse`);
    await panel.click('#v2-tab-feedback'); await panelClick('写下一条');
    await page.close();
  }
  assert.deepEqual(report.errors, []);
} catch (error) {
  failure = error;
  if (panel) { await panelShot('failure-panel').catch(() => {}); await writeJson(join(evidence,'failure-clicks.json'),await panel.evaluate('globalThis.clicks')).catch(()=>{}); }
  if (chrome) for (const [index, page] of chrome.pages().entries()) await shot(page, 'failure-page-' + index).catch(() => {});
} finally {
  await panel?.close().catch(() => {});
  if (fixture) await fixture.finish(failure);
  else {
    await chrome?.close(); if (profile) await rm(profile, {recursive: true, force: true});
    report.status = failure ? 'failed' : 'passed'; if (failure) report.error = failure.stack;
    report.cleanup = {chromeClosed: true, disposableProfileRemoved: true, managedServicesRetained: true};
    await writeJson(join(evidence, 'result.json'), report);
    console.log(JSON.stringify({status: report.status, evidence, error: report.error}));
    if (failure) process.exitCode = 1;
  }
}
