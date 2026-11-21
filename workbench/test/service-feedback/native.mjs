/** Current NativeInspection UI against canonical createHostedApi + disposable SQLite; Runtime relay is explicitly synthetic. */
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm, symlink} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {chromium, expect as baseExpect} from '@playwright/test';
const expect = baseExpect.configure({timeout:20000});
import {RPC_METHODS, PROTOCOL_VERSION} from '@dancingai/inspection-contracts/protocol';
import {requireArtifact} from '../../../../.tools/common-development/artifacts/input.mjs';
const candidate = requireArtifact('WORKBENCH_CANDIDATE',['index.html']), evidence = process.env.WORKBENCH_SERVICE_EVIDENCE;
const product = requireArtifact('WORKBENCH_NATIVE_PRODUCT',['package.json','node_modules/@dancingai/hosted-api/package.json']);
const require = createRequire(join(product,'package.json'));
const {WebSocket} = require('ws');
if (!evidence?.startsWith('/')) throw Error('Absolute fresh WORKBENCH_SERVICE_EVIDENCE required');
await mkdir(evidence); const root = await mkdtemp(join(tmpdir(),'unified-native-workbench-'));
let host, seed, browser, page, runtime; const errors=[], journal=[], checks=[];
const secrets = new Set(['feedback-only']);
function redactEvidence(value) {
  if (typeof value === 'string') {for (const secret of secrets) if (secret) value=value.replaceAll(secret,'[redacted]');return value;}
  if (Array.isArray(value)) return value.map(redactEvidence);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,/^(token|ticket|operatorSecret|authorization|password)$/i.test(key)?'[redacted]':redactEvidence(item)]));
  return value;
}
async function capture(name) {await page.screenshot({path:join(evidence,name+'.png')});await writeFile(join(evidence,name+'.json'),JSON.stringify(redactEvidence({aria:await page.locator('body').ariaSnapshot(),geometry:await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth})),journal}),null,2));}
async function rpc(socket,method,params) {const id=crypto.randomUUID(); return new Promise((done,fail)=>{const timer=setTimeout(()=>fail(Error('Synthetic Runtime deadline')),5000); const receive=data=>{const value=JSON.parse(String(data));if(value.id!==id)return;clearTimeout(timer);socket.off('message',receive);value.ok?done(value.result):fail(Error(JSON.stringify(value.error)));};socket.on('message',receive);socket.send(JSON.stringify({id,type:'request',method,params}));});}
try {
  const reservation=createServer(); reservation.listen(0,'127.0.0.1'); await once(reservation,'listening'); const port=reservation.address().port;await new Promise(done=>reservation.close(done)); const origin='http://127.0.0.1:'+port;
  // Only a task-owned import entry borrows the explicitly prepared product's public package graph.
  await symlink(join(product,'node_modules'),join(root,'node_modules'),'dir');
  const imports=join(root,'public-hosted-imports.mjs');
  await writeFile(imports,'export {createHostedApi} from "@dancingai/api/hosted"; export {createServerServiceFoundation,createSqliteRepositories,migrateSqliteRepositories} from "@dancingai/api/inspection/node";');
  const {createHostedApi,createServerServiceFoundation,createSqliteRepositories,migrateSqliteRepositories}=await import(pathToFileURL(imports).href);
  const operatorSecret='task-only-native-operator-secret-kept-on-server';secrets.add(operatorSecret);
  const filename=join(root,'native.sqlite');await migrateSqliteRepositories({filename});
  const foundation=()=>({repositories:createSqliteRepositories({filename}),operatorSecret});
  seed=createServerServiceFoundation(foundation());await seed.open();
  const operator=seed.authenticateOperator(operatorSecret);
  const actual=await seed.projects.create(operator,{mutationId:'actual',name:'实际应用项目',allowedOrigins:[origin]});
  const scope=await seed.forProject(operator,actual.id);
  const review=await seed.reviews.create(scope,{mutationId:'review',label:'原保存的应用 Review'});
  const viewer=await seed.auth.createCredential(scope,{issuanceId:'viewer',principalId:'task-viewer',preset:'viewer'});
  const producer=await seed.auth.createCredential(scope,{issuanceId:'runtime',principalId:'task-runtime',preset:'runtime'});
  secrets.add(viewer.token);secrets.add(producer.token);
  await seed.dispose();seed=undefined;
  const workspaceRoot=join(root,'empty-target');await mkdir(workspaceRoot);
  host=await createHostedApi({host:'127.0.0.1',port,publicOrigin:origin,logger(){},
    inspection:{mode:'hosted',profile:'durable-v1',foundation:foundation()},
    projects:[{projectId:actual.id,database:join(root,'feedback.sqlite'),workspaceRoot}],
    portable:{server:{id:'native-service',name:'同源原生服务'},projectId:actual.id,
      space:{id:'development',name:'原 development 范围',directory:'annotations'},allowedOrigins:[origin],
      access:{mode:'token',actor:{id:'service:feedback-test'},token:'feedback-only'}},
    workbench:{directory:candidate}});
  assert.equal(host.url,origin);
  // A labelled synthetic peer supplies a finite canonical tree, never a claim of observing a real application.
  const ticketReply=await fetch(origin+'/api/v1/connection-tickets',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+producer.token,origin},body:JSON.stringify({id:'runtime-ticket',type:'request',method:RPC_METHODS.issueConnectionTicket,params:{role:'runtime',profile:'durable-v1',projectId:actual.id,reviewSessionId:review.id,origin}})});
  const ticket=(await ticketReply.json()).result;secrets.add(ticket.ticket);
  runtime=new WebSocket(origin.replace('http:','ws:')+'/runtime',{origin});await once(runtime,'open');await rpc(runtime,RPC_METHODS.authenticate,{protocolVersion:PROTOCOL_VERSION,profile:'durable-v1',role:'runtime',ticket:ticket.ticket});
  await rpc(runtime,RPC_METHODS.registerAuthenticatedRuntime,{protocolVersion:PROTOCOL_VERSION,role:'runtime',appName:'Synthetic application witness'});
  runtime.on('message',data=>{const request=JSON.parse(String(data));if(request.type!=='request')return; let result;
    if(request.method===RPC_METHODS.getRuntimeInfo)result={protocolVersion:PROTOCOL_VERSION,appName:'Synthetic application witness',componentCount:1,capabilities:['component-index']};
    else if(request.method===RPC_METHODS.getPageSnapshot)result={components:[{id:'component:sample',displayName:'SyntheticSample',useSiteId:'dus_'+'a'.repeat(32),childCount:0,flags:{hasState:false,hasOperations:false},lastSeenAt:1}],capturedAt:1,truncated:false};
    else return;runtime.send(JSON.stringify({id:request.id,type:'response',ok:true,result}));});
  browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});page=await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));page.on('websocket',socket=>socket.on('framesent',event=>{try{journal.push(redactEvidence(JSON.parse(String(event.payload))));}catch{}}));
  await page.goto(origin);await page.getByLabel('Feedback 访问令牌').fill('feedback-only');await page.getByRole('button',{name:'连接',exact:true}).click();await expect(page.getByRole('heading',{name:'反馈',exact:true})).toBeVisible();await expect(page.getByText('专用入口',{exact:true})).toHaveCount(0);
  await page.getByRole('navigation',{name:'主要工作'}).getByRole('link',{name:'检查',exact:true}).click();await page.getByRole('button',{name:'连接检查',exact:true}).click();await expect(page.getByRole('alert')).toContainText('独立的原生项目凭据');assert(!journal.some(call=>call.method===RPC_METHODS.authenticate));
  await page.getByLabel('原生项目凭据').fill(viewer.token);await page.getByRole('button',{name:'连接检查',exact:true}).click();await expect(page.getByLabel('在线页面').locator('option')).toHaveCount(2);
  await page.getByLabel('在线页面').selectOption({label:'Synthetic application witness · /'});await expect(page.getByRole('complementary',{name:'组件导航'})).toBeVisible();await page.getByRole('button',{name:/刷新组件|Refresh/}).first().click();await expect(page.getByRole('treeitem',{name:/SyntheticSample/})).toBeVisible();await capture('native-live-wide');
  checks.push('Same-origin portable token never used for tickets; one mapped native project + own credential discovers its real relay session and shared Investigation workspace');
  await page.getByRole('link',{name:'保存的 Review / Issue'}).click();await expect(page.getByRole('heading',{name:'Review History',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:/原保存的应用 Review/})).toBeVisible();await capture('native-history-wide');
  await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:/原保存的应用 Review/}).click();await expect(page.getByRole('heading',{name:'Retained Issues'})).toBeVisible();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await capture('native-history-narrow');
  assert(!journal.some(call=>call.method===RPC_METHODS.invokeComponentOperation));assert.deepEqual(errors,[]);checks.push('Public authenticated history mounts in common shell independent of online selection; narrow Review navigation fits, reads never invoke');
  await writeFile(join(evidence,'result.json'),JSON.stringify({status:'pass',candidate,product,host:'canonical createHostedApi',checks,limits:['Synthetic Runtime is a wire fixture; no claim of actual xsaas page integration','Task-only SQLite authority and Feedback store in an explicitly prepared product graph; no production operation'],cleanup:'All owned processes/providers/temp data closed in finally'},null,2));console.log(JSON.stringify({evidence,checks},null,2));
}catch(error){if(page){await capture('failure').catch(()=>{});await writeFile(join(evidence,'failure.txt'),redactEvidence(String(error)+'\n'+errors.join('\n')+'\n'+await page.locator('body').innerText().catch(()=>'')));}throw error;}
finally {runtime?.terminate();await browser?.close();await host?.close();await seed?.dispose();await rm(root,{recursive:true,force:true});}
