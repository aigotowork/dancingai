/** No DancingAI Vite plugin: real dev Fiber, updates without DOM changes, late injection and local frozen handoff. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium,selectors} from 'playwright';
await selectors.register('shadow',()=>({query(r,s){return this.queryAll(r,s)[0]??null;},queryAll(r,s){return(window.__roots??[]).filter(r=>r.host.isConnected).flatMap(r=>[...r.querySelectorAll(s)]);}}));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE??'/usr/bin/google-chrome'});
try {
  for(const mode of (process.env.REACT_BROWSER_MODES ?? 'component,injected').split(',')) {
    const page=await browser.newPage({viewport:{width:1440,height:1000}}), errors=[],serviceTraffic=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('request',request=>{if(/\/dancingai\/(?:api\/|service\.json|runtime|client)/.test(request.url()))serviceTraffic.push(request.url());});
    page.on('websocket',socket=>{if(/\/dancingai\//.test(socket.url()))serviceTraffic.push(socket.url());});
    await page.addInitScript(()=>{window.__roots=[];const original=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const root=original.call(this,options);window.__roots.push(root);return root;};});
    const origin=process.env.REACT_BROWSER_ORIGIN??'http://127.0.0.1:5439';
    await page.goto(origin+(mode==='injected'?'/?inject=true':'/'));
    await page.getByRole('button',{name:'Count 0',exact:true}).click();
    await page.getByRole('button',{name:'修改未显示的状态',exact:true}).click();
    if(mode==='injected') {
      const artifact=await readFile(process.env.REACT_BROWSER_ARTIFACT??new URL('../../packages/page/dist/browser/dancingai.global.js',import.meta.url),'utf8');
      await page.route(origin+'/dancingai.js',route=>route.fulfill({contentType:'text/javascript',body:artifact}));
      await page.evaluate(()=>{const script=document.createElement('script');script.src='/dancingai.js';script.dataset.service='false';document.head.append(script);});
    }
    const shadow=selector=>page.locator('shadow='+selector);
    await shadow('button[aria-label="展开 Inspection"]').click();
    await shadow('button[aria-label="React / Runtime Inspection"]').click();
    await shadow('[aria-label="组件结构树"] button[aria-label="展开"]').click();
    // Default depth + selected child: exact measured selection, never the App union.
    // Sibling selection + ancestor preview: retain one confirmed child outline.
    // Depth/focus changes + hidden/restored overview: preserve the selected identity.
    async function selectedOutline(name, subject) {
      const row=shadow('[data-tree-node-id][data-selected="true"]');
      assert.equal((await row.innerText()).trim(),name);
      const id=await row.getAttribute('data-tree-node-id');
      const outline=shadow(`.box[data-node-id="${id}"][data-emphasis]`);await outline.waitFor();
      assert.equal(await shadow('.box[data-emphasis]').count(),1);
      const actual=await outline.boundingBox(),expected=await page.locator(subject).boundingBox();
      for(const key of ['x','y','width','height'])assert.ok(Math.abs(actual[key]-expected[key])<1,`${name} ${key} must match its own DOM range`);
      return outline;
    }
    await shadow('button[title="Counter"]').click();await page.mouse.move(1400,950);
    await selectedOutline('Counter','section');
    await shadow('button[title="ClassCounter"]').click();await page.mouse.move(1400,950);
    await selectedOutline('ClassCounter','button:text-is("Class 0")');
    await shadow('button[title="App"]').focus();
    await shadow('.box[data-preview] .exploration-label').filter({hasText:/^App$/}).waitFor();
    await selectedOutline('ClassCounter','button:text-is("Class 0")');
    await page.mouse.move(1400,950);
    await shadow('.box[data-emphasis] .exploration-boundary[data-current]').waitFor();
    for(const label of ['深度 +','深度 −','聚焦所选对象','返回整页结构']) {
      await shadow(`[aria-label="组件结构树"] button[aria-label="${label}"]`).click();await page.mouse.move(1400,950);
      await selectedOutline('ClassCounter','button:text-is("Class 0")');
    }
    await shadow('button[aria-label="隐藏结构轮廓"]').click();await page.mouse.move(1400,950);
    assert.equal(await shadow('.box').count(),0);
    await shadow('button[aria-label="显示结构轮廓"]').click();await page.mouse.move(1400,950);
    await selectedOutline('ClassCounter','button:text-is("Class 0")');
    await page.getByRole('button',{name:'Class 0',exact:true}).click();
    await shadow('button[title="ClassCounter"]').click();
    await shadow('[aria-label="React 组件状态"]').filter({hasText:'1'}).waitFor();
    await shadow('button[title="Counter"]').click();
    await shadow('[aria-label="React Props"]').filter({hasText:'Browser Counter'}).waitFor();
    await shadow('[aria-label="React 状态槽位"] .dv-runtime-value-row').filter({hasText:'槽位 #2'}).locator('dd').filter({hasText:/^1$/}).waitFor();
    await page.getByRole('button',{name:'修改未显示的状态',exact:true}).click();
    await shadow('[aria-label="React 状态槽位"] .dv-runtime-value-row').filter({hasText:'槽位 #2'}).locator('dd').filter({hasText:/^2$/}).waitFor();
    await shadow('button[aria-label="选择 Runtime 组件"]').click();
    await page.getByRole('button',{name:'Count 1',exact:true}).click();
    await shadow('[aria-label="React Props"]').filter({hasText:'Browser Counter'}).waitFor();
    await page.mouse.move(1400,950);await selectedOutline('Counter','section');
    assert.equal(await page.getByRole('button',{name:'Count 1',exact:true}).count(),1,'picker must suppress the business click');
    assert.equal(await shadow('button').filter({hasText:/^检查$/}).isDisabled(),true);
    assert.equal(await shadow('button').filter({hasText:/^操作$/}).isDisabled(),true);
    // The tool's own separate Shadow DOM React root must not appear in the business tree.
    const tree=await shadow('[aria-label="组件结构树"]').innerText();assert.ok(tree.includes('App'));assert.ok(!tree.includes('LocalReactPanel'));assert.ok(!tree.includes('Workspace'));assert.ok(!tree.includes('DancingAI'));
    await shadow('button').filter({hasText:/^读取截图$/}).click();
    const raster = shadow('img[alt="对象截图缩略图"]'); await raster.waitFor();
    const frozenSrc = await raster.getAttribute('src');
    await shadow('button[aria-label="预览对象截图"]').click();
    await shadow('img[alt="对象截图原图"]').waitFor(); await page.keyboard.press('Escape');
    await shadow('button').filter({hasText:/^截图到反馈$/}).click();
    await shadow('[aria-label="想法资源"] img').waitFor();
    await shadow('button[aria-label="React / Runtime Inspection"]').click();
    await shadow('button[title="Counter"]').click();
    await shadow('button').filter({hasText:/^添加到反馈$/}).click();
    await shadow('textarea[aria-label="反馈正文"]').waitFor();
    const downloadPromise=page.waitForEvent('download');await shadow('button[aria-label="下载上下文 JSON"]').click();
    const download=await downloadPromise;const bundle=JSON.parse(await readFile(await download.path(),'utf8'));
    const image = bundle.resources.find(value=>value.mediaType.startsWith('image/')); assert.equal(`data:${image.mediaType};base64,${image.base64}`,frozenSrc); assert.ok(image.page.url.includes(origin));
    const resource=bundle.resources.find(value=>value.name==='react-Counter.json');assert.ok(resource);
    const detail=JSON.parse(Buffer.from(resource.base64,'base64').toString());
    assert.equal(detail.component.displayName,'Counter');assert.equal(detail.slots[1].preview,2);assert.ok(!detail.component.source);assert.ok(detail.page.url.includes(origin));
    await shadow('button[aria-label="React / Runtime Inspection"]').click();
    await shadow('button[title="Counter"]').click();await shadow('[aria-label="React Props"]').waitFor();
    await page.getByRole('button',{name:'切换计数器',exact:true}).click();
    await shadow('[aria-label="选中组件详情"]').filter({hasText:'原组件已卸载'}).waitFor();
    assert.equal(await shadow('.box[data-emphasis]').count(),0,'unmounted selection must release its outline');
    await page.getByRole('button',{name:'切换计数器',exact:true}).click();
    await shadow('button[title="Counter"]').waitFor();
    assert.equal(await shadow('[aria-label="React Props"]').count(),0);
    assert.deepEqual(errors,[]);assert.deepEqual(serviceTraffic,[]);
    console.log(JSON.stringify({mode,defaultDepthSelection:true,selectionSurvivesPreview:true,selectionSurvivesNavigation:true,pickerSelectionHighlight:true,componentTree:true,props:true,stateWithoutDomUpdate:true,localExport:true,screenshotPreviewAndSend:true,exactRaster:true,unmountRevocation:true,noServiceTraffic:true}));
    await page.close();
  }
} finally {await browser.close();}
