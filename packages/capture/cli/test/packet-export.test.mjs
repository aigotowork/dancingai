import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, readdir, readFile, writeFile, chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { exportApi, bundleApi, packetFixture, ok } from './packet-bundle-support.mjs';
const { exportPacketBundle } = await exportApi(), { inspectPacketBundle } = await bundleApi();
async function rootFor(t) { const root=await mkdtemp(join('/tmp','icomment-cli-packet-nifo-export-'));t.diagnostic(`owned root=${root}; pid=${process.pid}; cleanup=after-test`);t.after(()=>rm(root,{recursive:true,force:true}));return root; }
async function run(t,options={}) {const root=await rootFor(t),f=packetFixture(options);return {root,f,output:join(root,'bundle'),request:{packetId:f.packet.packetId,outputDirectory:join(root,'bundle'),pageSize:2}};}
const error=(kind,code)=>({ok:false,error:kind==='domain'?{kind,error:{code,message:'controlled',retryable:false}}:{kind,code,message:'controlled',...(kind==='provider'||kind==='application'?{retryable:false}:{})}});

test('exports exact two-page fixed view using read-only calls and offline inspector', async t=>{
 const {root,f,output,request}=await run(t);const result=await exportPacketBundle(request,{client:f.client});
 assert.equal(result.exitCode,0,JSON.stringify(result));assert.equal(result.report.publicationStatus,'published-complete');assert.equal(result.report.domainWrites,0);
 const inspected=await inspectPacketBundle({bundleDirectory:output});assert.equal(inspected.exitCode,0);assert.deepEqual(inspected.report.slots,f.slots);
 assert.deepEqual(await readFile(join(output,'bytes/000000-000000.bin')),Buffer.from(f.frozen.bytes));
 assert.equal(f.calls.filter(c=>c[0]==='page').length,2);assert.ok(f.calls.every(c=>['header','page','evidence'].includes(c[0])));
 assert.deepEqual(await readdir(root),['bundle']);
 const manifest=await readFile(join(output,'manifest.json'));f.slots[0].item.annotation.body.text='changed live';f.slots[0].item.thread.length=0;
 assert.deepEqual(await readFile(join(output,'manifest.json')),manifest);assert.deepEqual((await inspectPacketBundle({bundleDirectory:output})).report.slots,inspected.report.slots);
});
test('strict gaps do not publish; allowPartial retains gap and capture-missing', async t=>{
 const {root,f,output,request}=await run(t,{gap:true});let result=await exportPacketBundle(request,{client:f.client});
 assert.equal(result.exitCode,1);assert.equal(result.report.problem.code,'partial-not-allowed');assert.deepEqual(await readdir(root),[]);
 result=await exportPacketBundle({...request,allowPartial:true},{client:f.client});assert.equal(result.exitCode,2,JSON.stringify(result));
 assert.equal(result.report.publicationStatus,'published-partial');const checked=await inspectPacketBundle({bundleDirectory:output});assert.equal(checked.exitCode,2);
 const missing=f.slots[2].item.evidence.at(-1);assert.ok(!f.calls.some(c=>c[0]==='evidence'&&c[1].ref.evidenceId===missing.evidenceId));
});
test('same ref remains per-item authorized; auxiliary revision and external URI are preserved', async t=>{
 const {f,output,request}=await run(t);
 const ref={...f.slots[0].item.evidence[0],role:'environment'};
 f.slots[1].item.evidence.push(ref);f.slots[1].item.annotation.evidenceIds.push(ref.evidenceId);
 const remote=f.slots[2].item.evidence[0];f.payloads.set(`${f.slots[2].itemId}:${remote.evidenceId}`,{status:'available',ref:{evidenceId:remote.evidenceId,revisionId:remote.revisionId},content:{kind:'external',uri:'https://invalid.example/never-fetch'}});
 const base=f.client.readEvidence;f.client.readEvidence=async input=>input.itemId===f.slots[1].itemId&&input.ref.evidenceId===ref.evidenceId?(f.calls.push(['evidence',input]),ok({status:'forbidden',ref:input.ref,description:'Denied for second item'})):base(input);
 const result=await exportPacketBundle({...request,allowPartial:true},{client:f.client});assert.equal(result.exitCode,2,JSON.stringify(result));
 const inspected=await inspectPacketBundle({bundleDirectory:output});const repeated=inspected.report.evidence.filter(e=>e.summary.evidenceId===ref.evidenceId);
 assert.deepEqual(repeated.map(e=>e.status),['available-bytes','forbidden']);assert.equal(repeated[1].summary.revisionId,ref.revisionId);
 assert.notEqual(repeated[1].summary.revisionId,f.slots[1].item.annotation.target.revisionId);
 assert.equal(f.calls.filter(c=>c[0]==='evidence'&&c[1].ref.evidenceId===ref.evidenceId).length,2);
 assert.ok(inspected.report.evidence.some(e=>e.status==='external-unarchived'));assert.equal(inspected.report.manifest.files.filter(e=>e.path.startsWith('bytes/')).length,1);
});
test('bounded history alone is complete; explicit unavailable and recoverable failures remain partial',async t=>{
 const {f,output,request}=await run(t);f.slots[0].item.evidence[0].completeness='bounded';
 let result=await exportPacketBundle(request,{client:f.client});assert.equal(result.exitCode,0);
 await rm(output,{recursive:true});
 const original=f.client.readEvidence;let n=0;f.client.readEvidence=async input=>++n===1?ok({status:'unavailable',ref:input.ref,description:'Historical bytes absent'}):n===2?error('client','transport-unavailable'):original(input);
 result=await exportPacketBundle({...request,allowPartial:true},{client:f.client});assert.equal(result.exitCode,2);
 const check=await inspectPacketBundle({bundleDirectory:output});assert.ok(check.report.evidence.some(e=>e.status==='read-failed'));assert.ok(check.report.evidence.some(e=>e.status==='unavailable'));
});
for(const [label,change] of [
 ['wrong scope',f=>f.client.projectId='another-project'],
 ['unsupported Packet',f=>f.packet.schemaVersion='0.1'],
 ['changing second header',f=>{let n=0;f.client.readPacket=async()=>ok(++n===1?f.packet:{...f.packet,readPolicy:'on-demand-evidence'});} ],
 ['skipped slots',f=>{const read=f.client.readPacketItems;f.client.readPacketItems=async input=>{const r=await read(input);r.value.startIndex++;return r;};}],
 ['terminal missing tail',f=>{const read=f.client.readPacketItems;f.client.readPacketItems=async input=>{const r=await read(input);r.value.nextCursor=null;return r;};}],
 ['bad final page',f=>{const read=f.client.readPacketItems;f.client.readPacketItems=async input=>input.cursor?error('client','transport-unavailable'):read(input);}],
 ['header expiry',f=>f.client.readPacket=async()=>error('domain','packet-expired')],
 ['header forbidden',f=>f.client.readPacket=async()=>error('domain','permission-denied')],
 ['evidence wrong ref',f=>{const read=f.client.readEvidence;f.client.readEvidence=async input=>{const r=await read(input);r.value.ref.revisionId='wrong';return r;};}],
 ['byte hash',f=>f.frozen.bytes[0]^=1],
 ['byte media type',f=>f.frozen.manifest.mediaType='image/png'],
 ['text representation',f=>f.frozen.manifest.representation.bom=false],
 ['invalid evidence response',f=>f.client.readEvidence=async()=>({ok:true,value:{status:'bytes'}})],
 ['whole Packet permission failure during evidence',f=>f.client.readEvidence=async()=>error('domain','permission-denied')],
 ['provider integrity failure',f=>f.client.readEvidence=async()=>error('provider','integrity')],
]) test(`${label} cannot publish even with allowPartial`,async t=>{
 const {root,f,request}=await run(t);change(f);const result=await exportPacketBundle({...request,allowPartial:true},{client:f.client});assert.equal(result.exitCode,1,JSON.stringify(result));assert.equal(result.report.publicationStatus,'not-published');assert.deepEqual(await readdir(root),[]);
});
test('preexisting empty/nonempty destination always wins without Client reads',async t=>{
 const {f,output,request}=await run(t);await mkdir(output);
 for(const occupied of [false,true]) {if(occupied)await writeFile(join(output,'owner'),'existing');const result=await exportPacketBundle(request,{client:f.client});assert.equal(result.report.problem.code,'output-exists');assert.deepEqual(await readdir(output),occupied?['owner']:[]);}
 assert.equal(f.calls.length,0);
});
test('concurrent local writers never replace each other',async t=>{
 const {root,f,output,request}=await run(t);const results=await Promise.all([exportPacketBundle(request,{client:f.client}),exportPacketBundle(request,{client:f.client})]);
 assert.deepEqual(results.map(r=>r.exitCode).sort(),[0,1]);assert.equal(results.find(r=>r.exitCode===1).report.problem.code,'output-exists');assert.equal((await inspectPacketBundle({bundleDirectory:output})).exitCode,0);assert.deepEqual(await readdir(root),['bundle']);
});
test('limits, explicit false/zero and cancellation never fall back or publish',async t=>{
 const {root,f,request}=await run(t,{gap:true});
 for(const options of [{pageSize:0},{pageSize:501},{maxBytes:0},{maxBytes:1},{allowPartial:false}]) {const r=await exportPacketBundle({...request,...options},{client:f.client});assert.equal(r.exitCode,1);assert.equal(r.report.publicationStatus,'not-published');}
 const c=new AbortController();c.abort();assert.equal((await exportPacketBundle(request,{client:f.client,signal:c.signal})).exitCode,130);
 const next=new AbortController();f.client.readPacket=async()=>{next.abort();return ok(f.packet);};assert.equal((await exportPacketBundle(request,{client:f.client,signal:next.signal})).exitCode,130);assert.deepEqual(await readdir(root),[]);
});
test('real permission failure leaves no published output', {skip:process.getuid?.()===0},async t=>{
 const {root,f,request}=await run(t);await chmod(root,0o500);try{const r=await exportPacketBundle(request,{client:f.client});assert.equal(r.exitCode,1);assert.equal(r.report.publicationStatus,'not-published');}finally{await chmod(root,0o700);}assert.deepEqual(await readdir(root),[]);
});
test('empty fixed Packet still reads a terminal page and produces a complete closed bundle',async t=>{
 const {f,request,output}=await run(t);f.packet.itemIds=[];f.packet.sourceSnapshot=[];f.slots.length=0;
 const r=await exportPacketBundle(request,{client:f.client});assert.equal(r.exitCode,0,JSON.stringify(r));assert.equal(f.calls.filter(c=>c[0]==='page').length,1);
 const inspected=await inspectPacketBundle({bundleDirectory:output});assert.equal(inspected.exitCode,0);assert.equal(inspected.report.slots.length,0);assert.deepEqual((await readdir(output)).sort(),['REVIEW.md','evidence.json','manifest.json','publication.json','slots.json']);
});
test('read-time body markup remains inert in the derived Markdown',async t=>{
 const {f,request,output}=await run(t);f.slots[0].item.annotation.body.text='</script>\n<script>alert(1)</script>\n[remote](https://invalid.example)';
 const r=await exportPacketBundle(request,{client:f.client});assert.equal(r.exitCode,0);const review=await readFile(join(output,'REVIEW.md'),'utf8');assert.ok(!review.split('\n').some(line=>line.startsWith('<script>')||line.startsWith('[remote]')));assert.equal((await inspectPacketBundle({bundleDirectory:output})).exitCode,0);
});
