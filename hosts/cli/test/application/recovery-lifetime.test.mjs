import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('recovery preserves original output and earlier failure when owned reader close reports an error',async t=>{
 const root=await mkdtemp(join(tmpdir(),'recovery-close-'));t.after(()=>rm(root,{recursive:true,force:true}));
 await cp(new URL('../fixtures/intent-history/retained/sqlite/',import.meta.url),root,{recursive:true});
 const cli=fileURLToPath(import.meta.resolve('@dancingai/cli-host/cli'));
 const module=import.meta.resolve('@dancingai/feedback/history-reading/node');
 const replacement=`import {openFeedbackHistory as open} from ${JSON.stringify(module)};export async function openFeedbackHistory(input){const r=await open(input);if(r.status!=='available')return r;return {...r,value:{...r.value,async close(){await r.value.close();throw Error('controlled error after real close')}}}}`;
 const hook=`import {registerHooks}from'node:module';registerHooks({resolve(s,c,next){return s==='@dancingai/feedback/history-reading/node'?{url:'data:text/javascript,'+encodeURIComponent(${JSON.stringify(replacement)}),shortCircuit:true}:next(s,c)}})`;
 for(const [plan,expected]of [['arbitrary-session-name.json',3],['never-dispatched.json',2]]){
  const result=spawnSync(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(hook),cli,'recover','--config',join(root,'config.json'),'--plan',join(root,plan),'--history-source',join(root,'provider')],{encoding:'utf8',timeout:10000});
  assert.equal(result.status,expected,result.stderr+result.stdout);assert.equal(JSON.parse(result.stdout).result.status,'available');assert.match(result.stderr,/controlled error after real close/);
 }
 const config=JSON.parse(await readFile(join(root,'config.json'),'utf8'));assert.notEqual(config.dataDir,join(root,'provider'));
});
