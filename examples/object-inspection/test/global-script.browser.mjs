/** A real script-tag bundle and an independently loaded third-party module share one Document registry. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {mkdir,writeFile} from 'node:fs/promises';
const server=await createServer({configFile:false,root:process.cwd(),cacheDir:'.local/object-inspection/vite-global-script',optimizeDeps:{noDiscovery:true},server:{host:'127.0.0.1',port:0,watch:null,hmr:false}});
await server.listen();
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome'}),results=[];
try {
 for(const order of ['extension-first','script-first']){
  const page=await browser.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/examples/object-inspection/test/bare.html`);
  const inject=()=>page.evaluate(async()=>{const {injectExampleAdapter}=await import('/examples/object-inspection/injected-adapter.ts');window.injectedAdapter=injectExampleAdapter(document);});
  if(order==='extension-first')await inject();
  await page.addScriptTag({path:'packages/page/dist/browser/dancingai.global.js'});
  await page.evaluate(async()=>{window.scriptMount=window.DancingAI.mount({service:false,frames:false});await window.scriptMount.ready;});
  if(order==='script-first')await inject();
  const result=await page.evaluate(async()=>{
   const facade=window.dancingai.inspection,handle=facade.objects.find({type:'InjectedService'}),object=facade.objects.get(handle),same=object===window.injectedAdapter.service;
   const pageObjects=window.dancingai.page.objects,localOnly=!window.dancingai.runtime;
   const html=(await pageObjects.listSources({})).items.find(item=>item.source.kind==='html').source;
   const pageHandle=(await pageObjects.query({source:html,selector:'#app'})).items[0].handle;
   const pageRead=(await pageObjects.read({handle:pageHandle})).kind==='html';
   let jsonRejectedNative=false,nativeRejectedJson=false;
   try{await pageObjects.read({handle});}catch{jsonRejectedNative=true;}
   try{facade.objects.get(pageHandle);}catch{nativeRejectedJson=true;}
   const pageJsonSeparate=!('objects' in window.dancingai)&&pageRead&&jsonRejectedNative&&nativeRejectedJson;
   object.increment();window.scriptMount.dispose();const afterScriptDispose=window.dancingai.inspection===facade&&facade.objects.get(handle)===object;
   await Promise.resolve(); // Page intentionally defers final local lease teardown to a microtask.
   window.injectedAdapter.dispose();let stale=false;try{facade.objects.get(handle);}catch{stale=true;}
   return {same,pageJsonSeparate,localOnly,afterScriptDispose,stale,finalCount:object.getState().count,toolsGone:!window.dancingai?.inspection&&!window.dancingai?.page};
  });
  assert.deepEqual(result,{same:true,pageJsonSeparate:true,localOnly:true,afterScriptDispose:true,stale:true,finalCount:1,toolsGone:true});assert.deepEqual(errors,[]);results.push({order,result,errors});await page.close();
 }
 await mkdir('.local/object-inspection',{recursive:true});await writeFile('.local/object-inspection/global-script-report.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results));
} finally {await browser.close();await server.close();}
