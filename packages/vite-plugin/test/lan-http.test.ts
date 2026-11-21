/** @aiPurpose Check explicit development HTTP admission without weakening default host/broker rules. */
import {randomUUID} from 'node:crypto';
import {createServer, request} from 'node:http';
import {expect,it} from 'vitest';
import {isPrivateNetworkOrigin} from '@dancingai/inspection-contracts/protocol';
import {resolveTrustedDevelopmentHost} from '../src/trusted-host/options.js';
import {createTrustedDevelopmentBroker} from '../src/trusted-host/broker.js';
import {createTrustedClientBroker} from '../src/trusted-host/client-broker.js';
import {createServerTicketIssuer} from '../src/trusted-host/server-ticket-issuer.js';
const origin='http://192.168.2.178:5432';
const binding={role:'runtime',profile:'durable-v1',projectId:'project',reviewSessionId:'review',origin} as const;
const ports={binding,applicationEntry:'/src/main.tsx',authorizeDocument:()=>true,issueTicket:async()=>{const issuedAt=Date.now();return {binding,ticket:randomUUID(),issuedAt,expiresAt:issuedAt+30000}}};
it('keeps HTTP private and explicitly selected for each trusted role',()=>{
 expect(isPrivateNetworkOrigin(origin)).toBe(true);
 expect(isPrivateNetworkOrigin('http://8.8.8.8:5432')).toBe(false);
 expect(()=>resolveTrustedDevelopmentHost(ports,'ws://192.168.2.178:8823/runtime')).toThrow();
 expect(()=>resolveTrustedDevelopmentHost({...ports,allowLanHttp:true},'ws://192.168.2.178:8823/runtime')).not.toThrow();
 expect(()=>resolveTrustedDevelopmentHost({...ports,allowLanHttp:true,binding:{...binding,origin:'http://public.example'}},'ws://192.168.2.178:8823/runtime')).toThrow();
 const client={...ports,binding:{role:'client',profile:'durable-v1',projectId:'project',origin} as const};
 expect(()=>createTrustedClientBroker(client)).toThrow();
 const broker=createTrustedClientBroker({...client,allowLanHttp:true});broker.dispose();
 expect(()=>createServerTicketIssuer({serverOrigin:'http://192.168.2.178:8823',credential:'private-node-credential'})).toThrow();
 expect(()=>createServerTicketIssuer({serverOrigin:'http://192.168.2.178:8823',credential:'private-node-credential',allowLanHttp:true})).not.toThrow();
});
it('accepts absent HTTP Fetch Metadata while rejecting wrong Origin and present cross-site metadata',async()=>{
 const broker=createTrustedDevelopmentBroker(resolveTrustedDevelopmentHost({...ports,allowLanHttp:true},'ws://192.168.2.178:8823/runtime'));
 const server=createServer((req,res)=>broker.middleware(req,res,()=>{res.writeHead(404);res.end()}));
 await new Promise<void>(done=>server.listen(0,'127.0.0.1',done));
 const port=(server.address() as {port:number}).port;
 const send=(headers:Record<string,string>={})=>new Promise<number>((resolve,reject)=>{
  const req=request({hostname:'127.0.0.1',port,path:'/__dancingai/connection-ticket',method:'POST',headers:{Host:'192.168.2.178:5432',Origin:origin,'Content-Type':'application/json','X-DancingAI-Document':randomUUID(),...headers}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode!))});
  req.on('error',reject);req.end('{}');
 });
 try{expect(await send()).toBe(200);expect(await send({Origin:'http://192.168.2.179:5432'})).toBe(403);expect(await send({'Sec-Fetch-Site':'cross-site'})).toBe(403);expect(await send({Host:'attacker.example'})).toBe(403)}
 finally{broker.dispose();await new Promise<void>(done=>server.close(()=>done()))}
});
