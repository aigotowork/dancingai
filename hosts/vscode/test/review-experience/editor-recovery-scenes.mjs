/** Focused final-build unknown UI witness: preserve body, copy original attempt and never replay. */
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {run,bridge,connect,delay,enterComment} from './driver.mjs';
const c=await connect(),clipboard=await bridge('clipboard');
try{
 await bridge('source',{path:join(run.workspace,'sample.txt'),text:'Unknown original buffer\n',exact:'Unknown original buffer'});
 await bridge('command',{id:'icomment.files.create'});await bridge('dropReply',{operation:'importMaterial'});
 await enterComment(c,'Retained unknown opinion.');
 for(let n=0;n<100;n++){if((await bridge('facts')).threads.some(t=>t.label?.startsWith('写入未确认')))break;await delay(100)}
 const facts=await bridge('facts');assert.equal(facts.dropped.reply.value.ok,true);assert.ok(facts.threads.some(t=>t.comments.includes('Retained unknown opinion.')&&!t.canReply));
 await bridge('threadCommand',{id:'icomment.files.comment.copyDraft'});const copied=JSON.parse(await bridge('clipboard'));assert.equal(copied.state,'unknown');assert.equal(copied.body,'Retained unknown opinion.');assert.equal(copied.root,run.workspace);
 await bridge('threadCommand',{id:'icomment.files.comment.save',text:'Never replay'});assert.equal((await bridge('facts')).dropped.reply.value.value.address,facts.dropped.reply.value.value.address);
 await c.screenshot('recovery-retained');await writeFile(join(run.evidence,'editor-recovery.json'),JSON.stringify({status:'passed',facts,copied,layout:await c.evaluate('({viewport:{width:innerWidth,height:innerHeight},text:document.body.innerText})'),limits:'Real original Code activation/Comments/native typing/save; successful resource import reply deliberately dropped. Copy/retry use actual registered commands. Clipboard restored.'},null,2));
 console.log('recovery passed');
}finally{await bridge('clipboard',{text:clipboard});c.close()}
