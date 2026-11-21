import assert from 'node:assert/strict';
import test from 'node:test';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createFeedback} from '@dancingai/feedback/node';
import {boundReadPresentation, presentAnnotations, presentRecord, presentResponses, READ_PRESENTATION_BYTES} from '../../dist/file-feedback/reading-presentation.js';
import {reviewNodes, allReadSummary} from '../../dist/file-feedback/navigation/model.js';
import {ReviewComments} from '../../dist/file-feedback/experience/comments.js';
import {contextPackage} from './reading-candidate.mjs';

const bytes = value => Buffer.byteLength(JSON.stringify(value));
const hash = value => createHash('sha256').update(value).digest('hex');
const result = items => ({items,coverage:{complete:true,truncated:false,observation:'per-file',freshness:'metadata-validated',change_detection:'filesystem',omissions:[],scope:{include:['.'],exclude:[],ignore:'standard'},formats:[],ignore:{policy:'standard',sources:[]}},diagnostics:[],relations:{validity:'valid'},provenance:{kind:'query-inputs',tables:[],sources:[]}});
const read = (body, address='a.md') => ({state:'valid',fingerprint:'exact-version',record:{address,metadata:{schema:'feedback-annotation',status:'open',author:'User',target:{kind:'file',ref:'source.md'}},content:body}});
const annotation = value => ({kind:'summary',address:value.record.address,schema:'feedback-annotation',model:'supported',fingerprint:value.fingerprint,status:value.record.metadata.status,preview:{text:[...value.record.content].slice(0,160).join(''),truncated:[...value.record.content].length>160},omittedFields:[],target:{resolution:'resolved',kind:'file',address:'source.md',ref:'source.md'}});
const requireResult = value => {assert.ok(!('error' in value),JSON.stringify(value.error));return value;};

