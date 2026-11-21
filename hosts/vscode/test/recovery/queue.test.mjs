import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,unlink,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {recoveryFixtures,inventory} from './fixtures.mjs';
import {ReceiptSession} from '../../dist/desktop/recovery/receipt-session.js';
import {readQueue} from '../../dist/desktop/recovery/queue.js';
test('actual old local queue preserves unconfirmed identity, buffer bytes and template without writer admission',async t=>{
 const root=await mkdtemp('/tmp/editor-original-queue-');t.after(()=>rm(root,{recursive:true,force:true}));const f=await recoveryFixtures(root);
 const opened=await readQueue(f.queueRoot);assert.equal(opened.status,'available',JSON.stringify(opened));t.after(()=>opened.value.close());const r=opened.value.inspect(f.queueIntent);assert.equal(r.status,'available');assert.equal(r.value.targetEvidence,'requested');assert.equal(r.value.value.intent.body,'原 dirty buffer 的未发送正文 😀');assert.equal(r.value.value.intent.template.fields.actual,'原实际');assert.equal(r.value.delivery,undefined);assert.ok(r.value.value.bytes.length>0);assert.equal(Buffer.from(r.value.value.bytes[f.bufferIndex]).toString(),f.buffer);
 const delivered=await readQueue(f.deliveryQueueRoot);assert.equal(delivered.status,'available',JSON.stringify(delivered));t.after(()=>delivered.value.close());const dr=delivered.value.inspect(f.deliveryIntent);assert.equal(dr.status,'available');assert.equal(dr.value.delivery.phase,'unknown');assert.equal(dr.value.targetEvidence,'confirmed');
 const session=new ReceiptSession();t.after(()=>session.close());const receipt=await session.read(process.execPath,{queue:f.deliveryQueueRoot,reference:f.deliveryIntent,digest:dr.value.digest,copy:f.providerCopy});assert.equal(receipt.status,'available',JSON.stringify(receipt));assert.equal(receipt.value.provider.state,'recorded');assert.equal(receipt.value.provider.receipt.key.clientMutationId,dr.value.value.intent.mutationIntentId);await session.close();
 assert.deepEqual(await inventory(f.original),f.before);assert.deepEqual(await inventory(f.copy),f.before);
 await opened.value.close();assert.equal(opened.value.inspect(f.queueIntent).reason,'closed');
 await unlink(join(f.queueRoot,'intents',f.queueIntent,f.bufferIndex+'.bin'));const missing=await readQueue(f.queueRoot);assert.equal(missing.status,'unavailable');assert.match(missing.message,/manifest|files|missing/);
 await mkdir(join(f.queueRoot,'.writer-lock'));const locked=await readQueue(f.queueRoot);assert.equal(locked.status,'unavailable');assert.match(locked.message,/writer|markers/);
});
