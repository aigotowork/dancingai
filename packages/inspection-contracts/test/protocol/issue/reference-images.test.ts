import {expect,it} from 'vitest';
import {isReferenceImageDrafts,isJsonValue,MAX_RPC_MESSAGE_LENGTH,parseRpcMessage,referenceImageMetadata} from '../../../src/protocol/index.js';
const image=(id:string,bytes=1048576)=>({id,role:'user-reference',name:'reference.png',mediaType:'image/png',byteLength:bytes,width:1,height:1,base64:Buffer.alloc(bytes).toString('base64')});
it('keeps large original reference bytes in their own budget while retaining ordinary JSON bounds',()=>{
 const value=image('reference');
 expect(isReferenceImageDrafts([value])).toBe(true);
 expect(isJsonValue({referenceImages:[value]})).toBe(true);
 expect(parseRpcMessage(JSON.stringify({type:'response',id:'read',ok:true,result:{image:value}})).ok).toBe(true);
 expect(isJsonValue({referenceImages:[{...value,role:'screenshot'}]})).toBe(false);
 expect(isJsonValue({referenceImages:[value],metadata:'x'.repeat(MAX_RPC_MESSAGE_LENGTH)})).toBe(false);
 expect(isJsonValue({nested:{a:[image('a'),image('b'),image('c')],b:[image('d'),image('e')]}})).toBe(false);
 expect(isReferenceImageDrafts([image('a',2097152),image('b',2097152),image('c',2097152),image('d',1)])).toBe(false);
 expect(isReferenceImageDrafts([value,value])).toBe(false);
 expect(isReferenceImageDrafts([{...value,byteLength:2}])).toBe(false);
 expect(isJsonValue({...value,extra:'x'})).toBe(false);
 expect(parseRpcMessage(' '.repeat(MAX_RPC_MESSAGE_LENGTH)+JSON.stringify({type:'response',id:'padding',ok:true,result:null})).ok).toBe(false);
 expect(parseRpcMessage(JSON.stringify({type:'response',id:'numbers',ok:true,result:Array(60000).fill(0.12345678912345678)})).ok).toBe(false);
 expect(Object.hasOwn(referenceImageMetadata(value as never),'base64')).toBe(false);
});
