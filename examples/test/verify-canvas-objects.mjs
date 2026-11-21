/** Real four-engine Canvas -> formal object core -> production Page UI, without touching live instances. */
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {chromium,selectors} from 'playwright';
const root=process.cwd();
const aliases=[['@dancingai/inspection-page/react','packages/page/src/react/index.tsx'],['@dancingai/inspection/canvas','packages/inspection/src/runtime/canvas/index.ts'],['@dancingai/inspection/objects/browser','packages/inspection/src/runtime/objects/browser.ts'],['@dancingai/inspection/objects','packages/inspection/src/runtime/objects/index.ts']].map(([name,path])=>({find:new RegExp(`^${name}$`),replacement:`${root}/${path}`}));
const server=await createServer({root:`${root}/examples/canvas`,configFile:false,cacheDir:'/tmp/dancingai-lazu-canvas-objects',plugins:[react()],resolve:{dedupe:['react','react-dom'],alias:process.env.CANVAS_PACKAGES?[]:aliases},server:{host:'127.0.0.1',port:0,watch:null,hmr:false,fs:{allow:[root]}}});if(!process.env.CANVAS_ORIGIN)await server.listen();
await selectors.register('canvasShadow',()=>({query(root,selector){return this.queryAll(root,selector)[0]??null;},queryAll(root,selector){return(window.__roots??[]).filter(root=>root.host.isConnected).flatMap(root=>[...root.querySelectorAll(selector)]).filter(node=>node.getClientRects().length&&getComputedStyle(node).visibility!=='hidden');}}));
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--enable-webgl','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']}),page=await browser.newPage({viewport:{width:1600,height:1100}}),errors=[];
page.on('pageerror',error=>errors.push(error.message));
try {
  await page.addInitScript(()=>{window.__roots=[];const original=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const root=original.call(this,options);window.__roots.push(root);return root;};});
  await page.goto(process.env.CANVAS_ORIGIN??`http://127.0.0.1:${server.httpServer.address().port}/`);
  await page.waitForFunction(()=>window.__threeExample&&window.__pixiExample&&window.dancingai?.inspection,{},{timeout:60000});
  const captures=await page.evaluate(async()=>{
    const core=window.dancingai.inspection,results=[];
    async function pixels(dataUrl){const image=new Image();image.src=dataUrl;await image.decode();const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;const context=canvas.getContext('2d');context.drawImage(image,0,0);const bytes=context.getImageData(0,0,canvas.width,canvas.height).data;let transparent=0;for(let i=3;i<bytes.length;i+=4)if(bytes[i]===0)transparent++;return {width:canvas.width,height:canvas.height,transparent};}
    for(const library of ['konva','fabric','pixi','three']){
      const example=window[`__${library}Example`],source=example.lease.scene.id;
      const item=core.list(source,2000).items.find(item=>core.objects.get(item.handle)===example.rectangle);
      if(!item)throw Error(`No native ${library} object`);
      const value=core.inspect(item.handle),highlight=core.highlight(item.handle);highlight.dispose();
      const crop=await core.capture(item.handle),scene=await core.capture(item.handle,'captureScene');
      const result={library,source,id:item.id,identity:core.objects.get(item.handle)===example.rectangle,hit:core.hitTest(source,{x:value.capabilities.bounds().x+value.capabilities.bounds().width/2,y:value.capabilities.bounds().y+value.capabilities.bounds().height/2})?.id,crop:{scope:crop.scope,...await pixels(crop.dataUrl)},scene:{scope:scene.scope,...await pixels(scene.dataUrl)},hasExport:!!value.capabilities.exportObject};
      if(value.capabilities.exportObject){const exported=await core.capture(item.handle,'exportObject');result.exported={scope:exported.scope,...await pixels(exported.dataUrl)};}
      results.push(result);
    }
    return results;
  });
  for(const result of captures){assert.equal(result.identity,true);assert.equal(result.crop.scope,'object');assert.equal(result.scene.scope,'scene');assert.ok(result.crop.width<result.scene.width||result.crop.height<result.scene.height);assert.ok(result.crop.width>0&&result.crop.height>0);if(['konva','fabric'].includes(result.library)){assert.equal(result.hasExport,true);assert.ok(result.exported.transparent>0);}else assert.equal(result.hasExport,false);}
  const shadow=selector=>page.locator('canvasShadow='+selector);
  await shadow('button[aria-label="展开 Inspection"]').click();
  if(!await shadow('[aria-label="检查数据来源"]').isVisible())await shadow('button[aria-label="React / Runtime Inspection"]').click();
  const ui=[];
  for(const result of captures){
    const label=({konva:'Konva',fabric:'Fabric',pixi:'Pixi',three:'Three'})[result.library];
    if(!await shadow('select[aria-label="检查数据来源"]').isVisible())await shadow('button[aria-label="React / Runtime Inspection"]').click();
    await shadow('select[aria-label="检查数据来源"]').selectOption({label:label+' 画布'});
    assert.equal(await shadow('button[aria-label="选择 Runtime 组件"],button[aria-label="浏览页面结构"],button[aria-label="高级诊断"]').count(),0,'Canvas heading does not retain hidden React controls');
    const objectLabel=`${label} 前景${result.library==='three'?'模型':result.library==='pixi'?'图形':'矩形'}`;
    const box=await page.evaluate(({source,id})=>window.dancingai.inspection.bounds(window.dancingai.inspection.reference(source,id)),result);
    const beforeClicks=await page.getByTestId(result.library+'-clicks').textContent();
    await shadow('button[aria-label="选择画布对象"]').click();await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
    await shadow('.dv-object-path strong').filter({hasText:objectLabel}).waitFor();
    assert.equal(await page.getByTestId(result.library+'-clicks').textContent(),beforeClicks,'picker blocks business handlers');
    await shadow('[role="tab"]').filter({hasText:'数据'}).click();
    await shadow('button[aria-label="对象图像"]').click();
    await shadow('img[alt="对象图像"]').waitFor();
    assert.equal(await shadow('nav button').filter({hasText:'导出对象'}).count(),result.hasExport?1:0);
    const frozen=(await shadow('img[alt="对象图像"]').getAttribute('src')).split(',')[1];
    await shadow('button').filter({hasText:/^加入反馈$/}).click();
    const stored=await page.evaluate(async expected=>{const api=window.dancingai.page.resources;const {items}=await api.list({limit:100});for(const item of items.filter(item=>item.mediaType==='image/png')){const data=await api.readBytes({id:item.id,maxBytes:1048576});if(data.base64===expected)return {id:item.id,totalBytes:data.totalBytes};}return null;},frozen);
    assert.ok(stored,'Notes stores exactly the previewed PNG');
    if(!await shadow('select[aria-label="检查数据来源"]').isVisible())await shadow('button[aria-label="React / Runtime Inspection"]').click();
    await shadow('[role="tab"]').filter({hasText:'结构'}).click();
    await shadow('input[aria-label="向下展示层数"]').fill('0');
    assert.equal(await shadow('[role="tabpanel"] .dv-studio-tree button').count(),1);
    await shadow('button[aria-label="整个场景结构"]').click();
    await shadow('button[aria-label="所有后代"]').click();
    const wholeCount=await shadow('[role="tabpanel"] .dv-studio-tree button').count();assert.ok(wholeCount>1);
    await shadow('[role="tabpanel"] .dv-studio-tree button').filter({hasText:objectLabel}).hover();
    assert.equal(await page.locator('[data-dancingai-overlay-root="canvas-object"]').count(),1,'structure hover highlights the original object');
    await shadow('input[aria-label="向下展示层数"]').hover();
    assert.equal(await page.locator('[data-dancingai-overlay-root="canvas-object"]').count(),0,'structure hover lease is released');
    await shadow('button[aria-label="显示结构边界"]').click();
    await shadow('button[aria-label="显示外部名称标签"]').click();
    await shadow('button[aria-label="显示结构边界"]').click();
    await shadow('button[aria-label="当前对象结构"]').click();
    await shadow('button[aria-label="所有后代"]').click();
    await shadow('input[aria-label="向下展示层数"]').fill('0');
    const resourceIds=await page.evaluate(async()=>(await window.dancingai.page.resources.list({limit:100})).items.map(item=>item.id));
    if(result.library==='pixi')await page.evaluate(()=>{const extract=window.__pixiExample.app.renderer.extract,original=extract.base64;extract.base64=async function(...args){window.__canvasCaptureWaiting=true;try{await new Promise(resolve=>{window.__releaseCanvasCapture=resolve;});return await original.apply(this,args);}finally{extract.base64=original;delete window.__releaseCanvasCapture;delete window.__canvasCaptureWaiting;}};});
    await shadow('button[aria-label="添加对话材料"]').click();await shadow('button[aria-label="添加当前对象截图"]').click();
    if(result.library==='pixi'){await page.waitForFunction(()=>window.__canvasCaptureWaiting);await page.evaluate(async()=>{await window.dancingai.page.notes.read({});window.__releaseCanvasCapture();});}
    await page.waitForFunction(async before=>(await window.dancingai.page.resources.list({limit:100})).items.some(item=>item.mediaType==='image/png'&&!before.includes(item.id)),resourceIds);
    const afterQuickScreenshot=await page.evaluate(async()=>({resources:await window.dancingai.page.resources.list({limit:100}),version:(await window.dancingai.page.notes.read({})).version}));
    await shadow('button[aria-label="添加对话材料"]').click();await shadow('button[aria-label="添加当前对象结构"]').click();
    await page.waitForFunction(async source=>{const api=window.dancingai.page.resources;for(const item of (await api.list({limit:100})).items.filter(item=>item.name==='inspection-object-structure.json')){const bytes=await api.readBytes({id:item.id,maxBytes:1048576});const value=JSON.parse(atob(bytes.base64));if(value.source.id===source&&value.range.depth===0&&value.range.scene===false&&value.structure.nodes.length===1)return true;}return false;},result.source);
    const quickPng=await page.evaluate(async before=>{const api=window.dancingai.page.resources;const row=(await api.list({limit:100})).items.find(item=>item.mediaType==='image/png'&&!before.includes(item.id));return row&&(await api.readBytes({id:row.id,maxBytes:1048576})).base64;},resourceIds);
    if(!quickPng?.startsWith('iVBOR'))console.error(JSON.stringify({library:result.library,resourceIds,afterQuickScreenshot,afterStructure:await page.evaluate(async()=>({resources:await window.dancingai.page.resources.list({limit:100}),version:(await window.dancingai.page.notes.read({})).version}))}));
    assert.ok(quickPng?.startsWith('iVBOR'),`Current ${result.library} object raster missing: ${String(quickPng).slice(0,100)}`);
    const quickDimensions=await page.evaluate(async base64=>{const image=new Image();image.src='data:image/png;base64,'+base64;await image.decode();return{width:image.naturalWidth,height:image.naturalHeight};},quickPng);
    assert.deepEqual(quickDimensions,{width:result.crop.width,height:result.crop.height},'Composer + captures the current Canvas object');
    ui.push({library:result.library,selected:objectLabel,picker:true,cropPreview:true,exactRaster:stored.totalBytes,structureDepth0:1,wholeSceneNodes:wholeCount,quickScreenshot:quickDimensions,quickStructureDepth:0,...(result.library==='pixi'?{notesReadDuringCapture:true}:{})});
  }
  const narrow=[];
  for(const width of [390,320]){await page.setViewportSize({width,height:900});await page.mouse.move(2,880);const bounds=await shadow('.dv-tool-panels').boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width);const controls=await shadow('.dv-studio-structure-controls button').evaluateAll(nodes=>nodes.map(node=>{const rect=node.getBoundingClientRect();return{label:node.getAttribute('aria-label'),x:rect.x,right:rect.right};}));assert.ok(controls.every(control=>control.x>=bounds.x&&control.right<=bounds.x+bounds.width),'Canvas range controls fit narrow workspace');narrow.push({width,shell:bounds,controls});}
  await page.setViewportSize({width:1600,height:1100});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const panel=await shadow('.dv-tool-panels').evaluate(node=>{const rect=node.getBoundingClientRect(),style=getComputedStyle(node);return{x:rect.x,y:rect.y,width:rect.width,height:rect.height,display:style.display,visibility:style.visibility,background:style.background,opacity:style.opacity};});
  assert.deepEqual(errors,[]);await mkdir('.local/canvas-objects',{recursive:true});await page.screenshot({path:'.local/canvas-objects/workspace.png'});await writeFile('.local/canvas-objects/report.json',JSON.stringify({captures,ui,narrow,panel,errors},null,2));console.log(JSON.stringify({captures,ui,narrow,panel,errors}));
} finally {await browser.close();await server.close();}
