import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
const bootstrap = new JSDOM('<!doctype html>', {url: 'https://example.test/'});
const initialWindow = globalThis.window, initialDocument = globalThis.document;
globalThis.window = bootstrap.window; globalThis.document = bootstrap.window.document;
const {mountIdeasWorkspace, createIdeaStore, createMemoryIdeaStore, filteredIdeas, relatedTo} = await import('../../../dist/feedback-ui/ideas/index.js');
after(async () => {
  await new Promise(resolve => setImmediate(resolve)); bootstrap.window.close();
  if (initialWindow === undefined) delete globalThis.window; else globalThis.window = initialWindow;
  if (initialDocument === undefined) delete globalThis.document; else globalThis.document = initialDocument;
});

const empty = () => ({revision: 0, body: '', references: [], nextId: 1});
const entry = (id, body, host = 'example.test', tags = []) => ({id, tags, source: {url: 'https://' + host + '/design', title: 'Design'}, createdAt: '2026-11-10T12:00:00Z', updatedAt: '2026-11-10T12:00:00Z', content: {...empty(), body}});
const library = ideas => ({version: 1, revision: 0, ideas});
const snapshot = () => ({kind: 'element', basis: 'dom-derived', page: {url: 'https://example.test/design', title: 'Design'}, element: {tag: 'button', text: 'Save'}, locators: []});
const settle = async () => {for (let i = 0; i < 3; i++) await new Promise(resolve => setImmediate(resolve));};
async function setup(t, options = {}) {
  const dom = new JSDOM('<p>Design</p>', {url: 'https://example.test/design'});
  const previous = globalThis.document, previousWindow = globalThis.window;
  globalThis.document = dom.window.document; globalThis.window = dom.window;
  const store = options.store ?? createMemoryIdeaStore();
  if (options.entries) assert.equal((await store.request({operation: 'write-library', expectedRevision: 0, library: library(options.entries)})).ok, true);
  const legacy = {...empty(), body: options.legacy ?? ''};
  const copies = [];
  const workspace = mountIdeasWorkspace({document: dom.window.document, ideas: store,
    persistence: {async request(input) {assert.equal(input.operation, 'read-draft'); return {ok: true, draft: structuredClone(legacy)};}},
    copyText: async value => {copies.push(value);}, ...options.callbacks});
  t.after(async () => {
    workspace.dispose(); await settle(); dom.window.close();
    if (previous === undefined) delete globalThis.document; else globalThis.document = previous;
    if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;
  });
  const ready = await workspace.ready;
  const root = dom.window.document.querySelector('[data-harness-ideas]').shadowRoot;
  assert.equal(ready, true, root.querySelector('[role="status"]').textContent);
  const button = label => [...root.querySelectorAll('button')].find(node => node.getAttribute('aria-label') === label || node.textContent === label);
  const composerRoot = () => root.querySelector('[data-harness-page-context]').shadowRoot;
  const edit = value => {const body = composerRoot().querySelector('[aria-label="反馈正文"]'); body.value = value; body.dispatchEvent(new dom.window.Event('input'));};
  const record = async value => {button('新建草稿').click(); await settle(); edit(value); assert.equal(await workspace.flush(), true); button('反馈记录').click(); await settle();};
  button('反馈记录').click(); await settle();
  const stored = async () => {const reply = await store.request({operation:'read-library'}); assert.equal(reply.ok, true); return reply.library;};
  return {dom, root, workspace, store, copies, button, composerRoot, edit, record, stored, legacy};
}

