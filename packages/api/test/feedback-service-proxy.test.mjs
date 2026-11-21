import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createServer,request as httpsRequest} from 'node:https';
import {request as httpRequest} from 'node:http';
import {mkdtemp,readFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';
import {createFeedbackServiceBinding} from '@dancingai/api/feedback/node';
import {discoverFeedbackService,openFeedbackClient} from '@dancingai/api/feedback';
import {createContextBinding} from '@dancingai/api/context/node';
import {createContextClient} from '@dancingai/api/context';

test('authenticated HTTPS proxy forwards only admitted Feedback/Context routes to existing loopback host',async t=>{
 const root=await mkdtemp(join(tmpdir(),'feedback-proxy-'));await mkdir(join(root,'contexts'));
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',join(root,'key.pem'),'-out',join(root,'cert.pem'),'-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost'],{stdio:'ignore'});
 const key=await readFile(join(root,'key.pem')),cert=await readFile(join(root,'cert.pem'));
 let host,local,remote,forwarded=0;
 const proxy=createServer({key,cert},(req,res)=>{
   if(req.headers.authorization!=='Bearer proxy-token'){res.writeHead(401);res.end();return;}
   if(!req.url.startsWith('/api/v1/feedback-service/')&&!req.url.startsWith('/api/v1/context/')){res.writeHead(404);res.end();return;}
   if(req.headers.origin!==remote){res.writeHead(403);res.end();return;}
   forwarded++;
   const upstream=httpRequest(local+req.url,{method:req.method,headers:{...req.headers,host:new URL(local).host}},result=>{res.writeHead(result.statusCode,result.headers);result.pipe(res);});
   upstream.on('error',()=>res.destroy());req.pipe(upstream);
 });
 await new Promise(resolve=>proxy.listen(0,'127.0.0.1',resolve));remote=`https://localhost:${proxy.address().port}`;
 const owner=await createFeedback({storage:{kind:'sqlite',database:join(root,'f.db')},cwd:root,workspaceRoot:root,configFile:false});
 t.after(async()=>{await host?.close();await owner.close();proxy.closeAllConnections();await new Promise(resolve=>proxy.close(resolve));await rm(root,{recursive:true,force:true});});
 const authorize=async req=>req.headers.authorization==='Bearer proxy-token';
 const feedbackService=createFeedbackServiceBinding({server:{id:'remote',name:'Remote'},allowedOrigins:[remote],actor:async req=>await authorize(req)?{id:'authenticated',spaceIds:['one']}:undefined,inspection:{mode:'local',clientPath:'/client',contextPath:'/api/v1/context'},spaces:[{id:'one',name:'One',feedback:owner,directory:'.'}]});
 const contextBinding=createContextBinding({resources:owner,directory:'contexts',allowedOrigins:[remote],publicOrigin:remote,authorize},()=>host?.origin());
 host=await createLocalFeedbackApplication({roots:[],feedbackService,contextBinding});local=await host.start();assert.equal(new URL(local).hostname,'127.0.0.1');
 const tlsFetch=async request=>new Promise(async(resolve,reject)=>{
   const headers=Object.fromEntries(request.headers);headers.origin=remote;
   const req=httpsRequest(request.url,{method:request.method,headers,ca:cert,lookup:(_host,_opts,done)=>done(null,[{address:'127.0.0.1',family:4}])},response=>{const chunks=[];response.on('data',c=>chunks.push(c));response.on('end',()=>resolve(new Response(Buffer.concat(chunks),{status:response.statusCode,headers:response.headers})));});req.on('error',reject);req.end(request.body?Buffer.from(await request.arrayBuffer()):undefined);
 });
 await assert.rejects(()=>discoverFeedbackService({origin:remote,fetch:tlsFetch}));assert.equal(forwarded,0);
 const headers={authorization:'Bearer proxy-token'};
 const c=await openFeedbackClient({origin:remote,serverId:'remote',headers,fetch:tlsFetch});
 const contexts=createContextClient({origin:remote,headers,fetch:tlsFetch});
 const retained=await contexts.importCapture({capture:{snapshot:{kind:'component',basis:'runtime',page:{url:'https://subject.example',title:'Subject'},capturedAt:'2026-10-30T12:00:00.000Z',component:{id:'button',displayName:'Save'},scope:{sessionId:'session'},state:{count:1},gaps:[]}}});
 assert.equal(retained.result.state,'saved');assert.equal(new URL(retained.readUrl).origin,remote);
 const saved=await c.createFeedback({spaceId:'one',requestId:'remote-request',body:'HTTPS [#2]',contextRefs:[{markerId:2,reference:retained.result.reference}]});assert.equal(saved.state,'saved',JSON.stringify(saved));
 assert.equal((await c.readFeedback({spaceId:'one',feedbackId:saved.feedbackId})).record.record.content,'HTTPS [#2]');
 assert.equal((await contexts.read({resourceAddress:retained.result.reference.resourceAddress})).state,'available');
 assert.equal((await fetch(local+'/api/v1/feedback-service/discovery')).status,401);
 assert.equal((await fetch(local+'/api/v1/context/read?resourceAddress='+encodeURIComponent(retained.result.reference.resourceAddress))).status,401);
});
