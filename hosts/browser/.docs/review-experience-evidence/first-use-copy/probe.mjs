// Recorded one-off actual Chrome check for integration report #21741.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdtemp, realpath, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {chromium,expect} from '@playwright/test';
import {attachTarget} from '../../../test/cdp-target.mjs';
const evidence=import.meta.dirname;
const artifact=resolve(evidence,'../../../dist-local-project');
const directory=await realpath(await mkdtemp(join(tmpdir(),'browser-first-use-')));
const server=createServer((_request,response)=>response.end('<!doctype html><title>First use</title><h1>First use</h1>'));
let context,panel,result;
try {
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const url=`http://127.0.0.1:${server.address().port}/`;
 context=await chromium.launchPersistentContext(directory,{executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:false,args:['--enable-unsafe-extension-debugging','--disable-background-networking'],ignoreDefaultArgs:['--disable-extensions']});
 const browser=context.browser(),cdp=await browser.newBrowserCDPSession();
 const extension=await cdp.send('Extensions.loadUnpacked',{path:artifact});
 const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');
 await expect.poll(()=>worker.evaluate(()=>chrome.action.onClicked.hasListeners())).toBe(true);
 const page=await context.newPage();await page.goto(url);
 await page.bringToFront();
 const target=(await cdp.send('Target.getTargets',{filter:[{type:'tab',exclude:false},{exclude:true}]})).targetInfos.find(value=>value.url===url);assert(target);
 await cdp.send('Extensions.triggerAction',{id:extension.id,targetId:target.targetId});
 let native;await expect.poll(async()=>!!(native=(await cdp.send('Target.getTargets')).targetInfos.find(value=>value.url===`chrome-extension://${extension.id}/sidepanel/index.html`))).toBe(true);
 panel=await attachTarget(cdp,native.targetId);
 await panel.wait('document.querySelector("[data-local-status]")?.textContent === "输入本机服务地址并连接，即可评审当前页面。"','Chinese first-use notice');
 await panel.send('Emulation.setDeviceMetricsOverride',{width:360,height:620,deviceScaleFactor:1,mobile:false});
 await panel.screenshot(join(evidence,'first-use-settings-360.png'));
 result={status:'pass',node:process.version,chrome:browser.version(),artifact,text:await panel.text('[data-local-status]'),resourceScope:'temporary ordinary HTML listener and fresh Chrome profile only; no API/project/record created'};
} finally {
 await panel?.close();await context?.close();await new Promise(done=>server.close(done));await rm(directory,{recursive:true,force:true});
 await writeFile(join(evidence,'result.json'),JSON.stringify({...result,cleanup:{closed:true,removed:true,directory}},null,2));
}
