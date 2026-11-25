/** @aiPurpose Exercise real Workbench composition and public client with finite schema-checked transport fixtures; no live domain writes. */
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp, readFile, writeFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {chromium, expect} from '@playwright/test';
import {aliases, sourceRoot as root} from './run-unified.mjs';
const temporary=await mkdtemp(join(root,'workbench/test/service-feedback/.unified-browser-'));
const queries={selection:{include:['**'],exclude:[]},complete:true,truncated:false,observation:'database',formats:['database'],omissions:[],ignore:{policy:'none',sources:[]},freshness:'database-read',change_detection:'database'};
const query=items=>({items,coverage:queries,diagnostics:[],relations:{validity:'valid'}});
const discussion=responses=>({record:query([]),responses:query(responses)});
const record=(address,content,title,status='open')=>({address,content,metadata:{schema:'feedback-annotation',title,status,target:{kind:'resource',ref:'https://example.test/'},feedbackService:{contextRefs:[]}}});
const one=record('comments/one #?.yaml','First actionable comment','First comment'),two=record('comments/two.yaml','Second actionable comment','Second comment','addressed');
const response={address:'responses/answer.yaml',content:'Original answer with its own material',metadata:{schema:'feedback-response',reply_to:one.address,author:'Agent',feedbackService:{contextRefs:[]}}};
const review={address:'reviews/group #?.yaml',content:'Theme',metadata:{schema:'feedback-review',title:'Shared theme',members:[one.address,two.address]}};
const summary=(item,schema=item.metadata.schema)=>({kind:'summary',address:item.address,schema,model:'supported',...(item.metadata.title?{title:item.metadata.title}:{}),...(item.metadata.status?{status:item.metadata.status}:{}),omittedFields:[],preview:{text:item.content,truncated:false}});
const relation=(from,to)=>({from:{path:from},relation:'member',to:{path:to},resolution:'resolved',evidence:{source:from,raw:to},depth:0});
const requests=[],receipts=new Map(),uploads=new Map(),errors=[]; let server,browser,page,origin,schemas,protocol;
function submission(input,state='partial') {
  const item=input.conversations[0],key=item.clientId??'0';
  return {serverId:'test-service',spaceId:'space',originalRequest:input,state:'returned',result:{ok:true,value:{requestId:input.requestId,address:'receipts/'+input.requestId,signature:'fixture-only',state,steps:[
    {kind:'annotation',id:key+'/'+(item.comments[0].clientId??'0'),address:'comments/saved.yaml',effect:'saved'},
    {kind:'conversation',id:key,address:item.conversationId??'reviews/saved.yaml',effect:'saved'},
  ]}}};
}
try {
  const schemaFile=join(temporary,'schema.mjs');
  await build({stdin:{contents:"export {feedbackServiceContract} from '@dancingai/api/feedback'; export {SERVICE_PROTOCOL} from '@dancingai/api/service'",resolveDir:root},outfile:schemaFile,bundle:true,format:'esm',platform:'node',alias:aliases,logLevel:'warning'});
  const compiled=await import(pathToFileURL(schemaFile).href); schemas=compiled.feedbackServiceContract; protocol=compiled.SERVICE_PROTOCOL;
  const entry=join(temporary,'entry.tsx');
  await writeFile(entry,`import React,{useSyncExternalStore} from 'react';import{createRoot}from'react-dom/client';import{ServiceBoundary}from'../../../src/service-feedback/admission';import{ServiceWorkbench}from'../../../src/service-feedback/ServiceWorkbench';import'@dancingai/ui/styles.css';function App(){const hash=useSyncExternalStore(f=>{addEventListener('hashchange',f);return()=>removeEventListener('hashchange',f)},()=>location.hash);return <div className="hui-root experience-workbench fixture-workspace"><ServiceBoundary><ServiceWorkbench hash={hash}/></ServiceBoundary></div>}createRoot(document.getElementById('root')!).render(<App/>);`);
  await build({entryPoints:[entry],outfile:join(temporary,'app.js'),bundle:true,platform:'browser',format:'esm',jsx:'automatic',alias:aliases,define:{'import.meta.env.DEV':'false','import.meta.env.DANCINGAI_ENDPOINT':'null'},logLevel:'warning'});
  server=createServer(async(req,res)=>{
    try {
      if(!req.url.startsWith('/api/')) {
        if(req.url==='/app.js'||req.url==='/app.css'){res.setHeader('content-type',req.url.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(join(temporary,req.url.slice(1))));return;}
        const bootstrap={protocol,endpoint:origin+'/',uiBase:'/ui/',server:{id:'test-service',name:'Disposable UI fixture'},profile:'feedback-only',access:{mode:'public'}};
        res.setHeader('content-type','text/html');res.end(`<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"><style>html,body,#root{height:100%;margin:0}.fixture-workspace{height:100dvh;display:flex;flex-direction:column}</style></head><body><div id="root"></div><script type="application/json" id="inspection-service-bootstrap">${JSON.stringify(bootstrap)}</script><script type="module" src="/app.js"></script></body></html>`);return;
      }
      let body='';for await(const part of req)body+=part;
      const method=new URL(req.url,origin).pathname.split('/').at(-1);
      if(method==='attachment-upload'){
        res.setHeader('content-type','application/json');res.setHeader('x-feedback-actor-id','ui-test');
        if(req.method==='GET'){
          const requestId=new URL(req.url,origin).searchParams.get('requestId'),saved=uploads.get(requestId);
          requests.push({method:'attachment-upload-lookup',input:{requestId}});
          res.setHeader('x-feedback-request-id',requestId);
          res.end(JSON.stringify(saved?{state:'found',result:saved}:{state:'not-found'}));return;
        }
        const input=JSON.parse(decodeURIComponent(req.headers['x-feedback-upload']));
        assert.equal(req.headers['content-type'],'application/octet-stream');
        assert.equal(input.byteLength,Buffer.byteLength(body));
        requests.push({method,input});
        const resourceId='resources/uploaded-comment.txt';
        const upload={state:'saved',serverId:'test-service',spaceId:'space',requestId:input.requestId,
          attachment:{resourceId,name:input.name,mediaType:input.mediaType,byteLength:input.byteLength,sha256:input.sha256,
            readUrl:origin+'/api/v1/feedback-service/material?'+new URLSearchParams({resourceId,spaceId:'space'})}};
        uploads.set(input.requestId,upload);res.setHeader('x-feedback-request-id',input.requestId);
        res.end(JSON.stringify({state:'unknown',serverId:upload.serverId,spaceId:upload.spaceId,requestId:upload.requestId}));return;
      }
      const input=body?JSON.parse(body):{},operation=Object.values(schemas).find(item=>item['~orpc'].route.path.endsWith('/'+method));
      assert(operation,'fixture must cover requested public operation '+method);operation['~orpc'].inputSchema.parse(input);requests.push({method,input});
      let output;
      if(method==='discovery')output={protocol,endpoint:origin+'/',profile:'feedback-only',server:{id:'test-service',name:'Disposable UI fixture'},actor:{id:'ui-test'},access:{mode:'public'},spaces:[{id:'space',name:'Test space',capabilities:{create:true,reply:true,setStatus:true,handling:true,observeCurrent:true,attachmentUpload:true}}]};
      else if(method==='conversations')output=query([summary(review)]);
      else if(method==='conversation')output={ok:true,value:{review,members:query([one,two].map((item,position)=>({position,ref:item.address,relation:relation(review.address,item.address),read:{state:'valid',record:item}}))),discussion:discussion([]),progress:{open:1,addressed:1,resolved:0,closed:0,unclassified:0,unavailable:0}}};
      else if(method==='list')output={items:[summary(one),summary(two)],complete:true};
      else if(method==='feedback'||method==='feedback-subject'){
        const item=[one,two,response].find(item=>item.address===input.feedbackId);assert(item,'exact selected Annotation/Response fixture');
        output={serverId:'test-service',spaceId:'space',feedbackId:item.address,record:{state:'valid',record:item},...(method==='feedback'?{discussion:discussion(item===one?[{address:response.address,read:{state:'valid',record:response},replyTo:relation(response.address,one.address)}]:[])}:{}),attachments:{items:item===response?[{ref:'response-material',resourceId:'resources/response.txt',name:'response.txt',mediaType:'text/plain'}]:[],complete:true}};
      }
      else if(method==='attachments') {assert.equal(input.feedbackId,response.address);output={serverId:'test-service',spaceId:'space',feedbackId:response.address,resourceId:input.resourceId,name:'response.txt',mediaType:'text/plain',bytesBase64:'YW5zd2Vy'};}
      else if(method==='feedback-discussion') output={serverId:'test-service',spaceId:'space',feedbackId:input.feedbackId,responses:query(input.feedbackId===one.address?[{address:response.address,read:{state:'valid',record:response},replyTo:relation(response.address,one.address)}]:[])};
      else if(method==='contexts')output={items:[],complete:true,unavailable:0};
      else if(method==='submit') {output=input.conversations[0].conversationId?submission(input,'complete'):{state:'unknown',serverId:'test-service',spaceId:'space',originalRequest:input};receipts.set(input.requestId,submission(input));}
      else if(method==='request')output={state:'found',result:receipts.get(input.requestId)};
      else if(method==='read-handling'||method==='observe-decision')output={ok:false,error:{code:'not_found',message:'Fixture has no handling history',address:one.address}};
      else throw Error('Unimplemented fixture operation '+method);
      operation['~orpc'].outputSchema.parse(output);
      res.setHeader('content-type','application/json');res.setHeader('x-feedback-actor-id','ui-test');if(input.requestId)res.setHeader('x-feedback-request-id',input.requestId);res.end(JSON.stringify(output));
    }catch(error){errors.push(String(error));res.statusCode=500;res.end(JSON.stringify({error:String(error)}));}
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
  page=await browser.newPage({viewport:{width:1440,height:900}});page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/ui/');
  await page.getByRole('button',{name:'Shared theme',exact:false}).click();
  await expect(page.getByLabel('会话内评论')).toHaveValue(one.address);
  await page.getByRole('textbox',{name:'回复原意见',exact:true}).fill('Retained comment-one draft');
  await page.getByLabel('会话内评论').selectOption(two.address);await expect(page.getByRole('region',{name:'原反馈要求'})).toContainText('Second actionable comment');
  await page.getByRole('textbox',{name:'回复原意见',exact:true}).fill('Retained comment-two draft');
  await page.getByLabel('会话内评论').selectOption(one.address);await expect(page.getByRole('textbox',{name:'回复原意见',exact:true})).toHaveValue('Retained comment-one draft');
  await page.getByText('此回复的原材料',{exact:true}).click();
  await expect(page.getByText('response.txt',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'读取材料',exact:true}).click();
  await expect.poll(()=>requests.filter(item=>item.method==='attachments').length).toBe(1);
  await page.getByRole('button',{name:'处理与人工核对',exact:true}).click();await page.getByRole('button',{name:'读取核对依据',exact:true}).click();await expect.poll(()=>requests.filter(item=>item.method==='observe-decision').length).toBeGreaterThan(0);await page.keyboard.press('Escape');
  if(process.env.WORKBENCH_FEEDBACK_EVIDENCE)await page.screenshot({path:join(process.env.WORKBENCH_FEEDBACK_EVIDENCE,'wide.png')});
  await page.setViewportSize({width:390,height:844});
  await expect(page.getByLabel('会话内评论')).toBeVisible();await expect(page.getByRole('textbox',{name:'回复原意见',exact:true})).toHaveValue('Retained comment-one draft');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'narrow document fits');
  await page.locator('.hui-subject-body').evaluate(node=>{node.scrollTop=0});
  if(process.env.WORKBENCH_FEEDBACK_EVIDENCE)await page.screenshot({path:join(process.env.WORKBENCH_FEEDBACK_EVIDENCE,'narrow.png')});
  await page.getByRole('button',{name:'新建会话',exact:true}).click();
  const compose=page.getByRole('dialog',{name:'新建反馈会话',exact:true});
  await compose.getByLabel('会话标题（可选）').fill('First created theme');await compose.getByLabel('评论正文',{exact:true}).fill('First independent comment');
  await compose.getByRole('button',{name:'添加评论',exact:true}).click();
  await compose.getByLabel('评论正文',{exact:true}).fill('Temporary text while reading optional material');
  await compose.getByText('目标与材料 · 0',{exact:true}).click();
  await compose.getByLabel('此评论的附件',{exact:true}).setInputFiles({name:'only-this-comment.txt',mimeType:'text/plain',buffer:Buffer.from('original material')});
  assert.equal(requests.filter(item=>item.method==='attachment-upload').length,0,'picking a file stays in the draft');
  await compose.getByRole('button',{name:'关闭',exact:true}).last().click();
  await page.evaluate(()=>location.hash='#/feedback?space=space');
  await page.getByRole('button',{name:'新建会话',exact:true}).click();
  await compose.getByLabel('编辑评论',{exact:true}).selectOption({index:1});
  await compose.getByText('目标与材料 · 1',{exact:true}).click();
  await expect(compose.getByText('only-this-comment.txt',{exact:true})).toBeVisible();
  await compose.getByLabel('评论正文',{exact:true}).fill('');
  await compose.getByRole('button',{name:'添加会话',exact:true}).click();
  await compose.getByLabel('会话标题（可选）').fill('Second created theme');await compose.getByLabel('评论正文',{exact:true}).fill('Third independent comment');
  await compose.getByRole('button',{name:'提交全部会话',exact:true}).click();
  await expect(compose.getByRole('button',{name:'核对原上传',exact:true})).toBeVisible();
  assert.equal(requests.filter(item=>item.method==='submit').length,0);
  await compose.getByRole('button',{name:'核对原上传',exact:true}).click();
  await expect(compose.getByRole('button',{name:'提交全部会话',exact:true})).toBeEnabled();
  assert.equal(requests.filter(item=>item.method==='submit').length,0,'receipt lookup never submits automatically');
  await compose.getByRole('button',{name:'提交全部会话',exact:true}).click();await expect(compose).toContainText('结果未知');
  const batch=requests.find(item=>item.method==='submit').input;assert.equal(batch.conversations.length,2);assert.equal(batch.conversations[0].comments.length,2);assert.equal(batch.conversations[0].comments[1].body,'');assert.equal(requests.find(item=>item.method==='attachment-upload').input.name,'only-this-comment.txt');assert.deepEqual(batch.conversations[0].comments[1].attachmentRefs,[{resourceId:'resources/uploaded-comment.txt'}]);assert.equal(batch.conversations[0].comments[0].attachmentRefs,undefined);
  assert.equal(requests.filter(item=>item.method==='attachment-upload').length,1);
  await expect(compose.getByRole('button',{name:'提交全部会话',exact:true})).toBeDisabled();
  await compose.getByRole('button',{name:'关闭',exact:true}).last().click();
  await page.evaluate(()=>location.hash='#/recovery?space=space');
  await page.getByRole('button',{name:/会话批量提交原请求/}).click();
  await page.getByRole('button',{name:'核对原请求回执',exact:true}).click();await expect(page.getByText('partial',{exact:true}).last()).toBeVisible();
  await page.evaluate(hash=>location.hash=hash,'#/feedback?'+new URLSearchParams({space:'space',conversation:review.address,feedback:one.address}));
  await page.getByRole('button',{name:'新建会话',exact:true}).click();await expect(compose).toContainText('部分保存');await expect(compose.getByRole('button',{name:'提交全部会话',exact:true})).toBeDisabled();
  await compose.getByRole('button',{name:'关闭',exact:true}).last().click();
  assert.equal(requests.filter(item=>item.method==='submit').length,1,'unknown/partial never dispatches again');
  await page.getByRole('button',{name:'追加评论',exact:true}).click();
  const append=page.getByRole('dialog',{name:'向此会话追加评论',exact:true});await append.getByLabel('评论正文',{exact:true}).fill('Append to original conversation');
  await append.getByRole('button',{name:'追加全部评论',exact:true}).click();await expect(append).toContainText('全部保存');
  assert.equal(requests.filter(item=>item.method==='submit')[1].input.conversations[0].conversationId,review.address);
  await append.getByRole('button',{name:'关闭',exact:true}).last().click();
  await page.evaluate(hash=>location.hash=hash,'#/feedback?'+new URLSearchParams({space:'space',feedback:two.address}));
  await expect(page.getByRole('textbox',{name:'回复原意见',exact:true})).toHaveValue('Retained comment-two draft');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({status:'pass',checks:['authoritative group and ordered independent comments','per-comment drafts and legacy link retention','Response-owned material read','existing handling binding','390px composition','pending file read survives navigation and blocks submission','two conversations / three comments / material-only comment / one submit','unknown→recovery→partial without replay','append through same public API'],limits:['Schema-checked finite transport fixtures; no real provider or cross-product acceptance','No claim of visual screenshot review']},null,2));
} catch(error) {console.error(JSON.stringify({errors,requests:requests.map(item=>({method:item.method,identity:item.input.feedbackId??item.input.conversationId??item.input.requestId})),body:(await page?.locator('body').innerText().catch(()=>'' ))?.slice(0,5000)},null,2));throw error;} finally {await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));await rm(temporary,{recursive:true,force:true});}
