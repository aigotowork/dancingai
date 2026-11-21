import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
const dist = process.env.HARNESS_FEEDBACK_DIST ? pathToFileURL(process.env.HARNESS_FEEDBACK_DIST + '/') : new URL('../dist/', import.meta.url);
const {currentFileDefinitions} = await import(new URL('bindings/files/query/facade.js', dist));
import {openQueryContext} from '@icomment/xschema/contexts';
import {observeWork,summarizeWork} from '@icomment/xschema';
const {createFeedback} = await import('@dancingai/feedback/node');

const defs=currentFileDefinitions(),sql=name=>defs.views.find(v=>v.name===name).query.sql;
const selection={include:['.'],exclude:[]},policy={ignore:'none',denied:[],symlinks:'observe-only'},consistency={kind:'indexed',onMissing:'prepare',maintenance:'none'},reports=[],baseline=process.env.XS_CARDINALITY_BASELINE==='1';
const valid=v=>{assert.ok(!v.error,JSON.stringify(v.error));return v;};
const quote=value=>'"'+value.replaceAll('"','""')+'"';
const edge=(from,to)=>({from:{path:from},to:{path:to},relation:'feedback-annotation.target',resolution:'resolved',evidence:{source:from,raw:to}});
function matrix({ordinary=100,metadata=10,logical=2,replies=2,targetRows=1,targetMetadata=false,duplicateEdges=1}={}) {
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE resource_entries(path TEXT,kind TEXT,presence TEXT); CREATE INDEX entries_path ON resource_entries(path); CREATE TABLE resource_metadata(path TEXT,kind TEXT,model TEXT,fingerprint TEXT,metadata TEXT); CREATE INDEX metadata_path ON resource_metadata(path); CREATE TABLE "feedback-relations"(from_path TEXT,to_path TEXT,relation TEXT,evidence TEXT,data TEXT);');
  const entry=db.prepare('INSERT INTO resource_entries VALUES(?,?,?)'),meta=db.prepare('INSERT INTO resource_metadata VALUES(?,?,?,?,?)'),relation=db.prepare('INSERT INTO "feedback-relations" VALUES(?,?,?,?,?)');
  const source=(path,metadata,kind='file')=>{entry.run(path,kind,'present');if(metadata!==undefined)meta.run(path,kind,'supported','fixed:'+path,JSON.stringify(metadata));};
  const target=(path,to)=>{const e=edge(path,to);relation.run(path,to,e.relation,JSON.stringify(e.evidence),JSON.stringify(e));};
  for(let i=0;i<ordinary;i++)source(`plain-${i}.txt`);
  for(let i=0;i<metadata;i++)source(`meta-${i}.yaml`,{title:'Unrelated metadata',value:i});
  for(let i=0;i<targetRows;i++)source('target.txt',targetMetadata?{title:'Target',occurrence:i}:undefined);
  source('ann-0.yaml',{schema:'feedback-annotation',status:'open',target:{kind:'file',ref:'target.txt'}});
  for(let i=0;i<duplicateEdges;i++)target('ann-0.yaml','target.txt');
  source('ann-1.md',{schema:'feedback-annotation',status:'resolved',target:{kind:'file',ref:'missing.txt'}});target('ann-1.md','missing.txt');
  source('ann-none.yaml',{schema:'feedback-annotation',status:'open'});
  const comments={};
  for(let i=0;i<logical;i++) {comments['c'+i]={content:'Comment '+i,status:'open',target:{kind:'file',ref:'target.txt'},replies:Object.fromEntries(Array.from({length:replies},(_,j)=>['r'+j,{content:'Reply '+j}]))};target('collection.yaml#comments/c'+i,'target.txt');}
  source('collection.yaml',{schema:'feedback-collection',comments});
  // Logical target lookup and a target relation whose owner is not an annotation.
  if(logical)target('ann-0.yaml','collection.yaml#comments/c0');
  target('unselected-owner','meta-0.yaml');
  for(const schema of ['feedback-annotation','feedback-response','feedback-resource','feedback-review','feedback-collection']) db.exec(`CREATE VIEW ${quote(schema)} AS SELECT * FROM resource_metadata WHERE json_extract(metadata,'$.schema')='${schema}'`);
  db.exec(`CREATE VIEW "feedback-endpoints" AS SELECT e.path,e.kind,m.model,m.fingerprint,m.metadata,'present' AS state FROM resource_entries e LEFT JOIN resource_metadata m ON m.path=e.path WHERE e.path IN (SELECT substr(to_path,1,instr(to_path||'#','#')-1) FROM "feedback-relations") GROUP BY e.path`);
  for(const name of ['current-sources','current-data','current-endpoints','current-edges'])db.exec(`CREATE VIEW ${quote(name)} AS ${sql(name)}`);
  return {db,expected:(duplicateEdges+logical)+2+(logical?1:0)};
}

