/** Exercise incremental publication and the actual Vite child without touching repository runtime data. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, rm, symlink, access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:net';
import {spawnSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from '@playwright/test';
import {buildDevelopment, publication, affectedPackages, recoverPublication} from './dev-build.mjs';
import {acquireBuildLock} from './build.mjs';
import {startDevelopment} from './dev.mjs';

async function until(read, accept, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {try {const result = await read(); if (accept(result)) return result;} catch {} await delay(100);}
  throw Error('Timed out waiting for development update.');
}
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'dancingai-dev-watch-'));
  async function put(path, text) {await mkdir(join(root, path, '..'), {recursive: true}); await writeFile(join(root, path), text);}
  const manifest = {name: '@fixture/core', type: 'module', exports: {'./server': {types:'./dist/server.d.ts',import:'./dist/server.js'}, './browser': {types:'./dist/browser.d.ts',import:'./dist/browser.js'}}};
  const config = {compilerOptions:{target:'ES2022',module:'ESNext',moduleResolution:'Bundler',strict:true,declaration:true,rootDir:'src',outDir:'dist',types:[]},include:['src/**/*.ts']};
  await put('packages/core/package.json',JSON.stringify(manifest));await put('packages/core/tsconfig.json',JSON.stringify(config));
  await put('packages/core/src/server.ts',"export const version = 'server-one';");await put('packages/core/src/browser.ts',"export const version: string = 'browser-one';");
  await put('packages/cli/package.json','{"name":"@fixture/cli","type":"module","exports":"./src/index.js"}');await put('packages/cli/src/index.js',"export const raw = 'raw-one';");
  await put('packages/consumer/package.json',JSON.stringify({name:'@fixture/consumer',type:'module',exports:{types:'./dist/index.d.ts',import:'./dist/index.js'},dependencies:{'@fixture/core':'workspace:*'}}));
  await put('packages/consumer/tsconfig.json',JSON.stringify(config));await put('packages/consumer/src/index.ts',"import {version} from '@fixture/core/server'; export const expected: 'server-one' = version;");
  await put('package.json','{"type":"module"}');await put('.local/keep.txt','persistent fixture');
  await mkdir(join(root,'node_modules/@fixture'),{recursive:true});await symlink(join(root,'packages/core'),join(root,'node_modules/@fixture/core'),'dir');
  await symlink(join(root,'packages/cli'),join(root,'node_modules/@fixture/cli'),'dir');
  await put('packages/api/assets/workbench/bundled/index.html','Prepared fixture');
  await symlink(fileURLToPath(new URL('../node_modules/vite',import.meta.url)),join(root,'node_modules/vite'),'dir');
  const reservation=createServer();await new Promise(resolve=>reservation.listen(0,'127.0.0.1',resolve));const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
  const configuration = extra => `import {defineConfig} from 'vite';import {version} from '@fixture/core/server';import {raw} from '@fixture/cli';export default defineConfig({plugins:[{name:'fixture-backend',configureServer(s){if(process.env.CHOKIDAR_USEPOLLING!=='1')queueMicrotask(()=>s.watcher.emit('error',Object.assign(Error('fixture watcher limit'),{code:'EMFILE'})));s.middlewares.use('/version',(_q,r)=>{r.end(JSON.stringify({version,raw,polling:process.env.CHOKIDAR_USEPOLLING==='1',pid:process.pid,config:${JSON.stringify(extra)}}))})}}],server:{host:'127.0.0.1',port:${port},strictPort:true,hmr:false,fs:{allow:[${JSON.stringify(root)}]}},optimizeDeps:{noDiscovery:true,include:[],exclude:['@fixture/core']}});`;
  await put('playground/vite.config.mjs',configuration('one'));
  await put('playground/index.html','<textarea aria-label="draft"></textarea><script type="module" src="/main.js"></script>');
  await put('playground/main.js',"import {version} from '@fixture/core/browser';document.body.dataset.version=version;window.identity=crypto.randomUUID();");
  return {root,put,manifest,configuration,names:['core','consumer','cli']};
}

