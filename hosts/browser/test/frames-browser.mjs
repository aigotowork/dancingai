/** Actual MV3 allFrames injection: admitted cross-origin Documents and repeat action reuse. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium,expect} from '@playwright/test';
const temporary=await mkdtemp(join(tmpdir(),'dancingai-frame-extension-'));
const artifact=join(temporary,'extension');
await cp(resolve(process.env.BROWSER_IFRAME_ARTIFACT??'hosts/browser/dist'),artifact,{recursive:true});
// A temporary profile can explicitly admit a child site, simulating the
// authority granted by the native permissions prompt; it does not test that UI.
const manifest=JSON.parse(await readFile(join(artifact,'manifest.json'),'utf8'));
const granted=process.env.BROWSER_IFRAME_GRANTED!=='false';
if(granted)manifest.host_permissions=['http://localhost/*'];
await writeFile(join(artifact,'manifest.json'),JSON.stringify(manifest));
const child=createServer((_request,response)=>{response.setHeader('Content-Type','text/html');response.end('<!doctype html><title>Extension child</title><h1>Cross origin business</h1><button id="target" onclick="this.textContent=\'ACTIVATED\'">Child target</button>');});
await new Promise(done=>child.listen(0,'127.0.0.1',done));
const childOrigin=`http://localhost:${child.address().port}`;
const server=createServer((_request,response)=>{response.setHeader('Content-Type','text/html');response.end(`<!doctype html><title>Extension frame parent</title><h1>Shell</h1><iframe title="Admitted business" src="${childOrigin}/" style="width:1100px;height:680px"></iframe>`);});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
let context,cdp,xvfb;
try {
  xvfb=spawn('Xvfb',['-displayfd','3','-screen','0','1440x1100x24','-nolisten','tcp'],{stdio:['ignore','ignore','pipe','pipe']});
  const display=String((await once(xvfb.stdio[3],'data'))[0]).trim();
  context=await chromium.launchPersistentContext(join(temporary,'profile'),{executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE??'/usr/bin/google-chrome',headless:false,env:{...process.env,DISPLAY:':'+display},viewport:{width:1440,height:1100},args:['--no-sandbox','--enable-unsafe-extension-debugging'],ignoreDefaultArgs:['--disable-extensions']});
  // Observe the original closed UI only in this isolated acceptance profile.
  await context.addInitScript(()=>{const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){return attach.call(this,{...options,mode:'open'});};});
  cdp=await context.browser().newBrowserCDPSession();const {id}=await cdp.send('Extensions.loadUnpacked',{path:artifact});
  const worker=await (context.serviceWorkers()[0]??context.waitForEvent('serviceworker'));
  await expect.poll(()=>worker.evaluate(()=>chrome.action.onClicked.hasListeners())).toBe(true);
  const page=await context.newPage();await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const frame=page.frames().find(frame=>frame.parentFrame());assert.ok(frame);
  assert.equal(await frame.locator('[data-dancingai-page-tools]').count(),0);
  const {targetInfos}=await cdp.send('Target.getTargets',{filter:[{type:'tab',exclude:false},{exclude:true}]});
  const target=targetInfos.find(target=>target.url===page.url());assert.ok(target);
  const activate=async()=>{await page.bringToFront();await cdp.send('Extensions.triggerAction',{id,targetId:target.targetId});};
  await activate();
  await expect(page.locator('[data-dancingai-page-tools]')).toHaveCount(1,{timeout:15000});
  if(!granted){
    await expect(page.getByLabel('检查页面').locator('option').nth(1)).toContainText('内部未接入');
    assert.equal(await frame.locator('[data-dancingai-page-tools]').count(),0);
    console.log(JSON.stringify({crossOriginExtension:true,ungrantedChildUntouched:true,parentAvailable:true}));
  }else {
  await expect(frame.locator('[data-dancingai-page-tools]')).toHaveCount(1,{timeout:15000}).catch(async error=>{console.error(JSON.stringify({childUrl:frame.url(),action:await context.serviceWorkers()[0].evaluate(async()=>({title:await chrome.action.getTitle({}),badge:await chrome.action.getBadgeText({})}))}));throw error;});
  await expect(page.getByLabel('检查页面').locator('option').nth(1)).toHaveText('Admitted business');
  await page.getByLabel('检查页面').selectOption(await page.getByLabel('检查页面').locator('option:not(:disabled)').nth(1).getAttribute('value'));
  await page.locator('.dv-tool-launcher button[aria-label="选择 HTML 元素"]').click();
  await frame.locator('#target').click();
  await expect(page.getByRole('textbox',{name:'想法正文',exact:true})).toHaveValue(/\[#1\]/);
  await expect(frame.locator('#target')).toHaveText('Child target');
  await expect(frame.locator('[data-dancingai-page-tools]')).toBeHidden();
  await activate();
  await expect(frame.locator('[data-dancingai-page-tools]')).toHaveCount(1);
  await expect(page.locator('[data-dancingai-page-tools]')).toHaveCount(1);
  console.log(JSON.stringify({crossOriginExtension:true,admittedDocuments:true,originalPicker:true,businessClickSuppressed:true,repeatedActionOneWorkspace:true}));
  }
} finally {
  await cdp?.detach();await context?.close();await new Promise(done=>server.close(done));await new Promise(done=>child.close(done));xvfb?.kill();await rm(temporary,{recursive:true,force:true});
}
