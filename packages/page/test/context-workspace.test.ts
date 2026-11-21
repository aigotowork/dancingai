// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest';
import {createRuntimeInspectionProvider} from '../src/context-workspace/provider.js';
import {captureRuntimeContext} from '../src/context-workspace/capture.js';
import {createContextPersistence, CONTEXT_DRAFT_KEY, feedbackDraftKey} from '../src/context-workspace/persistence.js';
import {mountContextComposer} from '@dancingai/inspection-page/feedback-ui/context-composer';
import type {PageV2Scope} from '../src/v2/contracts.js';
const component = {id: 'root', displayName: 'Cart', useSiteId: `dus_${'a'.repeat(32)}`, childCount: 0, flags: {}, lastSeenAt: 1, source: {file: 'src/Cart.tsx', line: 4}};
function fixture() {
  let current = true;
  const request = vi.fn(async ({method, params}: {method: string; params: {componentId: string}}): Promise<unknown> => method === 'get_component_summary'
    ? {component: {...component, id: params.componentId}}
    : {status: 'unavailable', componentId: params.componentId, reason: 'collector-not-registered'});
  const scope = {key: 'scope', session: {id: 'session'}, isCurrent: () => current, transport: {request}} as unknown as PageV2Scope;
  return {scope, request, revoke: () => {current = false;}};
}
afterEach(() => {localStorage.clear(); vi.restoreAllMocks(); vi.useRealTimers(); document.body.replaceChildren();});
it('freezes A/B independently and preserves missing-state provenance', async () => {
  const f = fixture();
  const a = await captureRuntimeContext(f.scope, document, 'a');
  const b = await captureRuntimeContext(f.scope, document, 'b');
  expect(a.component.id).toBe('a'); expect(b.component.id).toBe('b');
  expect(a.scope.sessionId).toBe('session'); expect(a.gaps).toContain('组件状态不可用：unavailable');
  expect(f.request.mock.calls.map(([r]) => r.method)).toEqual(['get_component_summary', 'get_component_state', 'get_component_summary', 'get_component_state']);
});
it('fences before dispatch, after summary, and after pending state', async () => {
  const early = fixture(); early.revoke();
  await expect(captureRuntimeContext(early.scope, document, 'root')).rejects.toThrow(); expect(early.request).not.toHaveBeenCalled();
  const summary = fixture(); summary.request.mockImplementationOnce(async () => {summary.revoke(); return {component};});
  await expect(captureRuntimeContext(summary.scope, document, 'root')).rejects.toThrow(); expect(summary.request).toHaveBeenCalledTimes(1);
  const state = fixture(); let resolve!: (value: unknown) => void;
  state.request.mockImplementationOnce(async () => ({component})).mockImplementationOnce(() => new Promise(done => {resolve = done;}));
  const pending = captureRuntimeContext(state.scope, document, 'root'); await Promise.resolve(); state.revoke(); resolve({status: 'unavailable', componentId: 'root', reason: 'collector-not-registered'});
  await expect(pending).rejects.toThrow();
});
it('rejects mismatched summaries and records invalid state as a gap', async () => {
  const f = fixture(); f.request.mockResolvedValueOnce({component: {...component, id: 'wrong'}});
  await expect(captureRuntimeContext(f.scope, document, 'root')).rejects.toThrow('摘要');
  const g = fixture(); g.request.mockImplementationOnce(async () => ({component})).mockResolvedValueOnce({status: 'found', componentId: 'wrong'});
  expect((await captureRuntimeContext(g.scope, document, 'root')).gaps).toContain('状态响应无法验证。');
});
it('retains validated state time/cache and rejects aborted captures', async () => {
  const f = fixture();
  const state = {status: 'found', componentId: 'root', snapshot: {componentId: 'root', capturedAt: 123, hooks: [{index: 0, value: 'original'}]}, cacheStatus: 'hit', adapterErrors: []};
  f.request.mockImplementationOnce(async () => ({component})).mockResolvedValueOnce(state);
  const captured = await captureRuntimeContext(f.scope, document, 'root');
  expect(captured.state).toMatchObject({snapshot: {capturedAt: 123, hooks: [{value: 'original'}]}, cacheStatus: 'hit'});
  state.snapshot.hooks[0]!.value = 'changed';
  expect(captured.state).toMatchObject({snapshot: {hooks: [{value: 'original'}]}});
  const controller = new AbortController(); controller.abort();
  await expect(captureRuntimeContext(f.scope, document, 'root', controller.signal)).rejects.toThrow();
});
const content = {body: 'keep prose', references: [], nextId: 1};
function locks() {
  let queue: Promise<unknown> = Promise.resolve();
  Object.defineProperty(navigator, 'locks', {configurable: true, value: {request: (_key: string, callback: () => unknown) => {const next = queue.then(callback); queue = next; return next;}}});
}
it('isolates destination drafts by server, space and actor without adopting legacy content', async () => {
  locks();
  localStorage.setItem(CONTEXT_DRAFT_KEY, 'legacy untouched');
  const scope = {serverId: 'server', spaceId: 'space', actorId: 'actor'};
  const key = feedbackDraftKey(scope), current = createContextPersistence(document, true, key);
  expect(await current.request({operation: 'read-draft'})).toMatchObject({ok: true, draft: {body: '', revision: 0}});
  expect((await current.request({operation: 'write-draft', expectedRevision: 0, content})).ok).toBe(true);
  for (const changed of [{...scope, serverId: 'other'}, {...scope, spaceId: 'other'}, {...scope, actorId: 'other'}]) {
    expect(await createContextPersistence(document, true, feedbackDraftKey(changed)).request({operation: 'read-draft'})).toMatchObject({ok: true, draft: {body: ''}});
  }
  expect(await createContextPersistence(document, true, key).request({operation: 'read-draft'})).toMatchObject({ok: true, draft: {body: content.body}});
  expect(localStorage.getItem(CONTEXT_DRAFT_KEY)).toBe('legacy untouched');
  localStorage.setItem(key, '{malformed');
  expect((await current.request({operation: 'write-draft', expectedRevision: 1, content})).ok).toBe(false);
  expect(localStorage.getItem(key)).toBe('{malformed');
  expect(feedbackDraftKey({...scope, serverId: 'a/b', spaceId: 'c'})).not.toBe(feedbackDraftKey({...scope, serverId: 'a', spaceId: 'b/c'}));
});
it('persists across adapters, rejects competing CAS writes and preserves malformed storage', async () => {
  locks(); const a = createContextPersistence(document), b = createContextPersistence(document);
  const replies = await Promise.all([a.request({operation: 'write-draft', expectedRevision: 0, content}), b.request({operation: 'write-draft', expectedRevision: 0, content: {...content, body: 'loser'}})]);
  expect(replies[0].ok).toBe(true); expect(replies[1]).toMatchObject({ok: false, conflict: true});
  expect(await b.request({operation: 'read-draft'})).toMatchObject({ok: true, draft: {body: 'keep prose', revision: 1}});
  localStorage.setItem(CONTEXT_DRAFT_KEY, '{malformed');
  expect((await a.request({operation: 'write-draft', expectedRevision: 0, content})).ok).toBe(false);
  expect(localStorage.getItem(CONTEXT_DRAFT_KEY)).toBe('{malformed');
});
it('subject storage is isolated and persistent writes refuse without cross-page locking', async () => {
  Object.defineProperty(navigator, 'locks', {configurable: true, value: undefined});
  localStorage.setItem(CONTEXT_DRAFT_KEY, 'untouched');
  const memory = createContextPersistence(document, false);
  expect((await memory.request({operation: 'write-draft', expectedRevision: 0, content})).ok).toBe(true);
  expect(localStorage.getItem(CONTEXT_DRAFT_KEY)).toBe('untouched');
  expect(await createContextPersistence(document, false).request({operation: 'read-draft'})).toMatchObject({ok: true, draft: {body: ''}});
  expect((await createContextPersistence(document).request({operation: 'write-draft', expectedRevision: 0, content})).ok).toBe(false);
});
it('preserves pasted image bytes and shared numeric IDs across persistent adapter remounts', async () => {
  locks();
  const image = {id: 2, source: 'clipboard' as const, name: 'clipboard.png', mediaType: 'image/png' as const, base64: 'aGVsbG8='};
  const draft = {...content, body: 'Look here [#2]', images: [image], nextId: 3};
  const original = createContextPersistence(document);
  expect((await original.request({operation: 'write-draft', expectedRevision: 0, content: draft})).ok).toBe(true);
  const restored = await createContextPersistence(document).request({operation: 'read-draft'});
  expect(restored).toMatchObject({ok: true, draft: {body: draft.body, images: [image], nextId: 3, revision: 1}});
});
it('actual shared composer preserves prose and A/B through hide, debounce and remount', async () => {
  vi.useFakeTimers(); const persistence = createContextPersistence(document, false);
  const container = document.createElement('div'); document.body.append(container);
  let composer = mountContextComposer({document, container, persistence});
  await vi.advanceTimersByTimeAsync(0);
  const root = container.querySelector('[data-harness-page-context]')!.shadowRoot!;
  const body = root.querySelector<HTMLTextAreaElement>('textarea[aria-label="反馈正文"]')!;
  body.value = 'Keep my prose '; body.dispatchEvent(new Event('input'));
  const f = fixture(); expect(composer.addReference(await captureRuntimeContext(f.scope, document, 'a'))).toBe(true);
  root.querySelector<HTMLButtonElement>('button[aria-label="关闭"]')!.click();
  expect(composer.show()).toBe(true);
  expect(body.value).toContain('Keep my prose');
  container.hidden = true;
  expect(composer.addReference(await captureRuntimeContext(f.scope, document, 'b'))).toBe(true);
  await vi.advanceTimersByTimeAsync(5000);
  const reply = await persistence.request({operation: 'read-draft'});
  expect(reply).toMatchObject({ok: true, draft: {references: [{id: 1, context: {component: {id: 'a'}}}, {id: 2, context: {component: {id: 'b'}}}]}});
  if (reply.ok) expect(reply.draft.body).toContain('Keep my prose');
  composer.dispose(); composer = mountContextComposer({document, container, persistence}); await vi.advanceTimersByTimeAsync(0);
  expect(container.querySelector('[data-harness-page-context]')!.shadowRoot!.textContent).toContain('Cart');
  composer.dispose();
});

