/** Real native action upgrades an existing local Studio; all service data and Chrome profiles are disposable. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium,expect} from '@playwright/test';
import {createDancingAI} from '@dancingai/api/binding';
const evidence=resolve('.local/browser-service-activation');await mkdir(evidence,{recursive:true});
const temporary=await mkdtemp(join(tmpdir(),'dancingai-activation-')),checks=[],requests=[];
const bindings=[];
const server=createServer((req,res)=>{
  requests.push({method:req.method,url:req.url});
  void (async()=>{for(const binding of bindings)if(await binding.handleRequest(req,res))return;res.writeHead(404).end();})().catch(error=>{console.error(error);res.writeHead(500).end();});
});
await new Promise(done=>server.listen(0,'0.0.0.0',done));
const pageOrigin=process.env.STUDIO_ACTIVATION_ORIGIN??'http://127.0.0.1:6216';
const serviceOrigin=new URL(pageOrigin);serviceOrigin.port=String(server.address().port);
const origin=serviceOrigin.origin;
let context,xvfb;
try {
 for(const name of ['a','b'])bindings.push(await createDancingAI({publicOrigin:origin,basePath:`/${name}/`,projectId:`activation-${name}`,dataDirectory:join(temporary,name),allowedOrigins:[pageOrigin]}));
 xvfb=spawn('Xvfb',['-displayfd','3','-screen','0','1440x1000x24','-nolisten','tcp'],{stdio:['ignore','ignore','pipe','pipe']});
 const display=String((await once(xvfb.stdio[3],'data'))[0]).trim();
 context=await chromium.launchPersistentContext(join(temporary,'profile'),{executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE??'/usr/bin/google-chrome',headless:false,env:{...process.env,DISPLAY:':'+display},viewport:{width:1440,height:1000},args:['--no-sandbox','--enable-unsafe-extension-debugging'],ignoreDefaultArgs:['--disable-extensions']});
 const cdp=await context.browser().newBrowserCDPSession();
 const {id}=await cdp.send('Extensions.loadUnpacked',{path:resolve('hosts/browser/dist')});
 const page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){return attach.call(this,{...options,mode:'open'});};});
 await page.goto(pageOrigin+'/?scene=css');
 await expect(page.locator('[data-live-tools=true]')).toHaveCount(1);
 await expect(page.locator('.reading-room h1')).toBeVisible();
 assert((await page.locator('.canvas-viewport').boundingBox()).height>300,'Live canvas must retain usable space below the header');
 await expect(page.locator('.dv-studio-inspect')).toHaveCount(1);
 await page.waitForFunction(()=>!!window.dancingai?.page);
 await page.evaluate(()=>window.dancingai.page.panels.open({panel:'notes'}));
 const editor=page.getByRole('textbox',{name:'反馈正文',exact:true});
 await expect(editor).toBeVisible();await editor.fill('Activation preserves the original draft');
 await page.evaluate(async()=>{
  await window.dancingai.page.notes.addResource({requestId:'activation-material',resource:{source:'file',name:'activation.txt',mediaType:'text/plain',base64:'aGVsbG8='}});
  window.activationContent=(await window.dancingai.page.notes.read({})).content;
 });
 await page.evaluate(()=>{window.activationOriginal={host:document.querySelector('[data-dancingai-page-tools]'),page:window.dancingai.page,editor:(function find(root){for(const element of root.querySelectorAll('*')){if(element.matches('[aria-label="反馈正文"]'))return element;if(element.shadowRoot){const result=find(element.shadowRoot);if(result)return result;}}})(document)};});
 const localRequests=requests.length;
 assert.equal(localRequests,0);
 checks.push('6216 CSS entry mounts one real Studio and original local draft without discovering a service');
 async function configure(endpoint) {
  const options=await context.newPage();await options.goto(`chrome-extension://${id}/options/index.html`);
  const field=options.getByLabel('服务地址');await expect(field).toBeEnabled();await field.fill(endpoint);
  const save=options.getByRole('button',{name:'保存设置'});if(await save.isEnabled())await save.click();
  await expect(options.locator('#status')).toContainText('已保存');await options.close();
 }
 async function activate(expectedError='') {
  const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');
  const completed=await worker.evaluate(()=>{
    if(globalThis.activationCompleted===undefined){globalThis.activationCompleted=0;const original=chrome.action.setTitle.bind(chrome.action);chrome.action.setTitle=async options=>{await original(options);globalThis.activationCompleted++;};}
    return globalThis.activationCompleted;
  });
  await page.bringToFront();
  const {targetInfos}=await cdp.send('Target.getTargets',{filter:[{type:'tab',exclude:false},{exclude:true}]});
  const target=targetInfos.find(item=>item.url===page.url());assert(target);
  await cdp.send('Extensions.triggerAction',{id,targetId:target.targetId});
  await expect.poll(()=>worker.evaluate(()=>globalThis.activationCompleted)).toBeGreaterThan(completed);
  await expect.poll(()=>worker.evaluate(()=>chrome.action.getTitle({}))).toContain(expectedError||'打开 DancingAI');
 }
 async function original() {
  await expect(editor).toHaveValue(/Activation preserves the original draft/);
  assert(await page.evaluate(async()=>JSON.stringify((await window.dancingai.page.notes.read({})).content)===JSON.stringify(window.activationContent)));
  assert(await page.evaluate(()=>window.activationOriginal.host===document.querySelector('[data-dancingai-page-tools]')&&window.activationOriginal.page===window.dancingai.page&&window.activationOriginal.editor.isConnected));
  await expect(page.locator('[data-dancingai-page-tools]')).toHaveCount(1);
 }
 await configure(origin+'/a/');await activate();
 await expect(page.getByRole('button',{name:'发送反馈',exact:true})).toBeEnabled();await original();
 assert(requests.some(item=>item.url.startsWith('/a/')&&item.url.includes('discovery')));
 checks.push('native action connects existing local-only editor to configured service A without replacing editor, Page facade or Studio host');
 const beforeRepeat=requests.length;await activate();await original();assert.equal(requests.length,beforeRepeat);
 checks.push('repeated native action reuses the admitted connection without repeating discovery');
 await configure(origin+'/b/');await activate();await original();
 assert(requests.some(item=>item.url.startsWith('/b/')&&item.url.includes('discovery')));
 checks.push('idle explicit A→B switch retains the original draft and UI');
 await configure('');const beforeBlank=requests.length;await activate();await original();assert.equal(requests.length,beforeBlank);
 await expect(page.getByRole('button',{name:'发送反馈',exact:true})).toBeEnabled();checks.push('empty extension address only reveals and preserves service B');
 await configure(origin+'/missing/');await activate('服务');await original();
 await configure(origin+'/a/');await activate();await original();checks.push('unreachable destination reports an action error and allows reconnection without losing the draft');
 await page.screenshot({path:join(evidence,'live.png'),fullPage:true});
 const prototype=await context.newPage();await prototype.goto(pageOrigin+'/?scene=css&tools=prototype');
 await expect(prototype.locator('[data-ui-layout=floating-inspector]')).toBeVisible();await expect(prototype.locator('[data-dancingai-page-tools]')).toHaveCount(0);
 checks.push('fixture prototype remains separately available without mounting the real workspace');
 assert(!requests.some(item=>/\/(submit|importCapture)$/.test(item.url)),'Activation must never submit feedback or materials');
 assert.deepEqual(errors,[]);
 await writeFile(join(evidence,'report.json'),JSON.stringify({pageOrigin,checks,requests,errors,limitations:['Temporary Chrome profile; no installed extension settings changed.','Service-backed project Runtime transports are not redirected; the tested owner is the local Page.']},null,2));
 console.log(JSON.stringify({evidence,checks,errors},null,2));
}finally{
 await context?.close();xvfb?.kill();for(const binding of bindings)await binding.close();await new Promise(done=>server.close(done));await rm(temporary,{recursive:true,force:true});
}