test('publication restores replaced and new files after a failed batch',async()=>{
 const root=await mkdtemp(join(tmpdir(),'dev-publication-'));try{
 const old=join(root,'old.js'),fresh=join(root,'fresh.js');await writeFile(old,'old');const tx=publication();
 await tx.write(old,Buffer.from('new'));await tx.write(fresh,Buffer.from('fresh'));await tx.rollback();
 assert.equal(await readFile(old,'utf8'),'old');await assert.rejects(access(fresh));
 }finally{await rm(root,{recursive:true,force:true});}
});
test('workspace dependency propagation includes transitive consumers without rebuilding unrelated packages',()=>{
 const packages=[{name:'core',manifest:{name:'core'}},{name:'consumer',manifest:{name:'consumer',dependencies:{core:'workspace:*'}}},{name:'page',manifest:{name:'page',dependencies:{consumer:'workspace:*'}}},{name:'other',manifest:{name:'other'}}];
 assert.deepEqual(affectedPackages(packages,['core']).map(p=>p.name),['core','consumer','page']);
});
test('recovers original bytes when a publishing process is killed before commit',async()=>{
 const root=await mkdtemp(join(tmpdir(),'dev-recover-'));
 try{
  const old=join(root,'old.js'),fresh=join(root,'fresh.js');await writeFile(old,'original');
  const script=`import {publication} from ${JSON.stringify(new URL('./dev-build.mjs',import.meta.url).href)};const tx=publication(${JSON.stringify(join(root,'node_modules/.cache/dancingai-dev/publication'))});await tx.write(${JSON.stringify(old)},Buffer.from('changed'));await tx.write(${JSON.stringify(fresh)},Buffer.from('fresh'));process.kill(process.pid,'SIGKILL');`;
  const result=spawnSync(process.execPath,['--input-type=module','-e',script]);assert.equal(result.signal,'SIGKILL');
  await recoverPublication(root);assert.equal(await readFile(old,'utf8'),'original');await assert.rejects(access(fresh));
 }finally{await rm(root,{recursive:true,force:true});}
});
test('watched builds preserve open drafts, roll back broken dependencies, restart backend/config and handle new/deleted exports', {timeout:180000},async()=>{
 const f=await fixture();let session,browser;const messages=[];let address;
 // The production child reports its actual address; do not reserve a shared test port.
 try{
 const worker=join(f.root,'worker.mjs');
 // Read the port from a tiny ready-file bridge, leaving the real child implementation unchanged.
 await writeFile(worker,`const send=process.send.bind(process);process.send=(m)=>{if(m.type==='ready')import('node:fs').then(fs=>fs.writeFileSync(${JSON.stringify(join(f.root,'address'))},m.address));return send(m)};await import(${JSON.stringify(new URL('./dev-server.mjs',import.meta.url).href)});`);
 session=await startDevelopment({root:f.root,names:f.names,serverEntry:worker,log:m=>messages.push(m)});await session.ready;
 address=await until(()=>readFile(join(f.root,'address'),'utf8'),s=>s.startsWith('http'));
 const server=()=>fetch(address+'version').then(r=>r.json());const original=await until(server,v=>v.polling===true);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE??'/usr/bin/google-chrome',args:['--no-sandbox']});
 const page=await browser.newPage();await page.goto(address);await until(()=>page.locator('body').getAttribute('data-version'),v=>v==='browser-one');
 await page.getByLabel('draft').fill('Keep writing');const identity=await page.evaluate(()=>window.identity);
 const editing=messages.length;await f.put('packages/core/src/browser.ts',"export const version: string = 'browser-two';");
 await until(()=>Promise.resolve(messages.slice(editing)),m=>m.some(s=>s.startsWith('[dev] Updating')));
 await f.put('packages/core/src/browser.ts',"export const version: string = 'browser-three';");
 await until(()=>readFile(join(f.root,'packages/core/dist/browser.js'),'utf8'),s=>s.includes('browser-three'));
 await until(()=>Promise.resolve(messages.at(-1)),m=>m?.startsWith('[dev] Ready.'));
 assert.equal((await server()).pid,original.pid);assert.equal(await page.evaluate(()=>window.identity),identity);assert.equal(await page.getByLabel('draft').inputValue(),'Keep writing');
 assert.equal(await page.locator('body').getAttribute('data-version'),'browser-one');await page.reload();await until(()=>page.locator('body').getAttribute('data-version'),v=>v==='browser-three');
 const checkpoint=messages.length;
 await f.put('packages/core/src/server.ts',"export const version = 'server-two';");
 await until(()=>Promise.resolve(messages.slice(checkpoint)),m=>m.some(s=>s.includes('Watching for corrections.')));
 assert.match(await readFile(join(f.root,'packages/core/dist/server.js'),'utf8'),/server-one/);assert.equal((await server()).pid,original.pid);
 await f.put('packages/consumer/src/index.ts',"import {version} from '@fixture/core/server';export const expected: string = version;");
 const updated=await until(server,v=>v.version==='server-two'&&v.pid!==original.pid);assert.equal(await page.locator('body').getAttribute('data-version'),'browser-three');
 await f.put('playground/vite.config.mjs',f.configuration('two'));const configured=await until(server,v=>v.config==='two'&&v.pid!==updated.pid);
 await f.put('packages/core/src/extra.ts','export const extra = 1;');
 await f.put('packages/core/package.json',JSON.stringify({...f.manifest,exports:{...f.manifest.exports,'./extra':'./dist/extra.js'}}));
 await until(()=>readFile(join(f.root,'packages/core/dist/extra.js'),'utf8'),s=>s.includes('extra'));
 await f.put('packages/core/package.json',JSON.stringify(f.manifest));await rm(join(f.root,'packages/core/src/extra.ts'));
 await until(()=>access(join(f.root,'packages/core/dist/extra.js')).then(()=>false,()=>true),Boolean);
 assert.equal((await server()).pid,configured.pid);assert.equal(await readFile(join(f.root,'.local/keep.txt'),'utf8'),'persistent fixture');
 const rawCheckpoint=messages.length;await f.put('packages/cli/src/index.js','export const raw = ;');
 await until(()=>Promise.resolve(messages.slice(rawCheckpoint)),m=>m.some(s=>s.includes('Watching for corrections.')));
 assert.equal((await server()).pid,configured.pid);
 await f.put('packages/cli/src/index.js',"export const raw = 'raw-two';");await until(server,v=>v.raw==='raw-two'&&v.pid!==configured.pid);
 await assert.rejects(startDevelopment({root:f.root,names:f.names}),/already owns/);
 await assert.rejects(acquireBuildLock(f.root),/already owns/);
 await session.close();
 assert.deepEqual((await buildDevelopment({root:f.root,names:f.names,initial:true})).packages,[]);
 await rm(join(f.root,'packages/core/dist/server.js.map'));
 assert.deepEqual((await buildDevelopment({root:f.root,names:f.names,initial:true})).packages,['core','consumer']);
 const map=JSON.parse(await readFile(join(f.root,'packages/core/dist/server.js.map'),'utf8'));assert.deepEqual(map.sources,['../src/server.ts']);
 const silent=await readFile(join(f.root,'packages/core/dist/server.js'),'utf8');
 await rm(join(f.root,'node_modules/.cache/dancingai-dev/core/dist/server.js'));
 await f.put('packages/core/src/browser.ts',"export const version: string = 'browser-four';");
 await buildDevelopment({root:f.root,names:f.names,changed:['core']});
 assert.equal(await readFile(join(f.root,'packages/core/dist/server.js'),'utf8'),silent);
 }finally{await browser?.close();await session?.close();await rm(f.root,{recursive:true,force:true});}
});