test('independent cardinality dimensions preserve multiplicity and expose actual bounded expansion probes',()=>{
  const cases=[{name:'empty-unrelated',ordinary:0,metadata:0},{name:'ordinary-100',ordinary:100},{name:'ordinary-2000',ordinary:2000},{name:'metadata-200',ordinary:100,metadata:200},{name:'logical-30',logical:30},{name:'replies-20',replies:20},{name:'missing-target',targetRows:0},{name:'duplicate-presence',targetRows:3,duplicateEdges:2},{name:'duplicate-metadata',targetRows:3,targetMetadata:true,duplicateEdges:2}];
  for(const scene of cases) {
    const {db,expected}=matrix(scene);
    try {
      const query=sql('current-annotations'),params={mode:'all',target:''},start=performance.now(),rows=db.prepare(query).all(params),elapsedMs=performance.now()-start;
      assert.equal(rows.length,expected,scene.name);assert.ok(rows.some(r=>r.path==='ann-none.yaml'&&r.edge===null));assert.ok(rows.some(r=>r.path==='ann-1.md'&&r.target_kind===null));
      const plan=db.prepare('EXPLAIN QUERY PLAN '+query).all(params);
      const cardinalities={};
      for(const [name,source] of Object.entries({entries:'resource_entries',metadata:'resource_metadata',logical:'"current-data"',annotations:'"current-data" WHERE kind=\'file\' AND json_extract(metadata,\'$.schema\')=\'feedback-annotation\'',targets:'"current-endpoints" WHERE path IN (SELECT to_path FROM "current-edges" WHERE relation=\'feedback-annotation.target\')'}))cardinalities[name]=db.prepare('SELECT count(*) AS n FROM '+source).get().n;
      const counters={materializedRootRows:0};
      db.function('cardinality_probe',(kind,value)=>{counters[kind]++;return value;});
      // Diagnostic expression calls, not native VM/row-visit telemetry. Values are returned unchanged.
      db.exec('DROP VIEW "current-data"');
      const probed=sql('current-data').replace('kind, 0 AS ordinal',"kind, cardinality_probe('materializedRootRows', 0) AS ordinal").replace('r.kind, c.id',"r.kind, cardinality_probe('materializedRootRows', c.id)");
      db.exec(`CREATE VIEW "current-data" AS ${probed}`);
      const probedRows=db.prepare(query).all(params),probePlan=db.prepare('EXPLAIN QUERY PLAN '+query).all(params);assert.deepEqual(probedRows,rows,scene.name+' probes preserve all outputs');
      if(!baseline&&scene.name==='ordinary-2000')assert.ok(counters.materializedRootRows<100,'unrelated presence rows never enter logical record expansion');
      reports.push({name:scene.name,kind:'matrix',scene,cardinalities,expected,rows,elapsedMs,plan,probePlan,counters});
    } finally {db.close();}
  }
});

