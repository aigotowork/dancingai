/** @aiPurpose Run the same service independently, admitting only the configured frontend origins. */
import {createServer} from 'node:http';
import {createDancingAI} from '@dancingai/api/binding';
const host=process.env.EXAMPLE_HOST??'127.0.0.1',port=Number(process.env.SERVICE_PORT??8834);
const origin=`http://${host}:${port}`;
const allowedOrigins=(process.env.FRONTEND_ORIGINS??process.env.FRONTEND_ORIGIN??[5434,5436,5437].map(port=>`http://${host}:${port}`).join(',')).split(',').map(value=>value.trim()).filter(Boolean);
const service=await createDancingAI({publicOrigin:origin,allowedOrigins,
  dataDirectory:new URL('./.local/dancingai/',import.meta.url).pathname,projectId:'standalone',name:'Independent service'});
const server=createServer((request,response)=>{void service.handleRequest(request,response).then(handled=>{if(!handled)response.writeHead(404).end();}).catch(error=>{console.error(error);if(!response.headersSent)response.writeHead(500);response.end();});});
server.on('upgrade',(request,socket,head)=>{if(!service.handleUpgrade(request,socket,head))socket.destroy();});
server.listen(port,host,()=>console.log({endpoint:service.endpoint,ui:origin+'/dancingai/ui/'}));
let closing;const close=()=>closing??=(async()=>{await service.close();await new Promise(resolve=>server.close(resolve));})();
process.once('SIGINT',()=>void close());process.once('SIGTERM',()=>void close());
