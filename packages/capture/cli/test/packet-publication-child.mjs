// Process-only filesystem checkpoints/fault injection. No production test hooks or provider doubles are installed globally.
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { packetFixture, exportApi } from './packet-bundle-support.mjs';
const [output, mode] = process.argv.slice(2), controller = new AbortController();
process.on('SIGINT', () => controller.abort());
const originalOpen = fs.open, originalLink = fs.link;
let outputSyncs = 0, injected = false;
function checkpoint(phase) {
  return new Promise(resolve => {
    const release = () => { process.off('message', release); controller.signal.removeEventListener('abort', release); resolve(); };
    process.once('message', release); controller.signal.addEventListener('abort', release, {once:true});
    process.send?.({phase,pid:process.pid});
  });
}
fs.open = async function(path,...args) {
  const handle = await originalOpen(path,...args), sync=handle.sync.bind(handle), write=handle.writeFile.bind(handle);
  if(String(path).includes('.icomment-packet-') && String(path).endsWith('slots.json') && (mode==='write-enospc'||mode==='file-sync-eio')) {
    if(mode==='write-enospc') handle.writeFile=async()=>{throw Object.assign(new Error('injected ENOSPC'),{code:'ENOSPC'});};
    else handle.sync=async()=>{throw Object.assign(new Error('injected EIO'),{code:'EIO'});};
  } else {
    handle.writeFile=write;
    handle.sync=async()=>{
      if(String(path)===output) {
        outputSyncs++;
        if(outputSyncs===1 && mode==='before-marker') await checkpoint('before-marker');
        if(outputSyncs===2 && mode==='after-marker') await checkpoint('after-marker');
        if(outputSyncs===2 && mode==='post-marker-sync-eio') throw Object.assign(new Error('injected EIO'),{code:'EIO'});
      }
      return sync();
    };
  }
  return handle;
};
fs.link=async function(source,target) {
  await originalLink(source,target);
  if(String(target)===output+'/publication.json' && mode==='ambiguous-link' && !injected) {injected=true;throw Object.assign(new Error('injected return failure after successful link'),{code:'EIO'});}
};
syncBuiltinESMExports();
const {exportPacketBundle}=await exportApi(), f=packetFixture();
const result=await exportPacketBundle({packetId:f.packet.packetId,outputDirectory:output,pageSize:2},{client:f.client,signal:controller.signal});
process.send?.({result,pid:process.pid});
if(process.connected)process.disconnect();
