/** @aiPurpose Exercise native Page contracts against original providers, editor state, persistence and request ownership. */
import './dom-environment.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createHtmlInspectionProvider} from '@icomment/sources/browser/context';
import {mountContextComposer} from '../dist/feedback-ui/context-composer/index.js';
import {mountIdeasWorkspace, createMemoryIdeaStore} from '../dist/feedback-ui/ideas/index.js';
import {createPageFeedbackSession} from '../dist/feedback-session/adapter.js';
import {createPageCapabilityHost, pageCapabilityContract} from '../dist/client/index.js';
import {describeContract, assertContractProjection, createLocalContractClient} from '@dancingai/service-contract';
import {publishPageCapabilityClient} from '../dist/client/publication.js';

async function fixture(t, ideas = false, runtime = null) {
  const dom = new JSDOM('<!doctype html><title>Original</title><button id="subject">Checkout</button>', {url: 'https://page.test/checkout'}), document = dom.window.document;
  let saved = {revision: 0, body: '', references: [], nextId: 1};
  const writes = [];
  const persistence = {async request(input) {if (input.operation === 'read-draft') return {ok: true, draft: structuredClone(saved)}; if (input.expectedRevision !== saved.revision) return {ok: false, conflict: true, error: 'Version conflict'}; writes.push(input); saved = {...structuredClone(input.content), revision: saved.revision + 1}; return {ok: true, draft: structuredClone(saved)};}};
  const previousDocument = globalThis.document, previousWindow=globalThis.window; globalThis.document = document; globalThis.window=dom.window;
  const composer = ideas ? mountIdeasWorkspace({document, persistence, ideas: createMemoryIdeaStore()}) : mountContextComposer({document, persistence});
  assert.equal(await composer.ready, true);
  const session = createPageFeedbackSession(document, true); session.mount.attach(composer);
  const provider = createHtmlInspectionProvider({document, scopeId: 'original-html', isPagePermitted: () => true, isToolUiTarget: element => !!element.closest('[data-harness-page-context]')});
  const panels = {list: async () => ({items: []}), open: async () => ({accepted: true}), focus: async () => ({accepted: true}), select: async () => ({accepted: true}), collapse: async () => ({accepted: true}), startPicking: async () => ({accepted: true}), cancelPicking: async () => ({accepted: true})};
  const host = createPageCapabilityHost({document, html: () => provider, runtime: () => runtime, notes: session, panels});
  t.after(async () => {host.dispose(); session.dispose(); composer.dispose(); await Promise.resolve(); provider.dispose(); dom.window.close(); if (previousDocument === undefined) delete globalThis.document; else globalThis.document = previousDocument; if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;});
  return {dom, document, composer, host, api: host.client, writes, saved: () => saved};
}

test('discovery, direct calls and dynamic calls derive from the same validated native contracts', async t => {
  const {host, api} = await fixture(t);
  const description = describeContract(pageCapabilityContract); assertContractProjection(description);
  assert.equal(description.diagnostics.filter(item => item.severity === 'error').length, 0);
  assert.ok(description.operations.length > 70);
  const summary = host.describe();
  assert.ok(JSON.stringify(summary).length < 300000);
  assert.ok(summary.operations.every(operation => !operation.inputSchema && !operation.outputSchema && operation.errors.every(error => !error.dataSchema)));
  assert.equal(host.describe({method: 'notes.addCapture', schemas: false}).operations[0].inputSchema, undefined);
  assert.equal(host.describe({method: 'notes.addCapture'}).operations[0].metadata.effects[0], 'draft');
  assert.ok(host.describe({method: 'notes.addCapture'}).operations[0].inputSchema.properties.capture);
  const detached = host.describe({method: 'notes.addCapture'}); detached.operations[0].metadata.description = 'consumer edit';
  assert.notEqual(host.describe({method: 'notes.addCapture'}).operations[0].metadata.description, 'consumer edit');
  assert.ok((await api.discovery.describe({method: 'html.query'})).operations[0].inputSchema.properties.selector);
  assert.equal(host.describe({method: 'runtime.getInfo'}).operations[0].availability.status, 'unavailable');
  const first = await api.html.query({selector: '#subject'}), second = await host.invoke({method: 'html.query', input: {selector: '#subject'}});
  assert.deepEqual(second, first);
  await assert.rejects(host.invoke({method: 'html.query', input: {selector: '#subject', unexpected: true}}));
  await assert.rejects(host.invoke({method: '__proto__.constructor'}));
  assert.equal((await host.whenReady({capabilities: ['html', 'notes'], timeoutMs: 0})).ready, true);
  assert.equal((await host.whenReady({capabilities: ['runtime.getInfo'], timeoutMs: 0})).ready, false);
  assert.deepEqual(await host.whenReady({capabilities: ['missing'], timeoutMs: 0}), {ready: false, unavailable: ['missing']});
  const native = createLocalContractClient({query: pageCapabilityContract.html.query}, {query: () => ({items: 'invalid'})});
  await assert.rejects(native.client.query({selector: '#subject'}));
});

