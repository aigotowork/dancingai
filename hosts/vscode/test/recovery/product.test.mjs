import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {recoveryFixtures,inventory} from './fixtures.mjs';
import {readProductActions} from '@dancingai/editor/recovery';
import {ReceiptSession} from '../../dist/desktop/recovery/receipt-session.js';
test('actual old plans and lost successful receipt remain read-only through the public recovery child',async t=>{
 const root=await mkdtemp('/tmp/editor-original-work-');t.after(()=>rm(root,{recursive:true,force:true}));const f=await recoveryFixtures(root);
 const read=await readProductActions(f.productRoot);assert.equal(read.entries.length,2);assert.ok(read.entries.every(e=>e.record),JSON.stringify(read.entries));
 const unknown=read.entries.find(e=>e.record.key.clientMutationId===f.unknown).record;assert.equal(unknown.inspection.dispatch,'dispatched');assert.equal(unknown.inspection.outcome,undefined);
 const session=new ReceiptSession();t.after(()=>session.close());const receipt=await session.read(process.execPath,{plan:unknown.source.path,digest:unknown.source.digest,copy:f.providerCopy});assert.equal(receipt.status,'available',JSON.stringify(receipt));assert.equal(receipt.value.provider.state,'recorded');assert.equal(receipt.value.provider.receipt.key.clientMutationId,f.unknown);
 const pending=read.entries.find(e=>e.record.key.clientMutationId===f.pending).record;const absent=await session.read(process.execPath,{plan:pending.source.path,digest:pending.source.digest,copy:f.providerCopy});assert.equal(absent.value.provider.state,'unknown');
 assert.deepEqual(await inventory(f.original),f.before);assert.deepEqual(await inventory(f.copy),f.before);
 const plan=JSON.parse(await readFile(unknown.source.path,'utf8'));plan.request.review.title='changed original';await writeFile(unknown.source.path,JSON.stringify(plan));
 const changed=await session.read(process.execPath,{plan:unknown.source.path,digest:unknown.source.digest,copy:f.providerCopy});assert.equal(changed.state,'unavailable');
 await session.close();await assert.rejects(session.read(process.execPath,{}),/关闭/);
});
