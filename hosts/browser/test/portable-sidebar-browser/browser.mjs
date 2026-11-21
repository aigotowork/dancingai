/** Native Sidebar presentation only. Invoke after the controller adopts the final artifact. */
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdir, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium, expect} from '@playwright/test';
import {createFeedback} from '@dancingai/feedback/node';
import {createContextService} from '@dancingai/inspection-contracts/context';
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';
import {createFeedbackServiceBinding} from '@dancingai/api/feedback/node';
import {createContextBinding} from '@dancingai/api/context/node';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {attachTarget} from '../cdp-target.mjs';

assert(process.env.BROWSER_SIDEBAR_ARTIFACT, 'Select the controller-adopted final MV3 artifact.');
assert(process.env.BROWSER_SIDEBAR_EVIDENCE, 'Select a new empty evidence directory.');
const artifact = resolve(process.env.BROWSER_SIDEBAR_ARTIFACT);
const evidence = resolve(process.env.BROWSER_SIDEBAR_EVIDENCE);
const captureInput = resolve(process.env.BROWSER_SIDEBAR_CAPTURE_INPUT ?? fileURLToPath(new URL('../../../../.artifacts/portable-context-browser-attempt-10/ordinary-local-bundle.json', import.meta.url)));
const manifest = JSON.parse(await readFile(join(artifact, 'manifest.json'), 'utf8'));
const prior = JSON.parse(await readFile(captureInput, 'utf8')).references[0];
// Reuse an actual accepted frozen observation; this scene does not recapture its old Document.
const capture = {snapshot: prior.context, ...(prior.structure ? {structure: prior.structure} : {})};
await mkdir(evidence, {recursive: true}); assert.deepEqual(await readdir(evidence), [], 'Preserve prior attempts.');
const temporary = await mkdtemp(join(tmpdir(), 'portable-sidebar-'));
const widths = [320, 384, 480], checks = [], checkpoints = [], errors = [], outsideRequests = [], mutations = [], contextImports = [];
const credential = 'portable-sidebar-disposable-' + Date.now();
const serverId = 'portable-sidebar-acceptance', spaceId = 'sidebar';
const spaceName = '临时侧栏验收空间 · 保留原反馈、讨论和已保存上下文的完整身份';
const feedbackTitle = '窄侧栏中的原反馈标题：连接设置、讨论和已保存上下文应当保持清晰可读';
const feedbackBody = 'Original Sidebar feedback.\n\n' + Array.from({length: 10}, (_, i) => `原反馈段落 ${i + 1}：用户可以滚动内容，固定工具栏和导航保持可用。`).join('\n\n');
const replyBody = 'Native Sidebar reply: exactly one original discussion response.';
const fixture = createServer((_request, response) => {
  response.setHeader('content-type', 'text/html; charset=utf-8');
  response.end('<!doctype html><title>Disposable Sidebar subject</title><style>body{font:18px system-ui;margin:40px}</style><h1>Temporary Sidebar acceptance</h1><button id="subject">Original local page</button>');
});
let context, cdp, workerGuard, sidebar, page, api, owner, origin, extensionOrigin, client, retained, originalFeedbackId;
let fixtureStarted = false, step = 'prepare', releaseDiscovery, gateDiscovery = false, pendingDiscovery = false;
let lastCompletedState;
const observedRequests = new WeakSet();
const json = (name, value) => writeFile(join(evidence, name + '.json'), JSON.stringify(value, null, 2));
const state = async () => lastCompletedState = (await sidebar.evaluate(`chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})`)).state;
const labelSelector = label => `[aria-label=${JSON.stringify(label)}]`;
const control = label => `[...document.querySelectorAll('button,[role="tab"]')].find(el=>(el.getAttribute('aria-label')===${JSON.stringify(label)}||el.textContent.trim()===${JSON.stringify(label)})&&!el.disabled&&el.checkVisibility())`;
async function pointer(expression) {
  await sidebar.wait(expression, 'native visible control');
  const point = await sidebar.evaluate(`(()=>{const el=${expression};el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  const hit = await sidebar.evaluate(`(()=>{const el=${expression};return el===document.elementFromPoint(${point.x},${point.y})||el.contains(document.elementFromPoint(${point.x},${point.y}))})()`);
  assert(hit, 'The actual native control is reachable at its pointer point.');
  await sidebar.send('Input.dispatchMouseEvent', {type: 'mousePressed', button: 'left', clickCount: 1, ...point});
  await sidebar.send('Input.dispatchMouseEvent', {type: 'mouseReleased', button: 'left', clickCount: 1, ...point});
}
const click = label => pointer(control(label));
async function key(key, code, windowsVirtualKeyCode, modifiers = 0, commands) {
  await sidebar.send('Input.dispatchKeyEvent', {type:'rawKeyDown',key,code,windowsVirtualKeyCode,modifiers,...(commands?{commands}:{})});
  await sidebar.send('Input.dispatchKeyEvent', {type:'keyUp',key,code,windowsVirtualKeyCode,modifiers});
}
async function fill(label, text) {
  await pointer(`document.querySelector(${JSON.stringify(labelSelector(label))})`);
  await key('a', 'KeyA', 65, process.platform === 'darwin' ? 4 : 2, ['selectAll']);
  await sidebar.send('Input.insertText', {text});
}
async function selectSpace(value) {
  const select = labelSelector('反馈空间');
  const options = await sidebar.evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(select)});return{current:el.selectedIndex,target:[...el.options].findIndex(option=>option.value===${JSON.stringify(value)})}})()`);
  assert(options.target >= 0); await pointer(`document.querySelector(${JSON.stringify(select)})`);
  // The platform popup does not consume this target's CDP keys (preserved attempts2/3).
  // Supply this one form value through its original HTML change handler; other actions use pointer input.
  await key('Escape', 'Escape', 27);
  const selection = await sidebar.evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(select)});Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return{active:document.activeElement===el,index:el.selectedIndex,value:el.value}})()`);
  await json('native-space-selection-' + value,{options,selection,driver:'Pointer focus; original HTML select input/change handler. This does not verify native popup keyboard delivery.'});
  await expect.poll(async () => (await state()).spaceId).toBe(value);
}
async function checkpoint(name, width, bitmap = true) {
  await sidebar.send('Emulation.setDeviceMetricsOverride', {width, height: 900, deviceScaleFactor: 1, mobile: false});
  const scrollPoint = await sidebar.evaluate(`(()=>{const el=document.querySelector('.v2-content'),r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,offset:el.scrollTop}})()`);
  if (scrollPoint.offset > 0) await sidebar.send('Input.dispatchMouseEvent', {type:'mouseWheel',x:scrollPoint.x,y:scrollPoint.y,deltaX:0,deltaY:-scrollPoint.offset});
  await expect.poll(() => sidebar.evaluate(`document.querySelector('.v2-content').scrollTop`)).toBe(0);
  await sidebar.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
  const observation = await sidebar.evaluate(`(()=>{
    const box=el=>{const r=el.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height}};
    const task=document.querySelector('.v2-content'),header=document.querySelector('.v2-header'),nav=document.querySelector('[aria-label="反馈与上下文"]');
    return{width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,body:document.body.innerText,
      header:header&&box(header),navigation:nav&&box(nav),tasks:[...document.querySelectorAll('.v2-content')].map(box),
      taskScroll:task&&{height:task.clientHeight,scrollHeight:task.scrollHeight,overflow:getComputedStyle(task).overflowY},
      fields:[...document.querySelectorAll('.hui-field input,.hui-field select')].filter(el=>el.checkVisibility()).map(el=>({label:el.getAttribute('aria-label'),box:box(el),field:box(el.closest('.hui-field'))})),
      controls:[...document.querySelectorAll('button,input,textarea,select,[role="tab"]')].filter(el=>el.checkVisibility()).map(el=>({role:el.getAttribute('role')||el.localName,label:el.getAttribute('aria-label')||el.textContent.trim(),disabled:el.disabled,box:box(el)}))};
  })()`);
  assert.equal(observation.width, width); assert(observation.documentWidth <= width, name + ': no horizontal document overflow.');
  assert.equal(observation.tasks.length, 1, 'One task scrolling area.');
  for (const field of observation.fields) assert(field.box.width >= field.field.width - 3, field.label + ': full-width shared Field control.');
  for (const item of observation.controls.filter(item=>item.box.width>0)) assert(item.box.x >= -1 && item.box.x + item.box.width <= width + 1, name + ': bounded control ' + item.label);
  // The state operation deliberately awaits an in-flight connect. Do not deadlock the held loading scene.
  const projected = gateDiscovery ? lastCompletedState : await state();
  const entry = {step, name, width, bitmap, observation, scopeObservation:gateDiscovery?'last completed state before the original pending connect':'current native state', scope: {connected:projected.connected,origin:projected.origin,spaceId:projected.spaceId,scope:projected.scope}};
  checkpoints.push({name,width,bitmap}); await json(name + '-' + width, entry);
  await json(name + '-' + width + '-ax', await sidebar.send('Accessibility.getFullAXTree'));
  if (bitmap) {
    const layout = async () => ({metrics:await sidebar.send('Page.getLayoutMetrics'),dom:await sidebar.evaluate(`(()=>{
      const selectors=['.v2','.service-header','.v2-content','.service-settings','.service-connection-summary','.service-card'];
      const properties=['display','position','flex','flexDirection','alignItems','alignContent','justifyContent','gridTemplateRows','minHeight','height','margin','padding','overflow','overscrollBehavior','transform'];
      const entries=selectors.map(selector=>({selector,nodes:[...document.querySelectorAll(selector)].slice(0,3).map(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return{box:{x:r.x,y:r.y,width:r.width,height:r.height},scrollTop:el.scrollTop,scrollHeight:el.scrollHeight,style:Object.fromEntries(properties.map(key=>[key,s[key]]))}})}));
      const rules=[];for(const sheet of document.styleSheets){try{for(const rule of sheet.cssRules){if(rule.selectorText&&selectors.some(selector=>rule.selectorText.includes(selector)))rules.push({href:sheet.href,selector:rule.selectorText,css:rule.style.cssText})}}catch{}}
      return{entries,rules,visualViewport:window.visualViewport&&{offsetTop:visualViewport.offsetTop,offsetLeft:visualViewport.offsetLeft,pageTop:visualViewport.pageTop,pageLeft:visualViewport.pageLeft,width:visualViewport.width,height:visualViewport.height,scale:visualViewport.scale},window:{innerWidth,innerHeight,outerWidth,outerHeight,scrollX,scrollY,devicePixelRatio}};
    })()`)});
    const before=await layout();await sidebar.screenshot(join(evidence,name+'-'+width+'.png'));const after=await layout();
    await json(name+'-'+width+'-paint',{resetWheel:scrollPoint.offset>0?{deltaY:-scrollPoint.offset}:null,before,after});
  }
}
async function widthSet(name, allBitmaps = true) {for (const width of widths) await checkpoint(name, width, allBitmaps || width === 320);}
async function taskScrollProof() {
  const before = await sidebar.evaluate(`(()=>{const task=document.querySelector('.v2-content'),header=document.querySelector('.v2-header');const r=task.getBoundingClientRect();return{top:header.getBoundingClientRect().top,scroll:task.scrollTop,height:task.clientHeight,extent:task.scrollHeight,x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  assert(before.extent > before.height, 'Long original feedback exercises the task scroll.');
  await sidebar.send('Input.dispatchMouseEvent', {type:'mouseWheel',x:before.x,y:before.y,deltaX:0,deltaY:600});
  await expect.poll(() => sidebar.evaluate(`document.querySelector('.v2-content').scrollTop`)).toBeGreaterThan(before.scroll);
  assert.equal(await sidebar.evaluate(`document.querySelector('.v2-header').getBoundingClientRect().top`), before.top);
  await json('native-task-scroll', {before, after:await sidebar.evaluate(`document.querySelector('.v2-content').scrollTop`)});
}

try {
  const root = join(temporary, 'workspace'); await mkdir(join(root, 'contexts'), {recursive:true}); await mkdir(join(root, 'other', 'contexts'), {recursive:true});
  owner = await createFeedback({cwd:root,workspaceRoot:root,configFile:false,storage:{kind:'files'}});
  const seeded = await owner.createAnnotation({directory:'.',draft:{metadata:{schema:'feedback-annotation',status:'open',title:feedbackTitle,target:{kind:'directory',ref:'.'}},content:feedbackBody}});
  assert(seeded.ok); originalFeedbackId = seeded.value.address;
  assert((await owner.createReply({to:originalFeedbackId,content:'Original prior discussion.'})).ok);
  const contexts = createContextService({resources:owner,directory:'contexts'});
  try {retained = await contexts.importCapture({capture}); assert.equal(retained.state,'saved');}
  finally {contexts.stopAdmission(); await contexts.whenDrained();}
  await json('fixture', {captureInput, capture, reference:retained.reference, originalFeedbackId, expectedReply:replyBody, expectedStatus:'resolved', widths});

  fixture.listen(0,'127.0.0.1'); await once(fixture,'listening'); fixtureStarted = true;
  const fixtureOrigin = `http://127.0.0.1:${fixture.address().port}`;
  context = await chromium.launchPersistentContext(join(temporary,'chrome'), {
    executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:false,
    viewport:{width:1440,height:1000},deviceScaleFactor:1,args:['--enable-unsafe-extension-debugging','--disable-background-networking','--no-proxy-server'],ignoreDefaultArgs:['--disable-extensions'],
  });
  cdp = await context.browser().newBrowserCDPSession(); const extension = await cdp.send('Extensions.loadUnpacked',{path:artifact});
  extensionOrigin = `chrome-extension://${extension.id}`;
  const actor = async request => {
    const path = new URL(request.url,'http://localhost').pathname, first = !observedRequests.has(request); observedRequests.add(request);
    if (first && /\/feedback-service\/(?:create|reply|status)$/.test(path)) mutations.push({method:request.method,path});
    const admitted = request.headers.origin === extensionOrigin && request.headers.authorization === 'Bearer ' + credential;
    if (admitted && gateDiscovery && path.endsWith('/discovery')) {pendingDiscovery = true; await new Promise(resolve=>{releaseDiscovery=resolve;});}
    return admitted ? {id:'sidebar-actor',spaceIds:[spaceId,'empty']} : undefined;
  };
  const service = createFeedbackServiceBinding({server:{id:serverId,name:'临时 Sidebar 服务'},actor,allowedOrigins:[extensionOrigin],inspection:{clientPath:'/client',contextPath:'/api/v1/context'},
    spaces:[{id:spaceId,name:spaceName,feedback:owner,directory:'.',contextDirectory:'contexts',existingRecords:{access:'read-write'}},
      {id:'empty',name:'空白验收空间',feedback:owner,directory:'other',contextDirectory:'other/contexts',existingRecords:{access:'read-write'}}]});
  const contextBinding = createContextBinding({resources:owner,directory:'contexts',allowedOrigins:[extensionOrigin],authorize:async request=>{
    if (request.method === 'POST' && request.url === '/api/v1/context/import') contextImports.push({method:request.method,path:request.url});
    return request.headers.origin === extensionOrigin && request.headers.authorization === 'Bearer ' + credential;
  }},()=>origin);
  api = await createLocalFeedbackApplication({roots:[{directory:root}],extensionOrigins:[extensionOrigin],feedbackService:service,contextBinding}); origin = await api.start();
  const external = (method,url) => {const address = new URL(url); return ['http:','https:'].includes(address.protocol) && ![origin,fixtureOrigin].includes(address.origin);};
  await context.route('**/*',async route=>{
    const request=route.request(); if(external(request.method(),request.url())) {outsideRequests.push({method:request.method(),url:request.url(),surface:'page'});await route.abort('blockedbyclient');} else await route.continue();
  });
  let worker; await expect.poll(async()=>!!(worker=context.serviceWorkers().find(item=>item.url().startsWith(extensionOrigin+'/'))) && worker.evaluate(()=>chrome.action.onClicked.hasListeners()),{timeout:30000}).toBe(true);
  const target = (await cdp.send('Target.getTargets')).targetInfos.find(item=>item.type==='service_worker'&&item.url===worker.url()); assert(target);
  workerGuard=await attachTarget(cdp,target.targetId);
  workerGuard.on('Fetch.requestPaused',event=>{
    const blocked=external(event.request.method,event.request.url);if(blocked)outsideRequests.push({method:event.request.method,url:event.request.url,surface:'worker'});
    void workerGuard.send(blocked?'Fetch.failRequest':'Fetch.continueRequest',{requestId:event.requestId,...(blocked?{errorReason:'BlockedByClient'}:{})}).catch(error=>errors.push(String(error)));
  });
  await workerGuard.send('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]});
  page=await context.newPage();page.on('pageerror',error=>errors.push(String(error)));await page.goto(fixtureOrigin);await page.bringToFront();
  await context.grantPermissions(['clipboard-read','clipboard-write'],{origin:fixtureOrigin});
  const tab=(await cdp.send('Target.getTargets',{filter:[{type:'tab',exclude:false},{exclude:true}]})).targetInfos.find(item=>item.url===page.url());assert(tab);
  await cdp.send('Extensions.triggerAction',{id:extension.id,targetId:tab.targetId});
  await page.locator('[data-harness-tool-launcher]').getByRole('button',{name:'连接与设置',exact:true}).click();
  let native;await expect.poll(async()=>!!(native=(await cdp.send('Target.getTargets')).targetInfos.find(item=>item.url===extensionOrigin+'/sidepanel/index.html'))).toBe(true);
  sidebar=await attachTarget(cdp,native.targetId);await sidebar.wait(`document.body&&document.querySelector('[aria-label="设置"]')`,'native Sidebar mount');

  step='Disconnected native library and separate Settings';await widthSet('disconnected-library',false);await click('设置');
  await sidebar.wait(`document.querySelector('[aria-label="连接服务表单"]')`,'shared Settings form');await widthSet('settings-disconnected',false);
  step='Original native connect error and pending states';await fill('服务地址',origin+'/');await fill('访问凭据','intentionally-invalid-disposable-credential');await click('连接服务');
  await sidebar.wait(`document.querySelector('[role="alert"]')`,'native rejected connection');await widthSet('settings-error',false);
  await fill('访问凭据',credential);gateDiscovery=true;await click('连接服务');await expect.poll(()=>pendingDiscovery).toBe(true);
  await sidebar.wait(`document.querySelector('[aria-label="连接服务表单"] button[aria-busy="true"]')`,'original connection in progress');
  await widthSet('settings-loading',false);gateDiscovery=false;releaseDiscovery();releaseDiscovery=undefined;
  await expect.poll(async()=>(await state()).connected,{timeout:30000}).toBe(true);
  assert.equal(await sidebar.evaluate(`document.querySelector('[aria-label="访问凭据"]').value`),'');
  assert.equal((await state()).spaceId,undefined);await widthSet('settings-space-required',false);
  await selectSpace('empty');await click('返回内容');await click('上下文');
  await sidebar.wait(`document.querySelector('[aria-label="已保存上下文"]')?.textContent.includes('还没有保存的上下文')`,'other space has no original Context');
  assert.equal(await sidebar.evaluate(`document.querySelectorAll('[aria-label="已保存上下文"] .service-row').length`),0);await widthSet('empty-space',false);
  await click('设置');await selectSpace(spaceId);await widthSet('settings-connected');checks.push('Native Settings error/pending/connected states, full-width Fields, explicit space selection and no Context leakage to the other empty space');
  client=await openFeedbackClient({origin,serverId,headers:{Origin:extensionOrigin,authorization:'Bearer '+credential}});
  const initial=await client.readFeedback({spaceId,feedbackId:originalFeedbackId});assert.equal(initial.record.state,'valid');
  const originalContexts=await client.listContexts({spaceId});assert.equal(originalContexts.items.length,1);
  const originalRoots=(await client.listFeedback({spaceId})).items.map(item=>item.address);

  step='Native Feedback list and original detail at all widths';await click('返回内容');await click('反馈');
  await sidebar.wait(`document.querySelector('[aria-label="反馈列表"] .service-row')?.textContent.includes(${JSON.stringify(feedbackTitle)})`,'original feedback list');await widthSet('feedback-list');
  await pointer(`document.querySelector('[aria-label="反馈列表"] .service-row')`);await sidebar.wait(`document.querySelector('[aria-label="反馈详情"]')?.textContent.includes('Original prior discussion.')`,'original detail and prior discussion');
  await widthSet('feedback-detail');await taskScrollProof();
  step='One native reply and one native status change with independent original readback';
  await fill('回复',replyBody);await click('发送回复');
  await expect.poll(async()=>(await state()).mutation?.result.state,{timeout:20000}).toBe('saved');
  const replyReceipt=(await state()).mutation;assert.equal(replyReceipt.operation,'reply');assert.equal(replyReceipt.input.feedbackId,originalFeedbackId);
  await sidebar.wait(`document.querySelector('[aria-label="讨论"]')?.textContent.includes(${JSON.stringify(replyBody)})`,'saved reply readback');
  const replied=await client.readFeedback({spaceId,feedbackId:originalFeedbackId});
  assert.equal(replied.discussion.responses.items.filter(item=>item.read.state==='valid'&&item.read.record.content===replyBody).length,1);
  assert.deepEqual((await client.lookupRequest({spaceId,requestId:replyReceipt.input.requestId})).result,replyReceipt.result);
  await fill('反馈状态','resolved');await click('更新状态');
  await expect.poll(async()=>(await state()).mutation?.operation==='setStatus'&&(await state()).mutation.result.state==='saved',{timeout:20000}).toBe(true);
  const statusReceipt=(await state()).mutation;assert.equal(statusReceipt.input.feedbackId,originalFeedbackId);
  const revised=await client.readFeedback({spaceId,feedbackId:originalFeedbackId});assert.equal(revised.record.record.metadata.status,'resolved');
  assert.deepEqual((await client.lookupRequest({spaceId,requestId:statusReceipt.input.requestId})).result,statusReceipt.result);
  await json('native-discussion-readback',{replyReceipt,statusReceipt,initial,replied,revised});await checkpoint('feedback-updated',384);checks.push('Exactly one native reply and one native status mutation, original request receipts and exact persisted discussion/status');

  step='Native saved Context collection, original lanes and copied canonical reader';await click('上下文');
  await sidebar.wait(`document.querySelectorAll('[aria-label="已保存上下文"] .service-row').length===1`,'original saved Context');await widthSet('context-list');
  await pointer(`document.querySelector('[aria-label="已保存上下文"] .service-row')`);await sidebar.wait(`document.querySelector('[aria-label="上下文详情"] [aria-label="上下文概览"]')`,'saved Context detail');await widthSet('context-detail');
  await click('快照');await sidebar.wait(`document.querySelector('[aria-label="保存的 HTML 属性"]')`,'original saved snapshot');await checkpoint('context-snapshot',384);
  await click('结构');await sidebar.wait(`document.querySelector('[aria-label="保存的内容结构"]')`,'original saved structure');await checkpoint('context-structure',384);
  await click('复制引用');await sidebar.wait(`document.querySelector('[aria-label="上下文概览"] [role="status"]')?.textContent.includes('已复制')`,'native copied Context reference');
  await page.bringToFront();const copied=await page.evaluate(()=>navigator.clipboard.readText());
  const links=[...copied.matchAll(/https?:\/\/[^\s]+/g)].map(match=>new URL(match[0])).filter(url=>url.origin===origin);
  const summaryUrl=links.find(url=>url.pathname==='/api/v1/context/read'&&!url.searchParams.has('lane'));assert(summaryUrl,'The advertised original reader is actually copied.');
  assert.equal(summaryUrl.searchParams.get('resourceAddress'),retained.reference.resourceAddress);
  const reads=[];
  for(const lane of ['summary','snapshot','structure']){
    const address=new URL(summaryUrl);address.searchParams.set('lane',lane);
    assert(links.some(link=>link.searchParams.get('resourceAddress')===retained.reference.resourceAddress&&(link.searchParams.get('lane')??'summary')===lane));
    const response=await fetch(address,{redirect:'error',headers:{Origin:extensionOrigin,authorization:'Bearer '+credential}});assert.equal(response.status,200);
    const result=await response.json();assert.equal(result.state,'available');assert.deepEqual(result.value,lane==='summary'?retained.reference.summary:lane==='snapshot'?capture.snapshot:capture.structure);reads.push({url:address.href,lane,result});
  }
  await json('saved-context-copy-readback',{copied,reads});
  step='Native saved Context addition stays in its original service/space';await click('添加到反馈');await page.bringToFront();
  const composer=page.locator('html > [data-harness-page-context], body > [data-harness-page-context]');await expect(composer).toBeVisible();
  await expect(composer.getByRole('textbox',{name:'反馈正文',exact:true})).toHaveValue(/\[#1\]/);
  const downloading=page.waitForEvent('download');await composer.getByRole('button',{name:'下载上下文 JSON',exact:true}).click();
  const bundlePath=join(evidence,'saved-context-draft.json');await(await downloading).saveAs(bundlePath);const bundle=JSON.parse(await readFile(bundlePath,'utf8'));
  assert.equal(bundle.references.length,1);const added=bundle.references[0];assert.equal(added.retention.state,'saved');assert.equal(added.retention.reference.resourceAddress,retained.reference.resourceAddress);
  assert.deepEqual(added.retention.reference.service,{serverId,spaceId});assert.equal(new URL(added.retention.reference.readUrl).origin,origin);
  assert.deepEqual(added.context,capture.snapshot);assert.deepEqual(added.structure,capture.structure);
  assert.deepEqual((await client.listContexts({spaceId})).items.map(item=>item.resourceAddress),originalContexts.items.map(item=>item.resourceAddress));
  assert.deepEqual((await client.listFeedback({spaceId})).items.map(item=>item.address),originalRoots);
  assert.deepEqual(contextImports,[]);assert.deepEqual(mutations.map(item=>item.path),['/api/v1/feedback-service/reply','/api/v1/feedback-service/status']);
  await page.screenshot({path:join(evidence,'saved-context-added-local.png')});checks.push('Saved Context native lanes/canonical copied URL exact readback and local add preserve original resource/server/space without capture/import/create');
  assert.deepEqual(errors,[]);
  await json('result',{status:'pass',artifact,manifest,evidence,captureInput,checks,checkpoints,mutations,contextImports,outsideRequests,errors,
    referencedEvidence:'.artifacts/portable-context-followup-resources-4/result.json',
    limitations:['Space selection uses pointer focus and the original HTML select input/change handler; native popup CDP keyboard delivery is unsupported in preserved attempts2/3.','Credential blank reuse/clear, resource pixels and actual cold Worker recovery remain accepted resource4 evidence and are not repeated.','Keyboard shortcut behavior belongs to Vimu; this runner exercises only native Sidebar presentation and existing service flows.','Saved Context seed reuses the actual accepted base10 frozen ordinary-page snapshot/structure; it is not a new live capture.']});
  console.log(JSON.stringify({status:'pass',evidence,checks:checks.length,checkpoints:checkpoints.length}));
} catch(error) {
  await sidebar?.screenshot(join(evidence,'failure-sidebar.png')).catch(()=>{});await page?.screenshot({path:join(evidence,'failure-page.png')}).catch(()=>{});
  await json('failure',{step,error:String(error),stack:error.stack,checks,checkpoints,mutations,contextImports,outsideRequests,errors,
    sidebar:await sidebar?.evaluate('document.body?.innerText').catch(()=>null),state:sidebar?await state().catch(()=>null):null});throw error;
} finally {
  gateDiscovery=false;releaseDiscovery?.();
  await sidebar?.close().catch(()=>{});await workerGuard?.close().catch(()=>{});await context?.close().catch(()=>{});
  await api?.close().catch(()=>{});await api?.whenClosed?.().catch(()=>{});await owner?.close().catch(()=>{});
  if(fixtureStarted)await new Promise(done=>fixture.close(done));await rm(temporary,{recursive:true,force:true});
}