test('a later tool host exposes its own Runtime capability and releasing it restores the earlier live host', async t => {
  const {host, document, dom} = await fixture(t);
  const legacyRuntime = {components: {list() {}}}, feedback = {discovery: {server: {id: 'original'}}};
  dom.window.dancingai = {runtime: legacyRuntime, feedback};
  const first = publishPageCapabilityClient(document, host);
  const original = dom.window.dancingai.page;
  const secondHost = {...host, getStatus: () => ({...host.getStatus(), documentId: 'later-host'})};
  const second = publishPageCapabilityClient(document, secondHost);
  assert.equal(dom.window.dancingai.page.getStatus().documentId, 'later-host');
  assert.equal(dom.window.dancingai.notes, dom.window.dancingai.page.notes);
  assert.equal(dom.window.dancingai.runtime, legacyRuntime); assert.equal(dom.window.dancingai.feedback, feedback);
  second(); assert.equal(dom.window.dancingai.page, original);
  first(); assert.deepEqual(Object.keys(dom.window.dancingai).sort(), ['feedback', 'runtime']);
});

test('HTML capture enters the original Notes once, resources remain frozen, and flush confirms persistence', async t => {
  const {api, document, saved} = await fixture(t);
  const {target} = (await api.html.query({selector: '#subject'})).items[0];
  const capture = await api.html.capture({target});
  const input = {requestId: 'capture-once', capture};
  const first = await api.notes.addCapture(input), repeated = await api.notes.addCapture(input);
  assert.deepEqual(repeated, first); assert.equal(first.state, 'accepted');
  assert.equal((await api.notes.read({})).content.references.length, 1);
  document.querySelector('#subject').textContent = 'Changed after capture';
  const resource = (await api.resources.list({})).items[0];
  const frozen = await api.resources.read({id: resource.id, lane: 'snapshot'});
  assert.equal(frozen.value.element.text, 'Checkout');
  assert.equal((await api.notes.flush({requestId: 'persist-once'})).state, 'saved');
  assert.equal(saved().references.length, 1);
  const lookup = await api.notes.lookupRequest({requestId: 'capture-once'}); assert.equal(lookup.state, 'accepted');
  assert.equal((await api.notes.acknowledge({requestId: 'capture-once'})).acknowledged, true);
  await assert.rejects(api.notes.addCapture(input));
});

