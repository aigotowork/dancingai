import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,realpath,writeFile,readFile,readdir,rm,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cli=process.env.ICOMMENT_HISTORY_TEST_CLI ?? fileURLToPath(import.meta.resolve('@dancingai/cli-host/cli'));
const sandbox=process.env.ICOMMENT_HISTORY_TEST_DENY_ROOT;
const executable=sandbox ? '/usr/bin/sandbox-exec' : process.execPath;
const prefix=sandbox ? ['-p',`(version 1)(allow default)(deny file-read* file-write* (subpath ${JSON.stringify(sandbox)}))`,process.execPath] : [];
const guard=`import {registerHooks} from 'node:module';registerHooks({resolve(s,c,next){if(['@dancingai/feedback','@dancingai/feedback/journal','@icomment/sources/cli','@dancingai/feedback/storage'].includes(s))throw Error('FORBIDDEN_OLD_RUNTIME:'+s);return next(s,c)}});`;
const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('ICOMMENT_'))),NODE_NO_WARNINGS:'1'};
const sha=bytes=>'sha256:'+createHash('sha256').update(bytes).digest('hex');
function run(args,overrides={}){const r=spawnSync(executable,[...prefix,'--import',`data:text/javascript,${encodeURIComponent(guard)}`,cli,...args],{cwd:tmpdir(),env:{...env,...overrides},encoding:'utf8',timeout:20000});assert.ifError(r.error);assert.equal(r.signal,null);assert.throws(()=>process.kill(r.pid,0),{code:'ESRCH'});return r;}
function success(r){assert.equal(r.status,0,r.stderr+r.stdout);return JSON.parse(r.stdout).result;}
async function hashes(root){const out={};for(const e of await readdir(root,{recursive:true,withFileTypes:true}))if(e.isFile()){const path=join(e.parentPath,e.name);out[path.slice(root.length)]=sha(await readFile(path));}return out;}
test('real current CLI previews native batches, freezes new revisions, preserves edits, refuses source changes and conflicts',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'current-cli-import-')));t.after(()=>rm(root,{recursive:true,force:true}));
 const work=join(root,'work'),source=join(root,'source');await mkdir(work);await mkdir(source);const input=join(source,'native.json');
 async function row(id,file,resource,version,body){const bytes=Buffer.from(`\uFEFF${id} original 😀\r\n`);await writeFile(join(source,file),bytes);return {externalRecordId:id,resource:{externalId:resource,label:resource},revision:{externalId:version,capturedAt:null},text:{path:file,digest:sha(bytes),byteLength:bytes.length},body};}
 const first=await row('note-a1','a1.txt','resource-a','v1','first'),second=await row('note-b','b.txt','resource-b','v1','second');
 let records=[first,second];const save=()=>writeFile(input,JSON.stringify({schemaVersion:'icomment.native/1',provider:'native.integration',collection:'current-cli-import',records}));await save();
 const command=(verb,...extra)=>run(['file','import',verb,'--input',input,'--source-root',source,'--directory','imports','--workspace',work,...extra]);
 const config=JSON.parse(await readFile(new URL('../fixtures/intent-history/retained/sqlite/config.json',import.meta.url),'utf8'));
 const configPath=join(root,'preview-config.json');await writeFile(configPath,JSON.stringify({...config,source:{...config.source,rootDirectory:source}}));
 for(const args of [['inspect'],['import','--dry-run']]){
  const result=run([...args,'--config',configPath,'--input',input]);assert.equal(result.status,0,result.stderr+result.stdout);
  const report=JSON.parse(result.stdout);assert.equal(report.domainWrites,0);assert.equal(report.items.length,2);
 }
 for(const command of ['inspect','import']){const help=run([command,'--help','--config','/missing']);assert.equal(help.status,0);assert.match(help.stdout,/--input/);}
 const before=await hashes(work),preview=success(command('preview'));assert.ok(preview.value.canSubmit);assert.deepEqual(await hashes(work),before);
 const submitted=success(command('submit','--expected-version',preview.value.version));assert.equal(submitted.effect,'saved');assert.equal(submitted.items.length,2);
 const a=submitted.items[0],frozen=await readFile(join(work,a.file));assert.deepEqual(frozen,await readFile(join(source,'a1.txt')));
 const later=success(command('preview'));assert.deepEqual(later.value.items.map(i=>i.state),['existing','existing']);
 const existing=success(command('submit','--expected-version',later.value.version));assert.equal(existing.effect,'none');
 const body=join(root,'edited.md');await writeFile(body,'human edited current feedback');success(run(['file','edit',a.address,'--workspace',work,'--body-file',body]));
 assert.equal(success(command('preview')).value.items[0].state,'existing');
 records=[await row('note-a2','a2.txt','resource-a','v2','second original revision')];await save();
 const v2=success(command('preview'));assert.equal(v2.value.items[0].state,'new');const added=success(command('submit','--expected-version',v2.value.version));assert.notEqual(added.items[0].resource,a.resource);assert.deepEqual(await readFile(join(work,a.file)),frozen);
 records=[{...first,body:'changed same upstream key'}];await save();const changed=command('preview');assert.equal(changed.status,2,changed.stderr+changed.stdout);assert.equal(JSON.parse(changed.stdout).result.value.items[0].state,'source_changed');
 const beforeRefusal=await hashes(work);assert.equal(command('submit','--expected-version',preview.value.version).status,1);assert.deepEqual(await hashes(work),beforeRefusal);
 records=[await row('note-missing','missing.txt','resource-m','v1','missing bytes')];await save();await rm(join(source,'missing.txt'));const missing=command('preview');assert.equal(missing.status,2);assert.equal(JSON.parse(missing.stdout).result.value.items[0].state,'missing');
 assert.deepEqual(await hashes(work),beforeRefusal);
 for(const args of [['file','import','--help'],['file','import','preview','--help'],['file','import','submit','--help']])assert.equal(run(args,{ICOMMENT_FILE_SOURCE_ROOT:'/missing'}).status,0);
 assert.equal(run(['file','import','submit','--input',input,'--source-root',source,'--directory','imports','--workspace',work]).status,1);
 t.diagnostic(JSON.stringify({originalBytesPreserved:true,secondRevisionNewObservation:true,existingDoesNotClaimUnknownRecovered:true,oldRuntimeImportsForbidden:true}));
});