test('query demand evidence stays distinct from historical maintenance and bounded failure facts remain exact', () => {
  const source=result([annotation(read('small'))]); source.coverage.complete=false;
  const counts={total:3,requested:2,available:2,notRequested:1,notApplicable:0,unavailable:0};
  const observation={stale:false,read:'current-observation',basis:'latest',invalidationRevision:0,
    receipt:{contextId:'context',epoch:'epoch',generation:2,verification:'known-paths',completedAt:'2026-09-30',sourceComplete:false,sourceCount:1,scope:{include:['old.yaml']}},
    evidence:{generation:2,scope:{include:['.']},demand:{discovery:true,completeSource:false,relations:true,inputs:[{select:{kind:'paths',paths:Array.from({length:1000},(_,i)=>`source-${i}.md`)},capabilities:['metadata']}],
      relationPlans:[{id:'plan',epoch:'epoch',definitionToken:'definitions',output:{kind:'surface',name:'feedback-relations',members:['feedback-response.reply-to']},
        closure:['feedback-response.reply-to'],checks:[0],mode:'declared',fallback:[]}]}, relations:[{planId:'plan',state:'complete'}],
      discovery:'complete',requirements:'complete',content:'partial',pending:0,sources:3,
      population:{kind:'schemas',schemas:['feedback-annotation','feedback-response']},
      discoveryWork:{traversed:100,candidates:8,retained:3,endpoints:1,inputBytes:2400},
      capabilities:Object.fromEntries(['presence','metadata','text','markdown','identity'].map(key=>[key,{...counts}])),
      reasons:Array.from({length:40},(_,i)=>({code:`reason-${i}`,count:1})),omittedReasons:2}};
  source.observations=[observation];const before=JSON.stringify(source);
  const shown=requireResult(presentAnnotations(source)), observed=shown.observations[0];
  assert.equal(observed.evidence.requirements,'complete');assert.equal(observed.evidence.content,'partial');
  assert.deepEqual(JSON.parse(observed.evidence.scope.text),{include:['.']});
  assert.deepEqual(JSON.parse(observed.evidence.population.text),observation.evidence.population);
  assert.deepEqual(observed.evidence.discoveryWork,observation.evidence.discoveryWork);
  assert.deepEqual(JSON.parse(observed.receipt.scope.text),{include:['old.yaml']});
  assert.equal(observed.evidence.demand.kind,'preview');assert.equal(observed.evidence.reasons.total,42);assert.equal(observed.evidence.reasons.omitted,26);
  assert.deepEqual(JSON.parse(observed.evidence.relations.plans.text),observation.evidence.demand.relationPlans);
  assert.deepEqual(JSON.parse(observed.evidence.relations.frames.text),observation.evidence.relations);
  assert.equal(observed.evidence.relations.plans.kind,'complete');
  assert.equal(shown.coverage.complete,false);assert.equal(JSON.stringify(source),before);
  const nodes=reviewNodes({generation:1,readiness:'ready',root:'/work',current:{state:'idle',limit:50},all:{state:'partial',limit:50,result:shown}}).at(-1).children;
  assert.ok(nodes.some(node=>node.label==='本次查询所需资料已读取'));assert.ok(nodes.some(node=>node.label==='未请求无关文件正文'));
  const discovery=nodes.find(node=>node.label==='本次查询所需资料已读取').tooltip;
  assert.match(discovery,/不代表本次重新执行/);assert.match(discovery,/遍历 100；候选 8；保留 3；关系端点 1；输入 2400 字节/);
  assert.ok(nodes.some(node=>node.label==='查询依据仅显示摘要'));
  const wide=structuredClone(source);wide.observations[0].evidence.demand.relationPlans[0].closure=Array.from({length:2000},(_,i)=>`relation-${i}`);
  const bounded=requireResult(presentAnnotations(wide)).observations[0].evidence.relations;
  assert.equal(bounded.plans.kind,'preview');assert.ok(Buffer.byteLength(bounded.plans.text)<=4096);
  assert.deepEqual(JSON.parse(bounded.frames.text),observation.evidence.relations);
  wide.observations[0].evidence.population.schemas=Array.from({length:1000},(_,i)=>`schema-${i}`);
  const population=requireResult(presentAnnotations(wide)).observations[0].evidence.population;
  assert.equal(population.kind,'preview');assert.ok(Buffer.byteLength(population.text)<=4096);
  const error={code:'input_limit',message:'Necessary input exceeded',subject:{path:'large.yaml',part:{field:['comments','a']}},
    attempt:{capability:'metadata',limit:{name:'max_total_bytes',maximum:1000,unit:'bytes',scope:'attempt'},logical:{admittedBytes:900,requiredBytes:1001},physical:{readBytes:700,reads:2,stats:3},reason:'x'.repeat(9000)}};
  const denied=presentAnnotations({error}).error;
  assert.deepEqual(denied.subject,error.subject);assert.deepEqual(denied.attempt.logical,error.attempt.logical);
  assert.deepEqual(denied.attempt.physical,error.attempt.physical);assert.deepEqual(denied.attempt.limit,error.attempt.limit);
  assert.ok(denied.attempt.reason.length<9000);assert.equal(denied.observations,undefined);
});

test('policy drift preserves the refusal and exposes explicit refresh instead of retrying the read', () => {
  const result=presentAnnotations({error:{code:'context_reconcile_required',message:'Scope policy changed',subject:{path:'.gitignore'}}});
  assert.equal(result.error.code,'context_reconcile_required');assert.match(result.error.message,/刷新意见/);
  assert.deepEqual(result.error.subject,{path:'.gitignore'});assert.equal(result.observations,undefined);
  const nodes=reviewNodes({generation:1,readiness:'ready',root:'/work',current:{state:'idle',limit:50},all:{state:'error',limit:50,result}}).at(-1).children;
  const action=nodes.find(node=>node.label==='扫描规则已变化 · 刷新意见');
  assert.equal(action.command,'icomment.files.refresh');assert.equal(nodes.some(node=>node.command==='icomment.files.loadMore'),false);
});