test('CAS rejects stale writers and unreadable libraries are preserved', async () => {
  let state;
  const store = createIdeaStore({async read() {return state;}, async write(next) {state = structuredClone(next);}});
  const original = library([entry('one', 'first')]);
  const replies = await Promise.all([store.request({operation:'write-library', expectedRevision:0, library:original}), store.request({operation:'write-library', expectedRevision:0, library:library([entry('two','second')])})]);
  assert.equal(replies[0].ok, true); assert.equal(replies[1].conflict, true); assert.equal(state.ideas[0].id, 'one');
  state = {version:42, precious:'keep'};
  assert.equal((await store.request({operation:'write-library', expectedRevision:0, library:original})).ok, false);
  assert.deepEqual(state, {version:42, precious:'keep'});
});

test('site filtering uses hostname, preserves original source and combines search with tags', () => {
  const outside = entry('outside', 'Notebook', 'other.test', ['灵感']);
  outside.content.references = [{id:1,context:snapshot()}]; outside.content.nextId=2;
  assert.equal(relatedTo(outside,'example.test'), true);
  const values = library([entry('one','A warmer button','example.test',['反馈','灵感']),entry('two','Other','elsewhere.test'),outside]);
  assert.deepEqual(filteredIdeas(values,{host:'example.test',all:false,search:'warmer',tag:'灵感'}).map(i=>i.id),['one']);
  assert.equal(filteredIdeas(values,{host:'example.test',all:true,search:'',tag:''}).length,3);
  assert.equal(outside.source.url,'https://other.test/design');
});

test('legacy adoption is non-destructive; independent new ideas preserve earlier entries', async t => {
  const ui = await setup(t, {legacy:'Original draft'});
  assert.equal(ui.legacy.body,'Original draft');
  assert.equal((await ui.stored()).ideas[0].source,undefined);
  assert.equal(ui.root.querySelector('.ideas-scope button:last-child').getAttribute('aria-pressed'),'true');
  await ui.record('An inspiration'); await ui.record('A task');
  assert.equal((await ui.stored()).ideas.filter(i=>i.content.body).length,3);
  ui.button('新建草稿').click(); await settle(); ui.edit('Fourth idea');
  ui.button('反馈记录').click(); await settle();
  assert.deepEqual(new Set((await ui.stored()).ideas.map(i=>i.content.body)),new Set(['Original draft','An inspiration','A task','Fourth idea']));
  assert.equal(ui.root.querySelectorAll('.ideas-row').length,4);
});

test('explicit history overlay keeps the same composer, draft and references', async t => {
  const ui=await setup(t); ui.button('关闭反馈记录').click();
  const composer=ui.composerRoot(); ui.edit('First line\nSecond line');
  assert.equal(ui.workspace.addReference(snapshot()),true);const before=ui.workspace.getContent();
  assert.equal(ui.root.querySelector('.ideas-library').hidden, true);
  ui.button('反馈记录').click();await settle();
  assert.equal(ui.root.querySelector('.ideas-library').hidden, false);
  assert.equal(ui.root.querySelector('.ideas-editor').hidden, false);
  ui.button('关闭反馈记录').click();
  assert.equal(ui.root.querySelector('.ideas-library').hidden, true);
  assert.equal(ui.button('草稿').getAttribute('aria-selected'),'true');
  assert.equal(ui.composerRoot(),composer);assert.deepEqual(ui.workspace.getContent(),before);assert.equal(ui.workspace.getContent().references.length,1);
});

test('each idea owns its tags and references; copy includes unsaved text and source materials', async t => {
  const ui=await setup(t,{entries:[entry('one','First'),entry('two','Second')],callbacks:{publishMaterials:async materials=>materials.map((item,index)=>({...item,readUrl:`https://service.test/material/${index}`}))}});
  ui.root.querySelector('.ideas-row-open').click(); await settle();
  const input=ui.composerRoot().querySelector('[aria-label="添加草稿标签"]'); input.value='灵感'; input.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true})); await settle();
  assert.equal(ui.workspace.addReference(snapshot()),true); ui.edit('Latest [#1]');
  ui.composerRoot().querySelector('[aria-label="复制给 AI"]').click(); await settle();
  assert.match(ui.copies[0],/#灵感/); assert.match(ui.copies[0],/Latest/); assert.match(ui.copies[0],/Save/);
  ui.button('反馈记录').click(); await settle();
  const saved=await ui.stored(); assert.deepEqual(saved.ideas.find(i=>i.id==='one').tags,['灵感']); assert.equal(saved.ideas.find(i=>i.id==='two').content.references.length,0);
});

