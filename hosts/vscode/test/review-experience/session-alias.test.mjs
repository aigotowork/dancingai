/** Real filesystem alias scope must keep current context and the original dirty document URI. */
import {currentRecordLocation} from '@dancingai/feedback/model';
import {createFileFeedbackReadRecipe} from '@dancingai/cli/current-files';
import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,mkdir,symlink,writeFile,readFile,rm,realpath} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';import {ReviewSession} from '../../dist/file-feedback/experience/review-session.js';
class EventEmitter{listeners=new Set();event=fn=>{this.listeners.add(fn);return{dispose:()=>this.listeners.delete(fn)}};fire(value){for(const fn of this.listeners)fn(value)}dispose(){this.listeners.clear()}}
const disposable=()=>({dispose(){}}),uri=path=>({scheme:'file',fsPath:path,toString:()=>pathToFileURL(path).href});
test('public rootAlias retains current reads, exact source URI, one scope and duplicate-save admission',async()=>{
 const temp=await realpath(await mkdtemp(join(tmpdir(),'review-alias-'))),root=join(temp,'real'),alias=join(temp,'alias');await mkdir(root);await symlink(root,alias);const file=join(alias,'report.md');await writeFile(file,'Original disk text.');const document={uri:uri(file),getText:()=> 'Dirty actual source.',isDirty:true,isUntitled:false,languageId:'plaintext',version:1};
 const saved=new EventEmitter(),focus=new EventEmitter(),log=[],copied=[];
 const api={EventEmitter,CancellationTokenSource:class{token={};cancel(){}dispose(){}},env:{uiKind:1,clipboard:{writeText:async text=>copied.push(text)}},UIKind:{Desktop:1},Uri:{file:uri,parse:value=>uri(fileURLToPath(value))},window:{activeTextEditor:{document},onDidChangeActiveTextEditor:disposable,onDidChangeWindowState:focus.event},workspace:{getConfiguration:()=>({get:(_key,fallback)=>fallback,inspect:()=>undefined}),onDidChangeConfiguration:disposable,isTrusted:true,workspaceFolders:[{name:'alias',uri:uri(alias)}],getWorkspaceFolder:()=>({uri:uri(alias)}),textDocuments:[document],onDidSaveTextDocument:saved.event,onDidChangeTextDocument:disposable}};
 const session=new ReviewSession(api,{subscriptions:[]},{runtimeExecutable:()=>process.execPath,log:(event,detail)=>log.push({event,...detail})});
 try{
  await session.begin();assert.equal(session.snapshot().root,root);assert.equal(session.snapshot().workspace.rootAlias,alias);const generation=session.snapshot().generation;
  await session.addComment('file',file);const draft=session.allDrafts()[0];assert.equal(draft.source,document);
  const one=session.saveDraft(draft,'Alias-source feedback.');const two=session.saveDraft(draft,'Duplicate body.');await assert.rejects(two,/已保存或写入未确认/);await one;
  assert.equal(draft.state,'saved');assert.equal(draft.body,'Alias-source feedback.');assert.equal(session.snapshot().generation,generation);const current=session.snapshot().current.result;assert.ok(!('error' in current));assert.equal(current.items.length,1);assert.equal(session.sourceFor(draft.address),file);
  await session.loadAll();assert.equal(session.snapshot().all.result.items[0].sourcePath,file);assert.equal(session.snapshot().source.uri,document.uri.toString());
  await session.copyReadingRecipe(draft.address);assert.deepEqual(copied,[createFileFeedbackReadRecipe({workspace:root,address:draft.address}).command]);
  const carrier=join(alias,currentRecordLocation(draft.address).file),allCalls=()=>log.filter(item=>item.event==='request.start'&&item.operation==='all').length;
  const loaded=allCalls();
  const changedBody=expected=>new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{listener.dispose();reject(new Error('External edit was not observed.'));},3000);
   const listener=session.onDidChange(snapshot=>{if(snapshot.current.result?.items?.[0]?.preview?.text===expected){clearTimeout(timer);listener.dispose();resolve();}});
  });
  await writeFile(carrier,(await readFile(carrier,'utf8')).replace('Alias-source feedback.','External saved feedback.'));
  const sawSave=changedBody('External saved feedback.');saved.fire({uri:uri(carrier)});await sawSave;
  assert.equal(session.snapshot().all.stale,true);assert.equal(allCalls(),loaded);
  await writeFile(carrier,(await readFile(carrier,'utf8')).replace('External saved feedback.','External focused feedback.'));
  const sawFocus=changedBody('External focused feedback.');focus.fire({focused:true});await sawFocus;
  assert.equal(session.snapshot().all.stale,true);assert.equal(allCalls(),loaded);
  await session.refresh();assert.equal(session.snapshot().all.stale,false);assert.equal(allCalls(),loaded+1);

 }finally{await session.close();await rm(temp,{recursive:true,force:true})}
});
test('scope selection does not inspect Node; changing native root retires the original session and fences old drafts',async()=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'review-scope-'))),docs=join(root,'docs');await mkdir(docs);
 const file=join(docs,'source.md');await writeFile(file,'body');const document={uri:uri(file),getText:()=> 'body',isDirty:false,isUntitled:false,languageId:'plaintext',version:1};
 const changed=new EventEmitter();let nativeRoot='',runtimeCalls=0;
 const api={EventEmitter,CancellationTokenSource:class{token={};cancel(){}dispose(){}},env:{uiKind:1},UIKind:{Desktop:1},Uri:{file:uri,parse:value=>uri(fileURLToPath(value))},window:{activeTextEditor:{document},onDidChangeActiveTextEditor:disposable,onDidChangeWindowState:disposable,showQuickPick:async choices=>choices[0]},workspace:{getConfiguration:()=>({get:key=>key==='reviewRoot'?nativeRoot:undefined,inspect:()=>undefined}),onDidChangeConfiguration:changed.event,isTrusted:true,workspaceFolders:[{name:'root',uri:uri(root)}],getWorkspaceFolder:()=>({uri:uri(root)}),textDocuments:[document],onDidSaveTextDocument:disposable,onDidChangeTextDocument:disposable}};
 const session=new ReviewSession(api,{subscriptions:[]},{runtimeExecutable:()=>{runtimeCalls++;return process.execPath}});
 try{
  await session.selectScope();assert.equal(runtimeCalls,0);assert.equal(session.snapshot().root,root);assert.equal(session.snapshot().readiness,'idle');
  await session.addComment('file',file);const draft=session.allDrafts()[0];assert.equal(runtimeCalls,1);
  nativeRoot='docs';changed.fire({affectsConfiguration:key=>key==='icomment.files.reviewRoot'});
  assert.equal(session.snapshot().readiness,'idle');assert.equal(session.snapshot().root,docs);
  await assert.rejects(session.saveDraft(draft,'old scope body'),/先前评审范围/);
  await session.begin();assert.equal(session.snapshot().root,docs);assert.equal(runtimeCalls,2);
 }finally{await session.close();await rm(root,{recursive:true,force:true})}
});
test('explicit refresh can replace an exited child, logs its signal and never resends an old draft',async()=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'review-recovery-'))),file=join(root,'source.md');await writeFile(file,'body');const document={uri:uri(file),getText:()=> 'body',isDirty:false,isUntitled:false,languageId:'plaintext',version:1};const log=[];
 const api={EventEmitter,CancellationTokenSource:class{token={};cancel(){}dispose(){}},env:{uiKind:1},UIKind:{Desktop:1},Uri:{file:uri,parse:value=>uri(fileURLToPath(value))},window:{activeTextEditor:{document},onDidChangeActiveTextEditor:disposable,onDidChangeWindowState:disposable},workspace:{getConfiguration:()=>({get:(_key,fallback)=>fallback,inspect:()=>undefined}),onDidChangeConfiguration:disposable,isTrusted:true,workspaceFolders:[{name:'root',uri:uri(root)}],getWorkspaceFolder:()=>({uri:uri(root)}),textDocuments:[document],onDidSaveTextDocument:disposable,onDidChangeTextDocument:disposable}};
 const session=new ReviewSession(api,{subscriptions:[]},{runtimeExecutable:()=>process.execPath,log:(event,detail)=>log.push({event,...detail})});
 try{
  await session.addComment('file',file);const draft=session.allDrafts()[0],pid=log.find(e=>e.event==='child.start').pid;
  process.kill(pid,'SIGKILL');for(let i=0;i<100&&!log.some(e=>e.event==='child.exit');i++)await new Promise(r=>setTimeout(r,10));
  assert.ok(log.some(e=>e.event==='child.exit'&&e.signal==='SIGKILL'));
  await session.refresh();assert.equal(session.snapshot().readiness,'ready');assert.equal(log.filter(e=>e.event==='child.start').length,2);
  await assert.rejects(session.saveDraft(draft,'old intent'),/先前评审范围/);
  assert.equal(log.filter(e=>e.event==='request.start'&&e.operation==='create').length,0);
 }finally{await session.close();await rm(root,{recursive:true,force:true})}
});
