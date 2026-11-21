import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp, realpath, cp, readdir, readFile, writeFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const cli=process.env.ICOMMENT_HISTORY_TEST_CLI ?? fileURLToPath(import.meta.resolve('@dancingai/cli-host/cli'));
const sandbox=process.env.ICOMMENT_HISTORY_TEST_DENY_ROOT;
const executable=sandbox ? '/usr/bin/sandbox-exec' : process.execPath;
const prefix=sandbox ? ['-p',`(version 1)(allow default)(deny file-read* file-write* (subpath ${JSON.stringify(sandbox)}))`,process.execPath] : [];
const env={...Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith('ICOMMENT_'))),NODE_NO_WARNINGS:'1'};
const guard=`import {registerHooks} from 'node:module';registerHooks({resolve(s,c,next){if(['@dancingai/feedback','@dancingai/feedback/node','@dancingai/feedback/journal','@dancingai/feedback/storage'].includes(s)||/local\\/(runtime|actions|workflow-cli)\\.js$/.test(s))throw Error('FORBIDDEN_WRITE_IMPORT:'+s);return next(s,c)}});`;
const success=r=>{assert.equal(r.status,0,r.stderr+r.stdout);return JSON.parse(r.stdout);};
const observed=r=>{assert.equal(r.result.status,'available',JSON.stringify(r));return r.result.value;};
async function hashes(root){const out={};for(const e of await readdir(root,{recursive:true,withFileTypes:true}))if(e.isFile()){const p=join(e.parentPath,e.name);out[p.slice(root.length)]=createHash('sha256').update(await readFile(p)).digest('hex');}return out;}
function run(args,overrides={}){const result=spawnSync(executable,[...prefix,'--import',`data:text/javascript,${encodeURIComponent(guard)}`,cli,...args],{cwd:tmpdir(),encoding:'utf8',env:{...env,...overrides},timeout:20000});assert.ifError(result.error);assert.equal(result.signal,null);assert.throws(()=>process.kill(result.pid,0),{code:'ESRCH'});return result;}
const retained=fileURLToPath(new URL('../fixtures/intent-history/retained/',import.meta.url));
const manifest=JSON.parse(await readFile(join(retained,'manifest.json'),'utf8'));
const actual=await hashes(retained);delete actual['manifest.json'];assert.deepEqual(actual,manifest.files);
const observations=JSON.parse(await readFile(join(retained,'observations.json'),'utf8'));
async function fixture(t,name){
 const root=await realpath(await mkdtemp(join(tmpdir(),'commands-retained-copy-')));t.after(()=>rm(root,{recursive:true,force:true}));
 await cp(join(retained,name),root,{recursive:true});
 const original=observations[name];
 const selected={...original,root,configPath:join(root,'config.json'),copy:join(root,'provider')};
 for(const key of ['session','processing','response','unknown'])if(original[key])selected[key]=join(root,original[key].slice(original.root.length+1));
 return selected;
}
for(const backend of ['sqlite','filesystem'])test(`${backend}: child CLI reads original facts and exact heads without writer imports`,async t=>{
 const f=await fixture(t,backend),before=await hashes(f.root),recovery=(plan,...args)=>run(['recover','--config',f.configPath,'--plan',plan,'--history-source',f.copy,...args]);
 const init=observed(success(recovery(f.session)));assert.equal(init.provider.state,'recorded');assert.equal(init.record.inspection.outcome.status,'committed');
 const processing=observed(success(recovery(f.processing)));assert.equal(processing.provider.state,'recorded');assert.equal(processing.record.inspection.dispatch,'dispatched');assert.equal(processing.record.inspection.outcome,undefined);assert.equal(processing.provider.receipt.key.clientMutationId,f.processingPlan.request.clientMutationId);
 const response=observed(success(recovery(f.response)));assert.equal(response.record.inspection.plan.operation,'appendMessage');assert.equal(response.provider.receipt.key.clientMutationId,f.responsePlan.request.clientMutationId);
 const unknown=recovery(f.unknown);assert.equal(unknown.status,2,unknown.stderr+unknown.stdout);assert.equal(observed(JSON.parse(unknown.stdout)).provider.state,'unknown');
 const local=success(run(['recover','--config',f.configPath,'--plan',f.processing,'--plan-only'],{ICOMMENT_RECOVERY_HISTORY_SOURCE:'/absent/ignored'}));assert.equal(local.provider.state,'not-requested');
 const base=['--config',f.configPath,'--session',f.session,'--history-source',f.copy];
 const project=success(run(['project',...base]));assert.deepEqual(project.value,f.originalProject);assert.equal(project.history.mode,'retained-history');
 const first=success(run(['list',...base,'--page-size','1']));assert.equal(first.value.total,3);assert.ok(first.value.nextCursor);
 const second=success(run(['list',...base,'--page-size','1','--snapshot',first.value.snapshotId,'--cursor',first.value.nextCursor]));assert.notEqual(second.value.items[0].annotationId,first.value.items[0].annotationId);
 assert.equal(run(['list',...base,'--snapshot','old-live-id','--cursor',first.value.nextCursor]).status,1);
 const exact=success(run(['annotation','get',...base,'--annotation',f.f.annotations[0].annotationId,'--version','1','--revision',f.f.annotations[0].target.revisionId]));assert.equal(exact.value.version,1);
 assert.equal(success(run(['annotation','get',...base,'--annotation',f.f.annotations[0].annotationId])).value.workflow,'in-progress');
 assert.deepEqual(success(run(['thread','get',...base,'--thread',f.f.threads[0].threadId])).value,f.originalThread);
 assert.equal(success(run(['review','get',...base])).value.reviewId,f.f.review.reviewId);
 assert.ok(success(run(['packet','read','--config',f.configPath,'--session',f.session,'--packet',f.packet.packetId,'--history-source',f.copy])));
 const exportedRoot=await realpath(await mkdtemp(join(tmpdir(),'packet-export-copy-')));t.after(()=>rm(exportedRoot,{recursive:true,force:true}));
 const bundle=join(exportedRoot,'bundle'),exported=run(['packet','export',...base,'--packet',f.packet.packetId,'--output',bundle,'--allow-partial']);
 assert.ok([0,2].includes(exported.status),exported.stderr+exported.stdout);const report=JSON.parse(exported.stdout);assert.equal(report.integrity,'verified');assert.equal(report.domainWrites,0);
 const inspected=run(['packet','inspect','--bundle',bundle]);assert.ok([0,2].includes(inspected.status),inspected.stderr+inspected.stdout);assert.equal(JSON.parse(inspected.stdout).integrity,'verified');
 assert.deepEqual(await hashes(f.root),before,'Original/copy/plan/sidecar hashes unchanged');
 const wrong=join(f.root,'wrong-config.json');await writeFile(wrong,JSON.stringify({...f.config,actor:{...f.config.actor,displayName:'same id, wrong full actor'}}));
 const refused=run(['recover','--config',wrong,'--plan',f.processing]);assert.equal(refused.status,1);assert.match(refused.stderr,/original local store/);
 const corrupt=join(f.root,'broken.json');await writeFile(corrupt,'{"schema":"wrong"}');assert.equal(recovery(corrupt).status,1);
 assert.equal(run(['recover','--config',f.configPath,'--plan',f.processing,'--max-bytes','4','--plan-only']).status,1);assert.equal(recovery(join(f.root,'missing.json')).status,2);
 t.diagnostic(JSON.stringify({backend,hashesUnchanged:true,files:Object.keys(before).length,workflowDispatchRetained:true,providerObservedSeparately:true,writerImportsForbidden:true}));
});
test('unsupported commands including help fail before configuration reads',()=>{
 for(const command of ['init','review select','review submit','packet create','annotation edit','thread reply','annotation process-prepare','annotation decision-prepare','annotation action-apply','packet response-prepare','packet response-apply']){
  for(const args of [['--config','/missing','--plan','/missing'],['--help']]){
   const result=run([...command.split(' '),...args]);assert.equal(result.status,1);assert.equal(result.stdout,'');assert.match(JSON.parse(result.stderr).error.message,/Unsupported command/);
  }
 }
 const unknown=run(['unavailable','--help']);assert.equal(unknown.status,1);assert.match(unknown.stderr,/Unsupported command/);
 for(const flag of ['--request','--prepare-only','--expected-thread-version'])assert.equal(run(['project',flag,'unused']).status,1);
});
test('recovery help and Sources preview boundaries resolve before I/O',()=>{
 for(const command of [['recover'],['recover','capture'],['recover','import']]){const result=run([...command,'--help'],{ICOMMENT_CONFIG:'/missing',ICOMMENT_RECOVERY_MAX_BYTES:'bad'});assert.equal(result.status,0);assert.match(result.stdout,/read-only/);}
 for(const command of ['import','inspect']){
  const help=run([command,'--help','--config','/missing']);assert.equal(help.status,0);assert.match(help.stdout,/preview/);
  for(const flag of ['--prepare','--apply-plan','--resume']){const r=run([command,flag+'=/missing','--config','/missing']);assert.equal(r.status,1);assert.equal(r.stdout,'');assert.match(r.stderr,/preview-only/);}
 }
 const writeHelp=run(['import','--prepare','--help']);assert.equal(writeHelp.status,1);assert.match(writeHelp.stderr,/preview-only/);
 const preview=run(['import','--config','/missing','--input','/missing']);assert.equal(preview.status,1);assert.match(preview.stderr,/--dry-run is required/);
 assert.equal(run(['recover','--plan','relative','--config','/missing']).status,1);assert.equal(run(['recover','--plan','/x','--plan','/y','--config','/missing']).status,1);
});

