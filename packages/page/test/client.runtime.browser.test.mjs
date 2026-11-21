/** Agent-consumer paths over real HTTP/WebSockets, original Runtime, React refs, stores and Notes. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {startAgentApp} from './agent-server.mjs';
import {preflightBrowserExecutable} from '../../../scripts/browser-executable.mjs';

async function ready(page) {
  await page.waitForFunction(() => window.dancingai?.page?.describe({method:'runtime.getInfo'}).operations[0]?.availability.status === 'available' && window.dancingai?.runtime?.components.list()?.records.some(item => item.displayName === 'CounterPanel'), null, {timeout:30000});
}
async function call(page, method, params) {return page.evaluate(async ({method, params}) => {const api = window.dancingai.page, {sessionId} = await api.runtime.getInfo({}); return api.invoke({method:'runtime.rpc.' + method, input:{sessionId, params}});}, {method, params});}

test('real Runtime exploration, state/layout, public operations, Notes and replaced scopes', {timeout:120000}, async t => {
  const fixture = await startAgentApp(); t.after(() => fixture.close());
  const browser = await chromium.launch({headless:true, executablePath:await preflightBrowserExecutable(), args:['--no-sandbox']}); t.after(() => browser.close());
  const context = await browser.newContext(), page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(fixture.url); await ready(page);
  const info = await page.evaluate(() => window.dancingai.page.runtime.getInfo({}));
  await page.waitForFunction(async()=> (await window.dancingai.page.objects.listSources({})).items.filter(item=>item.source.kind==='canvas-object').length===4);
  const objectSources = await page.evaluate(()=>window.dancingai.page.objects.listSources({}));
  assert.deepEqual(objectSources.items.filter(item=>item.source.kind==='canvas-object').map(item=>item.library).sort(),['fabric','konva','pixi','three']);
  assert.equal(objectSources.items.some(item=>item.source.kind==='local-component'),false);
  assert.ok(objectSources.items.some(item=>item.source.kind==='component'));assert.ok(objectSources.items.some(item=>item.source.kind==='state-source'));
  const methods = await page.evaluate(() => window.dancingai.page.describe({method:'runtime.rpc.get_layout_relations'}));
  assert.equal(methods.operations[0].availability.status, 'available'); assert.ok(methods.operations[0].inputSchema);
  const candidates = await call(page, 'search_components', {text:'CounterPanel', limit:20}); assert.equal(candidates.components.length, 2);
  const identified = [];
  for (const component of candidates.components) {
    const operations = await call(page, 'get_component_operations', {componentId:component.id});
    const operation = operations.operations.find(item => item.name === 'getSnapshot'); assert.ok(operation);
    const result = await call(page, 'invoke_component_operation', {componentId:component.id, operationId:operation.id, discoveryRevision:operations.revision, args:[], confirmed:false, initiator:'ai'});
    assert.equal(result.status, 'succeeded'); identified.push({component, snapshot:result.value});
  }
  const primary = identified.find(item => item.snapshot.label === '主面板'), secondary = identified.find(item => item.snapshot.label === '对照面板'); assert.ok(primary && secondary);
  const unified = await page.evaluate(async ({sources,componentId})=>{
    const api=window.dancingai.page, source=sources.items.find(item=>item.source.kind==='component').source;
    const component=(await api.objects.query({source,text:'CounterPanel'})).items.find(item=>item.handle.id===componentId);
    const observation=await api.objects.read({handle:component.handle});
    const operations=await api.objects.getOperations({handle:component.handle});
    const htmlSource=sources.items.find(item=>item.source.kind==='html').source;
    const html=(await api.objects.query({source:htmlSource,selector:'article[aria-label="主面板"]'})).items[0];
    const stateSource=sources.items.find(item=>item.source.kind==='state-source').source;
    const stores=await api.objects.query({source:stateSource});
    const state=await api.objects.read({handle:stores.items.find(item=>item.label==='主面板状态').handle});
    return {component,observation,operations,html,state};
  },{sources:objectSources,componentId:primary.component.id});
  assert.equal(unified.observation.kind,'component');assert.equal(unified.state.value.value.count,2);assert.equal(unified.operations.status,'supported');
  const canvasEvidence=[];
  for(const source of objectSources.items.filter(item=>item.source.kind==='canvas-object')) {
    const evidence=await page.evaluate(async source=>{
      const api=window.dancingai.page,listing=await api.objects.query({source:source.source});
      const object=listing.items.find(item=>source.library==='fabric'?item.type.toLowerCase()==='rect':item.label==='Canvas rectangle');
      const descriptor=await api.objects.describe({handle:object.handle});
      const {box}=object;
      const hit=await api.objects.getAtPoint({source:source.source,x:box.x+box.width/2,y:box.y+box.height/2});
      const read=await api.objects.read({handle:object.handle}),operations=await api.objects.getOperations({handle:object.handle});
      const capture=await api.objects.capture({handle:object.handle});
      const snapshot=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(capture.base64),char=>char.charCodeAt(0))));
      const added=await api.notes.addResource({requestId:source.source.sourceId+'-capture',resource:capture});
      const image=await api.invoke({method:'objects.captureImage',input:{handle:object.handle}});
      const imageAdded=await api.notes.addResource({requestId:source.source.sourceId+'-image',resource:image});
      const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(image.base64),char=>char.charCodeAt(0))],{type:image.mediaType}));
      const decoded=document.createElement('canvas');decoded.width=bitmap.width;decoded.height=bitmap.height;
      const pixels=decoded.getContext('2d');pixels.drawImage(bitmap,0,0);bitmap.close();
      const rgba=pixels.getImageData(0,0,decoded.width,decoded.height).data;
      const painted=rgba.some((value,index)=>index%4===3&&value>0&&Math.min(rgba[index-3],rgba[index-2],rgba[index-1])<200);
      return {object,descriptor,hit,read,operations,added,image,imageAdded,painted,hasPixels:snapshot.observation.screenshot?.startsWith('data:image/png;base64,')};
    },source);
    assert.deepEqual(evidence.descriptor.handle,evidence.object.handle);assert.ok(evidence.descriptor.methods.includes('objects.captureImage'));
    assert.deepEqual(evidence.hit.handle,evidence.object.handle);assert.equal(evidence.read.kind,'canvas-object');assert.equal(evidence.operations.status,'unsupported');assert.equal(evidence.hasPixels,true);assert.equal(evidence.added.state,'accepted');assert.equal(evidence.image.mediaType,'image/png');assert.equal(evidence.imageAdded.state,'accepted');assert.equal(evidence.painted,true);canvasEvidence.push(evidence);
  }
  assert.equal(primary.snapshot.count, 2); assert.equal(secondary.snapshot.count, 11);
  assert.ok((await call(page, 'get_component_source', {componentId:primary.component.id})).source);
  assert.equal((await call(page, 'get_component_state', {componentId:primary.component.id})).status, 'found');
  const sources = await call(page, 'get_state_sources', {}); assert.equal(sources.projectId, info.projectId); assert.equal(sources.sources.length, 3);
  const stateRead = source => call(page, 'get_global_state', {sourceId:source.id, generation:sources.generation, maxEntries:8});
  const mainSource = sources.sources.find(source => source.label === '主面板状态'), otherSource = sources.sources.find(source => source.label === '对照面板状态');
  assert.equal((await stateRead(mainSource)).value.count, 2); assert.equal((await stateRead(otherSource)).value.count, 11);
  const cache = await stateRead(sources.sources.find(source => source.kind === 'react-query-client')); assert.equal(cache.value.queries[0].data.available, 8);
  const target = {type:'component', componentId:primary.component.id};
  const layout = await call(page, 'get_layout_relations', {target, maxBoxes:32, maxRelations:64});
  assert.ok(layout.boxes.length > 1); assert.ok(layout.relations.some(relation => relation.type === 'above')); assert.equal(layout.coordinateSpace, 'viewport-css-pixels');
  const bounded = await call(page, 'get_layout_relations', {target, maxBoxes:2, maxRelations:1}); assert.ok(bounded.boxes.length <= 3); assert.ok(bounded.relations.length <= 1); assert.equal(bounded.truncated, true);
  const discovery = await call(page, 'get_component_operations', {componentId:primary.component.id});
  const operation = discovery.operations.find(item => item.name === 'setValue'); assert.ok(operation.parameters.length);
  const changed = await page.evaluate(({handle,operationId,discoveryRevision})=>window.dancingai.page.objects.invokeOperation({handle,operation:{operationId,discoveryRevision,args:[7],confirmed:false,initiator:'ai'}}),{handle:unified.component.handle,operationId:operation.id,discoveryRevision:discovery.revision}); assert.equal(changed.status, 'succeeded');
  await page.getByLabel('主面板计数', {exact:true}).filter({hasText:'7'}).waitFor();
  assert.equal((await stateRead(mainSource)).value.count, 7); assert.equal((await stateRead(otherSource)).value.count, 11);
  const stale = await call(page, 'invoke_component_operation', {componentId:primary.component.id, operationId:operation.id, discoveryRevision:discovery.revision, args:[9], confirmed:false, initiator:'ai'}); assert.equal(stale.status, 'rejected'); assert.equal(stale.rejection.code, 'stale-discovery');
  const fresh = await call(page, 'get_component_operations', {componentId:primary.component.id});
  const invalid = await call(page, 'invoke_component_operation', {componentId:primary.component.id, operationId:operation.id, discoveryRevision:fresh.revision, args:[], confirmed:false, initiator:'ai'}); assert.equal(invalid.status, 'rejected'); assert.equal(invalid.rejection.code, 'invalid-arguments');
  const trace = await call(page, 'get_recent_operation_traces', {componentId:primary.component.id, limit:10}); assert.ok(JSON.stringify(trace).includes(changed.traceId));
  await page.getByRole('button', {name:'增加 主面板', exact:true}).click();
  await page.getByLabel('主面板计数', {exact:true}).filter({hasText:'8'}).waitFor(); assert.equal((await stateRead(mainSource)).value.count, 8);
  const saved = await page.evaluate(async ({componentId, componentHandle, layout, state}) => {
    const api = window.dancingai.page, info = await api.runtime.getInfo({});
    const capture = await api.runtime.capture({target:{kind:'component', id:componentId, scopeId:info.scopeId}});
    const added = await api.notes.addCapture({requestId:'runtime-capture', capture});
    const image = await api.objects.captureImage({handle:componentHandle});
    const imageAdded = await api.notes.addResource({requestId:'runtime-image',resource:image});
    const bytes = new TextEncoder().encode(JSON.stringify({layout, state}));
    const resource = {source:'file', name:'agent-observation.json', mediaType:'application/json', base64:btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))};
    const material = await api.notes.addResource({requestId:'runtime-evidence', resource});
    const flushed = await api.notes.flush({requestId:'runtime-flush'});
    window.savedApi = api; window.savedInfo = info;
    return {added, image, imageAdded, material, flushed, notes:await api.notes.read({})};
  }, {componentId:primary.component.id, componentHandle:unified.component.handle, layout, state:await stateRead(mainSource)});
  assert.equal(saved.added.state, 'accepted'); assert.equal(saved.material.state, 'accepted'); assert.equal(saved.flushed.state, 'saved');
  assert.equal(saved.imageAdded.state,'accepted');assert.ok(saved.image.mediaType.startsWith('image/'));assert.equal(saved.notes.content.resources.find(image=>image.name===saved.image.name).base64,saved.image.base64);
  for(const evidence of canvasEvidence)assert.equal(saved.notes.content.resources.find(image=>image.name===evidence.image.name).base64,evidence.image.base64);
  const frozenResource = await page.evaluate(async()=>{
    const api=window.dancingai.page,source=(await api.objects.listSources({})).items.find(item=>item.source.kind==='resource').source;
    const material=(await api.objects.query({source,text:'konva'})).items[0];return api.objects.read({handle:material.handle});
  });assert.equal(frozenResource.kind,'resource');
  await page.getByRole('button',{name:'Remove Canvas objects',exact:true}).click();
  for(const evidence of canvasEvidence)assert.equal(await page.evaluate(async handle=>{try{await window.dancingai.page.objects.read({handle});return false;}catch{return true;}},evidence.object.handle),true);
  await page.getByRole('button',{name:'Unregister Canvas scenes',exact:true}).click();
  assert.equal(await page.evaluate(async()=> (await window.dancingai.page.objects.listSources({})).items.some(item=>item.source.kind==='canvas-object')),false);
  const second = await context.newPage(); await second.goto(fixture.url); await ready(second);
  const secondInfo = await second.evaluate(() => window.dancingai.page.runtime.getInfo({})); assert.notEqual(secondInfo.sessionId, info.sessionId);
  const foreign = await second.evaluate(async old => {try {await window.dancingai.page.runtime.rpc.get_component_summary({sessionId:old.sessionId, params:{componentId:old.componentId}}); return false;} catch {return true;}}, {sessionId:info.sessionId, componentId:primary.component.id}); assert.equal(foreign, true);
  await second.close();
  await page.evaluate(() => window.dancingai.runtime.reconnect());
  await page.waitForFunction(old => window.dancingai?.page?.getStatus().runtime === 'available' && window.dancingai.page.runtime.getInfo({}).then(info => info.sessionId !== old), info.sessionId); await ready(page);
  const oldRejected = await page.evaluate(async componentId => {try {await window.dancingai.page.runtime.capture({target:{kind:'component', id:componentId, scopeId:window.savedInfo.scopeId}}); return false;} catch {return true;}}, primary.component.id); assert.equal(oldRejected, true);
  // HMR changes only the copied application. Fresh source/index evidence must remain consumable.
  const source = join(fixture.sourceRoot, 'components.tsx'), original = await readFile(source, 'utf8');
  const before = await page.evaluate(() => window.dancingai.runtime.components.list().indexGeneration);
  await writeFile(source, original + '\n// Agent acceptance HMR witness.\n');
  await page.waitForFunction(generation => window.dancingai?.runtime?.components.list()?.indexGeneration > generation, before); await ready(page);
  await page.waitForFunction(async () => {const api = window.dancingai?.page; if (!api) return false; const {sessionId} = await api.runtime.getInfo({}); return (await api.runtime.rpc.search_components({sessionId, params:{text:'CounterPanel'}})).components.length === 2;});
  assert.ok((await call(page, 'search_components', {text:'CounterPanel'})).components.length === 2);
  await page.evaluate(() => {history.pushState(null, '', '?scope=replaced');});
  assert.equal(await page.evaluate(() => window.savedApi.getStatus().current), false);
  assert.equal(await page.evaluate(async () => {try {await window.savedApi.html.query({selector:'article'}); return false;} catch {return true;}}), true);
  await page.goto(fixture.url); await ready(page);
  const restored = await page.evaluate(() => window.dancingai.page.notes.read({})); assert.equal(restored.content.references.length, 1); assert.ok(restored.content.resources.some(resource => resource.name === 'agent-observation.json'));
  for(const evidence of canvasEvidence)assert.equal(restored.content.resources.find(image=>image.name===evidence.image.name).base64,evidence.image.base64);
  assert.deepEqual(errors, []);
});
