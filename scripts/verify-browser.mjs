/** @aiPurpose Real authenticated Runtime + Page + Workbench, HMR and original lease withdrawal. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {preflightBrowserExecutable} from './browser-executable.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const directory=await mkdtemp(join(tmpdir(),'dancingai-browser-'));
const servicePort=18222,readingPort=18432,workbenchPort=18296;
let browser,page,child,output='',exited=false;
const source=join(root,'examples/reading-room/src/reading-room.tsx');
const host=join(root,'examples/reading-room/src/inspection-page-host.mjs');
const original=await readFile(source,'utf8'),originalHost=await readFile(host,'utf8');
async function until(check,timeout=60000){const start=Date.now();while(!await check()){if(Date.now()-start>timeout)throw new Error('Browser host startup deadline exceeded: '+output.slice(-1800));await new Promise(r=>setTimeout(r,100));}}
try{
 child=spawn(process.execPath,['scripts/dev.mjs'],{cwd:root,env:{...process.env,DANCINGAI_DATA:directory,DANCINGAI_SERVICE_PORT:String(servicePort),EXAMPLE_READING_PORT:String(readingPort),WORKBENCH_PORT:String(workbenchPort)},stdio:['ignore','pipe','pipe']});
 child.on('exit',()=>{exited=true;});for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{output+=chunk;});
 await until(()=>{if(exited)throw new Error(output);return output.includes('"readingRoom"');});
 const state=JSON.parse(await readFile(join(directory,'private.json'),'utf8'));
 browser=await chromium.launch({headless:true,executablePath:await preflightBrowserExecutable()});
 page=await browser.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({id,token,origin})=>{
  localStorage.setItem(`dancingai:token:${origin}:${id}`,token);
  window.__migrationShadows=[];const attach=Element.prototype.attachShadow;
  Element.prototype.attachShadow=function(options){const shadow=attach.call(this,options);window.__migrationShadows.push({host:this,shadow});return shadow;};
 },{id:state.projectId,token:state.clientCredential,origin:`http://127.0.0.1:${servicePort}`});
 await page.goto(`http://127.0.0.1:${readingPort}/?dancingai=true`);
 await page.waitForFunction(()=>window.dancingai?.runtime?.components.list()?.status==='ready',null,{timeout:60000});
 await page.waitForFunction(()=>window.__migrationShadows.some(x=>x.host.isConnected&&x.shadow.querySelector('button[aria-label="展开 Inspection"]')),null,{timeout:60000});
 const initial=await page.evaluate(()=>{window.__migrationLease=window.dancingai.runtime.acquireLocalComponents(document);const s=window.__migrationLease.getSnapshot();return {generation:s.indexGeneration,records:s.records.map(x=>x.displayName)};});
 assert(initial.records.includes('ReadingRoom'));
 await page.evaluate(()=>window.__migrationShadows.find(x=>x.host.isConnected&&x.shadow.querySelector('button[aria-label="展开 Inspection"]')).shadow.querySelector('button[aria-label="展开 Inspection"]').click());
 assert.equal(await page.locator('[data-dancingai-review-control-host]').count(),1);
 await page.getByRole('button',{name:'Mark as read'}).click();
 await writeFile(source,original+'\n// Migration verification HMR witness.\n');
 await page.waitForFunction(g=>window.dancingai?.runtime?.components.list()?.indexGeneration>g,initial.generation,{timeout:30000});
 await writeFile(host,originalHost+'\n// Migration verification Page host replacement.\n');
 await page.waitForFunction(()=>window.__migrationShadows.filter(x=>!x.host.isConnected).length>0&&document.querySelectorAll('[data-dancingai-review-control-host]').length===1,null,{timeout:30000});
 const workbench=await browser.newPage();await workbench.goto(`http://127.0.0.1:${servicePort}/ui/`);assert.equal((await workbench.title()).length>0,true);await workbench.close();
 const withdrawn=await page.evaluate(()=>{const runtime=window.dancingai.runtime;runtime.dispose();return {status:window.__migrationLease.getSnapshot().status,published:Boolean(window.dancingai?.runtime),hosts:document.querySelectorAll('[data-dancingai-review-control-host]').length};});
 assert.equal(withdrawn.status,'revoked');assert.equal(withdrawn.published,false);assert.equal(withdrawn.hosts,0);
 assert.deepEqual(errors,[]);
 console.log('Authenticated original component read, Page interaction, business click, source/host HMR, single owner, Workbench assets and disposal withdrawal passed.');
}catch(error){console.error(output.slice(-8000));if(page)console.error(await page.evaluate(()=>({text:document.body.innerText.slice(-1200),identity:window.dancingai?.runtime?.identityStatus})).catch(()=>null));throw error;}finally{
 await writeFile(source,original);await writeFile(host,originalHost);await browser?.close();
 if(child&&!exited){child.kill('SIGTERM');await until(()=>exited,15000);}
 await rm(directory,{recursive:true,force:true});
}
