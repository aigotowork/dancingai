/** Owned, finite real Page/Runtime journey. No existing service, data or dependency writes. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp, mkdir, writeFile, readFile, rm} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {createServer as createHttpServer} from 'node:http';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const root = resolve(new URL('../../../..', import.meta.url).pathname);
const app = join(root, 'apps/inspection-page');
const require = createRequire(join(app, 'package.json'));
const {chromium, expect, selectors} = require('@playwright/test');
const {createServer} = await import(pathToFileURL(require.resolve('vite')));
const react = require('@vitejs/plugin-react');
const {createLocalInspectionBinding} = await import(join(resolve(process.env.LIGHTWEIGHT_CANDIDATE ?? join(app, '.artifacts/runs/agentation-lightweight')), 'server.mjs'));
const {debugToolsPlugin} = await import(join(root, 'capabilities/inspection/vite-plugin/dist/index.js'));
const candidate = resolve(process.env.LIGHTWEIGHT_CANDIDATE ?? join(app, '.artifacts/runs/agentation-lightweight'));
const evidence = resolve(process.env.LIGHTWEIGHT_EVIDENCE ?? join(app, '.controller/agentation-lightweight/evidence/runs', 'browser-' + Date.now()));
await mkdir(evidence, {recursive: true});
const fixture = await mkdtemp(join(candidate, 'fixture-'));
const binding = createLocalInspectionBinding({projectId: 'inspection-lightweight-owned'});
const http = createHttpServer((request, response) => {if (!binding.handleRequest(request, response)) response.writeHead(404).end();});
http.on('upgrade', (request, socket, head) => {if (!binding.handleUpgrade(request, socket, head)) socket.destroy();});
const checks = [], errors = [], requests = [], diagnostics = [];
let browser, page, vite, xvfb, step = 'prepare', url;
await selectors.register('light', () => ({query(_root, selector) {return this.queryAll(_root, selector)[0] ?? null;}, queryAll(_root, selector) {const root = globalThis.__lightRoots.find(root => root.host.isConnected && root.host.matches('[data-dancingai-page-tools]'));return root ? [...root.querySelectorAll(selector)] : [];}}));
try {
  await writeFile(join(fixture, 'index.html'), '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Inspection · 精简模式验证</title><div id="root"></div><script type="module" src="/src/main.tsx"></script></html>');
  await mkdir(join(fixture, 'src'));
  await writeFile(join(fixture, 'src/main.tsx'), `import React from 'react';import {createRoot} from 'react-dom/client';import {App} from './App';import '../style.css';createRoot(document.getElementById('root')!).render(<App/>);`);
  await writeFile(join(fixture, 'src/App.tsx'), `import {useState} from 'react';function OrderCard(){const [count,setCount]=useState(0);return <section><h2>当前订单</h2><p>华东仓库 · 等待处理</p><button id="business" onClick={()=>setCount(count+1)}>处理订单 {count}</button></section>}export function App(){return <main><small>OPERATIONS / INSPECTION</small><h1>订单工作台</h1><p>选择对象，留下改进意见，再继续工作。</p><OrderCard/><label>业务搜索 <input aria-label="业务搜索"/></label></main>}`);
  await writeFile(join(fixture, 'style.css'), 'body{margin:0;background:#f4f7f1;color:#2b4234;font:15px/1.7 system-ui}main{padding:40px;max-width:800px}h1{font-size:32px}section{padding:24px;border:1px solid #dce4d5;border-radius:12px;background:white;margin-bottom:24px}button{padding:10px 16px;background:#52764c;color:white;border:0;border-radius:8px}input{max-width:100%}@media(max-width:500px){main{padding:24px}}');
  await writeFile(join(fixture, 'host.ts'), `export {default} from ${JSON.stringify(join(candidate, 'page/index.js'))};`);
  await writeFile(join(fixture, 'screenshot.ts'), `export {default} from ${JSON.stringify(join(candidate, 'page/screenshot-provider.js'))};`);
  await writeFile(join(fixture, 'html.html'), '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HTML only</title><link rel="stylesheet" href="/style.css"><main><h1>HTML 页面</h1><button id="html-business" onclick="this.textContent=String(Number(this.textContent)+1)">0</button></main><script type="module" src="/html.ts"></script></html>');
  await writeFile(join(fixture, 'html.ts'), `import {mountInspectionPage} from ${JSON.stringify(join(candidate, 'page/index.js'))};window.__htmlMount=mountInspectionPage({getSnapshot:()=>({status:'waiting',sessionEpoch:0}),subscribe:()=>()=>{},acquireInteractionControl(){throw Error('No Runtime authority');},releaseInteractionControl(){throw Error('No Runtime authority');}},{document,frames:false,serverUrl:${JSON.stringify('PLACEHOLDER')},closeHost(){}});`);
  await binding.open(); http.listen(0, '127.0.0.1'); await once(http, 'listening');
  const aliases = [
    ['@dancingai/inspection-page/feedback-ui/session/browser', 'feedback-ui/feedback-session/browser.js'], ['@dancingai/inspection-page/feedback-ui/session', 'feedback-ui/feedback-session/index.js'],
    ['@dancingai/inspection-page/feedback-ui/context-composer', 'feedback-ui/context-composer/index.js'], ['@dancingai/inspection-page/feedback-ui/ideas', 'feedback-ui/ideas/index.js'],
  ].map(([find, path]) => ({find, replacement: join(candidate, path)}));
  // Consume the other workstream's public development entry without modifying it.
  aliases.push({find: /^@dancingai\/overlay-agent$/, replacement: require.resolve('@dancingai/inspection/overlay/development-source')});
  process.env.DANCINGAI_E2E_INSTALLATION_ORACLE = '1';
  await writeFile(join(fixture, 'html.ts'),(await readFile(join(fixture, 'html.ts'),'utf8')).replace('PLACEHOLDER',`ws://127.0.0.1:${http.address().port}/runtime`));
  const reservation = createHttpServer(); reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening'); const vitePort = reservation.address().port; await new Promise(resolve => reservation.close(resolve));
  vite = await createServer({root: fixture, configFile: false, cacheDir: join(fixture, 'node_modules/.vite'), logLevel: 'error', resolve: {dedupe: ['react', 'react-dom'], alias: aliases}, optimizeDeps: {include: ['react','react-dom/client','@dancingai/inspection-page']}, plugins: [{name:'owned-html-only',configureServer(server){server.middlewares.use((request,response,next)=>{if(!request.url?.startsWith('/html-only'))return next();void readFile(join(fixture,'html.html')).then(html=>{response.setHeader('content-type','text/html');response.end(html);});});}}, react({include:/\/src\/App\.tsx$/}), debugToolsPlugin({projectId: 'inspection-lightweight-owned', serverUrl: `ws://127.0.0.1:${http.address().port}/runtime`, reviewPageHostEntry: '/host.ts', screenshotProviderEntry: '/screenshot.ts'})], server: {host: '127.0.0.1', port: vitePort, strictPort: true, fs: {allow: [root]}}});
  await vite.listen(); url = `http://127.0.0.1:${vite.httpServer.address().port}/?dancingai=true`;
  xvfb = spawn('Xvfb', ['-displayfd', '3', '-screen', '0', '1600x1100x24', '-nolisten', 'tcp'], {stdio: ['ignore', 'ignore', 'pipe', 'pipe']});
  const display = String((await once(xvfb.stdio[3], 'data'))[0]).trim();
  browser = await chromium.launch({headless: false, executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], env: {...process.env, DISPLAY: ':' + display}});
  const context = await browser.newContext({viewport: {width: 1440, height: 1000}, permissions: ['clipboard-read', 'clipboard-write']});
  await context.addInitScript(() => {globalThis.__lightRoots = [];const attach = Element.prototype.attachShadow;Element.prototype.attachShadow = function(options) {const root = attach.call(this, options);globalThis.__lightRoots.push(root);return root;};});
  page = await context.newPage(); page.setDefaultTimeout(12000);
  await page.addInitScript(() => {
    globalThis.__lightLayoutFrames = [];
    function sample() {
      const panel = globalThis.__lightRoots.flatMap(root => [...root.querySelectorAll('[data-surface="feedback"]')]).find(el => el.isConnected);
      if (panel) {
        const bounds=panel.getBoundingClientRect(), tool=panel.closest('.dv-tools');
        const value=JSON.stringify({bounds:bounds.toJSON(),hidden:panel.hidden,picking:tool.dataset.picking,placement:tool.style.cssText,scrollTop:panel.querySelector('.dv-tool-content')?.scrollTop});
        const frames=globalThis.__lightLayoutFrames;
        if(frames.at(-1)?.value!==value){frames.push({time:performance.now(),value});if(frames.length>80)frames.shift();}
      }
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
  page.on('pageerror', error => errors.push(error.message)); page.on('console', message => {if (message.type() === 'error') diagnostics.push(message.text());});
  page.on('websocket', socket => socket.on('framesent', frame => {try {const value = JSON.parse(String(frame.payload));if(value.method)requests.push({method:value.method,params:value.params});}catch{}}));
  const light = css => page.locator('light=' + css);
  const tools = light('.dv-tools'), launcher = light('.dv-tool-launcher'), feedback = light('[data-surface="feedback"]');
  const body = () => feedback.getByRole('textbox', {name: '反馈正文', exact: true});
  async function checkpoint(name, state = {}) {
    const scene = join(evidence, 'checkpoints', name); await mkdir(scene, {recursive:true});
    await page.screenshot({path: join(scene, 'render.png')});
    if(name==='04-comment'||name==='05-mobile-default')await feedback.screenshot({path:join(scene,'comment.png')});
    await writeFile(join(scene, 'state.json'), JSON.stringify({step, state, aria: await feedback.ariaSnapshot().catch(() => ''), tools: await tools.evaluate(el => ({mode: el.dataset.mode, expanded: el.dataset.lightExpanded, picking: el.dataset.picking, text: el.innerText, bounds: el.getBoundingClientRect().toJSON()})), requests}, null, 2));
  }
  step = 'collapsed'; await page.goto(url); await expect(launcher.getByRole('button', {name:'展开 Inspection', exact:true})).toBeVisible({timeout:30000});
  await expect(launcher.locator('button')).toHaveCount(1); await page.locator('#business').click(); await expect(page.locator('#business')).toHaveText('处理订单 1'); await checkpoint('01-collapsed'); checks.push('Collapsed is one ring; business click works');
  await expect(launcher.locator('[data-picker=runtime]')).toBeVisible(); await launcher.getByRole('button',{name:'展开 Inspection',exact:true}).focus(); await page.keyboard.press('Enter'); await expect(launcher.locator('button')).toHaveCount(4); await checkpoint('02-toolbar');
  const session = binding.inspection.listSessions().find(session => session.projectId === 'inspection-lightweight-owned');
  await writeFile(join(evidence,'runtime-baseline.json'),JSON.stringify({session,snapshot: session ? await binding.inspection.callRuntime(session.id,'get_page_snapshot',{limit:20}) : null},null,2));
  step = 'Runtime native pick'; await expect(launcher.getByRole('button',{name:'取消选择',exact:true})).toBeVisible();
  await expect(tools).toHaveAttribute('data-picking','true'); await expect.poll(() => requests.filter(request=>request.method==='overlay.set_inspect_mode').length).toBeGreaterThan(0); const target = await page.locator('#business').boundingBox(); await page.mouse.move(target.x+20,target.y+16); await checkpoint('03-hover'); await page.mouse.click(target.x+20,target.y+16);
  await expect(body()).toBeVisible(); await expect(body()).toHaveValue(/\[#1\]/); await expect(page.locator('#business')).toHaveText('处理订单 1'); await expect(body()).toBeFocused();
  await body().fill('保存按钮需要更清楚的进度反馈 [#1]'); await body().evaluate(el => {window.__originalBody = el;});
  await expect(feedback.getByRole('tab',{name:'关闭反馈记录',exact:true})).toHaveCount(0);await expect(feedback.getByRole('button',{name:'复制给 AI',exact:true})).toHaveCount(0);await expect(feedback.getByRole('button',{name:'添加',exact:true})).toBeVisible();
  await checkpoint('04-comment', {target, source:'native Runtime pointer selection'}); checks.push('Native Runtime selection suppresses business click, adds one real reference and focuses original editor');
  step = 'disclosure and mode continuity'; await feedback.locator('.composer-more > summary').click(); await expect(feedback.getByRole('button',{name:'添加页面结构',exact:true})).toBeVisible();
  await feedback.getByRole('button',{name:'添加页面结构',exact:true}).click(); await expect(body()).toHaveValue(/\[#2\]/); const frozen = await body().inputValue();
  await launcher.getByRole('button',{name:'切换标准模式',exact:true}).click(); await expect(tools).toHaveAttribute('data-mode','standard'); await expect(body()).toHaveValue(frozen); assert(await body().evaluate(el=>el === window.__originalBody));
  await launcher.getByRole('button',{name:'切换精简模式',exact:true}).click(); await expect(tools).toHaveAttribute('data-mode','lightweight'); await expect(body()).toHaveValue(frozen); assert(await body().evaluate(el=>el === window.__originalBody));
  checks.push('HTML page structure is real local material; standard/lightweight preserve editor DOM, text and two references');
  step = 'object details'; await page.setViewportSize({width:1440,height:1000}); await feedback.getByRole('button',{name:'对象资料',exact:true}).click(); await expect(light('[data-surface="runtime"]')).toBeVisible(); await light('[data-surface="runtime"]').getByRole('button',{name:'关闭Runtime Inspection',exact:true}).click(); await expect(body()).toHaveValue(frozen); checks.push('Object details disclose the native Runtime view and return to the same comment');
  step = 'IME and layered Escape'; await body().focus(); await body().evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',isComposing:true,bubbles:true,composed:true}))); await expect(body()).toBeVisible();
  await page.keyboard.press('Escape'); await expect(feedback.locator('.composer-more')).not.toHaveAttribute('open',''); await expect(body()).toBeVisible();
  await body().focus(); await page.keyboard.press('Escape'); await expect(feedback).toBeHidden(); await launcher.getByRole('button',{name:'评论与已有想法',exact:true}).click(); await feedback.locator('.ideas-row-open').first().click(); await expect(body()).toHaveValue(frozen);
  checks.push('IME Escape keeps editor; regular Escape closes disclosure then comment without clearing');
  step = 'picker cancellation'; await launcher.getByRole('button',{name:'选择组件',exact:true}).click(); await expect(tools).toHaveAttribute('data-picking','true'); await page.keyboard.press('Escape'); await expect(tools).toHaveAttribute('data-picking','false'); await expect(body()).toHaveValue(frozen);
  await launcher.getByRole('button',{name:'收起 Inspection',exact:true}).click(); await expect(launcher.locator('button')).toHaveCount(1); await expect(feedback).toBeHidden(); await expect(launcher.getByRole('button',{name:'展开 Inspection',exact:true})).toBeFocused();
  await launcher.getByRole('button',{name:'展开 Inspection',exact:true}).click(); await launcher.getByRole('button',{name:'评论与已有想法',exact:true}).click(); await feedback.locator('.ideas-row-open').first().click(); await expect(body()).toHaveValue(frozen); checks.push('Cancel/reopen/collapse preserve original draft and restore launcher focus');
  step = '390px and copy'; await page.setViewportSize({width:390,height:844}); await expect(body()).toBeVisible(); const box = await feedback.boundingBox(); assert(box.x>=0 && box.x+box.width<=390 && box.y>=0 && box.y+box.height<=844,JSON.stringify(box));
  await checkpoint('05-mobile-default',{box});await feedback.locator('.composer-more > summary').click(); await feedback.getByRole('button',{name:'复制给 AI',exact:true}).click(); const copied = await page.evaluate(()=>navigator.clipboard.readText()); assert(copied.includes('保存按钮需要更清楚')); assert(/OrderCard|App/.test(copied)); await expect(feedback.getByRole('button',{name:'提交反馈',exact:true})).toHaveCount(0); await checkpoint('05-mobile',{box,copied}); checks.push('390px bounded editor/copy work; missing save service has no fake submit');
  step = 'existing ideas'; await launcher.getByRole('button',{name:'评论与已有想法',exact:true}).click(); await expect(feedback.locator('.ideas-row-open')).toHaveCount(1);
  for(let revisit=0;revisit<3;revisit++) {
    await feedback.getByRole('button',{name:'关闭想法',exact:true}).click(); await expect(tools).toHaveAttribute('data-picking','true');
    await launcher.getByRole('button',{name:'评论与已有想法',exact:true}).click();
    await expect.poll(async()=>{const bounds=await feedback.boundingBox();return !!bounds && bounds.width>0 && bounds.height>100 && bounds.x>=0 && bounds.x+bounds.width<=390 && bounds.y>=0 && bounds.y+bounds.height<=844;}).toBe(true);
    await feedback.locator('.ideas-row-open').click(); await expect(body()).toHaveValue(frozen);
    if(revisit<2)await launcher.getByRole('button',{name:'评论与已有想法',exact:true}).click();
  }
  checks.push('Existing native idea library revisits the same local draft; three 390px close/reopen cycles remain usable');
  await checkpoint('06-revisited');
  step = 'save local and continue'; await feedback.getByRole('button',{name:'添加',exact:true}).click(); await expect(feedback).toBeHidden(); await launcher.getByRole('button',{name:'评论与已有想法',exact:true}).click(); await feedback.locator('.ideas-row-open').first().click(); await expect(body()).toHaveValue(frozen); checks.push('Add stores the original local idea, prepares a fresh draft, resumes picking; history reopens the original');
  step = 'HTML-only native selection'; const htmlContext = await browser.newContext({viewport:{width:390,height:844}});
  await htmlContext.addInitScript(()=>{globalThis.__lightRoots=[];const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const root=attach.call(this,options);globalThis.__lightRoots.push(root);return root;};});
  const htmlPage = await htmlContext.newPage(); htmlPage.on('pageerror',error=>errors.push(error.message));
  await htmlPage.goto(url.replace('/?dancingai=true','/html-only?dancingai=false'));
  const htmlLauncher = htmlPage.locator('light=.dv-tool-launcher'), htmlTools=htmlPage.locator('light=.dv-tools'), htmlFeedback=htmlPage.locator('light=[data-surface="feedback"]');
  await htmlLauncher.getByRole('button',{name:'展开 Inspection',exact:true}).click(); await expect(htmlLauncher.getByRole('button',{name:'取消选择',exact:true})).toBeVisible(); await expect(htmlTools).toHaveAttribute('data-picking','true');
  await htmlPage.keyboard.press('Escape'); await expect(htmlTools).toHaveAttribute('data-picking','false');
  await htmlLauncher.getByRole('button',{name:'选择 HTML 元素',exact:true}).click(); await htmlPage.locator('#html-business').click();
  const htmlBody=htmlFeedback.getByRole('textbox',{name:'反馈正文',exact:true});await expect(htmlBody).toHaveValue(/\[#1\]/); await expect(htmlPage.locator('#html-business')).toHaveText('0'); await expect(htmlFeedback.locator('.dv-inline-subject small').first()).toHaveText('HTML');
  assert.equal(await htmlPage.evaluate(()=>!!window.dancingai?.runtime),false);await htmlBody.fill('HTML 目标评论 [#1]');await htmlPage.locator('#html-business').evaluate(el=>el.remove());await htmlFeedback.getByRole('button',{name:'对象资料',exact:true}).click();await expect(htmlBody).toHaveValue('HTML 目标评论 [#1]');await expect(htmlPage.locator('light=.dv-tool-status')).toContainText('原对象已失效');
  const htmlScene=join(evidence,'checkpoints','07-html-only-stale');await mkdir(htmlScene,{recursive:true});await htmlPage.screenshot({path:join(htmlScene,'render.png')});await writeFile(join(htmlScene,'state.json'),JSON.stringify({aria:await htmlFeedback.ariaSnapshot(),hasRuntime:false,selectedClickPrevented:true,missingTargetPreserved:true},null,2));
  await htmlContext.close();checks.push('No Runtime: native HTML pick/cancel suppresses business clicks; removed target preserves frozen comment and reports stale source');
  assert.deepEqual(errors,[]);assert.deepEqual(diagnostics.filter(message=>/same key|Invalid hook|Maximum update/.test(message)),[]);
  await writeFile(join(evidence,'result.json'),JSON.stringify({url,browser:browser.version(),headed:true,display,checks,errors,diagnostics,layoutFrames:await page.evaluate(()=>globalThis.__lightLayoutFrames),requests,limitations:['No real file/service save or unknown-write recovery in this browser scene; shared projection regression covers unknown lifecycle separately.','390px is desktop viewport emulation, not real touch or mobile software keyboard.','Overlay public development entry is consumed; its installed dist is stale.']},null,2));
  console.log(JSON.stringify({evidence,url,checks,errors},null,2));
} catch(error) {
  await writeFile(join(evidence,'failure.json'),JSON.stringify({step,error:String(error),errors,diagnostics,requests},null,2));
  if(page) {
    await page.screenshot({path:join(evidence,'failure.png')});
    await writeFile(join(evidence,'failure-dom.txt'),await page.locator('light=.dv-tools').evaluate(el=>el.innerText).catch(()=>''));
    await writeFile(join(evidence,'failure-layout.json'),JSON.stringify(await page.evaluate(()=>({
      viewport:{width:innerWidth,height:innerHeight,scrollX,scrollY},frames:globalThis.__lightLayoutFrames,
      roots:globalThis.__lightRoots.filter(root=>root.host.isConnected).map(root=>({host:root.host.outerHTML.slice(0,400),nodes:[...root.querySelectorAll('.dv-tools,.dv-tool-panel,.dv-tool-content,.ideas-workspace,.ideas-heading,.ideas-library,.ideas-list,.ideas-row-open')].map(el=>{const style=getComputedStyle(el);return {class:el.className,hidden:el.hidden,bounds:el.getBoundingClientRect().toJSON(),scrollTop:el.scrollTop,scrollHeight:el.scrollHeight,clientHeight:el.clientHeight,display:style.display,overflow:style.overflow,position:style.position,top:style.top,transform:style.transform};})}))
    })),null,2));
  }
  throw error;
} finally {await browser?.close();await vite?.close();await new Promise(resolve=>http.listening?http.close(resolve):resolve());await binding.close?.();xvfb?.kill();await rm(fixture,{recursive:true,force:true});}
