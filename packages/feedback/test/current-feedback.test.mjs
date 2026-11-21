import {fileFeedbackReferences} from '../dist/bindings/files/references.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, rename, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';
import {composeFeedbackRecords} from '@dancingai/feedback/service';
import {openFileFeedbackStore} from '@dancingai/feedback/storage/files';
import {loadDefinitions, checkInstances} from '@icomment/xschema';
import {fileURLToPath} from 'node:url';

async function open(t, input) {
  const owner = await createFeedback({...input, storage: {kind: 'files'}});
  t.after(() => owner.close());
  return owner;
}

const annotation = (ref='docs/report.md',kind='file') => ({metadata:{schema:'feedback-annotation',status:'open',target:{kind,ref}},content:'Explain the evidence.'});
const response = reply_to => ({metadata:{schema:'feedback-response',reply_to},content:'Updated the report.'});
const review = members => ({metadata:{schema:'feedback-review',members},content:'Read these in order.'});
const ok = result => {assert.ok(!('error' in result),JSON.stringify(result));return result;};
const saved = result => {assert.equal(result.ok,true,JSON.stringify(result));return result.value;};
async function fixture(t) {
  const root=await mkdtemp(join(tmpdir(),'current-feedback-zori-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(join(root,'docs'),{recursive:true});
  await writeFile(join(root,'docs/report.md'),'Source report.\n');
  const app=await open(t, {cwd:root,workspaceRoot:root,configFile:false,query:{limits:{max_queries:64}}});
  const s=app.service;
  saved(await s.create('docs/.icomments/one.md',annotation()));
  saved(await s.create('elsewhere/two.yaml',annotation()));
  saved(await s.create('.icomments/project.md',annotation('.','directory')));
  saved(await s.create('reviews/round.md',review(['../elsewhere/two.yaml','../docs/.icomments/one.md'])));
  saved(await s.create('replies/whole.md',response('reviews/round.md')));
  saved(await s.create('resources/report.md',{metadata:{schema:'feedback-resource',location:{file:'docs/report.md'}},content:''}));
  return {...app,root,q:s.queries};
}

test('one public factory composes real files and all five queries with known schemas outside naming locations',async t=>{
  const {q,service:s,paths}=await fixture(t);
  const all=ok(await q.summaries({kind: 'records'})); assert.equal(all.items.length,6); assert.equal(all.relations.validity,'unchecked');
  assert.ok(all.items.every(x=>x.kind==='summary' && x.model==='supported' && x.fingerprint));
  assert.ok(all.items.every(x=>!('record' in x) && !('content' in x) && !('metadata' in x)));
  for(const summary of all.items) assert.equal(ok(await q.read(summary.address)).items[0].state,'valid');
  const direct=ok(await q.forFile('docs/report.md')); assert.equal(direct.items.length,2);
  assert.equal(direct.items.find(x=>x.address==='elsewhere/two.yaml').read.record.content,'Explain the evidence.');
  assert.equal(ok(await q.forProject()).items.length,1);
  const context=ok(await q.fileContext('docs/report.md')); assert.equal(context.items.length,3); assert.equal(context.items.filter(x=>x.applicability==='scope').length,1);
  assert.equal(ok(await q.fileContext('docs-old/report.md')).items.length,1);
  const members=ok(await q.reviewMembers('reviews/round.md'));
  assert.deepEqual(members.items.map(x=>[x.position,x.read.record.address]),[[0,'elsewhere/two.yaml'],[1,'docs/.icomments/one.md']]);
  assert.equal(ok(await q.responses('reviews/round.md',{includeMembers:true})).items.length,1);
  saved(await s.create(paths.sibling({sibling:'elsewhere/two.yaml',name:'reply'}),response('elsewhere/two.yaml')));
  assert.equal(ok(await q.responses('reviews/round.md',{includeMembers:true})).items.length,2);
  assert.equal(ok(await q.responses('elsewhere/two.yaml')).items.length,1);
  assert.equal(ok(await q.responses('reviews/round.md')).items.length,1);
  assert.equal(ok(await q.summaries({kind:'records',schema:'feedback-review'},{limit:1})).items[0].address,'reviews/round.md');
});

test('external edits, rename and deletion are current authority and missing ordered slots remain',async t=>{
  const {root,q,service:s,invalidate}=await fixture(t);
  const path=join(root,'docs/.icomments/one.md');
  await writeFile(path,(await readFile(path,'utf8')).replace('status: open','status: needs-example').replace('Explain the evidence.','New body from direct edit.'));
  const current=ok(await q.forFile('docs/report.md')).items.find(x=>x.address==='docs/.icomments/one.md').read;
  assert.equal(current.record.metadata.status,'needs-example');assert.equal(current.record.content,'New body from direct edit.');
  await rename(join(root,'elsewhere/two.yaml'),join(root,'elsewhere/renamed.yaml'));
  await invalidate({kind:'paths',paths:['elsewhere/two.yaml','elsewhere/renamed.yaml']});
  const records=ok(await q.summaries({kind: 'records'}));assert.equal(records.coverage.truncated,false);
  assert.ok(records.items.some(x=>x.address==='elsewhere/renamed.yaml'));
  const members=ok(await q.reviewMembers('reviews/round.md'));
  assert.equal(members.items.length,2);assert.equal(members.items[0].relation.resolution,'missing');assert.equal(members.items[0].read.state,'unavailable');
  assert.equal(members.relations.validity,'invalid');
  saved(await s.remove('replies/whole.md'));
  assert.equal(ok(await q.responses('reviews/round.md',{includeMembers:true})).items.length,0);
});

test('bad files remain local diagnostics and semantic target/body failures do not become healthy records',async t=>{
  const {root,q,service:s,listDirectory}=await fixture(t);
  await writeFile(join(root,'docs/.icomments/broken.yaml'),'schema: feedback-annotation\nstatus: [\n');
  await writeFile(join(root,'docs/.icomments/no-schema.md'),'---\ntitle: Authored metadata without schema\n---\nNo Feedback schema.\n');
  await writeFile(join(root,'docs/.icomments/plain.md'),'Plain text without front matter.\n');
  await writeFile(join(root,'docs/.icomments/wrong-schema.yaml'),'schema: feedback-not-real\n');
  await writeFile(join(root,'docs/unrelated.md'),'# Normal source documentation\nNo feedback schema.\n');
  await writeFile(join(root,'docs/.icomments/empty.md'),'---\nschema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: docs/report.md}\n---\n  \n');
  saved(await s.create('elsewhere/wrong.md',annotation('docs','file')));
  assert.equal((await s.create('elsewhere/bad-reply.md',response('resources/report.md'))).ok,false);
  // External malformed relationships remain readable even though the writer rejects new invalid ancestry.
  await writeFile(join(root,'elsewhere/bad-reply.md'),'---\nschema: feedback-response\nreply_to: resources/report.md\n---\nExternal invalid parent.');
  const all=ok(await q.summaries({kind: 'records'}));
  assert.ok(all.diagnostics.some(x=>x.subject?.path==='docs/.icomments/broken.yaml'));
  const directory=ok(await listDirectory({directory:'docs'}));
  assert.ok(directory.diagnostics.some(x=>x.subject?.path==='docs/.icomments/no-schema.md' && x.code==='missing_feedback_schema'));
  assert.ok(directory.diagnostics.some(x=>x.subject?.path==='docs/.icomments/wrong-schema.yaml' && x.code==='unsupported_feedback_schema'));
  assert.ok(directory.diagnostics.some(x=>x.subject?.path==='docs/.icomments/broken.yaml'));
  assert.ok(directory.diagnostics.some(x=>x.subject?.path==='docs/.icomments/plain.md' && x.code==='invalid_document'));
  assert.equal(directory.coverage.complete,false);
  const limited=ok(await q.summaries({kind:'records',schema:'feedback-review'},{limit:1}));
  assert.equal(limited.items[0].address,'reviews/round.md');
  const limitedDirectory=ok(await listDirectory({directory:'docs',limit:1}));
  assert.equal(limitedDirectory.items.length,1); assert.equal(limitedDirectory.coverage.truncated,true);
  assert.ok(limitedDirectory.diagnostics.some(x=>x.subject?.path==='docs/.icomments/no-schema.md'));
  assert.ok(!directory.diagnostics.some(x=>x.subject?.path==='docs/unrelated.md'));
  assert.ok(!all.diagnostics.some(x=>x.subject?.path==='docs/unrelated.md'));
  const empty=all.items.find(x=>x.address==='docs/.icomments/empty.md');assert.equal(empty.kind,'summary');
  assert.equal(ok(await q.read(empty.address)).items[0].state,'invalid');
  assert.ok(all.items.some(x=>x.address==='docs/.icomments/one.md'));
  const wrong=ok(await q.read('elsewhere/wrong.md'));
  assert.ok(wrong.diagnostics.some(x=>x.code==='wrong_target_kind'));assert.equal(wrong.relations.validity,'invalid');
  const reply=ok(await q.read('elsewhere/bad-reply.md'));
  assert.ok(reply.diagnostics.some(x=>x.code==='wrong_reference_schema'));
  assert.equal(reply.relations.validity,'invalid');
});

test('scope, query limit and body budget keep explicit incompleteness',async t=>{
  const {root,q}=await fixture(t);
  const clipped=ok(await q.forFile('docs/report.md',{limit:1}));assert.equal(clipped.items.length,1);assert.equal(clipped.coverage.truncated,true);
  const narrowOwner=await open(t, {cwd:root,workspaceRoot:root,configFile:false,scan:{include:['docs/.icomments'],exclude:[]}});
  const narrow=narrowOwner.service.queries;
  const target=ok(await narrow.forFile('docs/report.md'));
  assert.equal(target.items[0].target.resolution,'unscanned');assert.equal(target.coverage.complete,false);
  const boundedOwner=await open(t, {cwd:root,workspaceRoot:root,configFile:false,budgets:{max_file_bytes:350}});
  const bounded=boundedOwner.service.queries;
  await writeFile(join(root,'docs/.icomments/huge.md'),'---\nschema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: docs/report.md}\n---\n'+'long '.repeat(100));
  const result=await bounded.summaries({kind: 'records'});assert.equal(result.error.code,'input_limit');
  assert.equal(result.error.subject.path,'docs/.icomments/huge.md');
  assert.equal((await q.forFile('../outside.md')).error.code,'invalid_request');
});

test('use cases preserve patches, do not close borrowed resources and keep successful first writes after failure',async t=>{
  const {root,workspace,service:s,q}=await fixture(t);
  const path=join(root,'docs/.icomments/one.md');
  await writeFile(path,(await readFile(path,'utf8')).replace('status: open','status: open # user comment\nextra: {flag: true}'));
  saved(await s.setStatus('docs/.icomments/one.md','resolved'));
  assert.match(await readFile(path,'utf8'),/# user comment/);
  assert.equal(ok(await q.read('docs/.icomments/one.md')).items[0].record.metadata.extra.flag,true);
  assert.equal((await s.setStatus('reviews/round.md','open')).ok,false);
  assert.equal((await s.edit('docs/.icomments/one.md',{content:' '})).ok,false);
  const reader=openFileFeedbackStore(workspace);
  const writer={create:input=>reader.create(input),update:(address,patch)=>patch.metadata?.set?.status
    ? Promise.resolve({ok:false,effect:'none',error:{code:'io_error',message:'controlled second step failure'}})
    : reader.update(address,patch),remove:address=>reader.remove(address)};
  const composed=composeFeedbackRecords({reader,writer,queries:q,references:fileFeedbackReferences});
  saved(await composed.create('replies/partial.md',response('docs/.icomments/one.md')));
  assert.equal((await composed.setStatus('docs/.icomments/one.md','addressed')).ok,false);
  assert.equal(ok(await q.read('replies/partial.md')).items[0].state,'valid');
});

test('published schemas load through the public asset export and validate the actual created representations',async t=>{
  const {root}=await fixture(t);
  const definitions=loadDefinitions(fileURLToPath(import.meta.resolve('@dancingai/feedback/model-schema/definitions.yaml')),{defaults:false});
  const checked=await checkInstances(root,{include:['.'],exclude:[]},{definitions,cache:'off'});
  assert.equal(checked.validity,'valid',JSON.stringify(checked));
});

test('summaries retain indexed identity while complete-body queries reject changed and deleted sources',async t=>{
  const {root,q,invalidate}=await fixture(t), path='docs/.icomments/one.md';
  const summaries=()=>q.summaries({kind:'records'}), bodies=()=>q.forFile('docs/report.md');
  const first=ok(await summaries()), indexed=first.items.find(item=>item.address===path);
  assert.equal(indexed.kind,'summary');assert.equal(indexed.preview,undefined);assert.ok(indexed.fingerprint);
  const originalBody=ok(await bodies()).items.find(item=>item.address===path).read;
  assert.equal(originalBody.record.content,'Explain the evidence.');assert.equal(originalBody.fingerprint,indexed.fingerprint);
  const original=await readFile(join(root,path),'utf8');
  await writeFile(join(root,path),original+'\nExternal change.');
  assert.deepEqual(ok(await summaries()).items.find(item=>item.address===path),indexed);
  const stale=ok(await bodies()), staleRead=stale.items.find(item=>item.address===path).read;
  assert.equal(staleRead.state,'unavailable');assert.equal(staleRead.reason,'stale_observation');assert.equal(stale.coverage.complete,false);
  const direct=ok(await q.read(path));
  assert.match(direct.items[0].record.content,/External change/);assert.notEqual(direct.items[0].fingerprint,indexed.fingerprint);
  assert.equal(direct.direct.kind,'direct');assert.equal(direct.observations,undefined);assert.equal(direct.provenance,undefined);
  await invalidate({kind:'paths',paths:[path]});
  const refreshed=ok(await summaries()).items.find(item=>item.address===path);
  assert.equal(refreshed.fingerprint,direct.items[0].fingerprint);
  assert.match(ok(await bodies()).items.find(item=>item.address===path).read.record.content,/External change/);
  await rm(join(root,path));
  assert.deepEqual(ok(await summaries()).items.find(item=>item.address===path),refreshed);
  const deleted=ok(await bodies());assert.equal(deleted.items.find(item=>item.address===path).read.state,'unavailable');
  assert.equal(deleted.coverage.complete,false);
  await invalidate({kind:'paths',paths:[path]});
  assert.ok(!ok(await summaries()).items.some(item=>item.address===path));
  assert.ok(!ok(await bodies()).items.some(item=>item.address===path));
});