it('Runtime provider reuses guarded bounded inventory and independently captures structure', async () => {
  const f = fixture();
  f.request.mockImplementation(async ({method}) => {
    if (method === 'get_component_summary') return {component};
    if (method === 'get_component_state') return {status: 'unavailable', componentId: 'root', reason: 'collector-not-registered'};
    return {kind: 'inventory', components: [component, {...component, id: 'child', parentId: 'root'}], boxes: [{componentId: 'root', box: {x: 1, y: 2, width: 30, height: 40}}], truncated: true};
  });
  const provider = createRuntimeInspectionProvider(f.scope, document);
  expect(provider.kind).toBe('runtime'); expect(provider.scopeId).toBe('scope');
  const layer = await provider.readStructure({});
  for (const depth of [0, -1, 1.5, Infinity]) await expect(provider.readStructure({depth})).rejects.toThrow('正整数');
  expect((await provider.readStructure({depth: 2000})).nodes.map(node => node.id)).toEqual(['root', 'child']);
  expect(layer.nodes.map(node => node.id)).toEqual(['root']); expect(layer.truncated).toBe(true);
  const subtree = await provider.readStructure({rootId: 'child'});
  expect(subtree.nodes.map(node => node.id)).toEqual(['child']);
  const capture = await provider.capture('root');
  expect(capture.structure?.nodes.map(node => node.id)).toEqual(['root', 'child']);
  expect(capture.structure?.gaps).toContain('Runtime 组件清单已截断。');
  expect(capture.snapshot.gaps).toContain('组件摘要、状态与结构分别采样，不是原子快照。');
  expect(capture.structure?.capturedAt).toBeTruthy();
  f.revoke(); await expect(provider.readStructure({})).rejects.toThrow();
});
it('Runtime provider reports structure failures and fences a late inventory', async () => {
  const f = fixture(); const provider = createRuntimeInspectionProvider(f.scope, document);
  const partial = await provider.capture('root');
  expect(partial.structure).toBeUndefined(); expect(partial.snapshot.gaps.some(gap => gap.startsWith('结构未收入'))).toBe(true);
  f.request.mockImplementationOnce(async () => {f.revoke(); return {kind: 'inventory', components: [], boxes: [], truncated: false};});
  await expect(provider.readStructure({})).rejects.toThrow('原页面');
});