test('scope, search and scroll survive opening a foreign idea; its creation source is unchanged',async t=>{
  const ui=await setup(t,{entries:[entry('foreign','External idea','other.test'),entry('local','Local idea')]});
  ui.button('全部草稿  2').click();
  const search=ui.root.querySelector('[aria-label="搜索草稿"]');search.value='External';search.dispatchEvent(new ui.dom.window.Event('input'));
  ui.root.querySelector('.ideas-list').scrollTop=70;ui.root.querySelector('.ideas-row-open').click();await settle();
  ui.edit('Changed external');ui.button('反馈记录').click();await settle();
  assert.equal(search.value,'External');assert.equal(ui.root.querySelector('.ideas-list').scrollTop,70);
  assert.equal((await ui.stored()).ideas.find(i=>i.id==='foreign').source.url,'https://other.test/design');
});

test('write conflict keeps edited content available and current copying does not depend on saving',async t=>{
  const ui=await setup(t,{entries:[entry('one','Original')]});ui.root.querySelector('.ideas-row-open').click();await settle();
  const remote=await ui.stored();remote.ideas[0].content.body='Changed elsewhere';
  assert.equal((await ui.store.request({operation:'write-library',expectedRevision:remote.revision,library:remote})).ok,true);
  ui.edit('Keep my latest words');assert.equal(await ui.workspace.flush(),false);
  ui.button('反馈记录').click();await settle();assert.equal(ui.workspace.getContent().body,'Keep my latest words');
  ui.composerRoot().querySelector('[aria-label="复制给 AI"]').click();await settle();assert.match(ui.copies[0],/Keep my latest words/);
  assert.equal((await ui.stored()).ideas[0].content.body,'Changed elsewhere');
  [...ui.composerRoot().querySelectorAll('button')].find(button=>button.textContent==='加载最新草稿').click();await settle();assert.equal(ui.workspace.getContent().body,'Keep my latest words');
  ui.button('舍弃未保存修改并加载').click();await settle();assert.equal(ui.workspace.getContent().body,'Changed elsewhere');
});

test('exit flush drains both pending and newer edits after the workspace DOM is disposed',async t=>{
  const backing=createMemoryIdeaStore();let delay=false,release;
  const store={async request(input){if(delay && input.operation==='write-library'){delay=false;await new Promise(resolve=>{release=resolve;});}return backing.request(input);}};
  const ui=await setup(t,{store,entries:[entry('one','Original')]});ui.root.querySelector('.ideas-row-open').click();await settle();
  delay=true;ui.edit('Pending');const flushing=ui.workspace.flush();await settle();ui.edit('Final edit');ui.workspace.dispose();release();await flushing;await settle();
  assert.equal((await backing.request({operation:'read-library'})).library.ideas[0].content.body,'Final edit');
});

test('unknown host submission blocks switching but permits individual copies',async t=>{
  const ui=await setup(t,{entries:[entry('one','Original')],callbacks:{canSwitch:()=>false}});
  ui.button('新建草稿').click();await settle();assert.equal((await ui.stored()).ideas.length,1);
  ui.composerRoot().querySelector('[aria-label="复制给 AI"]').click();await settle();assert.match(ui.copies[0],/Original/);
});

