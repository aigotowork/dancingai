/** Contract regression against the isolated public Feedback UI candidate. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const require = createRequire(new URL('../../package.json', import.meta.url));
const {JSDOM} = require('jsdom');
const candidate = resolve(process.env.LIGHTWEIGHT_CANDIDATE ?? new URL('../../.artifacts/runs/agentation-lightweight', import.meta.url).pathname);
const {mountContextComposer} = await import(pathToFileURL(candidate + '/feedback-ui/context-composer/index.js'));
const snapshot = {kind:'element',basis:'dom-derived',page:{url:'https://example.test/',title:'Example'},capturedAt:'2026-11-11T08:00:00Z',element:{tag:'button',text:'Save'},children:[],viewport:{width:1440,height:1000,scrollX:0,scrollY:0},gaps:[],locators:[]};
async function setup(t, extra = {}) {
  const dom = new JSDOM('<button>Business</button>',{url:'https://example.test/'}), document = dom.window.document;
  const original = globalThis.document; globalThis.document = document;
  let draft = {revision:0,body:'',references:[],nextId:1}; const requests=[];
  const composer=mountContextComposer({document,presentation:'inline',persistence:{async request(input) {requests.push(input);if(input.operation==='read-draft')return {ok:true,draft:structuredClone(draft)};draft={...structuredClone(input.content),revision:draft.revision+1};return {ok:true,draft:structuredClone(draft)};}},...extra});
  t.after(()=>{composer.dispose();dom.window.close();if(original===undefined)delete globalThis.document;else globalThis.document=original;});
  assert(await composer.ready); const host=document.querySelector('[data-harness-page-context]'), root=host.shadowRoot, body=root.querySelector('textarea[aria-label="反馈正文"]');
  const edit=value=>{body.value=value;body.dispatchEvent(new dom.window.Event('input'));};
  return {composer,dom,document,host,root,body,requests,edit};
}
test('presentation round trip retains the editor, caret, frozen references and draft owner',async t=>{
 const ui=await setup(t);ui.edit('Comment');ui.body.setSelectionRange(7,7);ui.body.dispatchEvent(new ui.dom.window.Event('blur'));assert(ui.composer.addLocalCapture({snapshot}));const content=ui.composer.getContent();ui.body.focus();
 ui.composer.setPresentation('standard');assert.equal(ui.root.querySelector('[aria-label="反馈正文"]'),ui.body);assert.equal(ui.root.querySelector('.composer-more'),null);
 ui.composer.setPresentation('inline');assert.equal(ui.root.querySelector('[aria-label="反馈正文"]'),ui.body);assert.deepEqual(ui.composer.getContent(),content);assert.equal(ui.requests.length,1);
 assert.equal(ui.root.querySelector('.composer-more').open,false);assert(ui.root.querySelector('.composer-more [aria-label="位置引用"]'));assert(await ui.composer.flush());assert.equal(ui.requests.length,2);
});
test('unknown submission survives presentation changes and cannot dispatch again',async t=>{
 let count=0;const ui=await setup(t,{submission:{async submit(){count++;return {state:'unknown',message:'Reply lost; inspect original attempt'};}}});ui.edit('Keep original request');
 const submit=[...ui.root.querySelectorAll('button')].find(el=>el.textContent==='提交反馈');submit.click();await new Promise(resolve=>setTimeout(resolve,0));assert.equal(count,1);assert(submit.disabled);
 ui.composer.setPresentation('standard');ui.composer.setPresentation('inline');submit.click();assert.equal(count,1);assert.match(ui.root.querySelector('[aria-label="提交结果"]').textContent,/Reply lost/);assert.equal(ui.composer.getContent().body,'Keep original request');assert.equal(await ui.composer.flush(),false);
});
test('Escape respects composition and closes supporting disclosure before the editor',async t=>{
 let closed=0;const ui=await setup(t,{onClose(){closed++;}});const more=ui.root.querySelector('.composer-more');more.open=true;
 ui.body.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown',{key:'Escape',isComposing:true,bubbles:true}));assert.equal(closed,0);
 more.querySelector('summary').dispatchEvent(new ui.dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));assert.equal(more.open,false);assert.equal(closed,0);
 ui.body.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));assert.equal(closed,1);
});
test('submit waits for the original local write and blocks duplicate dispatch during preparation',async t=>{
 let release,dispatches=0,saved={revision:0,body:'',references:[],nextId:1};
 const ui=await setup(t,{persistence:{async request(message){if(message.operation==='read-draft')return {ok:true,draft:structuredClone(saved)};await new Promise(resolve=>{release=resolve;});saved={...structuredClone(message.content),revision:saved.revision+1};return {ok:true,draft:structuredClone(saved)};}},submission:{async submit(content){dispatches++;assert.equal(saved.body,content.body);return {state:'saved',serverId:'server',spaceId:'space',feedbackId:'feedback'};}}});
 ui.edit('Must survive immediate reload');const submit=[...ui.root.querySelectorAll('button')].find(el=>el.textContent==='提交反馈');submit.click();submit.click();await new Promise(resolve=>setTimeout(resolve,0));assert.equal(dispatches,0);assert(submit.disabled);assert(ui.body.disabled);assert.equal(await ui.composer.flush(),false);
 release();for(let count=0;count<20&&dispatches===0;count++)await new Promise(resolve=>setTimeout(resolve,0));assert.equal(dispatches,1);assert.equal(saved.body,'Must survive immediate reload');assert.equal(ui.body.value,saved.body);
});
test('inline Add uses the native idea collection and prepares one next draft',async t=>{
 const {mountIdeasWorkspace,createMemoryIdeaStore}=await import(pathToFileURL(candidate+'/feedback-ui/ideas/index.js'));
 const dom=new JSDOM('<div id="mount"></div>',{url:'https://example.test/'}),document=dom.window.document,previous=globalThis.document;globalThis.document=document;
 const ideas=createMemoryIdeaStore();let closed=0;
 const workspace=mountIdeasWorkspace({document,container:document.querySelector('#mount'),presentation:'inline',ideas,persistence:{async request(){return {ok:true,draft:{revision:0,body:'',references:[],nextId:1}};}},onClose(){closed++;}});
 t.after(()=>{workspace.dispose();dom.window.close();if(previous===undefined)delete globalThis.document;else globalThis.document=previous;});assert(await workspace.ready);
 const ideasRoot=document.querySelector('[data-harness-ideas]').shadowRoot,editorRoot=()=>ideasRoot.querySelector('[data-harness-page-context]').shadowRoot;
 const body=editorRoot().querySelector('[aria-label="反馈正文"]');body.value='One local comment';body.dispatchEvent(new dom.window.Event('input'));
 assert.equal(ideasRoot.querySelector('.ideas-heading').hidden,true);
 const add=[...editorRoot().querySelectorAll('button')].find(button=>button.textContent==='添加');add.click();add.click();
 for(let count=0;count<30&&closed===0;count++)await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(closed,1);assert.equal(workspace.getContent().body,'');
 const library=await ideas.request({operation:'read-library'});assert(library.ok);assert.equal(library.library.ideas.filter(idea=>idea.content.body==='One local comment').length,1);assert.equal(library.library.ideas.length,2);
 assert(await workspace.showLibrary());assert.equal(ideasRoot.querySelector('.ideas-heading').hidden,false);
});
