import {describe, expect, it, vi} from 'vitest';
import {PROTOCOL_VERSION, RPC_METHODS, type CreateReviewIssueParams} from '@dancingai/inspection-contracts/protocol';
import {createPageInspectionController} from '../../../src/inspection-ui/control/controller.js';
import type {PageInspectionHostBridge, PageInspectionHostSnapshot, PageInspectionTransport} from '../../../src/inspection-ui/control/contracts.js';

describe('explicit page draft', () => {
  it('defaults screenshot, uses the original page target, and preserves a lost-reply draft without replay', async () => {
    let host: PageInspectionHostSnapshot = {status:'ready', sessionEpoch:1, sessionId:'session-page'};
    const acquire = vi.fn();
    const bridge: PageInspectionHostBridge = {getSnapshot:()=>host, subscribe:()=>()=>{}, acquireInteractionControl:acquire, releaseInteractionControl:vi.fn()};
    const writes: CreateReviewIssueParams[] = [];
    const transport: PageInspectionTransport = {
      getConnectionSnapshot:()=>({status:'connected',failure:null}),
      async connect(){},async disconnect(){},subscribeConnection:()=>()=>{},subscribeEvents:()=>()=>{},
      async request(request) {
        if (request.method === RPC_METHODS.serverSetEventAssociation) return {association:{status:'associated',sessionId:'session-page'}};
        if (request.method === RPC_METHODS.getRuntimeInfo) return {protocolVersion:PROTOCOL_VERSION,appName:'Page',componentCount:0,capabilities:['review-issues','interaction-control','overlay-inspect']};
        if (request.method === RPC_METHODS.createReviewIssue) {writes.push(request.params as CreateReviewIssueParams); throw new Error('reply lost');}
        throw new Error('unexpected '+request.method);
      },
    };
    const controller = createPageInspectionController(bridge,transport,{now:()=>100});
    await controller.ready;
    await controller.startPageReview('https://example.test/orders');
    expect(controller.getSnapshot()).toMatchObject({task:'review-draft',targetLabel:'整个页面',includeScreenshot:true,componentId:null});
    expect(acquire).not.toHaveBeenCalled();
    controller.updateAnnotation('正文需要保留');
    const reference = {id:'reference',role:'user-reference' as const,name:'original.png',mediaType:'image/png' as const,width:1,height:1,byteLength:3,base64:'AQID'};
    controller.setReferenceImages([reference]);
    reference.base64='BAUG';
    expect(controller.getReferenceImageDrafts()[0]?.base64).toBe('AQID');

    await controller.submitReview();
    expect(writes).toHaveLength(1);
    expect(writes[0]?.referenceImages?.[0]?.base64).toBe('AQID');
    expect(JSON.stringify(controller.getSnapshot())).not.toContain('AQID');
    expect(writes[0]).toMatchObject({selection:{target:{type:'page',anchor:'https://example.test/orders'}},annotation:{content:'正文需要保留'},includeScreenshot:true});
    expect(controller.getSnapshot()).toMatchObject({task:'outcome-unknown',frozenInput:{annotation:'正文需要保留'}});
    await controller.startPageReview('https://other.test');
    await controller.submitReview();
    expect(writes).toHaveLength(1);
    host = {status:'ready',sessionEpoch:2,sessionId:'another-session'};
    await controller.startPageReview('https://other.test');
    expect(writes).toHaveLength(1);
    controller.dispose();
  });
});