test('a capture opened from a previous idea cannot land on the newly selected idea',async t=>{
  const ui=await setup(t,{entries:[entry('one','First'),entry('two','Second')],callbacks:{publishMaterials:async materials=>materials.map((item,index)=>({...item,readUrl:`https://service.test/material/${index}`}))},callbacks:{onBrowse:()=>{}}});
  ui.root.querySelector('.ideas-row-open').click();await settle();
  [...ui.composerRoot().querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='添加上下文').click();await settle();
  ui.button('反馈记录').click();await settle();ui.root.querySelectorAll('.ideas-row-open')[1].click();await settle();
  assert.equal(await ui.workspace.addCapture({snapshot:snapshot()}),false);assert.equal(ui.workspace.getContent().references.length,0);
});

test('disposing during a hanging initial read resolves readiness without creating records',async()=>{
  const dom=new JSDOM('<p>Page</p>',{url:'https://example.test/'}),previous=globalThis.document;globalThis.document=dom.window.document;
  let release,writes=0;
  const workspace=mountIdeasWorkspace({document:dom.window.document,ideas:{request:input=>{if(input.operation==='write-library')writes++;return new Promise(resolve=>{release=resolve;});}},persistence:{request:async()=>({ok:true,draft:empty()})}});
  workspace.dispose();assert.equal(await workspace.ready,false);release({ok:true,library:library([])});await settle();assert.equal(writes,0);dom.window.close();if(previous===undefined)delete globalThis.document;else globalThis.document=previous;
});

test('ordinary HTTP crypto without randomUUID still records independent IDs',async t=>{
  const ui=await setup(t);Object.defineProperty(ui.dom.window.crypto,'randomUUID',{configurable:true,value:undefined});
  await ui.record('One');await ui.record('Two');const saved=await ui.stored();assert.equal(new Set(saved.ideas.map(i=>i.id)).size,saved.ideas.length);
});

test('switching away and back preserves the consumed successful draft until explicit new prose',async t=>{
  let dispatched=0;const ui=await setup(t,{entries:[entry('one','Original'),entry('two','Other')],callbacks:{submission:{async submit(){dispatched++;return {state:'saved',address:'original-feedback'};}}}});
  ui.root.querySelector('.ideas-row-open').click();await settle();
  const submit=()=>[...ui.composerRoot().querySelectorAll('button')].find(b=>b.textContent==='提交反馈').click();
  submit();await settle();assert.equal(dispatched,1);
  assert.equal(ui.workspace.getContent().body, '');
  ui.button('反馈记录').click();await settle();ui.root.querySelector('.ideas-row-open').click();await settle();
  // The original consumed idea is empty and therefore omitted from visual summaries.
  const current = await ui.workspace.api.library.list({});
  assert.equal((await ui.workspace.api.library.open({requestId: 'reopen-consumed', id: 'one', expectedRevision: current.revision})).state, 'saved');
  submit();await settle();assert.equal(dispatched,1);ui.edit('Explicitly changed');submit();await settle();assert.equal(dispatched,2);
});

test('transaction storage keeps validation and CAS in the original store and waits for commit',async()=>{
  let state=null,queue=Promise.resolve(),commit;
  const storage={transact(decide){const next=queue.then(async()=>{const decision=decide(state);if(decision.write){await new Promise(resolve=>{commit=resolve;});state=structuredClone(decision.write);}return decision.result;});queue=next;return next;}};
  const one=createIdeaStore(storage),two=createIdeaStore(storage);
  let completed=false;const first=one.request({operation:'write-library',expectedRevision:0,library:library([entry('one','First')])}).then(reply=>{completed=true;return reply;});
  const second=two.request({operation:'write-library',expectedRevision:0,library:library([entry('two','Second')])});
  await settle();assert.equal(completed,false);assert.equal(state,null);commit();
  assert.equal((await first).ok,true);assert.equal((await second).conflict,true);assert.equal(state.ideas[0].id,'one');
  state={version:42,precious:'keep'};assert.equal((await one.request({operation:'read-library'})).ok,false);assert.deepEqual(state,{version:42,precious:'keep'});
});

