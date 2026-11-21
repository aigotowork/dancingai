/** @aiPurpose Exercise the actual application screenshot provider and PNG contents in isolated Chrome. */
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdir, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join, resolve} from 'node:path';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const require = createRequire(join(root, '.tools/inspection-development/package.json'));
const {chromium} = require('@playwright/test'), {build} = createRequire(join(root, 'apps/api/package.json'))('esbuild');
const output = resolve(process.argv[2]);
await mkdir(output, {recursive: false});
const bundle = await build({stdin: {contents: `import provider from './apps/inspection-page/src/screenshot-provider.js'; import {captureScreenshot} from './capabilities/inspection/runtime-visual/dist/index.js'; window.capture = (anchor, options) => captureScreenshot(anchor, provider, options);`, resolveDir: root}, bundle: true, write: false, platform: 'browser', format: 'iife', ...(process.env.CAPTURE_RENDERER_PATH ? {alias:{'html2canvas-pro':resolve(process.env.CAPTURE_RENDERER_PATH)}} : {})});
const html = '<!doctype html><html><head><style>html,body{margin:0;background:rgb(220,230,240)}main{width:800px;height:1200px;background:rgb(240,40,40)}.card{position:absolute;left:100px;top:100px;width:200px;height:100px;background:oklch(60% 0.2 250deg);color:white} .tool{position:fixed;left:100px;top:100px;width:200px;height:100px;background:magenta}</style></head><body><main><h1>Capture witness</h1><div class="card">Original component</div><div class="tool" data-dancingai-page-tools>tool excluded</div></main><script src="/bundle.js"></script></body></html>';
const server = createServer((req,res) => {res.setHeader('content-type',req.url === '/bundle.js' ? 'text/javascript' : 'text/html');res.end(req.url === '/bundle.js' ? bundle.outputFiles[0].text : html);});
server.listen(0,'127.0.0.1'); await once(server,'listening');
const browser = await chromium.launch({headless: true, executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const findings = [];
try {
  const page = await browser.newPage({viewport:{width:800,height:600}});
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  console.log(await page.evaluate(()=>({lang:navigator.language,charset:document.characterSet,canvaslang:document.createElement('canvas').lang}))); 
  await page.screenshot({path:join(output,'visible-page.png')});
  const cdp = await page.context().newCDPSession(page); await cdp.send('DOM.enable');await cdp.send('CSS.enable'); const doc = await cdp.send('DOM.getDocument');const heading = await cdp.send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'h1'});await writeFile(join(output,'fonts.json'),JSON.stringify(await cdp.send('CSS.getPlatformFontsForNode',{nodeId:heading.nodeId}),null,2));
  await writeFile(join(output,'computed.json'),JSON.stringify(await page.evaluate(() => ['html','body','main','h1','.card'].map(selector => {const e=document.querySelector(selector), c=getComputedStyle(e);return {selector,box:e.getBoundingClientRect().toJSON(),font:c.font,fontFamily:c.fontFamily,margin:c.margin,position:c.position};})),null,2));
  for (const [name, rect] of [['page',{x:0,y:0,width:800,height:600}],['component',{x:100,y:100,width:200,height:100}]]) {
    const result = await page.evaluate(async ({rect}) => window.capture({target:{type:'region',rect},viewport:{width:800,height:600,deviceScaleFactor:1},rect,visualRevision:1,capturedAt:Date.now()}),{rect});
    assert.equal(result.status,'captured',JSON.stringify(result));
    assert.equal(result.artifact.width,rect.width);assert.equal(result.artifact.height,rect.height);
    await page.screenshot({path:join(output,`${name}-visible-after.png`)});
    await writeFile(join(output,`${name}.png`),Buffer.from(result.artifact.base64,'base64'));
    const pixel = await page.evaluate(async ({image,x,y}) => {const img=new Image();img.src=`data:${image.mimeType};base64,${image.base64}`;await img.decode();const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);return [...ctx.getImageData(x,y,1,1).data];},{image:result.artifact,x:name==='page'?150:50,y:name==='page'?150:50});
    assert.ok(pixel[2]>100 && pixel[0]<150,`real blue component, tool magenta excluded: ${pixel}`);
    findings.push({name,width:result.artifact.width,height:result.artifact.height,bytes:Buffer.from(result.artifact.base64,'base64').length,pixel});
  }
  await page.evaluate(() => scrollTo(0, 300));
  await page.screenshot({path:join(output,'visible-scrolled.png')});
  const scrolled = await page.evaluate(() => window.capture({target:{type:'region',rect:{x:0,y:0,width:800,height:600}},viewport:{width:800,height:600,deviceScaleFactor:1},rect:{x:0,y:0,width:800,height:600},visualRevision:1,capturedAt:Date.now()}));
  assert.equal(scrolled.status,'captured',JSON.stringify(scrolled));
  await writeFile(join(output,'scrolled.png'),Buffer.from(scrolled.artifact.base64,'base64'));
  const aborted = await page.evaluate(async () => {const controller = new AbortController();const operation = window.capture({target:{type:'region',rect:{x:0,y:0,width:800,height:600}},viewport:{width:800,height:600,deviceScaleFactor:1},rect:{x:0,y:0,width:800,height:600},visualRevision:1,capturedAt:Date.now()},{signal:controller.signal});controller.abort();return operation;});
  assert.equal(aborted.status,'aborted');
  findings.push({name:'scrolled-page-and-cancellation',width:scrolled.artifact.width,height:scrolled.artifact.height,aborted});
  await page.evaluate(() => {window.addEventListener('message',event=>{if(event.data?.operation!=='capture')return;window.postMessage({...event.data,operation:'accepted'},location.origin);setTimeout(()=>window.postMessage({...event.data,operation:'result',result:{status:'error',code:'bridge-witness',message:'Original bridge result'}},location.origin),700);});});
  const bridge = await page.evaluate(() => window.capture({target:{type:'region',rect:{x:0,y:0,width:800,height:600}},viewport:{width:800,height:600,deviceScaleFactor:1},rect:{x:0,y:0,width:800,height:600},visualRevision:1,capturedAt:Date.now()}));
  assert.equal(bridge.status,'error');assert.match(bridge.message,/Original bridge result/);
  findings.push({name:'accepted-waits-beyond-350ms',result:bridge});
  await writeFile(join(output,'result.json'),JSON.stringify({browser:await browser.version(),findings},null,2)+'\n');
  console.log(JSON.stringify(findings));
} finally {await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
