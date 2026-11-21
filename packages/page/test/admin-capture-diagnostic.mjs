/** Finite read-only capture diagnosis against an integration-owned Admin host. Never admits save. */
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {mkdir, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {installPageControlProbe} from './inspection-ui/control/browser-journey.mjs';
const repo=fileURLToPath(new URL('../../../',import.meta.url));
const require=createRequire(join(repo,'.tools/inspection-development/package.json'));
const {chromium,selectors}=require('@playwright/test');
const output=join(repo,'apps/inspection-page/.docs/admin-capture-diagnostic',new Date().toISOString().replaceAll(':','-'));
await mkdir(output,{recursive:true});
let browser;
try {
  browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
  const page=await browser.newPage({viewport:{width:1440,height:1000}}), scripts=[];
  await installPageControlProbe(page);
  await selectors.register('filepage',()=>({query(_root,css){return globalThis.inspectionClosedRoots?.find(r=>r.querySelector('.dv-shell'))?.querySelector(css)??null;},queryAll(_root,css){return [...(globalThis.inspectionClosedRoots?.find(r=>r.querySelector('.dv-shell'))?.querySelectorAll(css)??[])];}}));
  const cdp=await page.context().newCDPSession(page); await cdp.send('Debugger.enable'); cdp.on('Debugger.scriptParsed',s=>{if(s.url.startsWith('http:'))scripts.push(s);});
  await page.route('**/api/v1/local-feedback/rpc', async route=> {if(route.request().postDataJSON().method==='save') return route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({protocol:'local-feedback/v2',admitted:false,message:'Diagnostic stops before any Annotation write'})}); await route.continue();});
  await page.goto('http://127.0.0.1:5530/orders?dancingai=true');
  await page.locator('filepage=textarea[aria-label="反馈正文"]').waitFor({timeout:45000});
  const beforeBar=await page.locator('#root > div').first().evaluate(el=>({outer:el.outerHTML.slice(0,600),at:Date.now()}));
  if(process.argv.includes('--settled')) await page.waitForFunction(()=>{const container=document.querySelector('#root > div'); const bar=container?.firstElementChild; return container?.style.position==='fixed' && container.style.height==='2px' && bar?.style.width==='0%' && bar.style.opacity==='1' && bar.style.transition==='';});
  await writeFile(join(output,'ready.json'),JSON.stringify({waitedForReset:process.argv.includes('--settled'),beforeBar,afterBar:await page.locator('#root > div').first().evaluate(el=>({outer:el.outerHTML.slice(0,600),at:Date.now()}))},null,2));
  const candidates=[];
  for(const script of scripts){if(!/dancingai|chunk-|runtime|inspection/.test(script.url))continue; const {scriptSource}=await cdp.send('Debugger.getScriptSource',{scriptId:script.scriptId}); if(!scriptSource.includes('capture-invalidated'))continue; const lines=scriptSource.split('\n'); candidates.push({url:script.url,scriptId:script.scriptId,sha256:createHash('sha256').update(scriptSource).digest('hex'),byteLength:Buffer.byteLength(scriptSource),matches:lines.flatMap((line,index)=>line.includes('capture-invalidated')?[{index,context:lines.slice(Math.max(0,index-4),index+3)}]:[])});}
  await writeFile(join(output,'sources.json'),JSON.stringify(candidates,null,2));
  await page.evaluate(()=>{globalThis.__captureDiag=[];globalThis.__registryDiag=[];globalThis.__refreshDiag=[];globalThis.__commitDiag=[];});
  const runtime=candidates.find(item=>item.url.includes('/runtime-core/'));
  const {scriptSource}=await cdp.send('Debugger.getScriptSource',{scriptId:runtime.scriptId});
  const lines=scriptSource.split('\n');
  const finalLine=lines.findIndex(line=>line.includes('captured === void 0 || controller.signal.aborted || !current2()'));
  const condition=`(globalThis.__captureDiag.push({captured:captured!==undefined,aborted:controller.signal.aborted,current:current2(),scopeCurrent:isScopeCurrent(documentScope),generation,currentGeneration:this.#registry.generation,portGeneration,currentPortGeneration:this.#screenshotPortGeneration,sessionId,currentSessionId:this.#sessionId,epoch,currentEpoch:this.#sessionEpoch,elapsed:Date.now()-started,screenshots:captured?.[1]?.map(({artifact,...rest})=>({...rest,byteLength:artifact?.base64?.length}))}),false)`;
  await cdp.send('Debugger.setBreakpoint',{location:{scriptId:runtime.scriptId,lineNumber:finalLine},condition});
  const startLine=lines.findIndex(line=>line.includes('const generation = this.#registry.generation'));
  await cdp.send('Debugger.setBreakpoint',{location:{scriptId:runtime.scriptId,lineNumber:startLine},condition:'(globalThis.__captureActive=true,false)'});
  const replaceLine=lines.findIndex(line=>line.includes('this.#state = candidate;'));
  await cdp.send('Debugger.setBreakpoint',{location:{scriptId:runtime.scriptId,lineNumber:replaceLine},condition:`(globalThis.__captureActive&&globalThis.__registryDiag.push({at:Date.now(),old:state.generation,next:candidate.generation,count:candidate.recordsById.size,stack:new Error().stack}),false)`});
  const client=candidates.find(item=>item.url.includes('/client/'));
  const clientSource=(await cdp.send('Debugger.getScriptSource',{scriptId:client.scriptId})).scriptSource;
  const refreshLine=clientSource.split('\n').findIndex(line=>line.includes('function scheduleRefresh(reason)'))+1;
  await cdp.send('Debugger.setBreakpoint',{location:{scriptId:client.scriptId,lineNumber:refreshLine},condition:`(globalThis.__captureActive&&globalThis.__refreshDiag.push({at:Date.now(),reason,stack:new Error().stack}),false)`});
  const reactScript=scripts.find(item=>item.url.includes('/runtime-react/dist/index.js'));
  const reactSource=(await cdp.send('Debugger.getScriptSource',{scriptId:reactScript.scriptId})).scriptSource;
  const commitLine=reactSource.split('\n').findIndex(line=>line.includes('#handleCommit(')&&line.trim().startsWith('#handleCommit'))+1;
  await writeFile(join(output,'react-commit-source.txt'),reactSource.split('\n').slice(commitLine-1,commitLine+15).join('\n'));
  await cdp.send('Debugger.setBreakpoint',{location:{scriptId:reactScript.scriptId,lineNumber:commitLine},condition:`(globalThis.__captureActive&&globalThis.__commitDiag.push({at:Date.now(),root:signal?.root?.containerInfo?.outerHTML?.slice(0,300),containerType:signal?.root?.containerInfo?.nodeType,host:signal?.root?.containerInfo?.host?.outerHTML?.slice(0,300),children:signal?.root?.current?.child?.type?.name,keys:Object.keys(signal?.root??{})}),false)`});
  const v=css=>page.locator('filepage='+css), button=text=>v('button').filter({hasText:new RegExp('^'+text+'$')});
  await button('整个页面').click(); await v('textarea[aria-label="反馈正文"]').fill('只读诊断，保存请求在浏览器拦截');
  await button('提交反馈').click();
  await v('[role="alert"]').filter({hasText:'Diagnostic stops'}).waitFor({timeout:30000});
  const diagnosis=await page.evaluate(()=>({capture:globalThis.__captureDiag,registry:globalThis.__registryDiag,refresh:globalThis.__refreshDiag,commits:globalThis.__commitDiag,text:globalThis.inspectionClosedRoots.find(r=>r.querySelector('.dv-shell'))?.querySelector('.dv-shell')?.innerText}));
  await writeFile(join(output,'diagnosis.json'),JSON.stringify(diagnosis,null,2));
  console.log(JSON.stringify({output,diagnosis:{...diagnosis,text:undefined}},null,2));


} finally {await browser?.close();await writeFile(join(output,'cleanup.json'),JSON.stringify({browserClosed:!browser?.isConnected(),sharedHostUntouched:true}));}