test('optional tags reuse presets and old free tags; removing one does not maintain a global catalogue',async t=>{
  const ui=await setup(t,{entries:[entry('one','First','example.test',['old custom']),entry('two','Second','example.test',['old custom'])]});
  ui.root.querySelector('.ideas-row-open').click();await settle();
  const root=ui.composerRoot(),tags=root.querySelector('.ideas-tags');assert.equal(tags.open,false);
  tags.open=true;const select=root.querySelector('[aria-label="选择草稿标签"]');
  assert.ok([...select.options].some(option=>option.value==='反馈'));
  select.value='反馈';select.dispatchEvent(new ui.dom.window.Event('change',{bubbles:true}));await settle();
  root.querySelector('[aria-label="移除标签 old custom"]').click();await settle();
  assert.deepEqual((await ui.stored()).ideas.find(i=>i.id==='one').tags,['反馈']);
  assert.deepEqual((await ui.stored()).ideas.find(i=>i.id==='two').tags,['old custom']);
  assert.ok([...root.querySelector('[aria-label="选择草稿标签"]').options].some(option=>option.value==='old custom'));
  const input=root.querySelector('[aria-label="添加草稿标签"]');input.value='  ';input.dispatchEvent(new ui.dom.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await settle();
  assert.deepEqual((await ui.stored()).ideas.find(i=>i.id==='one').tags,['反馈']);
  ui.button('反馈记录').click();await settle();const filter=ui.root.querySelector('[aria-label="按标签筛选"]');filter.value='反馈';filter.dispatchEvent(new ui.dom.window.Event('change'));
  assert.equal(ui.root.querySelectorAll('.ideas-row').length,1);assert.match(ui.root.querySelector('.ideas-row-title').textContent,/First/);
});

test('workspace owns one new-Idea control while the original editor keeps export and copy',async t=>{
  const ui=await setup(t,{entries:[entry('one','Keep original')]});ui.button('关闭反馈记录').click();
  const header=ui.root.querySelector('[aria-label="新建草稿"]');
  assert.equal(header.hidden,false);assert.equal(ui.composerRoot().querySelector('[aria-label="新建草稿"]').hidden,true);
  assert.equal(ui.composerRoot().querySelector('[aria-label="下载上下文 JSON"]').hidden,false);
  ui.button('新建草稿').click();await settle();ui.edit('Independent record');assert.equal(await ui.workspace.flush(),true);
  assert.deepEqual(new Set((await ui.stored()).ideas.map(idea=>idea.content.body)),new Set(['Keep original','Independent record']));
});

test('composed Escape closes the active local disclosure before the original composer or outer host',async t=>{
  let closed=0;const ui=await setup(t,{entries:[entry('one','Original')],callbacks:{onClose:()=>{closed++;}}});
  const host=ui.dom.window.document.querySelector('[data-harness-ideas]'),escaped=[];
  ui.dom.window.document.addEventListener('keydown',event=>{if(event.key==='Escape')escaped.push(event);});
  ui.button('关闭反馈记录').click();ui.edit('Current unsaved words');assert.equal(ui.workspace.addReference(snapshot()),true);
  const before=ui.workspace.getContent(),root=ui.composerRoot();
  const escape=node=>{const event=new ui.dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,composed:true,cancelable:true});node.dispatchEvent(event);return event;};
  for(const selector of ['.ideas-tags','.ideas-source']){
    const disclosure=root.querySelector(selector),summary=disclosure.querySelector('summary');disclosure.open=true;
    const target=disclosure.querySelector('input')??summary;target.focus();
    assert.equal(escape(target).defaultPrevented,true);assert.equal(disclosure.open,false);
    assert.equal(root.activeElement,summary);assert.equal(host.hidden,false);assert.equal(closed,0);
    assert.deepEqual(ui.workspace.getContent(),before);assert.equal(escaped.length,0);
  }
  ui.button('反馈记录').click();await settle();
  const filter=ui.root.querySelector('.ideas-filter');filter.open=true;const select=filter.querySelector('select');select.focus();
  assert.equal(escape(select).defaultPrevented,true);assert.equal(filter.open,false);
  assert.equal(ui.root.activeElement,filter.querySelector('summary'));assert.equal(host.hidden,false);assert.equal(closed,0);assert.equal(escaped.length,0);
  ui.button('关闭反馈记录').click();const body=root.querySelector('[aria-label="反馈正文"]');body.focus();
  escape(body);assert.equal(host.hidden,true);assert.equal(closed,1);assert.equal(escaped.length,0);
  ui.workspace.show();assert.equal(host.hidden,false);assert.deepEqual(ui.workspace.getContent(),before);
});

