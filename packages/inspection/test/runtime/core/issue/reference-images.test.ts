import {expect,it} from 'vitest';
import {ComponentDebugBus} from '../../../../src/runtime/core/index.js';
it('freezes original user bytes for one mutation, rejects changed replay and releases eviction',async()=>{
 const bus=new ComponentDebugBus({appName:'images',projectId:'p',sessionId:'s',issues:{issueLimit:1}});
 const image={id:'reference',role:'user-reference' as const,name:'original.png',mediaType:'image/png' as const,width:1,height:1,byteLength:3,base64:'AQID'};
 const request={clientMutationId:'original',target:{type:'page' as const,anchor:'page'},referenceImages:[image]};
 try {
  const original=await bus.createReviewIssue(request);
  expect(original.status).toBe('created'); if(original.status!=='created')throw new Error('Not saved');
  expect(JSON.stringify(original.issue)).not.toContain('AQID');
  expect(bus.getIssueReferenceImage(original.issue.id,'reference')).toEqual(image);
  const read=bus.getIssueReferenceImage(original.issue.id,'reference')!; (read as {base64:string}).base64='BAUG';
  expect(bus.getIssueReferenceImage(original.issue.id,'reference')?.base64).toBe('AQID');
  expect(await bus.createReviewIssue(request)).toMatchObject({status:'existing'});
  expect(await bus.createReviewIssue({...request,referenceImages:[{...image,base64:'BAUG'}]})).toMatchObject({status:'conflict',reason:'mutation-request-mismatch'});
  await bus.createIssue({clientMutationId:'next'});
  expect(bus.getIssueReferenceImage(original.issue.id,'reference')).toBeUndefined();
 } finally {bus.dispose();}
});
