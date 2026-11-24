/** Owned real provider preview. No Mock, copied history or synthetic successful effects. */
import {createServer} from 'node:http';
import {mkdtemp,mkdir,writeFile,readFile} from 'node:fs/promises';
import {tmpdir,networkInterfaces} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {chromium} from '@playwright/test';
import {createFeedback} from '@dancingai/feedback/node';
import {createInspectionServiceBinding} from '@dancingai/api/binding';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {createContextClient} from '@dancingai/api/context';
import {uploadFixture} from '../test/service-feedback/upload-fixture.mjs';
const candidate=process.env.WORKBENCH_CANDIDATE;
if(!candidate?.startsWith('/'))throw Error('WORKBENCH_CANDIDATE must select an absolute isolated current build.');
const port=Number(process.env.PREVIEW_PORT??6211);
const address=Object.values(networkInterfaces()).flat().find(value=>value?.family==='IPv4'&&!value.internal)?.address??'127.0.0.1';
const origin=process.env.PREVIEW_ORIGIN??`http://${address}:${port}`;
const retained=process.env.REUSE_PREVIEW_STATE?JSON.parse(await readFile(process.env.REUSE_PREVIEW_STATE,'utf8')):undefined;
const root=retained?.root??await mkdtemp(join(tmpdir(),'workbench-feedback-real-'));
if(!retained){await mkdir(join(root,'annotations'));await mkdir(join(root,'contexts'));}
if(retained&&(retained.origin!==origin||retained.serverId!=='feedback-flow-real'||retained.spaceId!=='feedback-flow'))throw Error('Retained preview must preserve original origin/server/space.');
const owner=await createFeedback({storage:{kind:'files'},cwd:root,workspaceRoot:root,configFile:false});
const spaceId='feedback-flow';
const common={server:{id:'feedback-flow-real',name:'Feedback · 独立真实预览'},feedback:{kind:'borrowed',owner,space:{id:spaceId,name:'Feedback 完整流程',directory:'annotations',contextDirectory:'contexts'}},workbench:{kind:'directory',directory:candidate}};
const service=await createInspectionServiceBinding({...common,mount:{publicOrigin:origin,basePath:'/dancingai/'},inspection:{kind:'local',projectId:'workbench-self'},access:{mode:'public',async authenticate(){return{id:'preview-user',displayName:'独立预览用户'};},async authorize(){return{read:true,create:true,reply:true,setStatus:true};}}});
const readonly=await createInspectionServiceBinding({...common,mount:{publicOrigin:origin,basePath:'/readonly/'},access:{mode:'public',async authenticate(){return{id:'preview-reader',displayName:'只读用户'};},async authorize(){return{read:true,create:false,reply:false,setStatus:false};}}});
let initial='#/feedback?space='+spaceId;
const sample=await readFile(new URL('./sample.html',import.meta.url));
const server=createServer((req,res)=>{void(async()=>{
 if(req.url==='/sample'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end(sample);return;}
 if(req.url==='/'){res.writeHead(302,{location:'/dancingai/ui/'+initial}).end();return;}
 if(await service.handleRequest(req,res)||await readonly.handleRequest(req,res))return;
 res.writeHead(404).end();
})().catch(error=>{console.error(error);if(!res.headersSent)res.writeHead(500);res.end();});});
server.on('upgrade',(req,socket,head)=>{if(!service.handleUpgrade(req,socket,head))socket.destroy();});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'0.0.0.0',resolve);});
async function seedProvider(){
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const target=await browser.newPage({viewport:{width:1050,height:800}});
await target.goto(origin+'/sample');
const capturedAt=new Date().toISOString();
const snapshot=await target.locator('main').evaluate((node,capturedAt)=>({kind:'element',basis:'dom-derived',page:{url:location.href,title:document.title},capturedAt,element:{tag:node.tagName.toLowerCase(),text:node.innerText},children:[...node.children].map(child=>({tag:child.tagName.toLowerCase(),text:child.textContent??''})),rect:node.getBoundingClientRect().toJSON(),viewport:{width:innerWidth,height:innerHeight,scrollX,scrollY},locators:[{kind:'css',value:'main',matches:document.querySelectorAll('main').length}],gaps:['Actual DOM and PNG capture; no Runtime component state or source was retained.']}),capturedAt);
const png=await target.screenshot();await writeFile(join(root,'capture.png'),png);await writeFile(join(root,'capture.json'),JSON.stringify(snapshot,null,2));
await browser.close();
const client=await openFeedbackClient({endpoint:service.endpoint,serverId:common.server.id});
const file={spaceId,name:'actual-page.png',mediaType:'image/png',bytes:png};
const contextImage=await uploadFixture(client,{...file,requestId:'preview_context_'+process.pid,purpose:'context-image'});
const imported=await createContextClient({endpoint:service.endpoint,headers:{origin}}).importCapture({capture:{snapshot,visual:[{role:'page',basis:'dom-derived',capturedAt,mediaType:'image/png',...contextImage}]}});
if(imported.result.state!=='saved')throw Error('Native capture refused: '+JSON.stringify(imported));
// Bundle only the contract owner's seed projection; it never enters the production UI closure.
const support=resolve('workbench/feedback-preview/build-support');await mkdir(support,{recursive:true});
const seedModule=join(support,`seed-${process.pid}.mjs`);
await build({entryPoints:[resolve('workbench/src/service-feedback/feedback/feedback-fixture.ts')],outfile:seedModule,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'warning'});
const {createFeedbackPreviewSubmission}=await import(pathToFileURL(seedModule).href);
const attachment=await uploadFixture(client,{...file,requestId:'preview_attachment_'+process.pid});
const input=createFeedbackPreviewSubmission({spaceId,requestId:'preview_seed_'+process.pid,contextRefs:[{markerId:1,reference:imported.result.reference}],attachmentRefs:[attachment]});
const seed=await client.submitFeedback(input);
if(seed.state!=='returned'||!seed.result.ok)throw Error('Native seed incomplete: '+JSON.stringify(seed));
const steps=seed.result.value.steps,conversationIds=steps.filter(step=>step.kind==='conversation'&&step.effect==='saved').map(step=>step.address),feedbackIds=steps.filter(step=>step.kind==='annotation'&&step.effect==='saved').map(step=>step.address);
return {conversationIds,feedbackIds,context:imported.result.reference,seedRequestId:input.requestId,seed};
}
const seeded=retained??await seedProvider();
const {conversationIds,feedbackIds,context,seedRequestId,seed}=seeded;
initial='#/feedback?'+new URLSearchParams({space:spaceId,conversation:conversationIds[0],feedback:feedbackIds[0]});
// A separately admitted client independently reads the native provider effects.
const reader=await openFeedbackClient({endpoint:service.endpoint,serverId:common.server.id});
const conversation=await reader.readConversation({spaceId,conversationId:conversationIds[0]});
const annotation=await reader.readFeedback({spaceId,feedbackId:feedbackIds[0]});
if(!conversation.ok||annotation.record.state!=='valid')throw Error('Independent native readback failed.');
const state={pid:process.pid,root,origin,service:origin+'/dancingai/ui/'+initial,readonly:origin+'/readonly/ui/'+initial,endpoint:service.endpoint,readonlyEndpoint:readonly.endpoint,spaceId,serverId:common.server.id,candidate,feedbackIds,conversationIds,context,seedRequestId,seed,independentReadback:{conversation,annotation},capabilities:'Same-document canonical DancingAI with public private-network local Runtime, Feedback and retained Context. Readonly mount has no service write grant or Runtime; local Files/History providers remain unconfigured.',provenance:'Owner-projected eight prototype opinions; first three one Review, remaining five single-comment Reviews; all initial native status open. Context is actual owned sample DOM/PNG, not prototype illustration.'};
const statePath=process.env.PREVIEW_STATE??'/tmp/workbench-feedback-real-state.json';await writeFile(statePath,JSON.stringify(state,null,2));console.log(JSON.stringify({statePath,...state,seed:undefined,independentReadback:undefined},null,2));
let closing;async function close(){if(closing)return closing;closing=(async()=>{await service.close();await readonly.close();await owner.close();await new Promise(resolve=>server.close(resolve));})();return closing;}
process.once('SIGINT',()=>void close());process.once('SIGTERM',()=>void close());