test('admitted Runtime calls preserve native session and result correlation before adding original capture to Notes', async t => {
  let current = true, mismatch = false, calls = 0;
  const component = {id: 'component_1', displayName: 'Orders', useSiteId: `dus_${'a'.repeat(32)}`, childCount: 0, flags: {}, lastSeenAt: 1};
  const scope = {key: 'runtime-scope', session: {id: 'original-runtime', projectId: 'original-project'}, capabilities: ['component-index'], isCurrent: () => current,
    transport: {async request({method, params}) {
      calls++;
      if (method === 'get_component_summary') return {component: {...component, ...(mismatch ? {id: 'component_other'} : {})}};
      if (method === 'get_component_state') return {status: 'error', componentId: component.id, error: {code: 'collector-failed', message: 'Original state gap'}};
      if (method === 'get_component_exploration') return params.kind === 'inventory' ? {kind: 'inventory', components: [component], boxes: [], truncated: false} : {kind: 'detail', componentId: component.id, capturedAt: Date.now(), props: {status: 'found', value: {label: 'Save'}}, dom: {status: 'found', value: {roots: [], truncated: false, gaps: []}}};
      throw Error('Visual provider is not installed');
    }}};
  const {api, host} = await fixture(t, false, scope);
  const info = await api.runtime.getInfo({});
  assert.equal((await api.runtime.rpc.get_component_summary({sessionId: info.sessionId, params: {componentId: component.id}})).component.id, component.id);
  const before = calls;
  await assert.rejects(api.runtime.rpc.get_component_summary({sessionId: 'other-session', params: {componentId: component.id}})); assert.equal(calls, before);
  mismatch = true; await assert.rejects(api.runtime.rpc.get_component_summary({sessionId: info.sessionId, params: {componentId: component.id}})); mismatch = false;
  const capture = await api.runtime.capture({target: {kind: 'component', id: component.id, scopeId: info.scopeId}});
  assert.equal(capture.snapshot.props.label, 'Save');
  assert.equal((await api.notes.addCapture({requestId: 'original-runtime-capture', capture})).state, 'accepted');
  const note = await api.notes.read({}); assert.equal(note.content.references[0].context.scope.sessionId, info.sessionId);
  assert.equal(note.content.references[0].context.state.error.message, 'Original state gap');
  current = false; assert.equal(host.describe({method: 'runtime.getInfo'}).operations[0].availability.status, 'unavailable');
  await assert.rejects(api.runtime.capture({target: {kind: 'component', id: component.id, scopeId: info.scopeId}}));
});

test('unsaved human edits invalidate agent versions and request IDs reject different input', async t => {
  const {api, document, dom} = await fixture(t);
  const before = await api.notes.read({});
  const body = document.querySelector('[data-harness-page-context]').shadowRoot.querySelector('[aria-label="反馈正文"]');
  body.value = 'Human unsaved text'; body.dispatchEvent(new dom.window.Event('input'));
  const conflict = await api.notes.update({requestId: 'stale-update', expected: before.version, body: 'Overwrite'});
  assert.equal(conflict.state, 'conflict'); assert.equal(body.value, 'Human unsaved text');
  const current = await api.notes.read({});
  const append = {requestId: 'append-once', expected: current.version, text: ' + agent'};
  assert.equal((await api.notes.appendText(append)).state, 'accepted');
  assert.equal((await api.notes.appendText(append)).state, 'accepted');
  await assert.rejects(api.notes.appendText({...append, text: 'different'}));
  assert.equal((await api.notes.read({})).content.body, 'Human unsaved text + agent');
});

test('original Ideas collection is shared with the API and navigation preserves saved work', async t => {
  const {api} = await fixture(t, true);
  const note = await api.notes.read({});
  await api.notes.update({requestId: 'idea-text', expected: note.version, body: 'Original idea'});
  assert.equal((await api.notes.library.saveCurrent({requestId: 'save-idea'})).state, 'saved');
  const first = await api.notes.library.list({});
  const created = await api.notes.library.create({requestId: 'new-idea', expectedRevision: first.revision});
  assert.equal(created.state, 'saved'); assert.notEqual(created.activeId, first.activeId);
  const original = await api.notes.library.read({id: first.activeId}); assert.equal(original.content.body, 'Original idea');
  const list = await api.notes.library.list({});
  assert.equal((await api.notes.library.open({requestId: 'open-original', id: first.activeId, expectedRevision: list.revision})).state, 'saved');
  assert.equal((await api.notes.read({})).content.body, 'Original idea');
  const originalRevision = (await api.notes.library.list({})).revision;
  const racing = await Promise.all([
    api.notes.library.updateMetadata({requestId: 'tags-first', expectedRevision: originalRevision, id: first.activeId, tags: ['first']}),
    api.notes.library.updateMetadata({requestId: 'tags-second', expectedRevision: originalRevision, id: first.activeId, tags: ['second']}),
  ]);
  assert.equal(racing.filter(result => result.state === 'saved').length, 1);
  assert.equal((await api.notes.library.read({id: first.activeId})).content.body, 'Original idea');
  for (const item of (await api.notes.library.list({})).items) {
    const latest = await api.notes.library.list({});
    assert.equal((await api.notes.library.remove({requestId: `remove-${item.id}`, expectedRevision: latest.revision, id: item.id})).state, 'saved');
  }
  assert.equal((await api.notes.library.list({})).items.length, 1);
  assert.equal((await api.notes.read({})).writable, true);
});

