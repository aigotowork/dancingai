import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {expect,it} from 'vitest';
import {type GetIssueReferenceImageResult, type JsonValue, RPC_METHODS, referenceImageMetadata} from '@dancingai/inspection-contracts/protocol';
import {createLocalInspectionBinding,FileStorage,StorageCoordinator} from '../../../src/inspection/server/index.js';
import {createIssueRpcApplication,type RuntimeCallPort} from '../../../src/inspection/server/issues/application.js';
import {issueBundle} from './service-fixtures.js';

it('commits original reference bytes with one Issue, preserves scope/revision and reads after restart',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'reference-retention-'));
 const scope={projectId:'reference-project',sessionId:'original-session'};
 const storage=new FileStorage({directory}),coordinator=new StorageCoordinator(storage);
 const binding=createLocalInspectionBinding({projectId:scope.projectId,storage});
 const app=createIssueRpcApplication({sessions:{getProjectId:()=>scope.projectId},storage:coordinator,storageMode:'persistent'});
 const {issue,events}=issueBundle(scope.projectId,scope.sessionId);
 const base64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
 const image={id:'original-reference',role:'user-reference' as const,name:'reference.png',mediaType:'image/png' as const,width:1,height:1,byteLength:Buffer.from(base64,'base64').length,base64};
 issue.referenceImages=[referenceImageMetadata(image)];
 const params={clientMutationId:'one-mutation',selection:{selectionId:'selection',selectedAt:99,target:issue.target},annotation:issue.annotation,includeScreenshot:false,referenceImages:[image]};
 const found:GetIssueReferenceImageResult={status:'found',...scope,issueId:issue.id,referenceId:image.id,expectedRevision:1,image};
 const calls:string[]=[];
 const runtime:RuntimeCallPort={async callRuntime<T>(_session: string,method: string){calls.push(method);return (method===RPC_METHODS.getIssueReferenceImage?found:{result:{status:'created',issue},receipt:{clientMutationId:params.clientMutationId,events:events.slice(0,-1),lifecycle:events.at(-1)}}) as T;}};
 try {
  await binding.open();coordinator.registerSession(scope.sessionId,scope.projectId);
  const request={id:'save',type:'request' as const,method:RPC_METHODS.createReviewIssue,sessionId:scope.sessionId,params:params as unknown as JsonValue};
  expect(await app.handle(request,runtime)).toMatchObject({ok:true,result:{status:'created',issue:{referenceImages:issue.referenceImages}}});
  expect(calls).toEqual([RPC_METHODS.createReviewIssueCapture,RPC_METHODS.getIssueReferenceImage]);
  expect(JSON.stringify(await storage.issues.list(scope,{}))).not.toContain(base64);
  await binding.close();await binding.open();
  const reader=binding.inspection.createRetainedReader({authorityId:'test',projectId:scope.projectId});
  const selection={retainedSessionId:scope.sessionId,issueId:issue.id,referenceId:image.id,expectedRevision:1};
  expect(await reader.readReferenceImage!(selection)).toEqual(found);
  expect(await reader.readReferenceImage!({...selection,expectedRevision:2})).toMatchObject({status:'conflict',actualRevision:1});
  expect(await reader.readReferenceImage!({...selection,retainedSessionId:'foreign'})).toMatchObject({status:'not-found'});
  expect(await reader.readReferenceImage!({...selection,referenceId:'wrong'})).toMatchObject({status:'unavailable'});
  await expect(storage.issues.create(scope,{...issue,id:'another'},events,[],[])).rejects.toThrow('completely');
  const resolved=await storage.issues.resolve(scope,{issueId:issue.id,expectedRevision:1,clientMutationId:'resolve',action:'resolve'});
  expect(resolved).toMatchObject({status:'updated'});
  expect(await reader.readReferenceImage!({...selection,expectedRevision:2})).toMatchObject({...found,expectedRevision:2});
  expect(calls).toHaveLength(2);
  const {issue: copiedIssue}=issueBundle(scope.projectId,scope.sessionId);copiedIssue.id='copied';copiedIssue.referenceImages=[referenceImageMetadata(image)];copiedIssue.evidence.timeline={status:'not-requested'};
  const mutable={...found,status:'found' as const,issueId:copiedIssue.id,image:{...image}};
  const commit=storage.issues.create(scope,copiedIssue,[],[],[mutable]);mutable.image.base64='';await commit;
  expect(await storage.issues.readReferenceImage!(scope,{issueId:copiedIssue.id,referenceId:image.id,expectedRevision:1})).toMatchObject({status:'found',image:{base64}});
 } finally {await binding.close();await rm(directory,{recursive:true,force:true});}
});