test('display budgets preserve source facts, identities and text boundaries without mutating complete reads', () => {
  const source = result([annotation(read('😀\u0000"\\'.repeat(70_000)))]), before = JSON.stringify(source);
  const listed = requireResult(presentAnnotations(source));
  assert.equal(listed.items[0].kind,'summary');
  assert.ok([...listed.items[0].preview.text].length<=160);
  assert.equal('read' in listed.items[0], false); assert.equal('body' in listed.items[0], false);
  assert.equal(JSON.stringify(source),before);
  assert.equal(listed.coverage.complete,true);
  const owner = requireResult(presentRecord(result([read('😀\u0000"\\'.repeat(70_000))])));
  assert.equal(owner.items[0].record.fingerprint,'exact-version');
  assert.equal(owner.items[0].record.body.kind,'preview');
  assert.ok(Buffer.byteLength(owner.items[0].record.body.text)<=65_536);
  assert.ok(owner.items[0].record.body.text.isWellFormed());
  const replies = result(Array.from({length:50},(_,i)=>({address:`r${i}.md`,read:read('\u0000'.repeat(70_000),`r${i}.md`),replyTo:{attributes:{target_address:'a.md'}}})));
  const bounded = boundReadPresentation({address:'a.md',record:owner,embeddedResponses:presentResponses(replies)},1);
  assert.ok(bytes({id:1,ok:true,value:bounded})<=READ_PRESENTATION_BYTES);
  assert.equal(bounded.embeddedResponses.items.length,50);
  assert.ok(bounded.embeddedResponses.items.every(item=>item.read.record.body.kind==='preview'&&item.replyTo==='a.md'));
  assert.equal(bounded.embeddedResponses.coverage.complete,true);
  const exact = read('small'); exact.record.metadata.target.selectors=[{type:'text-quote',exact:'x'.repeat(20_000)}];
  const clipped = requireResult(presentRecord(result([exact]))).items[0].record;
  assert.equal(clipped.metadata.target.selectors,undefined);assert.ok(clipped.omittedFields.includes('selectors'));
});

test('evidence growth is visible and never creates spurious comment pagination', () => {
  const source = result([annotation(read('small'))]);
  source.coverage.complete=false;
  source.coverage.omissions=Array.from({length:240},(_,i)=>({reason:'missing',subject:{path:`missing-${i}.md`}}));
  source.diagnostics=Array.from({length:240},()=>({code:'missing',message:'\u0000'.repeat(20_000)}));
  const displayed = boundReadPresentation(presentAnnotations(source),1);
  assert.equal(displayed.evidence.diagnostics.total,240);assert.equal(displayed.diagnostics.length,16);
  assert.equal(displayed.evidence.diagnostics.omitted,224);assert.equal(displayed.evidence.diagnostics.shortened,16);
  assert.equal(displayed.evidence.omissions.total,240);assert.equal(displayed.presentation.moreAvailable,false);
  assert.equal(displayed.coverage.complete,false);assert.equal(displayed.coverage.truncated,false);
  assert.ok(bytes({id:1,ok:true,value:displayed})<=READ_PRESENTATION_BYTES);
  const state={generation:1,readiness:'ready',root:'/work',source:{label:'source.md'},current:{state:'idle',limit:50},all:{state:'partial',limit:50,result:displayed}};
  assert.equal(allReadSummary(state).more,false);
  const rows=reviewNodes(state).at(-1).children;
  assert.ok(rows.some(row=>row.label==='240 项读取提示'));
  assert.ok(rows.some(row=>row.label==='读取依据仅显示摘要'));
  assert.ok(!rows.some(row=>row.command==='icomment.files.loadMore'));
  source.coverage.truncated=true;
  source.coverage.omissions.push({reason:'truncated',subject:{path:'a.md'}});
  assert.equal(presentAnnotations(source,1).presentation.moreAvailable,false);
  source.coverage.omissions.push({reason:'truncated'});
  assert.equal(presentAnnotations(source,1).presentation.moreAvailable,true);
});

