import assert from 'node:assert/strict';
import {spawn, execFileSync} from 'node:child_process';
import {randomBytes, createHash} from 'node:crypto';
import {mkdir, readFile, writeFile, mkdtemp, realpath, rm} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const app = fileURLToPath(new URL('../..', import.meta.url));
const id = randomBytes(5).toString('hex');
const temporary = await realpath(await mkdtemp('/tmp/ecf-'));
const evidence = join(app, '.runtime', `current-files-${id}`);
await mkdir(evidence, {recursive:true});
const profile=join(temporary,'profile'), extensions=join(temporary,'extensions'), extension=join(temporary,'extension'), workspace=join(temporary,'workspace'), second=join(temporary,'second');
for(const dir of [join(profile,'User'),extensions,extension,join(workspace,'docs'),second]) await mkdir(dir,{recursive:true});
await writeFile(join(workspace,'docs','source.md'),'disk original remains unchanged\n');
await writeFile(join(second,'single.md'),'single file\n');
await writeFile(join(profile,'User','settings.json'),JSON.stringify({'icomment.files.runtimeExecutable':process.execPath,'workbench.startupEditor':'none','security.workspace.trust.enabled':false}));
const manifest=JSON.parse(await readFile(join(app,'extension/package.json'),'utf8'));
await writeFile(join(extension,'package.json'),JSON.stringify({...manifest,main:'./wrapper.cjs',activationEvents:['*']}));
await writeFile(join(extension,'wrapper.cjs'),await readFile(join(app,'test/file-feedback/extension.cjs')));
const paths={workspace,second,source:join(workspace,'docs','source.md'),single:join(second,'single.md'),result:join(evidence,'result.json'),resources:join(evidence,'resources.json')};
await writeFile(join(evidence,'fixture.json'),JSON.stringify(paths,null,2));
const executable=process.env.VSCODE_EXECUTABLE ?? '/Applications/Visual Studio Code.app/Contents/MacOS/Code';
const args=['--new-window','--disable-extensions','--skip-welcome','--skip-release-notes','--user-data-dir',profile,'--extensions-dir',extensions,`--extensionDevelopmentPath=${extension}`,`--extensionTestsPath=${join(app,'test/file-feedback/host.cjs')}`,'--disable-workspace-trust',workspace];
const env={...process.env,ICOMMENT_FILE_EXTENSION:join(app,'extension/extension.cjs'),ICOMMENT_FILE_FIXTURE:join(evidence,'fixture.json'),ICOMMENT_FILE_RESOURCES:paths.resources,ICOMMENT_FILE_CLI:resolve(app,'../feedback-cli/dist/local/cli.js'),ICOMMENT_FILE_NODE:process.execPath};
delete env.ELECTRON_RUN_AS_NODE;delete env.NODE_OPTIONS;delete env.NODE_PATH;
// Preserve precise current source output identity without modifying dependencies or installed extension content.
const sourcePaths=['extension/extension.cjs','extension/file-runtime.cjs','extension/package.json','dist/file-feedback/activation.js','dist/file-feedback/child.js','dist/file-feedback/session.js','dist/file-feedback/views.js','dist/file-feedback/presentation.js'];
const hashes=Object.fromEntries(await Promise.all(sourcePaths.map(async path=>[path,createHash('sha256').update(await readFile(join(app,path))).digest('hex')])));
const run={id,temporary,evidence,executable,args,node:process.execPath,nodeVersion:process.version,sourceHashes:hashes};
let failure, log='', resources;
const child=spawn(executable,args,{env,stdio:['ignore','pipe','pipe']});run.pid=child.pid;
child.stdout.on('data',data=>{log+=data});child.stderr.on('data',data=>{log+=data});
const timeout=setTimeout(()=>child.kill('SIGTERM'),180_000);
try {
 run.exitCode=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve)});
 const result=JSON.parse(await readFile(paths.result,'utf8'));
 resources=JSON.parse(await readFile(paths.resources,'utf8'));
 assert.equal(result.status,'passed',result.failure);assert.equal(run.exitCode,0,log.slice(-3000));
 assert.ok(resources.children.length>=2 && resources.children.every(value=>value.exited && value.code===0));
 run.result=result;
} catch(error){failure=error;run.failure=error.stack;}
finally{clearTimeout(timeout);await writeFile(join(evidence,'code.log'),log);}
resources ??= await readFile(paths.resources,'utf8').then(JSON.parse).catch(()=>undefined);
const alive=pid=>{try{return !execFileSync('/bin/ps',['-p',String(pid),'-o','stat='],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim().startsWith('Z')}catch(error){if(error.status===1)return false;throw error}};
const owned=[child.pid,resources?.hostPid,...(resources?.children??[]).map(value=>value.pid),...(resources?.cli??[]).map(value=>value.pid)].filter(Boolean);
run.cleanup={aliveOwnedPids:owned.filter(alive),temporaryRemoved:false};
if(!run.cleanup.aliveOwnedPids.length){await rm(temporary,{recursive:true,force:true});run.cleanup.temporaryRemoved=true;}
run.status=failure?'failed':'passed';await writeFile(join(evidence,'evidence.json'),JSON.stringify(run,null,2));
console.log(JSON.stringify({status:run.status,evidence:join(evidence,'evidence.json'),cleanup:run.cleanup}));
if(failure)throw failure;
