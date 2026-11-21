/** Actual subject discovery: plain HTML, empty canvas, dynamic scene content and revocation. */
import assert from 'node:assert/strict';
import {chromium, selectors} from 'playwright';
await selectors.register('shadow', () => ({query(root, selector) {return this.queryAll(root, selector)[0] ?? null;}, queryAll(root, selector) {return (window.__roots ?? []).filter(item => item.host.isConnected).flatMap(item => [...item.querySelectorAll(selector)]);}}));
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome'});
try {
  const page = await browser.newPage({viewport:{width:1500,height:1000}}), errors = [];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{window.__roots=[];const original=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const root=original.call(this,options);window.__roots.push(root);return root;};});
  const origin=process.env.CANVAS_ORIGIN ?? 'http://127.0.0.1:5460';
  // Served by the existing dev host, with no application React tree or server dependency.
  const hostHtml = await (await page.request.get(origin+'/')).text();
  await page.route(origin+'/source-filter',route=>route.fulfill({contentType:'text/html',body:hostHtml.replace(/<script type="module" src="\/src\/main\.tsx[^"]*"><\/script>/,'<script type="module" src="/source-fixture.js"></script>')}));
  await page.route(origin+'/source-fixture.js',route=>route.fulfill({contentType:'text/javascript',body:`
    import {mount} from '/@fs${process.cwd()}/packages/page/src/browser/index.ts';
    import {registerCanvasScene} from '/@fs${process.cwd()}/packages/inspection/src/runtime/canvas/registry.ts';
    window.createScene = (label) => {
      const element = document.createElement('canvas');document.body.append(element);
      const state = {nodes:[]};
      const lease = registerCanvasScene({element,kind:'fabric',isCurrent:()=>true,inventory:()=>({nodes:state.nodes,truncated:false}),hitTest:()=>undefined,read:()=>undefined,screenshot:()=>element.toDataURL()},{label});
      return {state,lease};
    };
    window.mounted=mount({service:false});await window.mounted.ready;
  `}));
  await page.goto(origin+'/source-filter');
  const shadow=selector=>page.locator('shadow='+selector), runtime=shadow('button[aria-label="React / Runtime Inspection"]');
  await shadow('button[aria-label="展开 Inspection"]').click();
  assert.equal(await runtime.count(),0,'tool React tree must not create a business source');
  await page.evaluate(()=>{window.first=window.createScene('first scene');});
  await page.waitForFunction(()=>!!window.first); // Empty scene must still hide the launcher.
  assert.equal(await runtime.count(),0);
  await page.evaluate(()=>{window.first.state.nodes=[{id:'rect',label:'Rect',type:'Rect'}];});
  await runtime.waitFor(); await runtime.click();
  await shadow('[aria-label="画布对象树"]').waitFor();
  assert.equal(await shadow('[aria-label="检查数据来源"]').count(),0,'one source needs no source switcher');
  await page.evaluate(()=>{window.second=window.createScene('second scene');window.second.state.nodes=[{id:'text',label:'Text',type:'Text'}];});
  await shadow('[aria-label="检查数据来源"] button').filter({hasText:'second scene'}).waitFor();
  assert.equal(await shadow('[aria-label="检查数据来源"] button').count(),2,'only real canvas sources');
  await page.evaluate(()=>{window.second.lease.dispose();});
  await shadow('[aria-label="检查数据来源"]').waitFor({state:'detached'});
  await page.evaluate(()=>{window.first.state.nodes=[];});
  await runtime.waitFor({state:'detached'});
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({plainHtmlHidesReact:true,emptyCanvasHidden:true,dynamicContentDetected:true,singleSourceNoSwitcher:true,removedSourceHidden:true}));
} finally {await browser.close();}
