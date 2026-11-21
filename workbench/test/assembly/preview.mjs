/** Isolated real product preview. All writes use native providers in an owned temporary directory. */
import {createServer} from 'node:http';
import {mkdtemp,mkdir,writeFile,readFile,cp} from 'node:fs/promises';
import {tmpdir,networkInterfaces} from 'node:os';
import {join,resolve} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';
import {createInspectionServiceBinding} from '@dancingai/api/binding';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {createContextClient} from '@dancingai/api/context';
import {uploadFixture} from '../service-feedback/upload-fixture.mjs';
import {openLocalFeedbackClient} from '@dancingai/api/local-feedback';
import {openFocusedFeedbackWorkbench} from '../../local/dist/focused/index.js';
import {loadFocusedAssets} from '../../local/dist/focused/assets.js';
import {createServer as createViteServer} from 'vite';
import react from '@vitejs/plugin-react';
import {dancingAI} from '@dancingai/vite-plugin';
import {chromium} from '@playwright/test';
const serviceCandidate=process.env.SERVICE_CANDIDATE,localCandidate=process.env.LOCAL_CANDIDATE;
if(!serviceCandidate?.startsWith('/')||!localCandidate?.startsWith('/'))throw Error('Select absolute isolated service/local candidates');
const address=Object.values(networkInterfaces()).flat().find(v=>v?.family==='IPv4'&&!v.internal)?.address??'127.0.0.1';
const retained=process.env.REUSE_PREVIEW_STATE?JSON.parse(await readFile(process.env.REUSE_PREVIEW_STATE,'utf8')):undefined;
const runtimePort=Number(process.env.RUNTIME_PORT??6201),runtimeOrigin=`http://127.0.0.1:${runtimePort}`;
const port=Number(process.env.PREVIEW_PORT??6199),origin=`http://${address}:${port}`,root=retained?.root??await mkdtemp(join(tmpdir(),'workbench-redesign-product-'));
const serviceRoot=join(root,'service'),sourceRoot=join(root,'source'),readonlyRoot=join(root,'reference');
if(!retained){
for(const dir of [serviceRoot,sourceRoot,readonlyRoot])await mkdir(dir);
await mkdir(join(serviceRoot,'annotations'));await mkdir(join(serviceRoot,'contexts'));
await writeFile(join(sourceRoot,'review.md'),'# Workbench review\n\nThis is an actual file in the isolated product preview.\n\nReview source, discuss the feedback, then save against its original version.\n');
await writeFile(join(readonlyRoot,'reference.md'),'# Read-only reference\n\nThis configured Source cannot be saved by the browser.\n');
}
const owner=await createFeedback({storage:{kind:'files'},cwd:serviceRoot,workspaceRoot:serviceRoot,configFile:false});
const service=await createInspectionServiceBinding({mount:{publicOrigin:origin,basePath:'/dancingai/'},server:{id:'assembly-service',name:'Workbench 隔离验收服务'},feedback:{kind:'borrowed',owner,space:{id:'assembly',name:'正式组装验收',directory:'annotations',contextDirectory:'contexts'}},inspection:{kind:'local',projectId:'assembly-project'},allowedOrigins:[runtimeOrigin],access:{mode:'public',async authenticate(){return{id:'assembly-user',displayName:'隔离工作区用户'};},async authorize(){return{read:true,create:true,reply:true,setStatus:true};}},workbench:{kind:'directory',directory:serviceCandidate}});
const readonly=await createInspectionServiceBinding({mount:{publicOrigin:origin,basePath:'/readonly/'},server:{id:'assembly-service',name:'Workbench 只读准入'},feedback:{kind:'borrowed',owner,space:{id:'assembly',name:'正式组装验收',directory:'annotations',contextDirectory:'contexts'}},access:{mode:'public',async authenticate(){return{id:'assembly-reader',displayName:'只读身份'};},async authorize(){return{read:true,create:false,reply:false,setStatus:false};}},workbench:{kind:'directory',directory:serviceCandidate}});
const server=createServer((req,res)=>{void(async()=>{if(await service.handleRequest(req,res)||await readonly.handleRequest(req,res))return;if(req.url==='/'){res.writeHead(302,{location:'/dancingai/ui/#/overview?space=assembly'}).end();return;}res.writeHead(404).end();})().catch(e=>{console.error(e);if(!res.headersSent)res.writeHead(500);res.end();});});
server.on('upgrade',(req,socket,head)=>{if(!service.handleUpgrade(req,socket,head))socket.destroy();});
await new Promise(r=>server.listen(port,'0.0.0.0',r));
const vite=await createViteServer({root:resolve('workbench/test/investigation/fixture'),configFile:false,plugins:[dancingAI({endpoint:service.endpoint}),react()],resolve:{dedupe:['react','react-dom']},server:{host:'127.0.0.1',port:runtimePort,strictPort:true,fs:{allow:[resolve('.')]}}});await vite.listen();
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const target=await browser.newPage({viewport:{width:1050,height:800}});await target.goto(runtimeOrigin);await target.getByRole('heading',{name:'Investigation sample'}).waitFor();
const capturedAt=new Date().toISOString(),snapshot=await target.locator('main').evaluate((node,capturedAt)=>({kind:'element',basis:'dom-derived',page:{url:location.href,title:document.title},capturedAt,element:{tag:node.tagName.toLowerCase(),text:node.innerText},children:[...node.children].slice(0,10).map(n=>({tag:n.tagName.toLowerCase(),text:(n.textContent??'').slice(0,256)})),rect:node.getBoundingClientRect().toJSON(),viewport:{width:innerWidth,height:innerHeight,scrollX,scrollY},locators:[{kind:'css',value:'main',matches:document.querySelectorAll('main').length}],gaps:['DOM capture; source and Runtime state were not retained']}),capturedAt);
const screenshot=await target.screenshot();
const client=await openFeedbackClient({endpoint:service.endpoint,serverId:'assembly-service'}),feedbackIds=retained?.feedbackIds??[];
const file={spaceId:'assembly',name:'actual-page.png',mediaType:'image/png',bytes:screenshot};
const image=retained?undefined:await uploadFixture(client,{...file,requestId:'preview-context-image',purpose:'context-image'});
const context=retained?{result:{state:'saved',reference:retained.context}}:await createContextClient({endpoint:service.endpoint,headers:{origin}}).importCapture({capture:{snapshot,visual:[{role:'page',basis:'dom-derived',capturedAt,mediaType:'image/png',...image}]}});
if(context.result.state!=='saved')throw Error(JSON.stringify(context));
const attachment=retained?undefined:await uploadFixture(client,{...file,requestId:'preview-feedback-attachment'});
const titles=['为页面图片补充可读名称','核对组件宽度变化后的布局','保留人工核对的依据','确认回复与普通状态分别记录','核对文件来源的只读边界','阅读原采集与当前连接的差异'];
if(!retained)for(const [index,title]of titles.entries()){const result=await client.createFeedback({spaceId:'assembly',requestId:'preview-feedback-'+index,title,body:index===0?'原页面的图片未提供 alt 属性。\n\n请对照保存的 DOM 现场与原图，确认图片是否传达业务信息，并说明合适的文字替代。\n\n处理声明完成后，由人独立对照原要求与处理依据作出复核。':`${title}。\n\n这是通过正式 API 写入隔离文件 provider 的工作记录，可实际回复、报告处理与复核。`,target:{kind:'url',ref:runtimeOrigin+'/'},contextRefs:[{markerId:1,reference:context.result.reference}],...(index===0?{attachmentRefs:[attachment]}:{})});if(result.state!=='saved')throw Error(JSON.stringify(result));feedbackIds.push(result.feedbackId);}
// Explicitly selected original producer bytes are read-only test input, never product defaults.
// Provenance: local/test/fixtures/original-focused/manifest.json, recorded 2026-10-10T17:28:42.234Z.
const original=resolve('workbench/local/test/fixtures/original-focused'),expected=JSON.parse(await readFile(join(original,'expected.json'),'utf8'));
const originalPlan=JSON.parse(await readFile(join(original,'journal',expected.known+'.native.json'),'utf8'));
const historyRoot=join(root,'closed-history'),recoveryRoot=join(root,'closed-actions');if(!retained){await cp(join(original,'store'),historyRoot,{recursive:true});await cp(join(original,'journal'),recoveryRoot,{recursive:true});}
const local=await openFocusedFeedbackWorkbench({port:process.env.LOCAL_PORT?Number(process.env.LOCAL_PORT):retained?Number(new URL(retained.local).port):0,roots:[{directory:sourceRoot,label:'评审文件',writable:true},{directory:readonlyRoot,label:'只读参考',writable:false}],sources:[{id:'review',label:'评审文件',directory:sourceRoot,writable:true},{id:'reference',label:'只读参考',directory:readonlyRoot,writable:false}],history:[{sourceId:'original-copy',backend:'sqlite',dataDirectory:historyRoot,projectId:expected.f.scope.projectId}],recovery:[{sourceId:'original-actions',directory:recoveryRoot,target:{backend:originalPlan.location.backend,dataDir:originalPlan.location.dataDir,projectId:originalPlan.scope.projectId,actor:originalPlan.scope.actor},historySourceId:'original-copy'}],assets:await loadFocusedAssets(localCandidate)});
const conn=await openLocalFeedbackClient({origin:local.address,clientOrigin:local.address}),localClient=await conn.bind({rootId:conn.session.roots.find(r=>r.workspace===sourceRoot).rootId,directory:'.'});
const localFeedback=retained?{state:'saved',address:retained.localFeedback}:await localClient.createAnnotation({requestId:'preview-local-feedback',content:'请核对 review.md 的原文，保留草稿并完成评审。\n\n回复与处理说明应独立保留，固定交接必须读取当时内容。',target:{kind:'file',ref:'review.md'}});if(localFeedback.state!=='saved')throw Error(JSON.stringify(localFeedback));
await localClient.revoke({});
const state={pid:process.pid,root,service:origin+'/dancingai/ui/',readonly:origin+'/readonly/ui/',endpoint:service.endpoint,local:local.address,runtime:runtimeOrigin,sourceRoot,readonlyRoot,feedbackIds,localFeedback:localFeedback.address,context:context.result.reference,history:expected.packet,historyProject:expected.f.scope.projectId,historyInput:{kind:"selected-closed-original",manifest:"workbench/local/test/fixtures/original-focused/manifest.json",recordedAt:"2026-10-10T17:28:42.234Z",readOnly:true},serviceCandidate,localCandidate};
await writeFile(process.env.PREVIEW_STATE??'/tmp/workbench-redesign-nime-preview.json',JSON.stringify(state,null,2));console.log(JSON.stringify(state,null,2));
let closing;async function close(){if(closing)return closing;closing=(async()=>{await browser.close();await vite.close();await local.close();await service.close();await readonly.close();await owner.close();await new Promise(r=>server.close(r));})();return closing;}
process.once('SIGINT',()=>void close());process.once('SIGTERM',()=>void close());
