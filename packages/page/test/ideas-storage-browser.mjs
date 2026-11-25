/** Real origin IndexedDB transaction/CAS tests. Only a fresh disposable Chrome context is used. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../package.json',import.meta.url));
const {build}=require('esbuild'),{chromium}=require('playwright');
const root=resolve(new URL('..',import.meta.url).pathname),temp=await mkdtemp(join(tmpdir(),'ideas-storage-'));
await build({stdin:{contents:`
import {createPageIdeaPersistence,createContextPersistence,CONTEXT_DRAFT_KEY} from './src/context-workspace/persistence.js';
import {mountIdeasWorkspace} from './src/feedback-ui/ideas/view.js';
Object.defineProperty(navigator,'locks',{configurable:true,value:undefined});
window.fixture={create:(key)=>createPageIdeaPersistence(document,true,key),key:CONTEXT_DRAFT_KEY,mount(key){
 window.workspace?.dispose();
 window.workspace=mountIdeasWorkspace({document,ideas:createPageIdeaPersistence(document,true,key),persistence:createContextPersistence(document,true,key)});
 return window.workspace.ready;
}};
`,resolveDir:root,loader:'ts'},bundle:true,format:'iife',outfile:join(temp,'fixture.js'),platform:'browser',target:'chrome120'});
const server=createServer(async(req,res)=>{if(req.url==='/fixture.js'){res.setHeader('content-type','text/javascript');res.end(await readFile(join(temp,'fixture.js')));}else{res.setHeader('content-type','text/html');res.end('<!doctype html><title>Disposable Ideas transaction cases</title><script src="/fixture.js"></script>');}});
await new Promise(resolve=>server.listen(0,'0.0.0.0',resolve));
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE??'/usr/bin/google-chrome',args:['--no-sandbox']});
const context=await browser.newContext(),page=await context.newPage();
const url=`http://${process.env.IDEAS_TEST_HOST??'localhost'}:${server.address().port}`;
async function download(tab, label, expected) {
 const awaiting=tab.waitForEvent('download');
 await tab.getByRole('button',{name:label,exact:true}).click();
 const path=await (await awaiting).path();
 assert.deepEqual(await readFile(path), Buffer.from(expected));
}
try{
 await page.goto(url);await page.waitForFunction(()=>!!window.fixture);
 const result=await page.evaluate(async()=>{
  const checks=[],lib=(body='legacy')=>({version:1,revision:0,ideas:[{id:'original',tags:['free custom'],createdAt:'2026-11-11T00:00:00Z',updatedAt:'2026-11-11T00:00:00Z',source:{url:'https://original.test/path',title:'Original'},content:{revision:0,body,references:[],nextId:1}}]});
  const read=store=>store.request({operation:'read-library'}),write=(store,library)=>store.request({operation:'write-library',expectedRevision:library.revision,library});
  const key='test-native-cas',legacyKey=key+':ideas:1',original=JSON.stringify(lib());localStorage.setItem(legacyKey,original);
  const a=window.fixture.create(key),b=window.fixture.create(key),baseline=await read(a);
  checks.push({name:'HTTP-compatible authority reads exact old custom tags/source/content',pass:!navigator.locks&&baseline.ok&&JSON.stringify(baseline.library)===original});
  const adopted=await new Promise((resolve,reject)=>{
   const opening=indexedDB.open('harness:inspection-page:ideas:1',1);
   opening.onsuccess=()=>{const db=opening.result, tx=db.transaction('libraries','readonly'),get=tx.objectStore('libraries').get(legacyKey);get.onsuccess=()=>resolve(get.result);tx.oncomplete=()=>db.close();};
   opening.onerror=()=>reject(opening.error);
  });
  checks.push({name:'First read commits adoption before any business save without changing revision or original bytes',pass:adopted?.legacyRaw===original&&JSON.stringify(adopted?.library)===original&&(await read(b)).library.revision===0});
  const values=[structuredClone(baseline.library),structuredClone(baseline.library)];values[0].ideas[0].content.body='Winner A';values[1].ideas[0].content.body='Winner B';
  const replies=await Promise.all([write(a,values[0]),write(b,values[1])]);
  checks.push({name:'Independent adapters at one revision produce one commit and one conflict',pass:replies.filter(r=>r.ok).length===1&&replies.filter(r=>r.conflict).length===1});
  checks.push({name:'Legacy bytes are retained after adoption and save',pass:localStorage.getItem(legacyKey)===original});
  const saved=await read(a);window.saved=saved.library;window.savedKey=key;
  const originalPut=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(...args){const value=originalPut.apply(this,args);this.transaction.abort();return value;};
  let aborted;try{const change=structuredClone(saved.library);change.ideas[0].content.body='MUST NOT COMMIT';aborted=await write(a,change);}finally{IDBObjectStore.prototype.put=originalPut;}
  checks.push({name:'Abort after put never reports success or changes authoritative content',pass:!aborted.ok&&JSON.stringify((await read(a)).library)===JSON.stringify(saved.library)});
  localStorage.setItem(legacyKey,JSON.stringify({...lib('old client changed'),revision:99}));
  const divergent=await read(a);checks.push({name:'Later legacy edit refuses destructive merge and retains legacy bytes',pass:!divergent.ok&&/旧页面/.test(divergent.error)&&localStorage.getItem(legacyKey).includes('old client changed')});
  localStorage.setItem(legacyKey,original);
  const bad='test-malformed';localStorage.setItem(bad+':ideas:1','{malformed');const rejected=await write(window.fixture.create(bad),lib());
  checks.push({name:'Malformed legacy library is not replaced',pass:!rejected.ok&&localStorage.getItem(bad+':ideas:1')==='{malformed'});
  const memory=window.fixture.create('test-other');checks.push({name:'Distinct scope does not adopt another library',pass:(await read(memory)).library.ideas.length===0});
  const descriptor=Object.getOwnPropertyDescriptor(window,'indexedDB');
  let unavailable;try{Object.defineProperty(window,'indexedDB',{configurable:true,value:undefined});unavailable=await write(window.fixture.create('test-unavailable'),lib());}finally{if(descriptor)Object.defineProperty(window,'indexedDB',descriptor);else delete window.indexedDB;}
  checks.push({name:'Unavailable transaction storage does not fall back to unsafe writes',pass:!unavailable.ok&&localStorage.getItem('test-unavailable:ideas:1')===null});
  const rejectedAdoptionKey='test-abort-adoption', rejectedLegacyKey=rejectedAdoptionKey+':ideas:1';
  localStorage.setItem(rejectedLegacyKey,original);
  IDBObjectStore.prototype.put=function(...args){const value=originalPut.apply(this,args);this.transaction.abort();return value;};
  let abortedRead;try{abortedRead=await read(window.fixture.create(rejectedAdoptionKey));}finally{IDBObjectStore.prototype.put=originalPut;}
  checks.push({name:'First read does not acknowledge an aborted adoption; the old bytes can still be adopted',pass:!abortedRead.ok&&localStorage.getItem(rejectedLegacyKey)===original&&(await read(window.fixture.create(rejectedAdoptionKey))).library.revision===0});
  const db=await new Promise((resolve,reject)=>{const opening=indexedDB.open('harness:inspection-page:ideas:1',1);opening.onsuccess=()=>resolve(opening.result);opening.onerror=()=>reject(opening.error);});
  await new Promise((resolve,reject)=>{const tx=db.transaction('libraries','readwrite');tx.objectStore('libraries').put({legacyRaw:null},'test-bad-envelope:ideas:1');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});db.close();
  checks.push({name:'Malformed transaction envelope cannot become an empty replacement library',pass:!(await write(window.fixture.create('test-bad-envelope'),lib())).ok});
  const historical='test-historical-idb', shadow=JSON.stringify({revision:0,body:'unverified predecessor',references:[],nextId:1});
  localStorage.setItem(historical,shadow);
  const connection=await new Promise((resolve,reject)=>{const open=indexedDB.open('harness:inspection-page:ideas:1',1);open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);});
  const historicalLibrary=lib('authoritative edit');
  await new Promise((resolve,reject)=>{const tx=connection.transaction('libraries','readwrite');tx.objectStore('libraries').put({legacyRaw:null,library:historicalLibrary},historical+':ideas:1');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});connection.close();
  const unverified=await read(window.fixture.create(historical));
  checks.push({name:'Already-adopted library cannot silently endorse a differing single draft whose baseline was never recorded',pass:!unverified.ok&&unverified.conflict&&unverified.recovery.some(file=>file.raw===shadow)&&unverified.recovery.some(file=>JSON.parse(file.raw)?.ideas?.[0]?.content.body==='authoritative edit')});
  return checks;
 });
 assert.ok(result.every(check=>check.pass),JSON.stringify(result,null,2));
 await page.reload();await page.waitForFunction(()=>!!window.fixture);
 const restored=await page.evaluate(async()=>{const reply=await window.fixture.create('test-native-cas').request({operation:'read-library'});return reply.ok&&reply.library.revision===1&&/^Winner/.test(reply.library.ideas[0].content.body)&&reply.library.ideas[0].tags[0]==='free custom';});
 assert.equal(restored,true);result.push({name:'Reload reads committed library with old free tags',pass:restored});
 const second=await context.newPage();await second.goto(url);await second.waitForFunction(()=>!!window.fixture);
 for(const tab of [page,second])await tab.evaluate(async()=>{window.store=window.fixture.create('test-native-cas');window.basis=(await window.store.request({operation:'read-library'})).library;});
 const pair=await Promise.all([page.evaluate(async()=>{window.basis.ideas[0].content.body='tab one';return window.store.request({operation:'write-library',expectedRevision:window.basis.revision,library:window.basis});}),second.evaluate(async()=>{window.basis.ideas[0].content.body='tab two';return window.store.request({operation:'write-library',expectedRevision:window.basis.revision,library:window.basis});})]);
 assert.equal(pair.filter(r=>r.ok).length,1);assert.equal(pair.filter(r=>r.conflict).length,1);result.push({name:'Two real tabs without Web Locks have one CAS winner',pass:true});
 const seed=' { "revision":3,"body":"原单稿","references":[],"nextId":1 } ';
 const changed=' { "revision":4,"body":"另一标签的旧版本写入","references":[],"nextId":1 } ';
 const singleKey='test-product-old-single';
 await page.evaluate(({singleKey,seed})=>{localStorage.setItem(singleKey,seed);localStorage.setItem('fake-connection-settings','NEVER_EXPORT_SETTINGS');},{singleKey,seed});
 const adoption=await Promise.all([page,second].map(tab=>tab.evaluate(async key=>window.fixture.create(key).request({operation:'read-library'}),singleKey)));
 assert.deepEqual(adoption[0],adoption[1]);
 assert.equal(adoption[0].library.revision,0);
 assert.equal(adoption[0].library.ideas[0].content.revision,3);
 assert.equal(adoption[0].library.ideas.length,1);
 assert.equal(await page.evaluate(key=>window.fixture.mount(key),singleKey),true);
 await page.getByLabel('反馈正文',{exact:true}).fill('新页面保存的草稿');
 assert.equal(await page.evaluate(()=>window.workspace.flush()),true);
 const modern=await page.evaluate(async key=>JSON.stringify((await window.fixture.create(key).request({operation:'read-library'})).library),singleKey);
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),singleKey),seed);
 await second.evaluate(({singleKey,changed})=>localStorage.setItem(singleKey,changed),{singleKey,changed});
 await page.waitForFunction(()=>document.querySelector('[data-harness-ideas]').shadowRoot.querySelector('.tool-count').hidden===false);
 await page.setViewportSize({width:390,height:844});
 await page.getByRole('button',{name:'反馈记录',exact:true}).click();
 await page.getByText(/旧页面中的草稿已改变/).waitFor();
 await download(page,'下载旧单稿原件',changed);
 await download(page,'下载当前草稿库原件',modern);
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),singleKey),changed);
 result.push({name:'Two tabs adopt one single draft once; actual narrow Page history surfaces old writes and downloads both conflicting originals',pass:true});
 const coexist='test-coexisting-legacy-originals', coexistLibrary=JSON.stringify({
  version:1,revision:9,ideas:[{id:'old-library-idea',tags:['原标签'],createdAt:'2026-11-11T00:00:00Z',updatedAt:'2026-11-11T00:00:00Z',content:{revision:2,body:'旧草稿库的独立正文',references:[],nextId:1}}],
 },null,2)+'\n';
 assert.equal(await page.evaluate(async ({key,library,single})=>{
  localStorage.setItem(key+':ideas:1',library);localStorage.setItem(key,single);
  return window.fixture.mount(key);
 },{key:coexist,library:coexistLibrary,single:seed}),false);
 await page.getByRole('button',{name:'反馈记录',exact:true}).click();
 await page.getByText(/无法确认旧单稿是否已接收/).waitFor();
 await download(page,'下载旧草稿库原件',coexistLibrary);
 await download(page,'下载旧单稿原件',seed);
 const isolatedLegacy=await page.evaluate(async key=>{
  const library=localStorage.getItem(key+':ideas:1'),single=localStorage.getItem(key);
  const store=window.fixture.create(key),read=await store.request({operation:'read-library'});
  const write=await store.request({operation:'write-library',expectedRevision:9,library:JSON.parse(library)});
  const adopted=await new Promise((resolve,reject)=>{
   const open=indexedDB.open('harness:inspection-page:ideas:1',1);
   open.onsuccess=()=>{const db=open.result,tx=db.transaction('libraries','readonly'),get=tx.objectStore('libraries').getKey(key+':ideas:1');get.onsuccess=()=>resolve(get.result!==undefined);get.onerror=()=>reject(get.error);tx.oncomplete=()=>db.close();};
   open.onerror=()=>reject(open.error);
  });
  return {library,single,adopted,readConflict:read.conflict,writeConflict:write.conflict};
 },coexist);
 assert.deepEqual(isolatedLegacy,{library:coexistLibrary,single:seed,adopted:false,readConflict:true,writeConflict:true});
 result.push({name:'First open with a populated legacy library and independent single draft downloads both exact originals without adopting or merging',pass:true});
 const hidden=await page.evaluate(async()=>{
  const key='test-unavailable-old', original=' { "revision":3, "body":"保留", "references":[], "nextId":1 } ';
  localStorage.setItem(key,original);
  const descriptor=Object.getOwnPropertyDescriptor(window,'indexedDB');
  Object.defineProperty(window,'indexedDB',{configurable:true,value:undefined});
  try {return {ready:await window.fixture.mount(key),original,retained:localStorage.getItem(key)};}
  finally {if(descriptor)Object.defineProperty(window,'indexedDB',descriptor);else delete window.indexedDB;}
 });
 assert.equal(hidden.ready,false);assert.equal(hidden.retained,hidden.original);
 await page.getByRole('button',{name:'反馈记录',exact:true}).click();
 await download(page,'下载旧单稿原件',hidden.original);
 result.push({name:'Page history downloads the original even when IndexedDB is unavailable',pass:true});
 const alternate=new URL(url);alternate.hostname=alternate.hostname==='127.0.0.1'?'localhost':'127.0.0.1';
 const other=await context.newPage();await other.goto(alternate.href);await other.waitForFunction(()=>!!window.fixture);
 const isolated=await other.evaluate(key=>window.fixture.create(key).request({operation:'read-library'}),singleKey);
 assert.equal(isolated.ok,true);assert.equal(isolated.library.ideas.length,0);
 result.push({name:'Another origin on the same fixture cannot adopt either draft copy',pass:true});
 console.log(JSON.stringify({url,checks:result},null,2));
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
