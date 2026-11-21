/** Copy the retained real-producer witness without loading old writers in current regression runners. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp,mkdir,readFile,readdir,realpath,writeFile} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
export async function inventory(root) {
 const result={};
 async function walk(dir,rel=''){for(const e of await readdir(dir,{withFileTypes:true})){const p=join(dir,e.name),name=rel+e.name;assert.equal(e.isSymbolicLink(),false);if(e.isDirectory())await walk(p,name+'/');else result[name]=createHash('sha256').update(await readFile(p)).digest('hex')}}
 await walk(root);return result;
}
export async function recoveryFixtures(root){
 const fixed=fileURLToPath(new URL('../../../../products/.controller/inspection-feedback-experience/evidence/editor-recovery/producer-fixture/',import.meta.url));
 const retained=JSON.parse(await readFile(join(fixed,'fixture.json'),'utf8'));
 await mkdir(root,{recursive:true});root=await realpath(root);const original=join(root,'original'),copy=join(root,'copy');
 await cp(join(fixed,'original'),original,{recursive:true});await cp(join(fixed,'original'),copy,{recursive:true});
 const data={...retained,original,copy,unknownPath:join(copy,relative(retained.copy,retained.unknownPath)),productRoot:join(copy,'product-actions/v1'),queueRoot:join(copy,'capture-queue/v1'),deliveryQueueRoot:join(copy,'delivery-queue/v1'),providerCopy:join(copy,'provider')};
 assert.deepEqual(await inventory(original),retained.before);assert.deepEqual(await inventory(copy),retained.before);
 await writeFile(join(root,'fixture.json'),JSON.stringify(data,null,2));return data;
}
