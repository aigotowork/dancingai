import assert from 'node:assert/strict';
import test from 'node:test';
import {combineBrowserCaptureScreenshot} from '@icomment/sources/browser';
import {bindCaptureFacts} from '@icomment/sources';
import {createHash} from 'node:crypto';
const value = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;};
const capturedAt='2026-10-06T00:00:00.000Z';
const identity={kind:'web',url:'http://example.test/',title:'Original',loadedAt:capturedAt,viewport:{width:800,height:600,devicePixelRatio:1}};
const partial={code:'full-revision-unavailable',severity:'warning',canContinue:true,description:'One bounded observation, not a full atomic page revision.'};
const text={captureId:'text',capturedAt,source:{sourceType:'browser',sourceVersion:'0.0.0',capabilities:['text']},resourceHint:{kind:'web-page',label:'Original page',addresses:[{kind:'url',value:identity.url,redactions:[]}]},revisionFacts:[{revisionKey:'page',capturedAt,identity,availability:'partial',gaps:[partial]}],targetFact:{revisionKey:'page',kind:'text',selectors:[{type:'text-quote',exact:'original',prefix:'',suffix:''}],sourceCapabilities:['text']},evidenceFacts:[{evidenceKey:'selected-text',revisionKey:'page',role:'primary',mediaType:'text/plain',capturedAt,state:'inline',content:{kind:'inline-text',text:'original'},completeness:'bounded',redactions:[]}],attachments:[],gaps:[partial]};
const representation={byteLength:3,representation:{kind:'binary'},digest:{algorithm:'sha256',value:'a'.repeat(64)},normalization:{kind:'none'},redactions:[]};
const image={...text,captureId:'pixels',evidenceFacts:[{evidenceKey:'visual',revisionKey:'page',role:'visual',mediaType:'image/png',capturedAt,state:'acquired',bytes:representation,completeness:'bounded',redactions:[]}],attachments:[{evidenceKey:'visual',bytes:new Uint8Array([1,2,3]),manifest:{digest:'sha256:'+'a'.repeat(64),byteLength:3,mediaType:'image/png',representation:{kind:'binary'}}}]};
const policy={context:'selection',maxInlineBytes:16384,maxCaptureBytes:1024*1024};
test('same-load screenshot retains original text target, isolated bytes and original image revision',()=>{
 const result=combineBrowserCaptureScreenshot(text,{ok:true,value:image},policy);assert.equal(result.ok,true);assert.equal(result.value.captureId,text.captureId);assert.deepEqual(result.value.targetFact,text.targetFact);assert.equal(result.value.evidenceFacts[1].revisionKey,'feedback-screenshot');assert.equal(bindCaptureFacts(result.value,{sourceId:'browser-images'}).ok,true);
 image.attachments[0].bytes[0]=9;assert.equal(result.value.attachments[0].bytes[0],1);assert.ok(Object.isFrozen(result.value));
 const wrong=structuredClone(image);wrong.revisionFacts[0].identity.loadedAt='2026-10-06T01:00:00.000Z';assert.equal(combineBrowserCaptureScreenshot(text,{ok:true,value:wrong},policy).ok,false);
});
test('capture failure preserves original text with explicit missing visual, no fake attachment',()=>{
 const result=combineBrowserCaptureScreenshot(text,{ok:false,error:{code:'unavailable',message:'Image permission denied'}},policy);assert.equal(result.ok,true);assert.equal(result.value.evidenceFacts[0].content.text,'original');assert.equal(result.value.evidenceFacts[1].state,'missing');assert.equal(result.value.evidenceFacts[1].gap.code,'screenshot-failed');assert.equal(result.value.attachments.length,0);assert.equal(bindCaptureFacts(result.value,{sourceId:'browser-images'}).ok,true);
});
test('canonical capture graph keeps exact PNG bytes and separate same-resource image context',()=>{
 const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC1lEQVR42mP8/x8AAwMCAO+a6FoAAAAASUVORK5CYII=','base64');
 const digest=createHash('sha256').update(bytes).digest('hex');
 const observed=structuredClone(image);
 observed.evidenceFacts[0].bytes={...representation,byteLength:bytes.length,digest:{algorithm:'sha256',value:digest}};
 observed.attachments[0]={evidenceKey:'visual',bytes,manifest:{digest:'sha256:'+digest,byteLength:bytes.length,mediaType:'image/png',representation:{kind:'binary'}}};
 const combined=value(combineBrowserCaptureScreenshot(text,{ok:true,value:observed},policy));
 assert.deepEqual(combined.targetFact,text.targetFact);
 assert.equal(combined.evidenceFacts[1].role,'context');
 const graph=value(bindCaptureFacts(combined,{sourceId:'browser-images'}));
 assert.notEqual(graph.evidence[1].revisionKey,graph.target.revisionKey);
 assert.equal(graph.evidence[1].bytes.digest.value,digest);
 assert.deepEqual(Buffer.from(combined.attachments[0].bytes),bytes);
 observed.attachments[0].bytes.fill(0);
 assert.equal(createHash('sha256').update(combined.attachments[0].bytes).digest('hex'),digest);
});