test('discussion preview exposes the original message action and fences an old scope', async () => {
  const commands=new Map(),threads=[],opened=[];let generation=1;
  const disposable=()=>({dispose(){}}),uri={scheme:'file',fsPath:'/work/source.md',toString:()=> 'file:///work/source.md'};
  const api={
    commands:{registerCommand:(name,run)=>{commands.set(name,run);return disposable();},executeCommand:async()=>{}},
    comments:{createCommentController:()=>({dispose(){},createCommentThread:(uri,range,comments)=>{const thread={uri,range,comments,dispose(){}};threads.push(thread);return thread;}})},
    languages:{registerCodeLensProvider:disposable},
    window:{onDidChangeActiveTextEditor:disposable,showErrorMessage:async message=>{throw new Error(message);}},
    workspace:{registerTextDocumentContentProvider:disposable,onDidChangeTextDocument:disposable,onDidSaveTextDocument:disposable,openTextDocument:async()=>({uri,getText:()=> 'Source'})},
    Uri:{file:()=>uri,from:input=>({...input,toString:()=>input.scheme+':'+input.path})},Range:class{},MarkdownString:class{constructor(value){this.value=value;}},CommentMode:{Preview:0},CommentThreadState:{Resolved:1,Unresolved:0},CommentThreadCollapsibleState:{Expanded:1},
  };
  const owner=presentRecord(result([read('x'.repeat(100_000))]));
  const snapshot={generation:1,discussion:{address:'a.md',record:owner,embeddedResponses:presentResponses(result([]))}};
  const session={snapshot:()=>({...snapshot,generation}),sourceFor:()=>'/work/source.md',targetFor:()=>({resolution:'resolved',kind:'directory',address:'docs'}),onDidChange:disposable,attach(){},openRecord:async address=>opened.push(address)};
  const ui=new ReviewComments(api,{subscriptions:[]},session);
  try {
    await ui.discussion(snapshot,false);
    const message=threads[0].comments[0];assert.match(message.body.value,/仅显示预览/);assert.match(message.body.value,/打开消息原文件/);
    await commands.get('icomment.files.comment.openMessageRecord')(message);assert.deepEqual(opened,['a.md']);
    generation++;await commands.get('icomment.files.comment.openMessageRecord')(message);assert.deepEqual(opened,['a.md']);
    const manifest=JSON.parse(await readFile(new URL('../../extension/package.json',import.meta.url),'utf8'));
    assert.ok(manifest.contributes.menus['comments/comment/context'].some(item=>item.command==='icomment.files.comment.openMessageRecord'&&item.when.includes('current-message')));
    owner.items[0].record.metadata.target={kind:'directory',ref:'../'};
    await ui.discussion({...snapshot,generation},false);
    assert.equal(threads.at(-1).uri.path,'/docs.md','scope document uses resolved directory, never the carrier-relative authored ref');
  } finally {ui.dispose();}
});

