/** Native common handles over real DOM/Notes and borrowed scene providers, including refusal and lifetime branches. */
import './dom-environment.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createHtmlInspectionProvider} from '@icomment/sources/browser/context';
import {registerCanvasScene} from '@dancingai/inspection/canvas';
import {mountContextComposer} from '../dist/feedback-ui/context-composer/index.js';
import {createPageFeedbackSession} from '../dist/feedback-session/adapter.js';
import {createPageCapabilityHost} from '../dist/client/index.js';
import {publishPageCapabilityClient} from '../dist/client/publication.js';

async function fixture(t, {localReact=false}={}) {
  const dom = new JSDOM('<!doctype html><title>Objects</title><main><button id="subject">Checkout</button></main>', {url:'https://objects.test/'}), document = dom.window.document;
  const before = globalThis.document, beforeWindow=globalThis.window; globalThis.document = document;globalThis.window=dom.window;
  let stored = {revision:0, body:'', references:[], nextId:1};
  const container=document.createElement('div');container.setAttribute('data-dancingai-page-tools','');document.body.append(container);
  const composer = mountContextComposer({document,container,persistence:{async request(input) {if(input.operation !== 'read-draft') stored = {...structuredClone(input.content), revision:stored.revision+1}; return {ok:true,draft:structuredClone(stored)};}}});
  assert.equal(await composer.ready, true);
  const session = createPageFeedbackSession(document,true); session.mount.attach(composer);
  const provider = createHtmlInspectionProvider({document,scopeId:'html-original',isPagePermitted:()=>true,isToolUiTarget:()=>false});
  const panels = Object.fromEntries(['open','focus','select','collapse','startPicking','cancelPicking'].map(name=>[name,async()=>({accepted:true})])); panels.list=async()=>({items:[]});
  const host = createPageCapabilityHost({document,html:()=>provider,runtime:()=>null,notes:session,panels,localReact:()=>localReact});
  const unpublish = publishPageCapabilityClient(document,host);
  t.after(async()=>{unpublish();host.dispose();session.dispose();composer.dispose();await Promise.resolve();provider.dispose();dom.window.close();if(before===undefined)delete globalThis.document;else globalThis.document=before;if(beforeWindow===undefined)delete globalThis.window;else globalThis.window=beforeWindow;});
  return {host,api:dom.window.dancingai.page,document,dom};
}
function scene(document,label,fill='red') {
  const element=document.createElement('canvas');document.body.append(element);let removed=false;
  const node={id:'object-1',label:'Rectangle',type:'Rect',box:{x:10,y:20,width:40,height:30}};
  const adapter={kind:'konva',element,isCurrent:()=>element.isConnected,inventory:()=>({nodes:removed?[]:[node],truncated:false}),read:id=>!removed&&id===node.id?{node,properties:{fill},gaps:[]}:undefined,hitTest:()=>removed?undefined:node.id,screenshot:()=>{throw Error('tainted');}};
  const lease=registerCanvasScene(adapter,{label});
  return {adapter,lease,remove(){removed=true;},dispose(){lease.dispose();element.remove();}};
}
test('one discovery and native invocation chain supplies DOM, Canvas and resource handles',async t=>{
  const {api,host,document,dom}=await fixture(t),canvas=scene(document,'Design');t.after(()=>canvas.dispose());
  assert.equal(dom.window.dancingai.objects,api.objects);
  assert.ok(host.describe({method:'objects.read'}).operations[0].outputSchema);
  const sources=await api.objects.listSources({}),html=sources.items.find(item=>item.source.kind==='html').source;
  const methodIds=new Set(host.describe().operations.map(item=>item.id));assert.ok(sources.items.every(item=>item.methods.every(method=>methodIds.has(method))));
  const result=await host.invoke({method:'objects.query',input:{source:html,selector:'#subject'}}),handle=result.items[0].handle;
  assert.equal(handle.documentId,host.getStatus().documentId);assert.equal((await api.objects.read({handle})).kind,'html');
  const capture=await api.objects.capture({handle,screenshot:false});
  assert.equal((await api.notes.addResource({requestId:'object-material',resource:capture})).state,'accepted');
  assert.equal((await api.notes.flush({requestId:'object-save'})).state,'saved');
  const resources=sources.items.find(item=>item.source.kind==='resource').source;
  const material=(await api.objects.query({source:resources})).items[0];
  assert.equal((await api.objects.read({handle:material.handle})).value.mediaType,'application/json');
  assert.ok(!(await api.objects.describe({handle:material.handle})).methods.includes('objects.capture'));
  await assert.rejects(api.objects.capture({handle:material.handle}),error=>error.code==='UNSUPPORTED');
});
test('equal local IDs in different registered scenes cannot alias and unsupported operations never execute',async t=>{
  const {api,document}=await fixture(t),first=scene(document,'First','red'),second=scene(document,'Second','blue');t.after(()=>{first.dispose();second.dispose();});
  const sources=(await api.objects.listSources({})).items.filter(item=>item.source.kind==='canvas-object');
  const a=(await api.objects.query({source:sources[0].source})).items[0].handle,b=(await api.objects.query({source:sources[1].source})).items[0].handle;
  assert.equal(a.id,b.id);assert.notEqual(a.scopeId,b.scopeId);
  assert.equal((await api.objects.read({handle:a})).value.properties.fill,'red');assert.equal((await api.objects.read({handle:b})).value.properties.fill,'blue');
  assert.equal((await api.objects.getAtPoint({source:sources[1].source,x:20,y:25})).handle.scopeId,b.scopeId);
  assert.equal((await api.objects.getOperations({handle:a})).status,'unsupported');
  await assert.rejects(api.objects.invokeOperation({handle:a,operation:{operationId:'anything',discoveryRevision:'anything',args:[],confirmed:false}}),error=>error.code==='UNSUPPORTED');
  const frozen=await api.objects.capture({handle:a});
  const material=JSON.parse(Buffer.from(frozen.base64,'base64'));assert.deepEqual(material.handle,a);assert.equal(material.observation.properties.fill,'red');assert.ok(frozen.gaps.some(gap=>gap.includes('无法读取')));
  first.remove();await assert.rejects(api.objects.read({handle:a}),error=>error.code==='NOT_FOUND');
  assert.equal((await api.objects.read({handle:b})).value.properties.fill,'blue');
});
test('foreign hosts, unregistration, replacement and asynchronous capture revoke original handles',async t=>{
  const {api,document,dom}=await fixture(t),canvas=scene(document,'Original');t.after(()=>canvas.dispose());
  const source=(await api.objects.listSources({})).items.find(item=>item.source.kind==='canvas-object').source;
  const handle=(await api.objects.query({source})).items[0].handle;
  await assert.rejects(api.objects.read({handle:{...handle,documentId:'foreign'}}),error=>error.code==='STALE_SCOPE');
  let finish;canvas.adapter.screenshot=()=>new Promise(resolve=>{finish=resolve;});
  const pending=api.objects.capture({handle});
  while(!finish)await new Promise(resolve=>setTimeout(resolve,0));
  canvas.lease.dispose();finish('data:image/png;base64,AAAA');
  await assert.rejects(pending,error=>error.code==='STALE_SCOPE');
  const replacement=registerCanvasScene(canvas.adapter);t.after(()=>replacement.dispose());
  assert.notEqual(replacement.scene.id,source.scopeId);
  await assert.rejects(api.objects.query({source}),error=>error.code==='STALE_SCOPE');
  dom.window.history.pushState({},'','/next');await assert.rejects(api.objects.listSources({}));
});
test('native images retain original bytes and refuse missing pixels, unsupported kinds and revoked captures',async t=>{
  const {api,host,document}=await fixture(t,{localReact:true}),canvas=scene(document,'Image');t.after(()=>canvas.dispose());
  const sources=await api.objects.listSources({});assert.equal(sources.items.some(item=>item.source.kind==='local-component'),false);
  const source=sources.items.find(item=>item.source.kind==='canvas-object').source,handle=(await api.objects.query({source})).items[0].handle;
  await assert.rejects(api.objects.captureImage({handle}),error=>error.code==='UNAVAILABLE');
  assert.equal((await api.notes.read({})).content.resources?.length??0,0);
  const base64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=';
  canvas.adapter.screenshot=()=>`data:image/png;base64,${base64}`;
  const image=await host.invoke({method:'objects.captureImage',input:{handle}});
  assert.equal(image.source,'file');assert.equal(image.mediaType,'image/png');assert.equal(image.base64,base64);
  assert.equal((await api.notes.addResource({requestId:'original-image',resource:image})).state,'accepted');
  assert.equal((await api.notes.flush({requestId:'save-image'})).state,'saved');
  const resource=(await api.resources.list({})).items.find(item=>item.mediaType==='image/png');
  assert.equal((await api.resources.readBytes({id:resource.id})).base64,base64);
  const resourceSource=sources.items.find(item=>item.source.kind==='resource').source;
  const material=(await api.objects.query({source:resourceSource})).items[0];
  assert.ok(!(await api.objects.describe({handle:material.handle})).methods.includes('objects.captureImage'));
  await assert.rejects(api.objects.captureImage({handle:material.handle}),error=>error.code==='UNSUPPORTED');
  let finish;canvas.adapter.screenshot=()=>new Promise(resolve=>{finish=resolve;});
  const pending=api.objects.captureImage({handle});while(!finish)await new Promise(resolve=>setTimeout(resolve,0));
  canvas.lease.dispose();finish(`data:image/png;base64,${base64}`);
  await assert.rejects(pending,error=>error.code==='STALE_SCOPE');
});
