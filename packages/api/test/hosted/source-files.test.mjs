/** Embedded Source uses the host mount/admission and retains original bytes as ordinary feedback material. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createDancingAI} from '@dancingai/api/binding';
import {openProjectSourceClient,collectProjectSourceSnapshots} from '@dancingai/api/local-source';
import {openFeedbackClient} from '@dancingai/api/feedback';

test('prefixed readonly project discovery, generation fencing and immutable submitted snapshot', async t=>{
 const root=await mkdtemp(join(tmpdir(),'dancingai-source-'));
 const source=join(root,'source');await mkdir(source);await mkdir(join(source,'nested'));
 const text='export const greeting = "你好";\r\n';await writeFile(join(source,'nested','hello.ts'),text);
 let binding;
 const server=createServer((req,res)=>{void(async()=>{if(binding&&await binding.handleRequest(req,res))return;res.writeHead(404).end();})().catch(e=>{res.writeHead(500).end(String(e));});});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;
 const options={publicOrigin:origin,basePath:'/team/dev/',projectId:'source-test',dataDirectory:join(root,'data'),sourceDirectory:source};
 t.after(async()=>{await binding?.close();await new Promise(r=>server.close(r));await rm(root,{recursive:true,force:true});});
 binding=await createDancingAI(options);
 const {session,client}=await openProjectSourceClient({endpoint:binding.endpoint});
 assert.deepEqual(session.sources,[{id:'project',writable:false}]);
 const listing=await client.list({sourceId:'project',directory:'.'});assert.equal(listing.entries[0].path,'nested');
 const read=await client.read({sourceId:'project',path:'nested/hello.ts'});assert.equal(read.content,text);assert.equal(read.digest,'sha256:'+createHash('sha256').update(text).digest('hex'));assert.ok(Date.parse(read.capturedAt));
 assert.equal((await client.save({sourceId:'project',path:'nested/hello.ts',requestId:'denied',expectedVersion:read.version,content:'changed'})).state,'refused');
 for(const headers of [{origin:'https://foreign.invalid'},{host:'foreign.invalid'},{'sec-fetch-site':'cross-site'}])assert.ok([400,403].includes((await fetch(origin+'/team/dev/api/workbench/source-files/discover',{method:'POST',headers,body:'{}'})).status));
 await assert.rejects(client.read({sourceId:'project',path:'../data/private'}));
 const skipped=await collectProjectSourceSnapshots({endpoint:binding.endpoint,paths:['nested/hello.ts'],maxFiles:0,fetch(){throw Error('No network expected after budget is exhausted');}});
 const skippedEvidence=JSON.parse(Buffer.from(skipped.bytes));assert.equal(skippedEvidence.files.length,0);assert.match(skippedEvidence.gaps[0].message,/budget/);
 const attachment=await collectProjectSourceSnapshots({endpoint:binding.endpoint,paths:['nested/hello.ts','nested/hello.ts','../private','missing.ts']});
 const evidence=JSON.parse(Buffer.from(attachment.bytes));assert.equal(evidence.files.length,1);assert.equal(evidence.gaps.length,2);assert.equal(evidence.buildMatch,'unverified');
 const feedback=await openFeedbackClient({endpoint:binding.endpoint});
 const uploaded=await feedback.uploadAttachment({spaceId:'source-test',requestId:'snapshot-upload',...attachment});assert.equal(uploaded.state,'saved',JSON.stringify(uploaded));
 const input={spaceId:'source-test',requestId:'snapshot-submit',conversations:[{clientId:'one',title:'Source review',comments:[{clientId:'comment',body:'Read original source',attachmentRefs:[{resourceId:uploaded.attachment.resourceId}],contextRefs:[]}]}]};
 const submitted=await feedback.submitFeedback(input);assert.equal(submitted.state,'returned');assert.equal(submitted.result.ok,true);assert.equal(submitted.result.value.state,'complete');
 await writeFile(join(source,'nested','hello.ts'),'later edit');
 const steps=submitted.result.value.steps;
 const annotation=steps.find(s=>s.kind==='annotation');
 const stored=await feedback.readAttachment({spaceId:'source-test',feedbackId:annotation.address,resourceId:uploaded.attachment.resourceId});
 assert.equal(JSON.parse(Buffer.from(stored.bytesBase64,'base64')).files[0].content,text);
 await binding.close();binding=await createDancingAI(options);
 assert.equal((await client.read({sourceId:'project',path:'nested/hello.ts'})).state,'unavailable');
 assert.notEqual((await openProjectSourceClient({endpoint:binding.endpoint})).session.instanceId,session.instanceId);
});

test('source admission rechecks the host read grant',async t=>{
 const {createInspectionServiceBinding}=await import('@dancingai/api/binding');
 const root=await mkdtemp(join(tmpdir(),'dancingai-source-access-'));await mkdir(join(root,'data'));await writeFile(join(root,'readme.txt'),'source');
 let binding,read=true;
 const server=createServer((req,res)=>void binding.handleRequest(req,res).then(handled=>{if(!handled)res.writeHead(404).end();}));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;
 t.after(async()=>{await binding?.close();await new Promise(r=>server.close(r));await rm(root,{recursive:true,force:true});});
 binding=await createInspectionServiceBinding({mount:{publicOrigin:origin,basePath:'/dev/'},server:{id:'access',name:'Access'},inspection:{kind:'local',projectId:'access'},feedback:{kind:'owned',input:{cwd:join(root,'data'),workspaceRoot:join(root,'data'),configFile:false,storage:{kind:'files'}},space:{id:'access',name:'Access',directory:'annotations'}},sourceFiles:{instanceId:'current',sources:[{id:'project',directory:root,writable:false}]},access:{mode:'public',async authenticate(){return{id:'reader'};},async authorize(){return{read,create:false,reply:false,setStatus:false};}}});
 const session=await openProjectSourceClient({endpoint:binding.endpoint});assert.equal((await session.client.read({sourceId:'project',path:'readme.txt'})).content,'source');
 read=false;await assert.rejects(session.client.read({sourceId:'project',path:'readme.txt'}));await assert.rejects(openProjectSourceClient({endpoint:binding.endpoint}));
});