test('actual child IPC carries long-body lists and discussions, partial evidence and external edits within budget', async () => {
  const root=await mkdtemp(join(tmpdir(),'icomment-display-')), files=new Map(), samples=[];
  let child, exited, pending, serial=0;
  const save=async(path,text)=>{await mkdir(join(root,path,'..'),{recursive:true});await writeFile(join(root,path),text);files.set(path,text);};
  const call=(operation,input)=>new Promise((resolve,reject)=>{
    const id=++serial,timer=setTimeout(()=>{pending=undefined;reject(new Error(`Timed out: ${operation}`));},20_000);
    pending={id,resolve,reject,timer};child.send({id,operation,input});
  });
  const measure=async(phase,operation,input)=>{
    const started=performance.now(),message=await call(operation,input);
    assert.equal(message.ok,true,message.error);assert.ok(bytes(message)<=READ_PRESENTATION_BYTES);
    samples.push({phase,operation,envelopeBytes:bytes(message),elapsedMs:performance.now()-started});return message.value;
  };
  let lifetime, baseline;
  try {
    await save('source.md','# Source\nText.\n');
    for(let i=0;i<3;i++)await save(`.icomments/s${i}.yaml`,`schema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: source.md}\ncontent: Short ${i}.\n`);
    for(let i=0;i<4;i++)await save(`.icomments/l${i}.md`,'---\nschema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: source.md}\n---\n'+'x'.repeat(2_300_000));
    const app=await createFeedback({storage: {kind: 'files'}, cwd:root,workspaceRoot:root,configFile:false});
    const complete=requireResult(await app.service.queries.summaries({kind:'annotations',match:'all'},{limit:50}));
    baseline={envelopeBytes:bytes({id:1,ok:true,value:complete}),fieldBytes:Object.fromEntries(Object.entries(complete).map(([key,value])=>[key,bytes(value)]))};
    assert.equal(complete.items.length,7);assert.ok(baseline.envelopeBytes<256*1024);assert.ok(complete.items.every(item=>item.kind==='summary'&&!('read' in item)));assert.ok(complete.items.filter(item=>item.address.endsWith('.md')).every(item=>item.preview===undefined));await app.close();
    child=fork(new URL('../../dist/file-feedback/child.js',import.meta.url),[root],{execArgv:[],stdio:['ignore','ignore','pipe','ipc']});
    exited=once(child,'exit');let stderr='';child.stderr.on('data',value=>{stderr=(stderr+value).slice(-4000);});
    const ready=new Promise((resolve,reject)=>{
      child.once('error',reject);
      child.on('message',message=>{if(message.kind==='progress')return;if(message.id===0){message.ok?resolve():reject(new Error(message.error));return;}if(pending?.id===message.id){const p=pending;pending=undefined;clearTimeout(p.timer);p.resolve(message);}});
      child.once('exit',(code,signal)=>{if(pending){clearTimeout(pending.timer);pending.reject(new Error(`Child exit ${code}/${signal}: ${stderr}`));pending=undefined;}});
    });
    await ready;
    const all=requireResult(await measure('seven-long-list','all',{limit:50}));assert.equal(all.items.length,7);
    assert.equal(all.coverage.complete,true);assert.equal(all.presentation.itemsOmitted,0);
    assert.ok(all.items.every(item=>item.kind==='summary'&&!('read' in item)));assert.ok(all.items.filter(item=>item.address.endsWith('.md')).every(item=>item.preview===undefined));
    const one=requireResult(await measure('limit-one','all',{limit:1}));assert.equal(one.items.length,1);assert.equal(one.presentation.moreAvailable,true);
    const near=await measure('nearby','context',{file:join(root,'source.md')});assert.equal(near.result.coverage.nearby,false);
    const again=requireResult(await measure('all-after-nearby','all',{limit:100}));assert.equal(again.items.length,7);
    const discussion=await measure('long-owner','read',{address:'.icomments/l0.md',file:join(root,'source.md')});
    const owner=requireResult(discussion.record).items[0].record;
    assert.equal(owner.body.kind,'preview');assert.equal(owner.body.totalBytes,2_300_000);assert.ok(owner.fingerprint);
    for(let i=0;i<4;i++)await save(`.icomments/r${i}.md`,'---\nschema: feedback-response\nreply_to: .icomments/l0.md\n---\n'+'r'.repeat(2_300_000));
    await call('invalidate', {paths: Array.from({length:4},(_,i)=>join(root,`.icomments/r${i}.md`))});
    const replies={responses:await measure('four-long-replies','responses',{address:'.icomments/l0.md'})};
    assert.equal(requireResult(replies.responses).items.length,4);
    assert.ok(replies.responses.items.every(item=>item.read.record.body.kind==='preview'&&item.replyTo==='.icomments/l0.md'));
    await save('.icomments/thread.yaml','schema: feedback-collection\ncomments:\n  a:\n    status: open\n    target: {kind: file, ref: source.md}\n    content: Embedded.\n    replies:\n      r1: {content: First reply., author: Agent}\n');
    const embedded=await measure('embedded','read',{address:'.icomments/thread.yaml#comments/a',file:join(root,'source.md'),refresh:true});
    assert.equal(embedded.embeddedResponses.items[0].address,'.icomments/thread.yaml#comments/a/replies/r1');
    await save('.icomments/thread.yaml',files.get('.icomments/thread.yaml').replace('First reply.','External edit.'));
    await call('invalidate',{paths:[join(root,'.icomments/thread.yaml')]});
    const edited=await measure('external-edit','read',{address:'.icomments/thread.yaml#comments/a',file:join(root,'source.md')});
    assert.equal(edited.embeddedResponses.items[0].read.record.body.text,'External edit.');assert.notEqual(edited.record.items[0].record.fingerprint,embedded.record.items[0].record.fingerprint);
    await save('.icomments/refs.yaml',`schema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: source.md}\nrelated: ${JSON.stringify(Array.from({length:240},(_,i)=>`missing-${i}.md`))}\ncontent: Invalid refs.\n`);
    const partial=requireResult(await measure('invalid-references','all',{limit:50,refresh:true}));
    assert.equal(partial.coverage.complete,false);assert.equal(partial.presentation.moreAvailable,false);assert.ok(partial.evidence.diagnostics.total>=240);assert.equal(partial.diagnostics.length,16);
    const before=await readFile(join(root,'.icomments/l0.md'),'utf8');
    const write=await call('status',{address:'.icomments/l0.md',status:'resolved'});assert.equal(write.ok,true);assert.equal(write.value.ok,true);
    assert.deepEqual(write.value.value,{address:'.icomments/l0.md'});
    assert.equal((await readFile(join(root,'.icomments/l0.md'),'utf8')).split('---').at(-1),before.split('---').at(-1));
    // Only this test's explicit status mutation and external edit may change source files.
    for(const [path,text] of files)if(path!=='.icomments/l0.md')assert.equal(await readFile(join(root,path),'utf8'),text);
    await call('close');const [code,signal]=await exited;lifetime={code,signal};assert.equal(code,0);assert.equal(signal,null);
    const codeFiles=['../../dist/file-feedback/child.js','../../dist/file-feedback/reading-presentation.js','../../dist/file-feedback/protocol.js','../../dist/file-feedback/experience/comments.js','../../dist/file-feedback/experience/review-session.js','../../dist/file-feedback/navigation/model.js','../../extension/package.json','../../../../capabilities/xschema/dist/resources/workspace.js','../../../../capabilities/xschema/dist/resources/sql-query.js','../../../../capabilities/feedback/application/dist/bindings/files/query/facade.js'];
    const codeSha256=Object.fromEntries(await Promise.all(codeFiles.map(async path=>{
      const url=path.includes('/capabilities/xschema/dist/') ? new URL('dist/'+path.split('/capabilities/xschema/dist/')[1],contextPackage)
        : path.includes('/capabilities/feedback/application/dist/') ? new URL('./bindings/files/query/facade.js',import.meta.resolve('@dancingai/feedback/node')) : new URL(path,import.meta.url);
      return [path,hash(await readFile(url))];
    })));
    const evidence={node:process.version,recordedAt:new Date().toISOString(),baseline,samples,exit:lifetime,codeSha256,sourceSha256:Object.fromEntries([...files].map(([path,text])=>[path,hash(text)])),
      limitations:['Finite temporary fixture through actual child IPC; no full-repository or native Code acceptance.','Lists still hydrate complete public records inside the child before projection.','Original source files and VSIX were not used as fixtures.']};
    if(process.env.ICOMMENT_PRESENTATION_EVIDENCE)await writeFile(process.env.ICOMMENT_PRESENTATION_EVIDENCE,JSON.stringify(evidence,null,2)+'\n');
  } finally {
    if(pending){clearTimeout(pending.timer);pending=undefined;}
    if(child&&child.exitCode===null&&child.signalCode===null){child.kill('SIGKILL');await exited;}
    await rm(root,{recursive:true,force:true});
  }
});

test('canonical summaries preserve absent preview and exact status/model without transferring accidental full records', () => {
  const item = {kind:'summary', address:'arbitrary/long.md', schema:'feedback-annotation', model:'invalid', fingerprint:'sha256:original',
    description:'Declared description', status:'custom-status', resourceCount:2, omittedFields:['author'], target:{resolution:'unchecked', kind:'file', ref:'../source.md'},
    read:{state:'valid', record:{content:'unrequested body'}}, content:'unrequested body'};
  const before=structuredClone(item), shown=requireResult(presentAnnotations(result([item]))).items[0];
  assert.equal(shown.preview,undefined); assert.equal(shown.model,'invalid'); assert.equal(shown.status,'custom-status');
  assert.equal(shown.target.address,undefined); assert.equal(shown.target.resolution,'unchecked');
  assert.deepEqual(shown.omittedFields,['author']); assert.equal(shown.resourceCount,2);
  assert.equal('read' in shown,false); assert.equal('content' in shown,false); assert.deepEqual(item,before);
});
