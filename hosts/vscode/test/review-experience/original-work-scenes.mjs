/** Actual disposable native reader, original queue/provider copies and exact post-read source inventories. */
import assert from 'node:assert/strict';
import {writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {run,bridge,connect,delay} from './driver.mjs';
import {inventory} from '../recovery/fixtures.mjs';
const c=await connect(),f=run.originalWork;assert.ok(f);
const answers=async values=>bridge('answers',{values});
async function text(){const facts=await bridge('facts');assert.match(facts.active,/^icomment-recovery-/);return(await bridge('document',{uri:facts.active})).text}
try{
 await answers([{value:'选择原操作目录或关闭副本'},{value:f.productRoot},{value:`createReview · ${f.unknown}`}]);await bridge('command',{id:'icomment.recovery.open'});
 assert.match(await text(),/本地派发：dispatched/);assert.match(await text(),/本地结果：未确认/);await c.screenshot('original-product-unknown');
 await answers([{value:f.providerCopy},{value:'核对原回执'}]);await bridge('command',{id:'icomment.recovery.receipt'});
 const recorded=await text();assert.match(recorded,/"state": "recorded"/);assert.ok(recorded.includes(f.unknown));await c.screenshot('original-receipt');
 await answers([{value:`createReview · ${f.pending}`}]);await bridge('command',{id:'icomment.recovery.list'});
 await answers([{value:f.providerCopy},{value:'核对原回执'}]);await bridge('command',{id:'icomment.recovery.receipt'});assert.match(await text(),/"state": "unknown"/);
 await answers([{value:'选择原捕获队列或关闭副本'},{value:f.queueRoot},{value:'原 dirty buffer 的未发送正文 😀'}]);await bridge('command',{id:'icomment.recovery.open'});
 const capture=await text();assert.match(capture,/只有 actorId/);assert.match(capture,/原 dirty buffer 的未发送正文/);assert.match(capture,/原实际/);await c.screenshot('original-capture');
 await answers([{index:f.bufferIndex}]);await bridge('command',{id:'icomment.recovery.material'});assert.ok((await text()).includes(f.buffer));await c.screenshot('original-material');
 await answers([{value:'选择原捕获队列或关闭副本'},{value:f.deliveryQueueRoot},{value:'原已派发捕获的正文'}]);await bridge('command',{id:'icomment.recovery.open'});assert.match(await text(),/"phase": "unknown"/);
 await answers([{value:f.providerCopy},{value:'核对原回执'}]);await bridge('command',{id:'icomment.recovery.receipt'});assert.match(await text(),/"state": "recorded"/);await c.screenshot('original-capture-receipt');
 assert.deepEqual(await inventory(f.original),f.before);assert.deepEqual(await inventory(f.copy),f.before);
 // The changed copy is task-owned; missing original bytes stay an explicit gap.
 await unlink(join(f.queueRoot,'intents',f.queueIntent,f.bufferIndex+'.bin'));
 await answers([{value:'选择原捕获队列或关闭副本'},{value:f.queueRoot}]);await bridge('command',{id:'icomment.recovery.open'});assert.match(await text(),/原队列|manifest|files/);await c.screenshot('original-material-gap');
 const registered=await bridge('registeredCommands');
 for(const id of ['icomment.files.create','icomment.inline.create','icomment.recovery.open','icomment.recovery.help','icomment.desktop.close']) assert.ok(registered.includes(id),id);
 for(const id of ['icomment.previewSelection','icomment.nativeReview.submit','icomment.workflow.verify','icomment.openAnnotationHistory']) assert.ok(!registered.includes(id),id);
 await bridge('command',{id:'icomment.recovery.help'});assert.match(await text(),/dancingai file edit RECORD/);await c.screenshot('new-work-destinations');
 const facts=await bridge('facts');assert.ok(facts.children.length>=2);assert.ok(facts.children.every(child=>String(child.entry).endsWith('/receipt-child.js')||String(child.entry).endsWith('/file-feedback/child.js')));assert.ok(facts.children.filter(child=>String(child.entry).endsWith('/receipt-child.js')).every(child=>child.exited));
 assert.deepEqual(await bridge('command',{id:'icomment.desktop.close'}),{ok:true});
 assert.ok(!(await bridge('registeredCommands')).includes('icomment.recovery.open'));
 await writeFile(join(run.evidence,'original-work.json'),JSON.stringify({status:'passed',recorded,capture,facts,originalUnchanged:true,copyUnchangedBeforeDeliberateMissingBytes:true,repositoryDenied:run.repositoryDenied,limits:'Real Code activation and readonly text models; finite native picker/file/modal answers are explicit counted seams. Missing-byte fixture mutation is only an owned copy. No original writer is opened by the extension.'},null,2));
 console.log('original work passed');
}finally{c.close()}