test('Capture SQLite uses its own public reader and retains unknown delivery separately',async t=>{
 const f=await fixture(t,'capture'),{root,configPath,original}=f,session=join(root,'session.json'),bytes=Buffer.from(f.bytes),journalCopy=join(root,'journal'),providerCopy=f.copy;
 const before=await hashes(root),args=['recover','capture','--config',configPath,'--session',session,'--journal',journalCopy,'--reference',original.intent.id,'--history-source',providerCopy];
 const report=success(run(args)),result=observed(report);assert.equal(result.record.delivery.status,'unknown');assert.equal(result.provider.state,'recorded');assert.deepEqual(Object.values(result.record.intent.attachments[0].bytes),[...bytes]);
 assert.deepEqual(await hashes(root),before);
 assert.equal(run([...args.slice(0,-2),'--reference','wrong']).status,1,'duplicate reference rejected');
 const missing=[...args];missing[missing.indexOf('--reference')+1]='absent';assert.equal(run(missing).status,2);
 await writeFile(join(journalCopy,'capture-journal.sqlite-wal'),'uncheckpointed');assert.equal(run(args).status,1);
});

test('original Sources JSON batch reads through its separate format with real frozen bytes and receipts',async t=>{
 const f=await fixture(t,'batch'),{root,configPath}=f,session=join(root,'session.json'),directory=join(root,'batch'),bytes=Buffer.from(f.bytes),before=await hashes(root);
 const args=['recover','import','--config',configPath,'--session',session,'--journal',directory,'--item','0','--history-source',f.copy];
 const report=success(run(args)),result=observed(report);assert.equal(result.provider.state,'recorded');assert.equal(result.record.state.items[0].phase,'committed');assert.deepEqual(Buffer.from(report.evidence[0].base64,'base64'),bytes);assert.equal(result.record.targetEvidence,'host-supplied');assert.deepEqual(await hashes(root),before);
 assert.equal(run([...args,'--item','0']).status,1);assert.equal(run(args.map(x=>x==='0'?'999':x)).status,2);
 await writeFile(join(directory,'writer.lock'),'original owner may be active');assert.equal(run(args).status,1);await rm(join(directory,'writer.lock'));
 await writeFile(join(directory,'bytes-0-0.bin'),'changed bytes');assert.equal(run(args).status,1);
});