test('selected Ideas submit together through one host call and retained comments remain searchable', async t => {
  const first = entry('one', 'Current comment');
  first.content.comments = [{id: 'original', body: 'Earlier independent opinion', references: [], nextId: 1}];
  const second = entry('two', 'Second topic');
  const calls = [];
  const ui = await setup(t, {entries: [first, second], callbacks: {submission: {submit: async () => {throw Error('Single dispatch must not run');}, submitMany: async contents => {calls.push(structuredClone(contents)); return {state: 'saved', address: 'batch-test'};}}}});
  const search = ui.root.querySelector('[aria-label="搜索草稿"]');
  search.value = 'Earlier independent'; search.dispatchEvent(new ui.dom.window.Event('input'));
  assert.equal(ui.root.querySelectorAll('.ideas-row').length, 1);
  search.value = ''; search.dispatchEvent(new ui.dom.window.Event('input'));
  for (const checkbox of ui.root.querySelectorAll('.ideas-row-select')) checkbox.click();
  assert.equal(ui.button('发送所选草稿').disabled, false);
  ui.button('发送所选草稿').click(); await settle();
  assert.equal(calls.length, 1); assert.equal(calls[0].length, 2);
  assert.equal(calls[0][0].comments[0].body, 'Earlier independent opinion');
  assert.equal(calls[0][1].body, 'Second topic');
  assert((await ui.stored()).ideas.every(item => !item.content.body && !item.content.comments));
  assert.equal(ui.root.querySelectorAll('.ideas-row').length, 0);
  assert.equal(ui.button('发送所选草稿').disabled, true);
});

test('the active editor presents one recovery control for its original single-conversation request', async t => {
  let original, changed, calls = 0;
  const ui = await setup(t, {entries: [entry('one', 'Original comment')], callbacks: {submission: {
    readOriginal: () => original, subscribe(listener) {changed = listener; return () => {};},
    async submit(content) {
      calls++; const result = {state: 'unknown', message: 'Response body was lost'};
      original = {content, contents: [content], result}; changed(); return result;
    },
    async recover() {return {state: 'saved', address: 'original-annotation'};},
  }}});
  ui.button('关闭反馈记录').click();
  const api = ui.workspace.api, expected = (await api.read({})).version;
  assert.equal((await api.submission.submit({requestId: 'single-original', expected})).state, 'unknown');
  assert.equal(ui.root.querySelector('.ideas-batch-feedback').hidden, true);
  assert.equal(ui.composerRoot().querySelector('[aria-label="提交结果"]').textContent.includes('Response body was lost'), true);
  assert.equal((await api.submission.recover({requestId: 'read-original'})).state, 'saved');
  assert.equal(calls, 1);
});

