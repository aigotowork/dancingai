/** One owned Code lifetime with selectable scenes, exact source hashes, evidence and awaited cleanup. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const here=fileURLToPath(new URL('.',import.meta.url));
const selected=process.argv.find(arg=>arg.startsWith('--scenes='))?.slice(9)??'settings';
const scenes=selected.split(',');
const recipes={originals:'original-work-scenes.mjs',recovery:'editor-recovery-scenes.mjs',adoption:'editor-adoption-scenes.mjs',files:'file-native-scenes.mjs',draft:'draft-save-scenes.mjs',inline:'inline-scenes.mjs',review:'scenario.mjs',settings:'settings-scenes.mjs',later:'later-scenes.mjs',finish:'finish-scenes.mjs',smoke:'smoke.mjs',native:'native-scenes.mjs'};
for(const name of scenes)if(!recipes[name])throw new Error(`Unknown scene ${name}; choose ${Object.keys(recipes).join(', ')}`);
if(!/^v24\./.test(process.version)||Number(process.versions.node.split('.')[1])<21)throw new Error('Use the explicitly selected standalone Node 24.21+ <25 to run Code acceptance.');
const host=spawn(process.execPath,[join(here,'runner.mjs')],{env:{...process.env,...(scenes.includes('originals')?{EDITOR_ORIGINAL_WORK:'1'}:{}),...(scenes.some(scene=>['adoption','recovery'].includes(scene))?{EDITOR_ADOPTION:'1'}:{}),...(scenes.includes('draft')?{REVIEW_SIMPLE_DIALOG:'1'}:{}),...(scenes[0]!=='review'&&scenes[0]!=='smoke'&&scenes[0]!=='inline'&&scenes[0]!=='draft'&&scenes[0]!=='settings'?{REVIEW_READY:'1'}:{})},stdio:['ignore','pipe','pipe']});
let log='',buffer='',run;
let announce;const announced=new Promise(resolve=>announce=resolve);const exited=new Promise(resolve=>host.once('close',resolve));
host.stderr.on('data',bytes=>{log+=bytes});host.stdout.on('data',bytes=>{buffer+=bytes;let at;while((at=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,at);buffer=buffer.slice(at+1);log+=line+'\n';try{const value=JSON.parse(line);if(value.bridge){run=value;announce(value)}}catch{}}});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function waitForFile(path,timeout=30_000){const started=Date.now();while(Date.now()-started<timeout){try{return JSON.parse(await readFile(path,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}await delay(80)}throw new Error(`Timed out waiting for ${path}`)}
async function execute(file,env){const child=spawn(process.execPath,[join(here,file)],{env,stdio:['ignore','pipe','pipe']});let output='';child.stdout.on('data',x=>output+=x);child.stderr.on('data',x=>output+=x);const code=await new Promise((r,j)=>{child.on('error',j);child.on('close',r)});if(code!==0)throw new Error(`${file} failed (${code}): ${output}`);return output}
let failure;const results=[];
try{
 await Promise.race([announced,exited.then(code=>{throw new Error(`Code runner exited before ready (${code}): ${log}`)})]);
 const hostReady=await waitForFile(join(run.bridge,'ready.json'));
 await writeFile(join(run.evidence,'host-ready.json'),JSON.stringify(hostReady,null,2));
 const env={...process.env,REVIEW_RUN_FILE:join(run.evidence,'run.json')};
 for(const scene of scenes){const output=await execute(recipes[scene],env);results.push({scene,output});}
}catch(e){failure=e;}
finally{
 if(run){
  const id=`finish-${Date.now()}`;
  await writeFile(join(run.bridge,id+'.tmp'),JSON.stringify({kind:'finish'})).then(()=>rename(join(run.bridge,id+'.tmp'),join(run.bridge,id+'.request.json'))).catch(()=>{});
  const closed=await Promise.race([exited.then(()=>true),delay(15_000).then(()=>false)]);
  // Only the runner's explicitly owned Code PID can be terminated after its drain deadline.
  if(!closed){process.kill(run.pid,'SIGTERM');await exited;failure??=new Error('Code required termination after its drain deadline');}
  const lifetime=await waitForFile(join(run.evidence,'lifetime.json'));assert.deepEqual(lifetime.cleanup.aliveOwnedPids,[]);assert.equal(lifetime.cleanup.temporaryRemoved,true);
  const result={status:failure?'failed':'passed',scenes,results,failure:failure?.stack,run:join(run.evidence,'run.json'),lifetime:join(run.evidence,'lifetime.json'),limits:'Real isolated Code and providers. Source/selection setup and host readback are explicit seams; renderer clicks/typing are CDP automation, not human research. OS-native context-menu screenshots require separate owned-window capture and are not inferred from DOM.'};
  await writeFile(join(run.evidence,'acceptance.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({status:result.status,evidence:join(run.evidence,'acceptance.json')}));
 }else if(host.exitCode===null)host.kill('SIGTERM');
}
if(failure)throw failure;
