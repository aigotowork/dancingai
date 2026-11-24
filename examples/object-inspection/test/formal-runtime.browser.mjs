import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {mkdir,writeFile} from 'node:fs/promises';
// Ephemeral loopback server; existing development instances remain untouched.
const server=await createServer({configFile:false,root:process.cwd(),cacheDir:'.local/object-inspection/vite-formal-runtime',optimizeDeps:{entries:['examples/object-inspection/test/formal-runtime.html'],include:['react','react-dom/client','konva','fabric','pixi.js','three']},plugins:[react()],resolve:{dedupe:['react','react-dom'],alias:process.env.DANCINGAI_OBJECTS_SOURCE==='1'?[...['values','protocol','context'].map(name=>({find:`@dancingai/inspection-contracts/${name}`,replacement:`${process.cwd()}/packages/inspection-contracts/src/${name}/index.ts`})),...['canvas','objects','objects/browser','client'].map(name=>({find:new RegExp(`^@dancingai/inspection/${name}$`),replacement:`${process.cwd()}/packages/inspection/src/${name==='client'?'client/index.ts':`runtime/${name==='objects/browser'?'objects/browser.ts':`${name}/index.ts`}`}`}))]:[]},server:{host:'127.0.0.1',port:0,watch:null,hmr:false}});await server.listen();
const address=server.httpServer.address(),browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--enable-webgl','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
 const page=await browser.newPage(),errors=[];let rejectLoad;const loadError=new Promise((_,reject)=>{rejectLoad=reject;});page.on('pageerror',error=>{errors.push(error.message);rejectLoad(error);});
 await page.goto(`http://127.0.0.1:${address.port}/examples/object-inspection/test/formal-runtime.html`);
 await Promise.race([loadError,page.waitForFunction(()=>window.formal?.counterRef.current&&window.formal?.imperativeRef.current,{},{timeout:45000})]);
 const result=await page.evaluate(async()=>{
  const f=window.formal,{inspection,native}=f.first;
  const shared=f.first.inspection===f.second.inspection;
  const handles=f.leases.map(lease=>{const source=lease.scene.id;return native.list(source,200).items.find(item=>lease.scene.adapter.getObject(item.id)===[f.konva,f.fabric,f.pixi,f.three][f.leases.indexOf(lease)]).handle;});
  const identities=handles.map((handle,index)=>native.get(handle)===[f.konva,f.fabric,f.pixi,f.three][index]);
  native.get(handles[0]).x(55);native.get(handles[1]).set({left:56});native.get(handles[2]).position.x=57;native.get(handles[3]).position.x=.5;
  const captures=[];for(const handle of handles){const image=await inspection.capture(handle,'captureScene');captures.push(image.scope==='scene'&&image.dataUrl.startsWith('data:image/png;base64,'));}
  const react=native.list('react').items,cl=react.find(item=>item.label==='Counter'),im=react.find(item=>item.label==='Imperative'),plain=react.find(item=>item.label==='Plain');
  const classIdentity=native.get(cl.handle)===f.counterRef.current,classCall=native.get(cl.handle).increment(),refIdentity=native.get(im.handle)===f.imperativeRef.current,refCall=native.get(im.handle).ping();let plainUnavailable=false;try{native.get(plain.handle);}catch(error){plainUnavailable=error.code==='UNAVAILABLE';}
  const customHandle=native.find({type:'Character'}),object=native.get(customHandle),bag=object.getInventory();bag.getItem().use();const retained=native.retain(bag,customHandle);f.first.dispose();const afterFirstDispose=f.second.native.get(retained)===bag;f.custom.dispose();let staleRetain=false;try{native.get(retained);}catch{staleRetain=true;}
  const dom=native.list('dom',2000).items,toolExcluded=!dom.some(item=>item.label==='button#tool');
  const runtimeNative=window.dancingai.inspection.objects,storeHandle=runtimeNative.find({type:'custom-store'}),publicApiIdentity=runtimeNative.get(storeHandle)===f.apiStore,publicApiCall=runtimeNative.get(storeHandle).increment();
  f.fabricCanvas.remove(f.fabric);let removed=false;try{native.get(handles[1]);}catch{removed=true;}f.leases[0].dispose();let unregistered=false;try{native.get(handles[0]);}catch{unregistered=true;}
  f.runtime.dispose();f.second.dispose();let terminal=false;try{native.sources();}catch{terminal=true;}
  return {shared,identities,captures,position:[f.konva.x(),f.fabric.left,f.pixi.position.x,f.three.position.x],classIdentity,classCall,refIdentity,refCall,plainUnavailable,afterFirstDispose,staleRetain,toolExcluded,publicApiIdentity,publicApiCall,removed,unregistered,terminal,potion:bag.getItem().quantity};
 });
 assert.deepEqual(result,{shared:true,identities:[true,true,true,true],captures:[true,true,true,true],position:[55,56,57,.5],classIdentity:true,classCall:1,refIdentity:true,refCall:'pong',plainUnavailable:true,afterFirstDispose:true,staleRetain:true,toolExcluded:true,publicApiIdentity:true,publicApiCall:2,removed:true,unregistered:true,terminal:true,potion:2});assert.deepEqual(errors,[]);
 await mkdir('.local/object-inspection',{recursive:true});await writeFile('.local/object-inspection/formal-runtime-report.json',JSON.stringify({result,errors},null,2));console.log(JSON.stringify(result));
} finally {await browser.close();await server.close();}
