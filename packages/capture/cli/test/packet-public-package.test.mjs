import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { exportPacketBundle, inspectPacketBundle, PACKET_BUNDLE_SCHEMA, PACKET_BUNDLE_LIMITS } from '@icomment/sources/cli';
import { packetFixture } from './packet-bundle-support.mjs';

test('actual public package exports and files support a complete export-to-offline roundtrip',async t=>{
 assert.equal(PACKET_BUNDLE_SCHEMA,'icomment.packet-export/1');assert.equal(PACKET_BUNDLE_LIMITS.totalBytes,67108864);
 const root=await mkdtemp('/tmp/icomment-cli-packet-nifo-public-');t.diagnostic(`owned root=${root}; pid=${process.pid}`);t.after(()=>rm(root,{recursive:true,force:true}));
 const f=packetFixture(),output=join(root,'bundle');const exported=await exportPacketBundle({packetId:f.packet.packetId,outputDirectory:output,pageSize:2},{client:f.client});
 assert.equal(exported.exitCode,0,JSON.stringify(exported));assert.equal((await inspectPacketBundle({bundleDirectory:output})).exitCode,0);
});
test('fresh process imports public inspector with only local directory and invalid online selectors',()=>{
 const bundle=fileURLToPath(new URL('../examples/packet/v1/normal', import.meta.url));
 const script=`import {inspectPacketBundle} from '@icomment/sources/cli'; const r=await inspectPacketBundle({bundleDirectory:process.argv[1]}); console.log(JSON.stringify({status:r.report.status,exitCode:r.exitCode,domainWrites:r.report.domainWrites}));`;
 const child=spawnSync(process.execPath,['--input-type=module','-e',script,bundle],{encoding:'utf8',env:{...process.env,ICOMMENT_CONFIG:'/does/not/exist/config',ICOMMENT_SESSION:'/does/not/exist/session'},timeout:5000});
 assert.equal(child.status,0,child.stderr);assert.deepEqual(JSON.parse(child.stdout),{status:'complete',exitCode:0,domainWrites:0});
});
