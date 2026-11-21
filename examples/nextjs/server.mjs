/** @aiPurpose Host Next and DancingAI on one Node listener, including both frameworks' upgrade routes. */
import {createServer} from 'node:http';
import next from 'next';
import {createDancingAI} from '@dancingai/api/binding';
const host=process.env.EXAMPLE_HOST??'127.0.0.1',port=Number(process.env.EXAMPLE_PORT??5435);
const app=next({dev:process.env.NODE_ENV!=='production',dir:import.meta.dirname,hostname:host,port,webpack:true});
await app.prepare();
const dancingai=await createDancingAI({publicOrigin:`http://${host}:${port}`,dataDirectory:new URL('./.local/dancingai/',import.meta.url).pathname,projectId:'nextjs',name:'Next.js'});
const handle=app.getRequestHandler(),upgrade=app.getUpgradeHandler();
const server=createServer((request,response)=>{void dancingai.handleRequest(request,response).then(handled=>{if(!handled)return handle(request,response);}).catch(error=>{console.error(error);if(!response.headersSent)response.writeHead(500);response.end();});});
server.on('upgrade',(request,socket,head)=>{if(!dancingai.handleUpgrade(request,socket,head))void upgrade(request,socket,head);});
server.listen(port,host,()=>console.log({page:`http://${host}:${port}`,ui:`http://${host}:${port}/dancingai/ui/`}));
let closing;const close=()=>closing??=(async()=>{await dancingai.close();await app.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));})();
process.once('SIGINT',()=>void close());process.once('SIGTERM',()=>void close());
