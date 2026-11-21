/** Public consumer test: one plugin creates a real service on Vite, persists feedback and releases it across restart. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer as createHttpServer} from 'node:http';
import {mkdtemp, rm, writeFile, mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createServer, preview} from 'vite';
import {WebSocket} from 'ws';
import {dancingAI} from '@dancingai/vite-plugin';
import {openFeedbackClient} from '@dancingai/api/feedback';

test('service option owns mount, persistence and restart on the original listener', async t => {
 const root=await mkdtemp(join(process.cwd(),'.local/dancingai-vite-service-'));
 const probe=createHttpServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
 let app, previewApp;
 t.after(async()=>{await app?.close();if(previewApp)await new Promise(resolve=>previewApp.httpServer.close(resolve));await rm(root,{recursive:true,force:true});});
 await writeFile(join(root,'index.html'),'<html><head></head><body>Business page</body></html>');
 const publicOrigin=`http://127.0.0.1:${port}`;
 app=await createServer({configFile:false,root,logLevel:'error',plugins:[dancingAI({service:{publicOrigin,basePath:'/tools/dancingai/',dataDirectory:'data',projectId:'test'}})],server:{host:'0.0.0.0',port}});
 await app.listen();
 assert.equal(app.httpServer.address().address,'0.0.0.0');
 const endpoint=`http://127.0.0.1:${port}/tools/dancingai/`;
 const client=await openFeedbackClient({endpoint});assert.equal(client.discovery.inspection.mode,'local');
 assert.equal(client.discovery.project.id,'test');
 const saved=await client.createFeedback({requestId:'vite-restart-test',body:'Persists across restart',attachments:[],contextRefs:[]});assert.equal(saved.state,'saved');
 assert.match(await(await fetch(endpoint+'ui/')).text(),/inspection-service-bootstrap/);
 assert.equal((await fetch(endpoint+'ui/assets/missing.js')).status,404);
 assert.match(await(await fetch(`http://127.0.0.1:${port}/`)).text(),/Business page/);
 const socket=new WebSocket(endpoint.replace('http:','ws:')+'runtime',{origin:new URL(endpoint).origin});
 await new Promise((resolve,reject)=>{socket.once('open',resolve);socket.once('error',reject);});
 const socketClosed=new Promise(resolve=>socket.once('close',resolve));
 await app.restart();await socketClosed;
 const reopened=await openFeedbackClient({endpoint});const record=await reopened.readFeedback({spaceId:'test',feedbackId:saved.feedbackId});assert.match(JSON.stringify(record),/Persists across restart/);
 await app.close();app=undefined;
 await assert.rejects(fetch(endpoint+'service.json'));
 await mkdir(join(root,'dist'));await writeFile(join(root,'dist/index.html'),'<html><body>Preview business</body></html>');
 previewApp=await preview({configFile:false,root,logLevel:'error',plugins:[dancingAI({service:{publicOrigin,basePath:'/tools/dancingai/',dataDirectory:'data',projectId:'test'}})],preview:{host:'0.0.0.0',port}});
 assert.equal(previewApp.httpServer.address().address,'0.0.0.0');
 const previewClient=await openFeedbackClient({endpoint});assert.match(JSON.stringify(await previewClient.readFeedback({spaceId:'test',feedbackId:saved.feedbackId})),/Persists across restart/);
 assert.match(await(await fetch(`http://127.0.0.1:${port}/`)).text(),/Preview business/);

 assert.throws(()=>dancingAI({service:true,endpoint:'http://other.example/'}),/owns endpoint/);
});

test('instrumentation alone does not mount a service; true selects the implicit local project', async t => {
 const root=await mkdtemp(join(process.cwd(),'.local/dancingai-vite-default-'));
 await writeFile(join(root,'index.html'),'<html><body>Local app</body></html>');
 t.after(()=>rm(root,{recursive:true,force:true}));
 const probe=createHttpServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
 const endpoint=`http://127.0.0.1:${port}/dancingai/`;
 for (const service of [undefined,true]) {
   const app=await createServer({configFile:false,root,logLevel:'error',plugins:[service ? dancingAI({service}) : dancingAI()],server:{host:'127.0.0.1',port}});
   try {
     await app.listen();
     if (!service) assert.equal((await fetch(endpoint+'service.json', {headers:{accept:'application/json'}})).status,404);
     else assert.equal((await openFeedbackClient({endpoint})).discovery.project.id,'local');
   } finally {await app.close();}
 }
});