test('original bytes are chunked and stale page handles cannot acquire new observations', async t => {
  const {api, host, dom} = await fixture(t);
  const source = 'Original resource bytes';
  const resource = await api.resources.import({resource: {source: 'file', name: 'source.txt', mediaType: 'text/plain', base64: btoa(source)}});
  let output = '', offset = 0;
  do {const part = await api.resources.readBytes({id: resource.id, offset, maxBytes: 4}); output += atob(part.base64); offset = part.nextOffset;} while (offset !== null);
  assert.equal(output, source);
  const unicode = await api.resources.import({resource: {source: 'file', name: 'unicode.txt', mediaType: 'text/plain', base64: Buffer.from('中文étext').toString('base64')}});
  let text = ''; offset = 0;
  do {const part = await api.resources.read({id: unicode.id, offset, maxBytes: 4}); text += part.value; offset = part.nextOffset;} while (offset !== null);
  assert.equal(text, '中文étext');
  dom.window.history.pushState({}, '', '/next');
  assert.equal(host.getStatus().current, false);
  await assert.rejects(api.html.query({selector: '#subject'}));
  host.dispose(); await assert.rejects(api.notes.read({}));
});

test('comment commits keep original resource handles, independent marker namespaces and version guards', async t => {
  const {api, composer, saved} = await fixture(t);
  const add = async (requestId, text) => api.notes.addResource({requestId, resource: {source: 'file', name: 'same.txt', mediaType: 'text/plain', base64: btoa(text)}});
  await add('first-material', 'first comment bytes');
  const original = (await api.resources.list({})).items[0];
  const before = await api.notes.read({});
  assert.equal((await api.notes.comments.commit({requestId: 'commit-original', expected: before.version})).state, 'accepted');
  await add('second-material', 'second comment bytes');
  const current = await api.notes.read({});
  assert.equal(current.content.comments.length, 1);
  assert.equal(current.content.comments[0].resources[0].id, 1);
  assert.equal(current.content.resources[0].id, 1);
  const materials = (await api.resources.list({})).items;
  assert.equal(materials.length, 2); assert.notEqual(materials[0].id, materials[1].id);
  assert.equal(materials[0].id, original.id);
  assert.equal((await api.resources.read({id: original.id})).value, 'first comment bytes');
  assert.equal((await api.resources.read({id: materials[1].id})).value, 'second comment bytes');
  assert.equal((await api.notes.comments.update({requestId: 'stale-edit', expected: before.version, id: current.content.comments[0].id, body: 'must not replace'})).state, 'conflict');
  assert.equal((await api.notes.comments.remove({requestId: 'missing-comment', expected: current.version, id: 'missing'})).state, 'rejected');
  assert.equal((await api.notes.flush({requestId: 'flush-comments'})).state, 'saved');
  assert.deepEqual(saved().comments, composer.getContent().comments);
  const formatted = (await api.notes.format({})).text;
  assert.match(formatted, /评论 1/); assert.match(formatted, /评论 2/);
  assert.match(formatted, /first comment bytes/); assert.match(formatted, /second comment bytes/);
});
