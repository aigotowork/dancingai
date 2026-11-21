/** Historical Feedback/Journey campaign recipe; retained evidence only. Current Browser checks are test/experience-browser.mjs and test/page-first/browser.mjs. */
import assert from 'node:assert/strict';
import {cp, mkdir, mkdtemp, readFile, writeFile, rm, symlink, readdir, realpath} from 'node:fs/promises';
import {join, resolve, basename} from 'node:path';
import {tmpdir} from 'node:os';
import {fork} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {initialize} from '../../../examples/harness/initialize.mjs';
import {directory, repository, candidateDirectory, hash, writeJson, readJson} from '../../../examples/harness/common.mjs';
import {verifyCandidate} from '../../../examples/harness/prepare.mjs';
import {attachTarget} from '../../../apps/browser/test/cdp-target.mjs';
import {createProjectDirectoryClient, projectTransport} from '../../../apps/api/dist/projects/client.js';
import {installPageControlProbe} from '../../../capabilities/inspection/page-control/test/browser-journey.mjs';
import {openJourneyClient} from '../../../apps/api/dist/journey/client.js';
import {openCurrentFeedbackClient} from '../../../apps/api/dist/current-feedback/client.js';
const {chromium, expect} = createRequire(join(repository, 'apps/browser/package.json'))('@playwright/test');
const evidence = resolve(process.env.EXAMPLES_EVIDENCE ?? 'products/.docs/dancingai-feedback-loop/browser/baseline-2');
assert(evidence.startsWith(resolve('products/.docs/dancingai-feedback-loop/browser')+'/'), 'Evidence must stay in this task');
await mkdir(evidence); // Never overwrite a retained attempt.
await cp(import.meta.filename,join(evidence,'driver.mjs'));
const root = await realpath(await mkdtemp(join(tmpdir(), 'dai-examples-'))), local = join(root, 'host');
const candidate = resolve(process.env.BROWSER_TEST_CANDIDATE ?? candidateDirectory);
const report = {startedAt: new Date().toISOString(), root, node: process.version, candidate: (await verifyCandidate(candidate)).buildId, projects: [], checks: [], userProfilesModified: false};
report.runtimeArtifacts={};
for(const relative of ['capabilities/inspection/client/dist/index.js','capabilities/inspection/protocol/dist/index.js','capabilities/inspection/runtime-react/dist/index.js','capabilities/inspection/vite-plugin/dist/index.js','apps/inspection-page/dist/index.js','apps/browser/dist-feedback-loop/service-worker.js','apps/browser/dist-feedback-loop/content.js']) report.runtimeArtifacts[relative]=hash(await readFile(join(repository,relative)));
let supervisor, exited, chrome, panel, cdp, worker;
async function port() {const server=createServer();server.listen(0,'127.0.0.1');await once(server,'listening');const value=server.address().port;await new Promise(done=>server.close(done));return value;}
async function checkpoint(page, name) {const session=await chrome.newCDPSession(page);const {data}=await session.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await session.detach();await writeFile(join(evidence,name+'.png'),Buffer.from(data,'base64'));await writeFile(join(evidence,name+'.txt'),await page.locator('body').innerText());}
async function panelCheckpoint(name) {await panel.screenshot(join(evidence,name+'.png'));await writeFile(join(evidence,name+'.txt'),await panel.evaluate('document.body.innerText'));}
try {
  const roots=[];
  for (const key of ['admin','reading-room']) {
    const source=join(repository,'examples',key), target=join(root,key); roots.push(target);
    await cp(source,target,{recursive:true,filter:path=>!['node_modules','.local','.git','dist','.docs','.controller'].includes(basename(path))});
    await mkdir(join(target,'.docs'));await cp(join(source,'.docs/review.journey.json'),join(target,'.docs/review.journey.json'));
    await mkdir(join(target,'node_modules'));
    for(const entry of await readdir(join(source,'node_modules')))if(!entry.startsWith('.vite')) {
      if(entry==='@harness'){await mkdir(join(target,'node_modules',entry)); for(const name of await readdir(join(source,'node_modules',entry)))await symlink(['api','inspection-page'].includes(name)?join(repository,'apps',name):join(source,'node_modules',entry,name),join(target,'node_modules',entry,name));}
      else if(entry==='@dancingai') {await mkdir(join(target,'node_modules',entry)); for(const name of await readdir(join(source,'node_modules',entry)))await symlink(['client','vite-plugin'].includes(name)?join(repository,'capabilities/inspection',name):join(source,'node_modules',entry,name),join(target,'node_modules',entry,name));}
      else await symlink(join(source,'node_modules',entry),join(target,'node_modules',entry));
    }
    const files={};async function scan(path,prefix=''){for(const e of await readdir(join(path,prefix),{withFileTypes:true})){const name=join(prefix,e.name);if(e.isDirectory())await scan(path,name);else if(e.isFile()){const bytes=await readFile(join(path,name));files[name]=hash(bytes);assert.equal(hash(await readFile(join(target,'src',name))),files[name]);}}}await scan(join(source,'src'));
    report.projects.push({key,source,target,sourceHashes:files});
  }
  const deployment=await initialize(local,{projectRoots:roots,apiPort:await port(),webPort:await port(),readingPort:await port(),candidate});
  supervisor=fork(join(directory,'supervisor.mjs'),[local,'dancingai-acceptance',candidate],{stdio:['ignore','pipe','pipe','ipc']});
  let log='';supervisor.stdout.on('data',b=>log+=b);supervisor.stderr.on('data',b=>log+=b);exited=once(supervisor,'exit');
  await new Promise((yes,no)=>{const timer=setTimeout(()=>no(new Error('Supervisor readiness exceeded')),55000);supervisor.on('message',m=>{if(m.type==='ready'){clearTimeout(timer);yes();}if(m.type==='failed'){clearTimeout(timer);no(new Error(m.error));}});supervisor.once('exit',()=>{clearTimeout(timer);no(new Error(log));});});
  report.origin=deployment.serverOrigin;report.deployment=deployment;
  const origin=deployment.serverOrigin, catalogue=createProjectDirectoryClient({origin});
  chrome=await chromium.launchPersistentContext(join(root,'chrome'),{headless:false,executablePath:process.env.CHROME_PATH??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',viewport:null,args:['--enable-unsafe-extension-debugging','--disable-background-networking'],ignoreDefaultArgs:['--disable-extensions']});
  chrome.setDefaultTimeout(18000);report.chrome=chrome.browser().version();
  cdp=await chrome.browser().newBrowserCDPSession();const extension=await cdp.send('Extensions.loadUnpacked',{path:resolve(process.env.BROWSER_TEST_DIST ?? 'examples/extensions/browser/dist')});report.extension=extension;
  worker=chrome.serviceWorkers().find(w=>w.url().startsWith('chrome-extension://'+extension.id))??await chrome.waitForEvent('serviceworker');
  await worker.evaluate(()=>{globalThis.packagePicker=[];chrome.runtime.onMessage.addListener(message=>{if(message?.channel==='harness:page-picker/1')globalThis.packagePicker.push({message});});const send=WebSocket.prototype.send;WebSocket.prototype.send=function(message){if(!this.packageObserved){this.packageObserved=true;this.addEventListener('message',event=>{try{const message=JSON.parse(event.data);if(message.type==='response')globalThis.packagePicker.push({response:message});}catch{}});}try{globalThis.packagePicker.push({send:JSON.parse(message)});}catch{}return send.call(this,message);};});
  const pages=[];
  for(const [index,p] of deployment.projects.entries()) {
    const page=await chrome.newPage();pages.push(page);await installPageControlProbe(page);await page.goto(p.website+(index===0?'/orders':''));
    await expect.poll(async()=>await catalogue.get(p.projectId).then(value=>value.sessions.length,()=>0),{timeout:30000}).toBe(1);
    if(index===0){await expect(page.getByLabel('Search orders',{exact:true})).toBeVisible();}
    else {await page.getByLabel('A thought to keep').fill('真实阅读站：保留原文章的笔记');await page.getByRole('button',{name:'Save note'}).click();await expect(page.getByText('Note saved for this visit.')).toBeVisible();}
    await page.waitForLoadState('networkidle');
    await checkpoint(page,p.key+'-business');
    await page.bringToFront();const tab=(await cdp.send('Target.getTargets',{filter:[{type:'tab',exclude:false},{exclude:true}]})).targetInfos.find(t=>t.url===page.url());assert(tab);
    await cdp.send('Extensions.triggerAction',{id:extension.id,targetId:tab.targetId});let target;
    await expect.poll(async()=>!!(target=(await cdp.send('Target.getTargets')).targetInfos.find(t=>t.url===`chrome-extension://${extension.id}/sidepanel/index.html`))).toBe(true);
    if(panel)await panel.close();panel=await attachTarget(cdp,target.targetId);
    if(index===0){await panel.wait('document.querySelector("[data-server-origin]")','server input');await panel.fill('[data-server-origin]',origin);await panel.evaluate('document.querySelector("[data-server-form]").requestSubmit()');}
    await expect.poll(async()=>(await panel.evaluate(`chrome.runtime.sendMessage({channel:'harness:local-server/1',operation:'state'})`)).state.page?.binding.projectId,{timeout:25000}).toBe(p.projectId);
    await panel.wait('document.querySelector(".pick-button")&&!document.querySelector(".pick-button").disabled','picker ready');
    if(process.env.BROWSER_TEST_FULL==='1'&&index===0) {
      const reactivate=async()=>{
        const before=(await panel.evaluate(`chrome.runtime.sendMessage({channel:'harness:local-server/1',operation:'state'})`)).state.page?.ref.workerInstanceId;
        await cdp.send('Extensions.triggerAction',{id:extension.id,targetId:tab.targetId});
        await expect.poll(async()=>{const state=(await panel.evaluate(`chrome.runtime.sendMessage({channel:'harness:local-server/1',operation:'state'})`)).state;return state.status==='ready'&&state.page&&state.page.ref.workerInstanceId!==before;}).toBeTruthy();
        await panel.wait('document.querySelector(".pick-button")&&!document.querySelector(".pick-button").disabled','new native-action owner ready');
      };
      await page.getByRole('link',{name:'Dashboard',exact:true}).click();await page.waitForURL(p.website+'/');
      await expect(page.getByText('Total Revenue',{exact:true})).toBeVisible();
      await panel.wait('document.querySelector(".review-context p")?.textContent.endsWith(" · /")','SPA Dashboard route before native reactivation');
      await reactivate();
      await panel.click('.pick-button');await panel.wait('document.querySelector(".pick-button span")?.textContent==="取消选择"','Dashboard pick');
      await page.getByText('Total Revenue',{exact:true}).click();await panel.wait('document.querySelector(".object-heading h2")','Dashboard selected');
      const selected=await panel.evaluate(`chrome.runtime.sendMessage({channel:'harness:page-picker/1',action:'state'})`);
      assert.match(selected.state.component.source.file,/features\/dashboard\/index.tsx/);report.projects[index].dashboard=selected.state.component;
      await checkpoint(page,'admin-dashboard-selected');await panelCheckpoint('admin-dashboard-component');
      await page.getByRole('link',{name:'Orders',exact:true}).click();await expect(page.getByLabel('Search orders',{exact:true})).toBeVisible();
      await panel.wait('document.querySelector(".review-context p")?.textContent.endsWith(" · /orders")','SPA Orders route before native reactivation');
      await panelCheckpoint('admin-orders-route');
      await reactivate();
    }
    await panel.evaluate(`(()=>{globalThis.pickerResults=[];const send=chrome.runtime.sendMessage.bind(chrome.runtime);chrome.runtime.sendMessage=async(message,...args)=>{const result=await send(message,...args);if(message?.channel==='harness:page-picker/1')pickerResults.push({at:Date.now(),message,result});return result;};})()`);
    const pick=index===0?page.getByLabel('Search orders',{exact:true}):page.getByRole('button',{name:'Mark as read',exact:false});
    await panel.click('.pick-button');
    await panel.wait('document.querySelector(".pick-button span")?.textContent==="取消选择"','picker active');
    await pick.hover();
    for(let n=0;n<12;n++){await page.mouse.move(80+n*55,180+(n%3)*50,{steps:3});await page.waitForTimeout(120);}
    await pick.hover();
    await page.waitForTimeout(2500);
    const state=await panel.evaluate(`chrome.runtime.sendMessage({channel:'harness:page-picker/1',action:'state'})`);
    report.projects[index].pickerState=state;
    await panelCheckpoint(p.key+'-picker'); await checkpoint(page,p.key+'-picker-page');
    assert.equal(state.state.status,'picking',JSON.stringify(state));
    await pick.click();await panel.wait('document.querySelector(".object-heading h2")','real component selected');
    report.projects[index].component=await panel.evaluate('document.querySelector(".object-heading h2").textContent');
    report.projects[index].selected=await panel.evaluate(`chrome.runtime.sendMessage({channel:'harness:page-picker/1',action:'state'})`);
    if(index===0)assert.match(report.projects[index].selected.state.component.source.file,/features\/orders\/index.tsx/);
    report.checks.push(p.key+': pointer travel and stationary wait then canonical selection');
    if(process.env.BROWSER_TEST_FULL==='1') {
      const pageState=()=>page.evaluate(()=>{const root=globalThis.inspectionClosedRoots.find(r=>r.host.isConnected&&r.querySelector('[data-dai-page-control]'));return root?{task:root.querySelector('[data-dai-page-control]').dataset.task,control:root.querySelector('[data-dai-page-control]').dataset.control,text:root.textContent}:null;});
      const action=async name=>{await page.waitForFunction(name=>{const root=globalThis.inspectionClosedRoots.find(r=>r.host.isConnected&&r.querySelector('[data-dai-page-control]'));const button=root?.querySelector(`[data-dai-action="${name}"]`);return button&&!button.disabled;},name);await page.evaluate(name=>globalThis.inspectionClosedRoots.find(r=>r.host.isConnected&&r.querySelector('[data-dai-page-control]')).querySelector(`[data-dai-action="${name}"]`).click(),name);};
      await expect(page.getByRole('button',{name:'反馈 / 检查 / 操作',exact:true})).toBeEnabled();await page.getByRole('button',{name:'反馈 / 检查 / 操作',exact:true}).click();
      await expect.poll(async()=>(await pageState())?.task).toBe('idle');
      await action('review');await expect.poll(async()=>(await pageState())?.task).toBe('review-selecting');
      await panel.click('.pick-button');await panel.wait('document.body.textContent.includes("页内工具正在选择")','page owns lease');await panelCheckpoint(p.key+'-controlled-by-page');
      await action('cancel-selection');await expect.poll(async()=>(await pageState())?.task).toBe('idle');
      await panel.click('.pick-button');await panel.wait('document.querySelector(".pick-button span")?.textContent==="取消选择"','extension owns lease');
      await action('review');await expect.poll(async()=>(await pageState())?.control).toBe('controlled-elsewhere');
      report.projects[index].arbitration=await pageState();await checkpoint(page,p.key+'-controlled-by-extension');
      await panel.click('.pick-button');await page.getByRole('button',{name:'关闭页面工具',exact:true}).click();

      const overview=page.locator('[data-dancingai-component-overview]');
      await panel.click('.overview-button');
      await expect(overview.locator('[role=status]')).toContainText('个视口边界',{timeout:20000});
      await overview.locator('summary').click();
      const rows=await overview.locator('li').allTextContents();assert(rows.length>0&&rows.length<=30);report.projects[index].overview=rows;
      await expect.poll(async()=>await overview.locator('.box').count()).toBeGreaterThan(0);await writeJson(join(evidence,p.key+'-overview-state.json'),await overview.evaluate(el=>({text:el.shadowRoot.textContent,boxes:[...el.shadowRoot.querySelectorAll('.box')].map(x=>({id:x.dataset.componentId,style:x.getAttribute('style'),label:x.textContent}))})));const labels=await overview.locator('.name').evaluateAll(items=>items.map(item=>({text:item.textContent,title:item.title,box:item.getBoundingClientRect().toJSON()})));
      for(let a=0;a<labels.length;a++)for(let b=a+1;b<labels.length;b++){const x=labels[a].box,y=labels[b].box;assert(!(x.left<y.right&&x.right>y.left&&x.top<y.bottom&&x.bottom>y.top),'overview labels overlap');}
      await writeJson(join(evidence,p.key+'-overview-labels.json'),labels);await checkpoint(page,p.key+'-overview');await panelCheckpoint(p.key+'-overview-panel');
      if(index===0){await page.getByLabel('Search orders',{exact:true}).fill('accepted');await expect(page.getByLabel('Search orders',{exact:true})).toHaveValue('accepted');await page.getByLabel('Search orders',{exact:true}).fill('');}
      else {await page.getByLabel('A thought to keep').fill('Overview input remains usable');await expect(page.getByLabel('A thought to keep')).toHaveValue('Overview input remains usable');}
      await page.mouse.wheel(0,350);await expect(overview.locator('[role=status]')).toContainText('个视口边界',{timeout:20000});
      await checkpoint(page,p.key+'-overview-scrolled');
      await overview.getByRole('button',{name:'在侧栏浏览组件树',exact:true}).click();await expect(overview).toBeHidden();
      await panel.wait('document.querySelector(".component-list .component-row")','component tree roots');
      if(await panel.evaluate('!!document.querySelector(".component-list .branch-expand")')){await panel.click('.component-list .branch-expand');await panel.wait('document.querySelector("[aria-label=返回上一级组件]")','bounded tree child branch');}
      await panelCheckpoint(p.key+'-tree-continued');
      await panel.click('.overview-button');
      await panel.wait('document.querySelector(".overview-button").getAttribute("aria-pressed")==="true"','fresh overview active');
      await expect(overview).toBeVisible();await expect(overview.locator('[role=status]')).toContainText('个视口边界',{timeout:20000});

      await page.keyboard.press('Escape');await expect(overview).toBeHidden();
      await panel.wait('document.querySelector(".overview-button").getAttribute("aria-pressed")==="false"','overview Escape');
      await page.mouse.wheel(0,-500);
      await panel.evaluate(`(()=>{globalThis.packageWire=[];const send=globalThis.packageOriginalSend??=chrome.runtime.sendMessage.bind(chrome.runtime);chrome.runtime.sendMessage=async(message,...args)=>{const result=await send(message,...args);if(message?.type==='dancingai.sidepanel.workflow.request')packageWire.push({request:structuredClone(message),result:structuredClone(result)});return result;};})()`);
      await panel.click('.pick-button');await panel.wait('document.querySelector(".pick-button span")?.textContent==="取消选择"','pick after tree');await pick.click();await panel.wait('document.querySelector(".object-heading h2")','selected for save');
      await panel.clickText('写评论');await panel.wait('document.querySelector(".comment-editor textarea")','comment editor');
      const content=`Browser feedback loop ${p.key} original retained comment`;
      await panel.evaluate(`(()=>{const el=document.querySelector('.comment-editor textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,${JSON.stringify(content)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      await panel.wait(`[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='保存评论'&&!x.disabled)`,'save ready');
      await panel.clickText('保存评论');await panel.wait('document.querySelector(".save-confirmed")','saved');
      const wire=await panel.evaluate('packageWire'),created=wire.find(x=>x.request.action==='create').result.result.value.issue;
      assert.equal(wire.filter(x=>x.request.action==='create').length,1);assert.equal(created.annotation.content,content);report.projects[index].issue=created;
      await panel.wait('document.querySelector(".saved-location a")','retained history link');
      const history=await panel.evaluate('document.querySelector(".saved-location a").href');
      assert(history.includes('/observations?'));assert(history.includes(created.id));report.projects[index].history=history;
      await writeJson(join(evidence,p.key+'-save-wire.json'),wire);await panelCheckpoint(p.key+'-saved');
      const pageCdp=await chrome.newCDPSession(page);
      async function markers(){const {root}=await pageCdp.send('DOM.getDocument',{depth:-1,pierce:true});const all=[];const visit=n=>{all.push(n);for(const c of [...(n.children??[]),...(n.shadowRoots??[])])visit(c);};visit(root);return all.filter(n=>n.nodeName==='BUTTON'&&n.attributes?.includes('marker'));}
      await expect.poll(async()=>(await markers()).length,{timeout:20000}).toBeGreaterThan(0);
      report.projects[index].markerCount=(await markers()).length;await checkpoint(page,p.key+'-saved-marker');
      await panel.clickText('完成');
      await panel.click('.overview-button');await expect(overview).toBeVisible();
      await page.reload();await page.waitForLoadState('networkidle');
      await expect(page.locator('[data-dancingai-component-overview]')).toBeHidden();
      assert.equal((await markers()).length,0);await pageCdp.detach();
      await panel.wait('document.querySelector(".project-history")','persistent history entry');
      const historyPage=await chrome.newPage();await historyPage.goto(history);
      await expect(historyPage.locator('body')).toContainText(content,{timeout:20000});
      await checkpoint(historyPage,p.key+'-history-after-reload');await historyPage.close();
      report.checks.push(p.key+': bounded Runtime overview, business input, scroll, Escape, one save+original ID, current marker, Document withdrawal, history after reload');
      const published=await catalogue.get(p.projectId), currentSession=published.sessions[0].id;
      const ttlUrl=projectTransport(published,origin).inspectionClientUrl;
      report.projects[index].finiteLease=await page.evaluate(async ({url,sessionId})=>{
        const connect=()=>new Promise((resolve,reject)=>{const socket=new WebSocket(url);socket.onopen=()=>resolve(socket);socket.onerror=()=>reject(new Error('test socket failed'));});
        const call=(socket,params)=>new Promise((resolve,reject)=>{const id=crypto.randomUUID(),timer=setTimeout(()=>reject(new Error('lease RPC deadline')),4000);const receive=event=>{const response=JSON.parse(event.data);if(response.id!==id)return;clearTimeout(timer);socket.removeEventListener('message',receive);resolve(response);};socket.addEventListener('message',receive);socket.send(JSON.stringify({type:'request',id,method:'overlay.set_interaction_control',sessionId,params}));});
        const socket=await connect(),mutation=crypto.randomUUID(),startedAt=Date.now();
        const acquired=await call(socket,{action:'acquire',clientMutationId:mutation,ttlMs:250});socket.close();
        await new Promise(resolve=>setTimeout(resolve,350));
        const successorSocket=await connect();const repeated=await call(successorSocket,{action:'acquire',clientMutationId:mutation,ttlMs:250});
        const changedDuration=await call(successorSocket,{action:'acquire',clientMutationId:mutation});
        const successor=await call(successorSocket,{action:'acquire',clientMutationId:crypto.randomUUID(),ttlMs:500});
        const lateRelease=await call(successorSocket,{action:'release',leaseId:acquired.result.leaseId});
        const released=await call(successorSocket,{action:'release',leaseId:successor.result.leaseId});successorSocket.close();
        return {startedAt,elapsedMs:Date.now()-startedAt,acquired,repeated,changedDuration,successor,lateRelease,released};
      },{url:ttlUrl,sessionId:currentSession});
      const finite=report.projects[index].finiteLease;assert.equal(finite.acquired.result.status,'acquired');assert.equal(finite.repeated.result.status,'controlled-elsewhere');assert.equal(finite.changedDuration.result.status,'controlled-elsewhere');assert.equal(finite.successor.result.status,'acquired');assert.equal(finite.lateRelease.result.status,'lease-lost');assert.equal(finite.released.result.status,'released');
      report.checks.push(p.key+': actual finite lease holder socket disappeared, deadline releases without refresh, repeated mutation never renews, late release cannot release successor');

    }

  }
  report.status='passed';
} catch(error) {report.status='failed';report.error=error.stack;if(panel)await panelCheckpoint('failure-panel').catch(()=>{});if(chrome)for(const [i,page]of chrome.pages().entries())await checkpoint(page,'failure-page-'+i).catch(()=>{});}
finally {
  if(worker)await writeJson(join(evidence,'picker-wire.json'),await worker.evaluate(()=>globalThis.packagePicker).catch(()=>[]));
  if(panel)await panel.close().catch(()=>{});if(chrome)await chrome.close();
  if(supervisor&&supervisor.exitCode===null&&supervisor.signalCode===null){supervisor.kill('SIGTERM');await exited;}
  if(supervisor){await cp(join(local,'logs'),join(evidence,'logs'),{recursive:true});report.session=await readJson(join(local,'session.json'));}
  if(report.status==='passed')for(const project of report.deployment.projects)for(const path of ['.local/inspection','.local/journey/contexts','.comments','.controller/tasks']){try{await cp(join(project.projectRoot,path),join(evidence,'original-records',project.key,path),{recursive:true});}catch(error){if(error.code!=='ENOENT')throw error;}}
  await rm(root,{recursive:true,force:true});report.cleanup={temporaryRootRemoved:true,chromeClosed:true,supervisorExited:!supervisor||supervisor.exitCode!==null||supervisor.signalCode!==null};
  await writeJson(join(evidence,'result.json'),report);
}
console.log(JSON.stringify({status:report.status,evidence,error:report.error}));if(report.status!=='passed')process.exitCode=1;
