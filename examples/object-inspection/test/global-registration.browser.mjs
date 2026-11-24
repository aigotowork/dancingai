import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {mkdir,writeFile} from 'node:fs/promises';
const server=await createServer({configFile:false,root:process.cwd(),cacheDir:'.local/object-inspection/vite-registration',optimizeDeps:{entries:['examples/object-inspection/test/global-registration.html']},server:{host:'127.0.0.1',port:0,watch:null,hmr:false}});await server.listen();
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome'}),results=[];
try {
 for(const order of ['page-first','extension-first']){
  const page=await browser.newPage(),errors=[];let fail;const failure=new Promise((_,reject)=>{fail=reject;});page.on('pageerror',error=>{errors.push(error.message);fail(error);});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/examples/object-inspection/test/global-registration.html?order=${order}`);
  await Promise.race([failure,page.waitForFunction(()=>window.globalRegistration)]);
  const result=await page.evaluate(async()=>{
   const f=window.globalRegistration,ai=window.dancingai,facade=ai.inspection;const runtimeAnnounced=f.earlyEvents.includes('registered:public-apis');f.releaseEarly();
   const legacyAbsent=!('objects' in ai)&&!('objects' in f.runtime)&&!('objectInspection' in f.runtime),runtimePublished=ai.runtime===f.runtime;
   const pageClient=ai.page.objects===f.pageObjects,pageCall=ai.page.objects.describe().kind,nativeType=facade.objects.describe().type,facadeType=facade.describe().type;
   const sourceIds=facade.sources().map(item=>item.id),storeHandle=facade.objects.find({type:'test-store'}),sameStore=facade.objects.get(storeHandle)===f.store;
   const events=[],unsubscribe=facade.subscribe(event=>events.push(event.type+':'+(event.source??''))),later=f.register(),lateHandle=facade.objects.find({source:'later'}),laterFound=facade.objects.get(lateHandle)===f.store;later.dispose();let lateStale=false;try{facade.objects.get(lateHandle);}catch{lateStale=true;}
   const handle=facade.objects.find({source:'example-injected',type:'InjectedService'}),service=facade.objects.get(handle),state=service.getState(),retained=facade.objects.retain(state,handle);service.increment();
   f.runtime.dispose();const runtimeGone=!ai.runtime,extensionAlive=ai.inspection===facade&&facade.objects.get(handle)===service,borrowAlive=facade.objects.get(retained)===state;
   f.releasePage();const pageGone=!ai.page,extensionAfterPage=facade.objects.get(handle)===service;unsubscribe();f.injected.dispose();let stale=false;try{facade.objects.get(handle);}catch{stale=true;}
   const noToolSlots=!window.dancingai?.inspection&&!window.dancingai?.runtime&&!window.dancingai?.page;
   return {runtimeAnnounced,beforeRuntime:f.beforeRuntime,legacyAbsent,runtimePublished,pageClient,pageCall,nativeType,facadeType,hasInjected:sourceIds.includes('example-injected'),sameStore,laterFound,lateStale,registered:events.includes('registered:later'),unregistered:events.includes('unregistered:later'),runtimeGone,extensionAlive,borrowAlive,pageGone,extensionAfterPage,stale,noToolSlots,finalCount:state.count};
  });
  assert.deepEqual(result,{runtimeAnnounced:true,beforeRuntime:{native:true,runtimeAbsent:true},legacyAbsent:true,runtimePublished:true,pageClient:true,pageCall:'page-json',nativeType:'NativeObjectAccess',facadeType:'ObjectInspectionFacade',hasInjected:true,sameStore:true,laterFound:true,lateStale:true,registered:true,unregistered:true,runtimeGone:true,extensionAlive:true,borrowAlive:true,pageGone:true,extensionAfterPage:true,stale:true,noToolSlots:true,finalCount:1});assert.deepEqual(errors,[]);results.push({order,result,errors});await page.close();
 }
 await mkdir('.local/object-inspection',{recursive:true});await writeFile('.local/object-inspection/global-registration-report.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results));
} finally {await browser.close();await server.close();}
