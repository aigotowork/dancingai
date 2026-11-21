/** Real owned Node child consumes shared allocation, canonical handoff and current-file reads. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,mkdir,writeFile,readFile,rename,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {currentRecordLocation} from '@dancingai/feedback/model';
import {FileFeedbackSession} from '../../dist/file-feedback/session.js';

const annotation=(ref,content)=>({metadata:{schema:'feedback-annotation',status:'open',author:'Editor',target:{kind:'file',ref}},content});
const response=(to,content)=>({metadata:{schema:'feedback-response',reply_to:to,author:'Agent'},content});
const good=result=>{assert.equal(result.ok,true,JSON.stringify(result));return result.value.address};
const record=result=>{assert.ok(!('error' in result.record),JSON.stringify(result));assert.equal(result.record.items[0]?.state,'valid');return result.record.items[0].record};

test('F1/F6: roots allocate independently, replies share one discussion, restart retains counters and long files stay independent',async()=>{
 const root=await mkdtemp('/tmp/editor-native-');let child;
 const source=join(root,'docs/source.md');
 try{
  await mkdir(join(root,'docs'));await writeFile(source,'Source.');await writeFile(join(root,'root.md'),'Root.');
  child=await FileFeedbackSession.open(process.execPath,root);
  await child.call('context',{file:source}); // Establish the retained observation before saving.
  const top=good(await child.call('create',{directory:'.',draft:annotation('root.md','Root opinion.')}));
  const nested=good(await child.call('create',{directory:'docs',draft:annotation('docs/source.md','Nested opinion.')}));
  assert.equal(top,'.icomments/comments.yaml#comments/c100');
  assert.equal(nested,'docs/.icomments/comments.yaml#comments/c100');
  assert.equal(record(await child.call('read',{address:nested,file:source})).body.text,'Nested opinion.');
  const reply=good(await child.call('create',{directory:'.',draft:response(nested,'First reply.')}));
  assert.equal(reply,nested+'/replies/r1');
  const second=good(await child.call('create',{directory:'.',draft:response(reply,'Reply to first message.')}));
  assert.equal(second,nested+'/replies/r2');
  const discussion=await child.call('read',{address:second,file:source});
  assert.equal(discussion.address,nested);assert.equal(record(discussion).metadata.status,'open');
  assert.ok(!('error' in discussion.embeddedResponses));assert.equal(discussion.embeddedResponses.items.length,2);
  assert.equal(discussion.embeddedResponses.items.find(v=>v.address===second).replyTo,reply);
  assert.equal(discussion.handoff.workspace,await child.workspace.then(v=>v.root));
  assert.equal(discussion.handoff.address,nested);
  const long=good(await child.call('create',{directory:'docs',draft:annotation('docs/source.md','Long body. '.repeat(600))}));
  assert.match(long,/\.md$/);assert.ok(!long.includes('#'));
  assert.match(await readFile(join(root,long),'utf8'),/Long body/);
  await child.close();child=await FileFeedbackSession.open(process.execPath,root);
  assert.equal(good(await child.call('create',{directory:'docs',draft:annotation('docs/source.md','After restart.')})),'docs/.icomments/comments.yaml#comments/c101');
  assert.equal(record(await child.call('read',{address:nested,file:source})).body.text,'Nested opinion.');
  good(await child.call('status',{address:nested,status:'addressed'}));
  assert.equal(record(await child.call('read',{address:nested,file:source})).metadata.status,'addressed');
  await assert.rejects(readFile(join(root,'.icomment.yaml')),{code:'ENOENT'});
 }finally{await child?.close();await rm(root,{recursive:true,force:true})}
});

test('F8: direct edits, deletion, rename, duplicate keys and out-of-root saves remain file authoritative',async()=>{
 const root=await mkdtemp('/tmp/editor-files-');let child;
 try{
  await writeFile(join(root,'source.md'),'Source.');child=await FileFeedbackSession.open(process.execPath,root);
  const address=good(await child.call('create',{directory:'.',draft:annotation('source.md','Original body.')}));
  const carrier=join(root,currentRecordLocation(address).file);
  const saved=await readFile(carrier,'utf8');
  await writeFile(carrier,saved.replace('Original body.','Manual change.'));
  assert.equal(record(await child.call('read',{address,refresh:true})).body.text,'Manual change.');
  // Delete only the member; preserve the provider's allocator field in the ordinary file.
  const deleted=saved.replace(/comments:[\s\S]*?(?=^next_comment:)/m,'comments: {}\n');
  assert.match(deleted,/next_comment: 101/);await writeFile(carrier,deleted);
  assert.equal(good(await child.call('create',{directory:'.',draft:annotation('source.md','After member deletion.')})),'.icomments/comments.yaml#comments/c101');
  await rename(carrier,join(root,'.icomments/moved.yaml'));
  const missing=await child.call('read',{address,refresh:true});
  assert.ok('error' in missing.record||missing.record.items[0]?.state!=='valid');
  const moved='.icomments/moved.yaml#comments/c101';
  assert.equal(record(await child.call('read',{address:moved,refresh:true})).body.text,'After member deletion.');
  const broken=join(root,'.icomments/moved.yaml');
  await writeFile(broken,'schema: feedback-collection\ncomments:\n  c100: {status: open, target: {kind: file, ref: source.md}, content: first}\n  c100: {status: open, target: {kind: file, ref: source.md}, content: second}\n');
  const duplicate=await child.call('read',{address:'.icomments/moved.yaml#comments/c100',refresh:true});
  assert.ok('error' in duplicate.record||duplicate.record.items[0]?.state!=='valid');
  const escape=await child.call('create',{directory:'../outside',draft:annotation('source.md','Denied.')});
  assert.equal(escape.ok,false);assert.equal(escape.effect,'none');
 }finally{await child?.close();await rm(root,{recursive:true,force:true})}
});

test('nested workspace records reopen in the parent Editor with resolved source and reply identities',async()=>{
 const root=await mkdtemp('/tmp/editor-parent-'),nested=join(root,'docs');let child;
 try{
  await mkdir(nested);await writeFile(join(nested,'source.md'),'Nested source.');
  child=await FileFeedbackSession.open(process.execPath,nested);
  const local=good(await child.call('create',{directory:'.',draft:annotation('source.md','Created within nested workspace.')}));
  good(await child.call('create',{directory:'.',draft:response(local,'Nested reply.')}));
  const scope=good(await child.call('create',{directory:'.',draft:{metadata:{schema:'feedback-annotation',status:'open',target:{kind:'directory',ref:'.'}},content:'Nested directory.'}}));
  await child.close();child=await FileFeedbackSession.open(process.execPath,root);
  const address='docs/'+local,source=join(nested,'source.md');
  const context=await child.call('context',{file:source});assert.ok(!('error' in context.result));
  const opinion=context.result.items.find(item=>item.address===address);assert.ok(opinion);
  assert.equal(opinion.target.resolution,'resolved');assert.equal(opinion.target.address,'docs/source.md');
  const scopeOpinion=context.result.items.find(item=>item.address==='docs/'+scope);assert.ok(scopeOpinion);
  assert.equal(scopeOpinion.target.resolution,'resolved');assert.equal(scopeOpinion.target.address,'docs');
  const read=await child.call('read',{address,file:source});
  assert.equal(record(read).body.text,'Created within nested workspace.');
  assert.equal(read.handoff.address,address);assert.equal(read.handoff.workspace,(await child.workspace).root);
  assert.ok(!('error' in read.embeddedResponses));assert.equal(read.embeddedResponses.items.length,1);assert.equal(read.embeddedResponses.items[0].replyTo,address);
 }finally{await child?.close();await rm(root,{recursive:true,force:true})}
});
