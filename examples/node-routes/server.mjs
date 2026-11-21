/** @aiPurpose Mount the exported HTTP and upgrade handlers before the application's ordinary routes. */
import {createServer} from 'node:http';
import {createDancingAI} from '@dancingai/api/binding';
import {staticFiles} from '../shared/static.mjs';
const host=process.env.EXAMPLE_HOST??'127.0.0.1', port=Number(process.env.EXAMPLE_PORT??5433);
const origin=`http://${host}:${port}`;
const dancingai=await createDancingAI({publicOrigin:origin,dataDirectory:new URL('./.local/dancingai/',import.meta.url).pathname,projectId:'node-routes',name:'Node routes'});
const assets=staticFiles(new URL('./dist/',import.meta.url).pathname);
const server=createServer((request,response)=>{
  void (async()=>{
    if(await dancingai.handleRequest(request,response))return;
    if(request.url==='/api/health'){response.setHeader('content-type','application/json');response.end('{"application":"node-routes"}');return;}
    await assets(request,response);
  })().catch(error=>{console.error(error);if(!response.headersSent)response.writeHead(500);response.end();});
});
server.on('upgrade',(request,socket,head)=>{if(!dancingai.handleUpgrade(request,socket,head))socket.destroy();});
server.listen(port,host,()=>console.log({page:origin,ui:origin+'/dancingai/ui/'}));
let closing;const close=()=>closing??=(async()=>{await dancingai.close();await new Promise(resolve=>server.close(resolve));})();
process.once('SIGINT',()=>void close());process.once('SIGTERM',()=>void close());