test('records switch between local drafts and sent feedback without replacing the editor or accepting late reads', async t => {
  let finishRead, readSignal;
  const ui = await setup(t, {entries: [entry('one', 'Unsent original')], callbacks: {submission: {
    history: {async list() {return {items: [{id: 'sent', title: 'Retained feedback', preview: 'Service record'}], complete: true};}, read(id, signal) {assert.equal(id, 'sent'); readSignal = signal; return new Promise(resolve => {finishRead = resolve;});}},
    async submit() {throw Error('Reading must not submit');},
  }}});
  ui.button('关闭反馈记录').click(); const editor = ui.composerRoot(); ui.edit('New local words');
  assert.equal(ui.workspace.addReference(snapshot()), true); const before = ui.workspace.getContent();
  ui.button('反馈记录').click(); await settle(); ui.button('已发送').click(); await settle();
  ui.root.querySelector('.composer-history-row').click(); await settle();
  ui.button('关闭反馈记录').dispatchEvent(new ui.dom.window.KeyboardEvent('keydown', {key: 'Escape', bubbles: true})); await settle();
  assert.equal(readSignal.aborted, true); finishRead({text: 'Late service text'}); await settle();
  assert.equal(ui.root.querySelector('[aria-label="已发送反馈正文"]'), null);
  assert.equal(ui.composerRoot(), editor); assert.deepEqual(ui.workspace.getContent(), before);
  assert.equal(ui.composerRoot().querySelector('.composer-history-trigger'), null);
});

test('draft and disconnected sent empty states do not imply local drafts were sent', async t => {
  const ui = await setup(t);
  assert.match(ui.root.querySelector('.ideas-list').textContent, /暂无草稿/);
  ui.button('已发送').click(); await settle();
  assert.match(ui.root.querySelector('#feedback-sent').textContent, /连接反馈服务后/);
  assert.equal((await ui.stored()).ideas.length, 1);
});

test('unknown batch retains drafts and successful original recovery consumes their exact submitted versions once', async t => {
  let calls = 0, consumed = 0;
  const ui = await setup(t, {entries: [entry('one', 'First'), entry('two', 'Second')], callbacks: {submission: {
    async submit() {throw Error('No single dispatch');}, async submitMany() {calls++; return {state: 'unknown', message: 'Lost response'};}, async recover() {return {state: 'saved', address: 'original-batch'};},
    onConsumed() {consumed++;},
  }}});
  for (const checkbox of ui.root.querySelectorAll('.ideas-row-select')) checkbox.click();
  assert.equal(ui.button('发送所选草稿').disabled, false);
  const state = await ui.workspace.api.library.list({});
  assert.equal((await ui.workspace.api.library.submit({requestId: 'batch', ids: ['one','two'], expectedRevision: state.revision})).state, 'unknown');
  assert.deepEqual((await ui.stored()).ideas.map(item => item.content.body), ['First','Second']);
  assert.equal((await ui.workspace.api.submission.recover({requestId: 'lookup'})).state, 'saved');
  assert((await ui.stored()).ideas.every(item => !item.content.body)); assert.equal(calls, 1);
  assert.equal(consumed, 1);
  assert.equal(ui.button('发送所选草稿').disabled, true);
  assert.match(ui.root.textContent, /已选 0 份草稿/);
});

test('confirmed batch cannot clear another tab’s newer draft when local consumption CAS conflicts', async t => {
  let release;
  const ui = await setup(t, {entries: [entry('one', 'Submitted version')], callbacks: {submission: {
    async submit() {throw Error('No single dispatch');}, submitMany() {return new Promise(resolve => {release = resolve;});},
  }}});
  const state = await ui.workspace.api.library.list({});
  const sent = ui.workspace.api.library.submit({requestId: 'batch', ids: ['one'], expectedRevision: state.revision}); await settle();
  const updated = await ui.stored(); updated.ideas[0].content.body = 'Newer words from another tab'; updated.ideas[0].content.revision++;
  assert((await ui.store.request({operation: 'write-library', expectedRevision: updated.revision, library: updated})).ok);
  release({state: 'saved', address: 'confirmed'}); assert.equal((await sent).state, 'saved');
  assert.equal((await ui.stored()).ideas[0].content.body, 'Newer words from another tab');
  assert.equal(await ui.workspace.flush(), false);
});
