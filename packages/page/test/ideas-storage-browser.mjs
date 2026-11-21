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
import {createPageIdeaPersistence,CONTEXT_DRAFT_KEY} from './src/context-workspace/persistence.js';
Object.defineProperty(navigator,'locks',{configurable:true,value:undefined});
window.fixture={create:(key)=>createPageIdeaPersistence(document,true,key),key:CONTEXT_DRAFT_KEY};
`,resolveDir:root,loader:'ts'},bundle:true,format:'iife',outfile:join(temp,'fixture.js'),platform:'browser',target:'chrome120'});
const server=createServer(async(req,res)=>{if(req.url==='/fixture.js'){res.setHeader('content-type','text/javascript');res.end(await readFile(join(temp,'fixture.js')));}else{res.setHeader('content-type','text/html');res.end('<!doctype html><title>Disposable Ideas transaction cases</title><script src="/fixture.js"></script>');}});
await new Promise(resolve=>server.listen(0,'0.0.0.0',resolve));
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE??'/usr/bin/google-chrome',args:['--no-sandbox']});
const context=await browser.newContext(),page=await context.newPage();
const url=`http://${process.env.IDEAS_TEST_HOST??'localhost'}:${server.address().port}`;
try{
 await page.goto(url);await page.waitForFunction(()=>!!window.fixture);
 const result=await page.evaluate(async()=>{
  const checks=[],lib=(body='legacy')=>({version:1,revision:0,ideas:[{id:'original',tags:['free custom'],createdAt:'2026-11-11T00:00:00Z',updatedAt:'2026-11-11T00:00:00Z',source:{url:'https://original.test/path',title:'Original'},content:{revision:0,body,references:[],nextId:1}}]});
  const read=store=>store.request({operation:'read-library'}),write=(store,library)=>store.request({operation:'write-library',expectedRevision:library.revision,library});
  const key='test-native-cas',legacyKey=key+':ideas:1',original=JSON.stringify(lib());localStorage.setItem(legacyKey,original);
  const a=window.fixture.create(key),b=window.fixture.create(key),baseline=await read(a);
  checks.push({name:'HTTP-compatible authority reads exact old custom tags/source/content',pass:!navigator.locks&&baseline.ok&&JSON.stringify(baseline.library)===original});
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
  const db=await new Promise((resolve,reject)=>{const opening=indexedDB.open('harness:inspection-page:ideas:1',1);opening.onsuccess=()=>resolve(opening.result);opening.onerror=()=>reject(opening.error);});
  await new Promise((resolve,reject)=>{const tx=db.transaction('libraries','readwrite');tx.objectStore('libraries').put({legacyRaw:null},'test-bad-envelope:ideas:1');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});db.close();
  checks.push({name:'Malformed transaction envelope cannot become an empty replacement library',pass:!(await write(window.fixture.create('test-bad-envelope'),lib())).ok});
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
 console.log(JSON.stringify({url,checks:result},null,2));
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
