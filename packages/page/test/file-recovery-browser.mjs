/** Actual Page feedback history with a disposable tab journal and a client that records every effect. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require = createRequire(new URL('../package.json', import.meta.url));
const {build} = require('esbuild'), {chromium} = require('playwright');
const {outputFiles} = await build({stdin:{contents:`
import {createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {localFeedbackConversationIntent} from '@dancingai/api/local-feedback';
import {FeedbackPanel} from './src/context-workspace/feedback-panel.js';
import {createPageFileFeedbackController} from './src/file-feedback/controller.js';
import {installStyles} from '@dancingai/ui/styles';
installStyles(document);
const container=document.querySelector('main'), root=createRoot(container);
const binding={rootId:'root', instanceId:'instance', bindingId:'grant', directory:'.', writable:true, document:{documentId:'original',url:location.href}};
const scope={rootId:binding.rootId,instanceId:binding.instanceId,directory:binding.directory,document:binding.document};
const key='dancingai.page-tools.file-attempt:/fixture/.:/page';
const snapshot={annotation:'',task:'idle'}, noop=()=>{}, subscribe=()=>noop, draft={getReferenceImageDrafts:()=>[]}, adapter={getSnapshot:()=>snapshot,subscribe};
const calls=[];
let failLookup=false;
const count = name => async input => {calls.push([name,input]); if(name==='lookup'&&failLookup) throw Error('read failed'); return null;};
const options={client:{binding,lookupSubmission:count('lookup'),submitConversations:count('submitConversation'),save:count('save'),submitFeedback:count('submitSingle')},root:{rootId:'root',workspace:'/fixture',label:'Fixture',writable:true},isCurrent:()=>true,subscribe};
const composer={current:null};
let current;
window.fixture={
 key,calls,failLookup(){failLookup=true;},
 async native(foreign=false){
  const intent=await localFeedbackConversationIntent({requestId:'current-native',conversations:[{
   id:'conversation-0',annotations:[{id:'comment-0',draft:{content:'Native original',metadata:{schema:'feedback-annotation',status:'open',target:{kind:'directory',ref:'.'}}}}],
  }]});
  return JSON.stringify({kind:'conversation',requestId:intent.requestId,startedAt:'2026-11-24T00:00:00Z',state:'pending',intent,scope:foreign?{...scope,rootId:'foreign'}:scope});
 },
 mount(raw){
  sessionStorage.setItem(key,raw);
  sessionStorage.setItem('unrelated-connection-settings','NEVER_EXPORT_SETTINGS');
  current?.dispose();
  current=createPageFileFeedbackController(options,document,draft);
  return new Promise(resolve => root.render(createElement(FeedbackPanel,{key:raw,options:{document,role:'subject'},controller:draft,adapter,fileFeedback:current,composer,open:true,saved:null,onMounted:value=>{if(value)value.ready.then(resolve);},onBrowse:noop,onClose:noop})));
 },
 async trySubmit(){return current.submitComposition({body:'Must not send',references:[],nextId:1});},
 recover:()=>current.recoverComposition(),
 phase:()=>current.getSnapshot().phase,
};
`,resolveDir:fileURLToPath(new URL('..',import.meta.url)),loader:'ts'},bundle:true,write:false,format:'iife',platform:'browser',target:'chrome120'});
const server = createServer((req,res) => {
  if (req.url === '/fixture.js') {res.setHeader('content-type','text/javascript');res.end(outputFiles[0].contents);}
  else {res.setHeader('content-type','text/html');res.end('<!doctype html><meta charset="utf-8"><main></main><script src="/fixture.js"></script>');}
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE??'/usr/bin/google-chrome',args:['--no-sandbox']});
  const page = await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/page`);
  await page.waitForFunction(()=>!!window.fixture);
  const legacy = ' { "requestId": "original-id", "startedAt": "2020-01-01", "state": "pending", "address": "old.yaml#comments/c100", "source": "/old/page", "intent": { "requestId":"original-id", "content":"原稿内容", "materials":[{"base64":"aGk="}] } }\n';
  const oldNative = await page.evaluate(async()=>{const v=JSON.parse(await window.fixture.native());delete v.scope;delete v.kind;return JSON.stringify(v);});
  const single = JSON.stringify({requestId:'single-current',startedAt:'2026-11-24T00:00:00Z',state:'unknown',address:'single.yaml#comments/c1',intent:{requestId:'single-current',content:'Current single',observation:{capturedAt:'2026-11-24T00:00:00Z',selection:{}}}});
  const cases = [
    {name:'Legacy original retains its ID, text, address, provenance and bytes',raw:legacy,text:'原稿内容'},
    {name:'Malformed JSON is downloadable without a lookup',raw:'{ broken JSON\n'},
    {name:'Empty retained value cannot be replaced or interpreted as absence',raw:''},
    {name:'Foreign native scope is downloadable without a lookup',raw:await page.evaluate(()=>window.fixture.native(true))},
    {name:'Unscoped historical native attempt cannot guess its Document grant',raw:oldNative},
    {name:'Current single intent keeps exact text and address without native lookup',raw:single,text:'Current single'},
  ];
  async function open(raw) {
    assert.equal(await page.evaluate(value=>window.fixture.mount(value),raw),true);
    await page.getByRole('button',{name:'反馈记录',exact:true}).click();
    await page.getByRole('region',{name:'文件保存结果'}).waitFor();
    assert.equal(await page.evaluate(()=>window.fixture.phase()),'unknown');
  }
  async function verifyDownload(raw) {
    const waiting = page.waitForEvent('download');
    await page.getByRole('button',{name:'下载原请求记录',exact:true}).click();
    assert.deepEqual(await readFile(await (await waiting).path()),Buffer.from(raw));
    assert.equal(await page.evaluate(()=>sessionStorage.getItem(window.fixture.key)),raw);
  }
  for (const item of cases) {
    await open(item.raw);
    if (item.text) await page.getByText(item.text,{exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'核对原请求',exact:true}).count(),0);
    await verifyDownload(item.raw);
    assert.equal((await page.evaluate(()=>window.fixture.recover())).state,'unknown');
    assert.equal((await page.evaluate(()=>window.fixture.trySubmit())).state,'unknown');
  }
  const native = await page.evaluate(()=>window.fixture.native());
  await open(native);
  await page.getByRole('button',{name:'核对原请求',exact:true}).click();
  await page.getByText(/尚未找到原请求/).waitFor();
  assert.equal((await page.evaluate(()=>window.fixture.trySubmit())).state,'unknown');
  await verifyDownload(native);
  assert.deepEqual(await page.evaluate(()=>window.fixture.calls),[['lookup',{requestId:'current-native'}]]);
  await page.evaluate(()=>window.fixture.failLookup());
  await page.getByRole('button',{name:'核对原请求',exact:true}).click();
  await page.getByText(/原请求暂不可读/).waitFor();
  assert.equal((await page.evaluate(()=>window.fixture.trySubmit())).state,'unknown');
  assert.equal(await page.evaluate(()=>sessionStorage.getItem(window.fixture.key)),native);
  assert.deepEqual(await page.evaluate(()=>window.fixture.calls),[['lookup',{requestId:'current-native'}],['lookup',{requestId:'current-native'}]]);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({checks:[...cases.map(item=>item.name),'Exact-scope current native GUI uses only the original lookup; no receipt or read failure does not admit retries','Zero submission calls during all recovery actions']},null,2));
} finally {
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
