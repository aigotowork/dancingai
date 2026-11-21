/** Real direct sockets and default authenticated HTTP: development LAN has no ticket exchange. */
import {createServer} from 'node:http';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {expect,it} from 'vitest';
import {PROTOCOL_VERSION} from '@dancingai/inspection-contracts/protocol';
import {createAuthenticatedInspectionBinding,createLocalRepositories} from '../../../src/inspection/server/index.js';
// @ts-expect-error Host composition is an intentional native ESM entry.
import {createDevelopmentLanInspection} from '../../../src/hosted/lan-inspection.mjs';

it('directly registers the configured project and withdraws sessions on close; unrelated origins and anonymous native tickets remain refused',async()=>{
 const native=createAuthenticatedInspectionBinding({mode:'authenticated-local',profile:'durable-v1',foundation:{repositories:createLocalRepositories(),operatorSecret:'development-lan-only-operator-secret-at-least32'}});
 let binding: ReturnType<typeof createDevelopmentLanInspection>;
 const http=createServer((req,res)=>{if(!binding.handleRequest(req,res))res.writeHead(404).end()});
 http.on('upgrade',(req,socket,head)=>{if(!binding.handleUpgrade(req,socket,head))socket.destroy()});
 http.listen(0,'127.0.0.1');await once(http,'listening');const a=http.address();if(!a||typeof a==='string')throw Error('Missing listener');
 const origin=`http://127.0.0.1:${a.port}`,page='http://127.0.0.1:5432';
 const config={publicOrigin:origin,projects:[{projectId:'original'}],portable:{projectId:'original',access:{mode:'public'},allowedOrigins:[page]}};
 binding=createDevelopmentLanInspection(native,config);await binding.open();const sockets:WebSocket[]=[];
 async function connect(path:string,from=page){const ws=new WebSocket(origin.replace('http','ws')+path,{origin:from});sockets.push(ws);await once(ws,'open');return ws}
 async function rpc(ws:WebSocket,method:string,params?:unknown){const pending=once(ws,'message');ws.send(JSON.stringify({type:'request',id:crypto.randomUUID(),method,...(params?{params}:{})}));return JSON.parse(String((await pending)[0]))}
 try{
  const runtime=await connect('/runtime');const registered=await rpc(runtime,'runtime.register',{role:'runtime',protocolVersion:PROTOCOL_VERSION,appName:'LAN',url:page+'/',route:'/'});
  expect(registered).toMatchObject({ok:true,result:{projectId:'original'}});
  const client=await connect('/client');expect(await rpc(client,'server.list_sessions')).toMatchObject({ok:true,result:{sessions:[{id:registered.result.id,projectId:'original'}]}});
  runtime.close();await once(runtime,'close');await new Promise(r=>setTimeout(r,10));expect(await rpc(client,'server.list_sessions')).toMatchObject({ok:true,result:{sessions:[]}});
  await expect(connect('/client','http://evil.example')).rejects.toThrow();
  const response=await fetch(origin+'/api/v1/connection-tickets',{method:'POST',headers:{'content-type':'application/json',origin:page},body:JSON.stringify({type:'request',id:'no-ticket',method:'server.issue_connection_ticket',params:{profile:'durable-v1',role:'client',projectId:'original',origin:page}})});expect(response.status).toBe(401);
  expect(()=>createDevelopmentLanInspection(native,{...config,publicOrigin:'http://public.example'})).toThrow();
 }finally{for(const ws of sockets)ws.terminate();await binding.close();http.closeAllConnections();await new Promise<void>(r=>http.close(()=>r()))}
});
