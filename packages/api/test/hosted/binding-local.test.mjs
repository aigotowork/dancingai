/** Full local Runtime mount: prefixed UI/API, exact Origin WebSockets and cleanup without a second listener. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {WebSocket} from 'ws';
import {createInspectionServiceBinding} from '@dancingai/api/binding';
import {openFeedbackClient} from '@dancingai/api/feedback';

test('owned local Runtime shares a prefixed public service and enforces its socket origin', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dancingai-local-'));
  let service;
  const server = createServer((req, res) => {void (async () => {if (service && await service.handleRequest(req, res)) return;res.end('business');})().catch(e=>{res.writeHead(500).end(String(e));});});
  server.on('upgrade', (req, socket, head) => {if (!service.handleUpgrade(req,socket,head)) socket.destroy();});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const options = {
    mount: {publicOrigin: origin, basePath: '/dancingai/'}, server: {id:'local',name:'Local'},
    inspection: {kind:'local', projectId:'reading-room'},
    feedback: {kind:'owned',input:{cwd:root,workspaceRoot:root,configFile:false,storage:{kind:'files'}},space:{id:'review',name:'Review',directory:'annotations'}},
    access: {mode:'public',async authenticate(){return {id:'reader'};},async authorize(){return {read:true,create:true,reply:true,setStatus:true};}},
  };
  t.after(async()=>{await service?.close();await new Promise(resolve=>server.close(resolve));await rm(root,{recursive:true,force:true});});
  await assert.rejects(createInspectionServiceBinding({...options,mount:{publicOrigin:'https://public.example',basePath:'/dancingai/'}}),/private-network/);
  service = await createInspectionServiceBinding(options);
  assert.equal((await fetch(origin+'/')).status,200);
  const client=await openFeedbackClient({endpoint:service.endpoint});assert.equal(client.discovery.inspection.mode,'local');
  const html=await(await fetch(origin+'/dancingai/ui/')).text();assert.match(html,/inspection-service-bootstrap/);
  assert.equal((await fetch(origin+'/dancingai/assets/missing.js')).status,404);
  const url=origin.replace('http:','ws:')+'/dancingai/runtime';
  const socket=new WebSocket(url,{origin});await new Promise((resolve,reject)=>{socket.once('open',resolve);socket.once('error',reject);});socket.close();
  const refused=new WebSocket(url,{origin:'http://127.0.0.1:1'});await new Promise(resolve=>{refused.once('error',resolve);});
  await service.close();await service.close();assert.equal((await fetch(origin+'/dancingai/service.json')).status,503);
});
