import test from 'node:test';
import assert from 'node:assert/strict';
import {InlineDocuments,InlineAppliedError} from '../../dist/file-feedback/inline/documents.js';
import {createInline} from '@dancingai/feedback/inline';
function host(){
 let text='原文\n',writes=0,mutate;
 const document={uri:{scheme:'file',fsPath:'/fixture/report.md',toString:()=> 'file:///fixture/report.md'},languageId:'markdown',version:1,isDirty:false,isClosed:false,getText:()=>text,positionAt:offset=>offset};
 const editor={document,edit:async callback=>{const edits=[];callback({replace:(range,value)=>edits.push({...range,text:value})});for(const edit of edits.sort((a,b)=>b.start-a.start))text=text.slice(0,edit.start)+edit.text+text.slice(edit.end);document.version++;document.isDirty=true;writes++;return true}};
 const api={env:{uiKind:1},UIKind:{Desktop:1},workspace:{isTrusted:true},Range:class{constructor(start,end){Object.assign(this,{start,end})}},window:{showTextDocument:async()=>{mutate?.();return editor}}};
 return {api,document,editor,get writes(){return writes},intervene:fn=>mutate=fn,setText:value=>{text=value;document.version++}};
}
test('real plan changes only the buffer and detects version changes while the editor is opening',async()=>{
 const h=host(),owner=new InlineDocuments(h.api),snapshot=owner.read(h.document),plan=createInline(snapshot.parsed,{id:'c1',templateId:'r1',body:'意见',selector:{kind:'file'}});
 h.intervene(()=>h.setText('用户新改动\n'));
 await assert.rejects(owner.apply(h.document,snapshot.version,plan,()=>true),/原文已变化/);assert.equal(h.writes,0);assert.equal(h.document.getText(),'用户新改动\n');await owner.close();
});
test('document edits are one transaction and never call file save',async()=>{
 const h=host(),owner=new InlineDocuments(h.api),snapshot=owner.read(h.document),plan=createInline(snapshot.parsed,{id:'c1',templateId:'r1',body:'意见',selector:{kind:'file'}});
 await owner.apply(h.document,snapshot.version,plan,()=>true);assert.equal(h.writes,1);assert.equal(h.document.isDirty,true);assert.equal(owner.read(h.document).parsed.records.length,2);await owner.close();
});
test('withdrawn generation and trust refuse mutation; close prevents new admission',async()=>{
 const h=host(),owner=new InlineDocuments(h.api),snapshot=owner.read(h.document),plan=createInline(snapshot.parsed,{id:'c1',templateId:'r1',body:'意见',selector:{kind:'file'}});
 await assert.rejects(owner.apply(h.document,snapshot.version,plan,()=>false),/范围已变化/);h.api.workspace.isTrusted=false;assert.throws(()=>owner.read(h.document),/受信任/);h.api.workspace.isTrusted=true;await owner.close();assert.throws(()=>owner.read(h.document),/受信任/);assert.equal(h.writes,0);
});
test('lost editor response is unknown rather than permission to create again',async()=>{
 const h=host(),owner=new InlineDocuments(h.api),snapshot=owner.read(h.document),plan=createInline(snapshot.parsed,{id:'c1',templateId:'r1',body:'意见',selector:{kind:'file'}});
 h.editor.edit=async()=>{throw new Error('response lost')};await assert.rejects(owner.apply(h.document,snapshot.version,plan,()=>true),InlineAppliedError);await owner.close();
});
