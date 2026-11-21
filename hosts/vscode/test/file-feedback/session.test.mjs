import assert from 'node:assert/strict';
import test from 'node:test';
import cp from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {currentRecordLocation} from '@dancingai/feedback/model';
import {pathToFileURL,fileURLToPath} from 'node:url';

const children=[];
const originalFork=cp.fork;
cp.fork=function(...args){
 const child=originalFork.apply(this,args),record={child,requests:[],dropCreate:false};children.push(record);
 const send=child.send,emit=child.emit;
 child.send=function(value,...rest){record.requests.push(value);return send.call(this,value,...rest)};
 child.emit=function(event,value,...rest){
   if(event==='message'&&record.dropCreate&&record.requests.find(request=>request.id===value.id)?.operation==='create'){
     record.dropCreate=false;child.disconnect();return true;
   }
   return emit.call(this,event,value,...rest);
 };
 return child;
};
syncBuiltinESMExports();
const {FileFeedbackSession}=await import('../../dist/file-feedback/session.js');
test('real finite child drains an accepted write and preserves unknown writes without replay',async t=>{
 const root=await mkdtemp('/tmp/ecfs-');const sessions=[];
 t.after(async()=>{await Promise.all(sessions.map(session=>session.close().catch(()=>undefined)));await rm(root,{recursive:true,force:true});cp.fork=originalFork;syncBuiltinESMExports()});
 await writeFile(join(root,'source.md'),'disk');
 const draft={metadata:{schema:'feedback-annotation',status:'open',target:{kind:'file',ref:'source.md'}},content:'ordinary body'};
 const first=await FileFeedbackSession.open(process.execPath,join(root,'source.md'));sessions.push(first);
 const write=first.call('create',{directory:'.',draft});const close=first.close();assert.equal(close,first.close());
 await assert.rejects(first.call('workspace',undefined),/closed/);
 const written=await write;assert.equal(written.ok,true);assert.equal(written.value.address,'.icomments/comments.yaml#comments/c100');await close;assert.match(await readFile(join(root,currentRecordLocation(written.value.address).file),'utf8'),/ordinary body/);
 assert.equal(children[0].child.exitCode,0);
 const second=await FileFeedbackSession.open(process.execPath,root);sessions.push(second);
 children[1].dropCreate=true;
 await assert.rejects(second.call('create',{directory:'.',draft}),/连接已断开/);
 await second.close();assert.match(await readFile(join(root,'.icomments/comments.yaml'),'utf8'),/c101:/);
 assert.equal(children[1].requests.filter(request=>request.operation==='create').length,1);
 assert.equal(children[1].child.exitCode,0);
});

test('real allocated create lost reply retains the original draft and never allocates a replacement',async()=>{
 cp.fork=function(...args){const child=originalFork.apply(this,args),send=child.send,emit=child.emit;const requests=[];children.push({child,requests});child.send=function(value,...rest){requests.push(value);return send.call(this,value,...rest)};child.emit=function(event,value,...rest){if(event==='message'&&requests.find(r=>r.id===value.id)?.operation==='create'){child.disconnect();return true}return emit.call(this,event,value,...rest)};return child};syncBuiltinESMExports();
 const {ReviewSession}=await import('../../dist/file-feedback/experience/review-session.js');
 const root=await mkdtemp('/tmp/editor-unknown-'),file=join(root,'source.md');await writeFile(file,'Source.');
 class EventEmitter{listeners=new Set();event=fn=>{this.listeners.add(fn);return{dispose:()=>this.listeners.delete(fn)}};fire(v){for(const fn of this.listeners)fn(v)}dispose(){this.listeners.clear()}}
 const disposable=()=>({dispose(){}}),uri=path=>({scheme:'file',fsPath:path,toString:()=>pathToFileURL(path).href});
 const document={uri:uri(file),getText:()=> 'Source.',isDirty:false,isUntitled:false,languageId:'plaintext',version:1};
 const api={EventEmitter,CancellationTokenSource:class{token={};cancel(){}dispose(){}},env:{uiKind:1},UIKind:{Desktop:1},Uri:{file:uri,parse:value=>uri(fileURLToPath(value))},window:{activeTextEditor:{document},onDidChangeActiveTextEditor:disposable,onDidChangeWindowState:disposable},workspace:{getConfiguration:()=>({get:(_key,fallback)=>fallback,inspect:()=>undefined}),onDidChangeConfiguration:disposable,isTrusted:true,workspaceFolders:[{uri:uri(root)}],getWorkspaceFolder:()=>({uri:uri(root)}),textDocuments:[document],onDidSaveTextDocument:disposable,onDidChangeTextDocument:disposable}};
 const session=new ReviewSession(api,{subscriptions:[]},{runtimeExecutable:()=>process.execPath});
 try{
  await session.addComment('file',file);const draft=session.allDrafts()[0];
  await assert.rejects(session.saveDraft(draft,'Original unknown intent.'),/分配地址未收到/);
  assert.equal(draft.state,'unknown');assert.equal(draft.address,undefined);assert.equal(draft.body,'Original unknown intent.');assert.ok(draft.error.includes(root));
  await assert.rejects(session.saveDraft(draft,'Replacement intent.'),/已保存或写入未确认/);
  assert.equal(draft.body,'Original unknown intent.');assert.equal(children.at(-1).requests.filter(r=>r.operation==='create').length,1);
  const carrier=await readFile(join(root,'.icomments/comments.yaml'),'utf8');assert.match(carrier,/c100:/);assert.doesNotMatch(carrier,/c101:/);assert.match(carrier,/Original unknown intent/);
 }finally{await session.close();await rm(root,{recursive:true,force:true});cp.fork=originalFork;syncBuiltinESMExports()}
});