async function fixture(t,{ordinary=20,metadata=5,logical=3}={}) {
  const root=await mkdtemp(join(tmpdir(),'xs-answer-cardinality-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const put=async(path,text)=>{await mkdir(dirname(join(root,path)),{recursive:true});await writeFile(join(root,path),text);};
  for(let i=0;i<ordinary;i++)await put(`plain/p-${i}.txt`,'Ordinary text.\n');
  for(let i=0;i<metadata;i++)await put(`metadata/m-${i}.yaml`,`title: Ordinary ${i}\n`);
  await put('docs/target.txt','Observed target.\n');
  await put('notes/one.md','---\nschema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: ../docs/target.txt}\n---\nOpinion body.\n');
  await put('notes/missing.yaml','schema: feedback-annotation\nstatus: open\ncontent: Missing target body\ntarget: {kind: file, ref: ../docs/future.txt}\n');
  const comments=Object.fromEntries(Array.from({length:logical},(_,i)=>['c'+i,{status:'open',content:'Keyed opinion '+i,target:{kind:'file',ref:'docs/target.txt'},replies:{first:{content:'A reply',created_at:'2026-01-01T00:00:00Z'}}}]));
  await put('collection.yaml',JSON.stringify({schema:'feedback-collection',comments}));
  return {root,put};
}
async function measured(name,action) {
  const profiles=[],value=valid(await observeWork({traceId:'answer-cardinality',operationId:name,onProfile:p=>profiles.push(p)},action));
  await new Promise(resolve=>setImmediate(resolve));const summary=summarizeWork(profiles),work=Object.fromEntries(Object.entries(summary.totals).filter(([k])=>summary.metrics[k].unit!=='ms'));
  const r={name,kind:'public',value,work,profiles};reports.push(r);return r;
}
const annotationRequest=(limit=50,mode='all',target='')=>({op:'sql',sql:sql('current-annotations'),parameters:{mode,target},limit});

test('public Context keeps complete answers, witnesses, scope, repeat and target delta semantics',async t=>{
  for(const scene of [{name:'public-small',ordinary:20,metadata:5,logical:3},{name:'public-ordinary',ordinary:400,metadata:5,logical:3},{name:'public-metadata',ordinary:20,metadata:80,logical:3},{name:'public-logical',ordinary:20,metadata:5,logical:18}]) {
    const f=await fixture(t,scene),context=valid(await openQueryContext(f.root,{boundary:selection,policy,definitions:defs,observation:'required-facts',evidence:'reference',accounting:'partition-payload-v1',population:'query'}));t.after(()=>context.close());
    const answer=async(suffix,request)=>{const r=await measured(scene.name+suffix,()=>context.query({consistency,...request}));assert.equal(r.value.kind,'result');r.inputs=[];let cursor;do {const page=valid(context.readInputs(r.value.result.provenance.reference,{limit:100,...(cursor?{cursor}:{})}));r.inputs.push(page);cursor=page.next;}while(cursor);assert.equal(r.inputs.at(-1).done,true);return r;};
    const first=await answer('-first',{query:annotationRequest(100)});assert.equal(first.value.result.items.length,scene.logical+2);
    const repeat=await answer('-repeat',{query:annotationRequest(100)});assert.deepEqual(repeat.value.result,first.value.result);assert.equal(repeat.work['fs.read.attempts']??0,0);
    if(scene.name==='public-small') {
      const limited=await answer('-limited',{query:annotationRequest(2)});assert.equal(limited.value.result.items.length,2);assert.equal(limited.value.result.coverage.truncated,true);
      await answer('-file',{query:annotationRequest(100,'file','docs/target.txt')});
      await answer('-narrow',{query:annotationRequest(100),selection:{...selection,include:['notes']}});
      await answer('-all-logical',{query:{op:'sql',sql:'SELECT * FROM "current-data" ORDER BY path,ordinal'}});
      await f.put('docs/future.txt','Newly observed target.\n');context.invalidate({kind:'paths',paths:['docs/future.txt']});
      await measured(scene.name+'-delta',()=>context.reconcile({verification:'changes',paths:['docs/future.txt'],query:annotationRequest(100)}));
      const changed=await answer('-changed',{query:annotationRequest(100)});const missing=changed.value.result.items.find(i=>i.values.path==='notes/missing.yaml');assert.equal(JSON.parse(missing.values.edge).resolution,'resolved');
    }
  }
});

test('actual Feedback owner summaries and discussion preserve explicit body hydration and original target diagnostics',async t=>{
  const f=await fixture(t),owner=await createFeedback({storage: {kind: 'files'}, cwd:f.root,workspaceRoot:f.root,configFile:false});t.after(()=>owner.close());
  const bound=await owner.bind({storage: {kind: 'files'}, cwd:f.root,workspaceRoot:f.root,configFile:false});
  const q=bound.service.queries;
  const first=await measured('feedback-first',()=>q.summaries({kind:'annotations',match:'all'},{limit:100}));assert.equal(first.value.items.length,5);
  await measured('feedback-repeat',()=>q.summaries({kind:'annotations',match:'all'},{limit:100}));
  await measured('feedback-file',()=>q.forFile('docs/target.txt'));
  await measured('feedback-discussion',()=>q.discussion('notes/one.md'));
});

test('actual maintained Context answer plan uses scoped public views',async t=>{
  const f=await fixture(t,{ordinary:40,metadata:5,logical:3});
  const context=valid(await openQueryContext(f.root,{boundary:selection,policy,definitions:defs,observation:'required-facts',evidence:'reference',accounting:'partition-payload-v1',population:'query'}));
  t.after(()=>context.close());
  const prepare=DatabaseSync.prototype.prepare,query=annotationRequest(100),plans=[];
  t.mock.method(DatabaseSync.prototype,'prepare',function(statementSql){
    const statement=prepare.call(this,statementSql),database=this;
    if(statementSql===query.sql) {
      const iterate=statement.iterate.bind(statement);
      statement.iterate=(...parameters)=>{
        plans.push(prepare.call(database,'EXPLAIN QUERY PLAN '+statementSql).all(...parameters));
        return iterate(...parameters);
      };
    }
    return statement;
  });
  for(const selected of [selection,{...selection,include:['notes']}]) {
    const value=valid(await context.query({query,selection:selected,consistency}));
    assert.equal(value.kind,'result');
    assert.equal(plans.length,1,'one actual authorized answer statement');
    const plan=plans.pop();
    assert.ok(plan.some(row=>/\bns_[a-f0-9]+_rows_\d+\b/.test(row.detail)),JSON.stringify(plan));
    reports.push({name:selected.include[0]==='.'?'maintained-plan-full':'maintained-plan-narrow',kind:'plan',selection:selected,value,plan});
  }
});

test.after(async()=>{if(process.env.XS_CARDINALITY_REPORT)await writeFile(process.env.XS_CARDINALITY_REPORT,JSON.stringify({baseline,node:process.version,reports,fixturesRemoved:true},null,2)+'\n');});
