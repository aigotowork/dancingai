/** Read-only current Admin text-entry diagnosis, using a disposable Chrome profile. */
import assert from 'node:assert/strict';
import {mkdir, mkdtemp, readFile, writeFile, rm} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {chromium, expect} from '@playwright/test';
import {attachTarget} from './cdp-target.mjs';
const root=resolve(import.meta.dirname,'../../..');
assert(tmpdir().startsWith('/Volumes/xdisk/MacMiniStorage/tmp/'));
const profile=await mkdtemp(join(tmpdir(),'diagnose-'));
const evidence=resolve(process.env.TEXT_EVIDENCE);await mkdir(evidence);
const deployment=JSON.parse(await readFile(join(root,'examples/harness/.local/deployment.json'),'utf8'));
const artifact=resolve(process.env.TEXT_ARTIFACT??join(root,'examples/extensions/browser/dist'));
const report={businessWrites:0,artifact,startedAt:new Date().toISOString()};let chrome,panel;
try{
 report.workerHash=createHash('sha256').update(await readFile(join(artifact,'service-worker.js'))).digest('hex');
 chrome=await chromium.launchPersistentContext(profile,{headless:false,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',viewport:null,args:['--enable-unsafe-extension-debugging','--window-size=1440,1000'],ignoreDefaultArgs:['--disable-extensions']});
 const cdp=await chrome.browser().newBrowserCDPSession(),extension=await cdp.send('Extensions.loadUnpacked',{path:artifact});
 const page=await chrome.newPage();await page.goto(deployment.projects[0].website+'/orders');await page.getByRole('heading',{name:'Orders',exact:true}).waitFor();
 await page.evaluate(()=>{const heading=document.querySelector('h1');const range=document.createRange();range.selectNodeContents(heading);getSelection().removeAllRanges();getSelection().addRange(range);});
 const tab=(await cdp.send('Target.getTargets',{filter:[{type:'tab',exclude:false},{exclude:true}]})).targetInfos.find(t=>t.url===page.url());
 await cdp.send('Extensions.triggerAction',{id:extension.id,targetId:tab.targetId});let target;
 await expect.poll(async()=>!!(target=(await cdp.send('Target.getTargets')).targetInfos.find(t=>t.url===`chrome-extension://${extension.id}/sidepanel/index.html`))).toBe(true);
 panel=await attachTarget(cdp,target.targetId);await panel.wait('document.querySelector("[data-server-origin]")','connection form');
 await panel.fill('[data-server-origin]',deployment.serverOrigin);await panel.evaluate('document.querySelector("[data-server-form]").requestSubmit()');
 await expect.poll(async()=>(await panel.evaluate("chrome.runtime.sendMessage({channel:'harness:local-server/1',operation:'state'})")).state.project?.projectId,{timeout:30000}).toBe(deployment.projects[0].projectId);
 report.native=await panel.evaluate("chrome.runtime.sendMessage({channel:'harness:feedback/1',operation:'state'})");
 await panel.clickText('选文批注');
 await panel.wait('document.querySelector("[data-body]")&&!document.querySelector("[data-save]").textContent.includes("正在")','text entry settled');
 await panel.fill('[data-body]','只读诊断，不提交');
 report.diagnostic=await panel.text('[data-error]');report.text=await panel.evaluate('document.body.innerText');report.feedback=await panel.evaluate("chrome.runtime.sendMessage({channel:'harness:feedback/1',operation:'state'})");
 report.saveDisabled=await panel.evaluate('document.querySelector("[data-save]").disabled');
 await panel.screenshot(join(evidence,'text-entry.png'));
 report.prepare=await panel.evaluate("chrome.runtime.sendMessage({channel:'harness:feedback/1',operation:'capture',input:{selection:'auto'}})");
 await writeFile(join(evidence,'panel.txt'),report.text);
}catch(error){report.error=error.stack;process.exitCode=1;}finally{await panel?.close().catch(()=>{});await chrome?.close();await rm(profile,{recursive:true,force:true});report.cleanup=true;await writeFile(join(evidence,'result.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({evidence,error:report.error,saveDisabled:report.saveDisabled,feedbackError:report.feedback?.state?.error,prepareError:report.prepare?.error}));}
