import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import test from 'node:test';
const {readFileRuntime}=createRequire(import.meta.url)('../../extension/file-runtime.cjs');
const api=(globalValue,workspaceValue,remoteName)=>({env:{remoteName},workspace:{getConfiguration:()=>({inspect:()=>({globalValue,workspaceValue})})}});
test('current-file runtime permits automatic discovery, ignores workspace executables and rejects remote/relative authority',()=>{
 assert.equal(readFileRuntime(api(process.execPath,'/workspace/hostile-node')),process.execPath);
 assert.equal(readFileRuntime(api(undefined,process.execPath)),'');
 assert.equal(readFileRuntime(api('',process.execPath)),'');
 assert.throws(()=>readFileRuntime(api('node',undefined)),/absolute/);
 assert.throws(()=>readFileRuntime(api(process.execPath,undefined,'ssh-remote')),/local/);
});
