import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {FileFeedbackSession} from '../../dist/file-feedback/session.js';
import {ReviewSession} from '../../dist/file-feedback/experience/review-session.js';
class EventEmitter{event=()=>({dispose(){}});fire(){}dispose(){}}
const disposable=()=>({dispose(){}});
const api={EventEmitter,CancellationTokenSource:class{token={};cancel(){}dispose(){}},window:{onDidChangeActiveTextEditor:disposable,onDidChangeWindowState:disposable},workspace:{onDidChangeConfiguration:disposable,onDidSaveTextDocument:disposable,onDidChangeTextDocument:disposable,getConfiguration:()=>({get(key,fallback){return fallback},inspect(){}})}};
function draft(){return {key:'d',generation:1,state:'editing',directory:'.',body:'',metadata:{schema:'feedback-annotation',status:'open',target:{kind:'file',ref:'source.txt'}},materials:[{name:'base.txt',text:'base',source:{}},{name:'head.txt',text:'head',source:{}}]}}
test('scope withdrawal during first import prevents second import and annotation in replacement scope',async()=>{
 const session=new ReviewSession(api,{subscriptions:[]},{}),calls=[],first=Promise.withResolvers();
 session.state={...session.state,generation:1,root:'/original'};session.child={available:true,call:async op=>{calls.push(op);return first.promise},close:async()=>{}};
 const value=draft(),saving=session.saveDraft(value,'original opinion');await new Promise(r=>setImmediate(r));
 session.state={...session.state,generation:2,root:'/replacement'};session.child={available:true,call:async()=>{throw Error('replacement must never be called')},close:async()=>{}};
 first.resolve({ok:true,value:{address:'.icomments/base.yaml'},steps:[]});
 await assert.rejects(saving,/范围已变化/);assert.deepEqual(calls,['importMaterial']);assert.equal(value.materialResults[0].value.address,'.icomments/base.yaml');await assert.rejects(session.saveDraft(value,'retry'),/不会再次写入/);await session.close();
});
test('known partial material outcome retains attempted destinations and blocks duplicate import',async()=>{
 const session=new ReviewSession(api,{subscriptions:[]},{}),calls=[];session.state={...session.state,generation:1,root:'/original'};session.child={available:true,close:async()=>{},call:async op=>{calls.push(op);return {ok:false,effect:'partial',error:{code:'write_failed',message:'descriptor refused'},steps:[{kind:'bytes',address:'raw.txt',effect:'saved'},{kind:'resource',address:'raw.yaml',effect:'none'}]}}};
 const value=draft();await assert.rejects(session.saveDraft(value,'body'),/partial/);assert.equal(value.state,'partial');assert.equal(value.materialResults[0].steps[0].address,'raw.txt');await assert.rejects(session.saveDraft(value,'retry'),/不会再次写入/);assert.deepEqual(calls,['importMaterial']);await session.close();
});
test('real child imports UTF-8 byte copy and refuses changed original material on read',async()=>{
 const root=await mkdtemp('/tmp/editor-material-');let child;
 try{await writeFile(join(root,'source.txt'),'disk');child=await FileFeedbackSession.open(process.execPath,root);const imported=await child.call('importMaterial',{directory:'.',material:{name:'source.txt',text:'原文\n',source:{schema:'harness.editor-buffer/1',dirty:true}}});assert.equal(imported.ok,true);const address=imported.value.address;const annotation=await child.call('create',{directory:'.',draft:{metadata:{schema:'feedback-annotation',status:'open',target:{kind:'resource',ref:address},resources:[address]},content:'original'}});assert.equal(annotation.ok,true);const owner=annotation.value.address;assert.equal((await child.call('readMaterial',{owner,address})).text,'原文\n');await writeFile(join(root,imported.value.location.file),'changed');await assert.rejects(child.call('readMaterial',{owner,address}),/digest|length|字节|内容|byte/i);
 }finally{await child?.close();await rm(root,{recursive:true,force:true})}
});