it('public async addCapture retains provider structure locally when remote retention fails', async () => {
  vi.useFakeTimers(); const persistence = createContextPersistence(document, false);
  const container = document.createElement('div'); document.body.append(container);
  const retain = vi.fn(async () => ({state: 'failed' as const, effect: 'unknown' as const, message: 'lost response', steps: []}));
  const composer = mountContextComposer({document, container, persistence, retain});
  await vi.advanceTimersByTimeAsync(0);
  const f = fixture();
  f.request.mockImplementation(async ({method}) => method === 'get_component_summary' ? {component} : method === 'get_component_state'
    ? {status: 'unavailable', componentId: 'root', reason: 'collector-not-registered'}
    : {kind: 'inventory', components: [component], boxes: [], truncated: false});
  const pendingCapture = createRuntimeInspectionProvider(f.scope, document).capture('root');
  await vi.advanceTimersByTimeAsync(20);
  const capture = await pendingCapture;
  expect(await composer.addCapture(capture)).toBe(true);
  expect(retain).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(5000);
  expect(await persistence.request({operation: 'read-draft'})).toMatchObject({ok: true, draft: {references: [{structure: {nodes: [{id: 'root'}]}, retention: {state: 'failed', effect: 'unknown'}}]}});
  composer.dispose();
});
