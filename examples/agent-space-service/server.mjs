/** @aiPurpose Serve an Agent Space build and persistent DancingAI feedback on one origin using the public Node binding. */
import {createServer} from 'node:http';
import {resolve} from 'node:path';
import {createDancingAI} from '@dancingai/api/binding';
import {staticFiles} from '../shared/static.mjs';

const directory=process.argv[2];
if(!directory)throw Error('Usage: node examples/agent-space-service/server.mjs /absolute/agent-space-build');
const host=process.env.AGENT_SPACE_HOST??'0.0.0.0',port=Number(process.env.AGENT_SPACE_PORT??18976);
const origin=process.env.AGENT_SPACE_ORIGIN??`http://127.0.0.1:${port}`;
const data=resolve(process.env.AGENT_SPACE_FEEDBACK_DATA??new URL('../../.local/agent-space/dancingai/',import.meta.url).pathname);
const service=await createDancingAI({publicOrigin:origin,allowedOrigins:[`http://127.0.0.1:${port}`,`http://localhost:${port}`],dataDirectory:data,projectId:'agent-space',name:'Agent Space'});
const assets=staticFiles(resolve(directory));
const server=createServer((request,response)=>{void(async()=>{
 if(await service.handleRequest(request,response))return;
 const url=new URL(request.url,origin);
 if(url.pathname==='/'||url.pathname==='/space'){response.writeHead(302,{location:'/space/?supply=demo'}).end();return;}
 if(!url.pathname.startsWith('/space/')){response.writeHead(404).end();return;}
 // The compiled app owns /space/; the build directory contains its index and assets.
 const original=request.url;request.url=url.pathname.slice('/space'.length)+url.search;
 response.setHeader('cache-control','no-store');
 try{await assets(request,response);}finally{request.url=original;}
 })().catch(error=>{console.error(error);if(!response.headersSent)response.writeHead(500);response.end();});});
server.on('upgrade',(request,socket,head)=>{if(!service.handleUpgrade(request,socket,head))socket.destroy();});
server.listen(port,host,()=>console.log(JSON.stringify({page:origin+'/space/?supply=demo',feedback:service.endpoint,management:origin+'/dancingai/ui/',dataDirectory:data})));
let closing;const close=()=>closing??=(async()=>{await service.close();await new Promise(resolve=>server.close(resolve));})();
process.once('SIGINT',()=>void close());process.once('SIGTERM',()=>void close());
