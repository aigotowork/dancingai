import test from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { mkdtemp, readdir, rm, lstat, readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleApi } from './packet-bundle-support.mjs';
const {inspectPacketBundle}=await bundleApi();
async function resources(t) {
 const root=await mkdtemp('/tmp/icomment-cli-packet-nifo-process-'), children=[];
 t.diagnostic(`owned root=${root}; parent pid=${process.pid}`);
 t.after(async()=>{for(const {child,exited} of children) {if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');await exited;}await rm(root,{recursive:true,force:true});});
 return {root,children};
}
function start(t,r,mode,output=join(r.root,'bundle')) {
 const child=fork(fileURLToPath(new URL('./packet-publication-child.mjs',import.meta.url)),[output,mode],{stdio:['ignore','ignore','pipe','ipc']});
 let stderr='';child.stderr.on('data',b=>stderr+=b);
 const messages=[],waiters=[];
 child.on('message',m=>{const index=waiters.findIndex(w=>w.test(m));if(index<0)messages.push(m);else {const [w]=waiters.splice(index,1);clearTimeout(w.timer);w.resolve(m);}});
 const exited=new Promise(resolve=>child.once('exit',(code,signal)=>{for(const w of waiters){clearTimeout(w.timer);w.reject(new Error(`child exited ${code}/${signal}: ${stderr}`));}resolve({code,signal});}));
 const get=test=>{const i=messages.findIndex(test);if(i>=0)return Promise.resolve(messages.splice(i,1)[0]);return new Promise((resolve,reject)=>{const w={test,resolve,reject,timer:setTimeout(()=>reject(new Error(`child timed out: ${stderr}`)),5000)};waiters.push(w);});};
 r.children.push({child,exited});t.diagnostic(`owned child pid=${child.pid}; mode=${mode}`);
 return {child,exited,get,output};
}
test('two actual exporter processes collide without replacing the winner',async t=>{
 const r=await resources(t),a=start(t,r,'normal'),b=start(t,r,'normal');
 const result=await Promise.all([a.get(m=>m.result),b.get(m=>m.result)]);await Promise.all([a.exited,b.exited]);
 assert.deepEqual(result.map(x=>x.result.exitCode).sort(),[0,1]);assert.equal(result.find(x=>x.result.exitCode===1).result.report.problem.code,'output-exists');
 assert.equal((await inspectPacketBundle({bundleDirectory:a.output})).exitCode,0);assert.deepEqual(await readdir(r.root),['bundle']);
});
for(const occupied of [false,true])test(`actual process preserves an existing ${occupied?'nonempty':'empty'} directory`,async t=>{
 const r=await resources(t),output=join(r.root,'bundle');await mkdir(output);if(occupied)await writeFile(join(output,'owner'),'unchanged');
 const c=start(t,r,'normal');const {result}=await c.get(m=>m.result);await c.exited;assert.equal(result.report.problem.code,'output-exists');assert.deepEqual(await readdir(output),occupied?['owner']:[]);
});
for(const phase of ['before-marker','after-marker']) {
 test(`SIGINT ${phase} preserves the commit-point outcome`,async t=>{
  const r=await resources(t),c=start(t,r,phase);await c.get(m=>m.phase===phase);c.child.kill('SIGINT');const {result}=await c.get(m=>m.result);await c.exited;
  if(phase==='before-marker'){assert.equal(result.exitCode,130);assert.equal(result.report.publicationStatus,'not-published');assert.deepEqual(await readdir(r.root),[]);}
  else {assert.equal(result.exitCode,0);assert.equal(result.report.publicationStatus,'published-complete');assert.equal((await inspectPacketBundle({bundleDirectory:c.output})).exitCode,0);assert.deepEqual(await readdir(r.root),['bundle']);}
 });
 test(`SIGKILL ${phase} leaves an honestly inspectable local artifact`,async t=>{
  const r=await resources(t),c=start(t,r,phase);await c.get(m=>m.phase===phase);c.child.kill('SIGKILL');assert.equal((await c.exited).signal,'SIGKILL');
  const result=await inspectPacketBundle({bundleDirectory:c.output});assert.equal(result.report.status,phase==='before-marker'?'incomplete':'complete');
  const files=await readdir(r.root);assert.ok(files.includes('bundle'));assert.ok(files.some(n=>n.startsWith('.icomment-packet-')));
 });
}
for(const mode of ['write-enospc','file-sync-eio','post-marker-sync-eio','ambiguous-link'])test(`controlled ${mode} obeys actual filesystem cleanup/commit rules`,async t=>{
 const r=await resources(t),c=start(t,r,mode);const {result}=await c.get(m=>m.result);await c.exited;assert.equal(result.exitCode,1);
 if(mode==='post-marker-sync-eio'||mode==='ambiguous-link'){
  assert.equal(result.report.publicationStatus,'publication-unconfirmed');const before=await readFile(join(c.output,'manifest.json'));assert.equal((await inspectPacketBundle({bundleDirectory:c.output})).exitCode,0);assert.deepEqual(await readFile(join(c.output,'manifest.json')),before);assert.deepEqual(await readdir(r.root),['bundle']);
 }else{assert.equal(result.report.publicationStatus,'not-published');await assert.rejects(lstat(c.output),{code:'ENOENT'});assert.deepEqual(await readdir(r.root),[]);}
});
