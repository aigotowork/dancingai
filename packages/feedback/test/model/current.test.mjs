import test from 'node:test';
import assert from 'node:assert/strict';
import {checkCurrentRecord, classifyCurrentStatus, applyCurrentPatch, isFeedbackAddress, isFeedbackRef} from '../../dist/model/model/index.js';

const annotation = () => ({address:'notes/comment.md',metadata:{schema:'feedback-annotation',target:{kind:'file',ref:'../report.md'},status:'open',extra:{owned:'user'}},content:'Please explain the evidence.'});

test('four current records preserve unknown fields and open status vocabulary', () => {
  const input=annotation(); input.metadata.status='needs-example';
  const result=checkCurrentRecord(input);
  assert.equal(result.valid,true); assert.equal(result.record,input);
  assert.equal(classifyCurrentStatus(input.metadata.status),'unclassified');
  for (const status of ['open','addressed','resolved']) assert.equal(classifyCurrentStatus(status),status);
  for (const metadata of [
    {schema:'feedback-response',reply_to:'./review.md'},
    {schema:'feedback-review',members:[]},
    {schema:'feedback-resource',location:{uri:'https://example.test/report'}},
  ]) assert.equal(checkCurrentRecord({...input,metadata}).valid,true);
  assert.equal(checkCurrentRecord({...input,metadata:{schema:'feedback-review',members:[]},content:''}).valid,true);
});

test('body, target and reference shape failures remain locally diagnosable', () => {
  const input=annotation();
  const invalid=[
    {...input,content:' \n'},
    {...input,metadata:{...input.metadata,content:'competing'}},
    {...input,metadata:{...input.metadata,status:' '}},
    {...input,metadata:{...input.metadata,priority:['low']}},
    {...input,metadata:{...input.metadata,target:{kind:['file'],ref:'../report.md'}}},
    {...input,metadata:{...input.metadata,target:{kind:'directory',ref:'../',selectors:[{type:'text-quote',exact:'quoted'}]}}},
    {...input,metadata:{schema:'feedback-response',reply_to:'https://example.test'}},
    {...input,metadata:{schema:'feedback-review',members:['./one.md','./one.md']}},
    {...input,metadata:{schema:'feedback-resource',location:{file:'../report.md',uri:'https://example.test'}}},
  ];
  for(const document of invalid) {
    const result=checkCurrentRecord(document); assert.equal(result.valid,false,JSON.stringify(document));
    assert.equal(result.document,document); assert.ok(result.diagnostics.every(d=>d.address===document.address));
  }
});

test('top-level patch preserves unrelated data and distinguishes absent from empty body', () => {
  const original=annotation();
  const changed=applyCurrentPatch(original,{metadata:{set:{status:'addressed'},remove:['extra']}});
  assert.equal(changed.ok,true); assert.equal(changed.value.content,original.content);
  assert.equal(changed.value.metadata.status,'addressed'); assert.equal(changed.value.metadata.extra,undefined);
  assert.deepEqual(original.metadata.extra,{owned:'user'});
  assert.equal(applyCurrentPatch(original,{content:''}).value.content,'');
  for(const patch of [{metadata:{set:{status:'open'},remove:['status']}},{metadata:{remove:['schema']}},{metadata:{set:{schema:'feedback-review'}}},{metadata:{set:{content:'duplicate'}}}]) assert.equal(applyCurrentPatch(original,patch).ok,false);
});

test('addresses and authored refs retain different syntax without doing I/O', () => {
  for(const path of ['notes/comment.md','.icomments/item.yaml']) assert.equal(isFeedbackAddress(path),true);
  for(const path of ['../comment.md','./comment.md','/comment.md','.', 'x/../comment.md']) assert.equal(isFeedbackAddress(path),false);
  for(const ref of ['../report.md','../../','./','notes/report.md']) assert.equal(isFeedbackRef(ref),true);
  for(const ref of ['/tmp/report.md','https://example.test','report.md#title','a/../b']) assert.equal(isFeedbackRef(ref),false);
});

test('only directory targets accept workspace root dot, without changing record identity syntax', () => {
  for(const kind of ['file','directory','resource']) {
    const input=annotation();input.metadata.target={kind,ref:'.'};
    assert.equal(checkCurrentRecord(input).valid,kind==='directory');
  }
  assert.equal(checkCurrentRecord({...annotation(),address:'.'}).valid,false);
  assert.equal(isFeedbackRef('.'),false);
});
