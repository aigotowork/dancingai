/** Compact request IDs retain every random bit and the existing UUID API stays compatible. */
import {test,mock} from 'node:test';
import assert from 'node:assert/strict';
import {createBrowserId,createCompactId} from '../src/dom/identity.ts';
test('compact browser IDs encode all 128 bits using only alphanumeric request characters',()=>{
 const bytes=Uint8Array.from([0,255,128,1,17,34,51,68,85,102,119,136,153,170,187,255]);
 mock.method(globalThis.crypto,'getRandomValues',target=>{target.set(bytes);return target});
 try{const id=createCompactId();assert.match(id,/^[A-Za-z0-9]{22}$/);let value=0n;for(const char of id)value=value*62n+BigInt('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'.indexOf(char));assert.deepEqual(new Uint8Array(Buffer.from(value.toString(16).padStart(32,'0'),'hex')),bytes);}
 finally{mock.restoreAll()}
});
test('existing UUID callers retain the UUIDv4 contract',()=>{assert.match(createBrowserId(),/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)});
