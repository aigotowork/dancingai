import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';

async function open(t, input) {
  const owner = await createFeedback({...input, storage: {kind: 'files'}});
  t.after(() => owner.close());
  return owner;
}

const good = value => {assert.ok(!('error' in value),JSON.stringify(value));return value;};
async function setup(t) {
  const root=await mkdtemp(join(tmpdir(),'annotation-overview-zori-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(join(root,'docs'),{recursive:true});
  await writeFile(join(root,'docs/report.md'),'Current source.\n');
  const {service}=await open(t, {cwd:root,workspaceRoot:root,configFile:false});
  const add=async(address,target,status='open')=>{
    const result=await service.create(address,{metadata:{schema:'feedback-annotation',target,status},content:'Review this material.'});
    assert.equal(result.ok,true,JSON.stringify(result));
  };
  await add('arbitrary/one.md',{kind:'file',ref:'../docs/report.md'});
  await add('another/two.yaml',{kind:'file',ref:'docs/report.md'},'needs-investigation');
  await add('.icomments/project.md',{kind:'directory',ref:'.'});
  await add('reviews/folder.md',{kind:'directory',ref:'docs'});
  return {root,service,add,q:service.queries};
}

test('all-project annotations preserve typed normalized targets without conflating root-only or file context',async t=>{
  const {service,q,add}=await setup(t);
  assert.equal((await service.create('resources/material.md',{metadata:{schema:'feedback-resource',location:{file:'docs/report.md'}},content:''})).ok,true);
  await add('notes/resource-comment.md',{kind:'resource',ref:'../resources/material.md'});
  const all=good(await q.summaries({kind: 'annotations', match: 'all'}));
  assert.equal(all.items.length,5);assert.equal(all.coverage.complete,true);assert.equal(all.relations.validity,'valid');
  const byAddress=new Map(all.items.map(x=>[x.address,x]));
  assert.equal(byAddress.get('arbitrary/one.md').target.address,'docs/report.md');
  assert.equal(byAddress.get('another/two.yaml').target.address,'docs/report.md');
  assert.equal(byAddress.get('another/two.yaml').status,'needs-investigation');
  assert.equal(byAddress.get('arbitrary/one.md').status,'open');
  assert.equal(byAddress.get('.icomments/project.md').target.address,'.');
  assert.equal(byAddress.get('.icomments/project.md').target.kind,'directory');
  assert.equal(byAddress.get('reviews/folder.md').target.address,'docs');
  assert.equal(byAddress.get('notes/resource-comment.md').target.address,'resources/material.md');
  assert.equal(byAddress.get('notes/resource-comment.md').target.kind,'resource');
  const project=good(await q.summaries({kind:'annotations',match:'project'}));
  assert.equal(project.items.length,1);assert.equal(project.items[0].applicability,'scope');
  const file=good(await q.summaries({kind:'annotations',match:'file',file:'docs/report.md'}));
  assert.equal(file.items.length,2);assert.ok(file.items.every(item=>item.applicability==='direct'));
  const context=good(await q.summaries({kind:'annotations',match:'context',file:'docs/report.md'}));
  assert.equal(context.items.length,4);assert.equal(context.items.filter(item=>item.applicability==='scope').length,2);
  assert.ok(all.items.every(item=>item.kind==='summary' && item.model==='supported' && item.fingerprint && !('record' in item) && !('read' in item)));
  assert.equal(byAddress.get('arbitrary/one.md').preview,undefined);
  assert.equal(byAddress.get('another/two.yaml').preview.text,'Review this material.');
});

test('missing, wrong-kind and malformed targets remain visible with unavailable resolution',async t=>{
  const {root,q,add}=await setup(t);
  await add('arbitrary/missing.md',{kind:'file',ref:'../docs/gone.md'});
  await add('arbitrary/wrong.md',{kind:'file',ref:'../docs'});
  await add('arbitrary/wrong-resource.md',{kind:'resource',ref:'../docs/report.md'});
  await writeFile(join(root,'arbitrary/no-target.md'),'---\nschema: feedback-annotation\nstatus: open\n---\nStill readable opinion.');
  await writeFile(join(root,'arbitrary/malformed.md'),'---\nschema: feedback-annotation\nstatus: open\ntarget: {kind: nonsense, ref: docs/report.md}\n---\nWrong declaration.');
  await writeFile(join(root,'arbitrary/kind-array.md'),'---\nschema: feedback-annotation\nstatus: open\ntarget: {kind: [file], ref: docs/report.md}\n---\nWrong kind type.');
  await writeFile(join(root,'arbitrary/escaped.md'),'---\nschema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: ../../outside.md}\n---\nOutside reference.');
  const all=good(await q.summaries({kind: 'annotations', match: 'all'}));
  assert.equal(all.items.length,11);
  const byAddress=new Map(all.items.map(x=>[x.address,x]));
  assert.equal(byAddress.get('arbitrary/missing.md').target.resolution,'missing');
  assert.equal(byAddress.get('arbitrary/missing.md').target.address,undefined);
  assert.equal(byAddress.get('arbitrary/missing.md').target.ref,'../docs/gone.md');
  assert.equal(byAddress.get('arbitrary/wrong.md').target.resolution,'invalid');
  assert.equal(byAddress.get('arbitrary/wrong-resource.md').target.resolution,'invalid');
  for(const name of ['no-target','malformed','kind-array','escaped']) {
    const item=byAddress.get(`arbitrary/${name}.md`);
    assert.equal(item.target.resolution,'invalid');
    assert.equal(item.target.address,undefined);assert.equal(item.kind,'summary');
    assert.equal(item.model,name==='escaped'?'supported':'invalid');
    const detail=good(await q.read(item.address)).items[0];
    assert.equal(detail.state,name==='escaped'?'valid':'invalid'); // Authored syntax and complete direct record validity stay distinct.
  }
  assert.equal(byAddress.get('arbitrary/escaped.md').target.address,undefined);
  assert.equal(all.relations.validity,'invalid');
  assert.ok(all.diagnostics.some(d=>d.code==='wrong_target_kind'));
  assert.ok(all.diagnostics.some(d=>d.code==='invalid_annotation_target'));
});

test('all annotations select before limit and retain honest truncation and scope',async t=>{
  const {root,q,service}=await setup(t);
  assert.equal((await service.create('000-first-review.md',{metadata:{schema:'feedback-review',members:[]},content:''})).ok,true);
  const one=good(await q.summaries({kind: 'annotations', match: 'all'}, {limit:1}));
  assert.equal(one.items.length,1);assert.equal(one.items[0].schema,'feedback-annotation');
  assert.equal(one.coverage.truncated,true);assert.equal(one.coverage.complete,true,'Output clipping preserves complete required-input coverage.');
  const all=good(await q.summaries({kind: 'annotations', match: 'all'}, {limit:10}));assert.equal(all.items.length,4);assert.equal(all.coverage.truncated,false);
  const narrowOwner=await open(t, {cwd:root,workspaceRoot:root,configFile:false,scan:{include:['arbitrary'],exclude:[]}});
  const narrow=narrowOwner.service.queries;
  const subset=good(await narrow.summaries({kind: 'annotations', match: 'all'}));
  assert.equal(subset.items.length,1);assert.equal(subset.items[0].target.resolution,'unscanned');
  assert.equal(subset.items[0].target.address,undefined);assert.equal(subset.items[0].target.ref,'../docs/report.md');assert.equal(subset.coverage.complete,false);
  assert.equal((await q.summaries({kind: 'annotations', match: 'all'}, {limit:0})).error.code,'invalid_request');
});
