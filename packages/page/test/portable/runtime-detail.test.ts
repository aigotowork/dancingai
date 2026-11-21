// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest';
import {captureRuntimeContext} from '../../src/context-workspace/capture.js';
import type {PageV2Scope} from '../../src/v2/contracts.js';

const component = {id: 'component_1', displayName: 'Orders', useSiteId: `dus_${'a'.repeat(32)}`, childCount: 0, flags: {}, lastSeenAt: 1};
const failure = {status: 'error', componentId: component.id, error: {code: 'collector-failed', message: 'Hooks unavailable', providerReason: 'source-map-incomplete'}};
function detail() {
  return {kind: 'detail', componentId: component.id, capturedAt: 1_234_567_890,
    props: {status: 'found', value: {label: 'Save', onClick: {$type: 'function', value: 'onSave'}, inaccessible: {$type: 'unreadable'}, count: null}},
    dom: {status: 'found', value: {roots: [{tag: 'button', role: 'button', name: 'Save', description: 'Save current order', text: 'Save'}], truncated: true, gaps: ['Indexed child content omitted.']}}};
}
function fixture(value: unknown = detail()) {
  let current = true;
  const request = vi.fn(async ({method}: {method: string; params?: unknown}) => {
    if (method === 'get_component_summary') return {component};
    if (method === 'get_component_state') return failure;
    if (method === 'get_component_exploration') return value;
    throw new Error(`Unexpected effect: ${method}`);
  });
  const scope = {key: 'original', session: {id: 'session', projectId: 'project'}, isCurrent: () => current, transport: {request}} as unknown as PageV2Scope;
  return {scope, request, revoke() {current = false;}};
}
afterEach(() => {vi.restoreAllMocks(); history.replaceState(null, '', '/');});

it('keeps original serialized props/rendered facts even when Hook state throws', async () => {
  const original = detail(), f = fixture(original), base = f.request.getMockImplementation()!;
  f.request.mockImplementation(input => input.method === 'get_component_state' ? Promise.reject(new Error('Hook collector failed')) : base(input));
  const snapshot = await captureRuntimeContext(f.scope, document, component.id);
  expect(snapshot).toMatchObject({capturedAt: new Date(original.capturedAt).toISOString(), props: original.props.value, rendered: original.dom.value});
  expect(snapshot.state).toBeUndefined(); expect(snapshot.gaps).toContain('Hook collector failed');
  expect(f.request.mock.calls.map(([input]) => input.method)).toEqual(['get_component_summary', 'get_component_state', 'get_component_exploration']);
  expect(f.request).toHaveBeenLastCalledWith({method: 'get_component_exploration', sessionId: 'session', params: {kind: 'detail', componentId: component.id}});
  original.props.value.label = 'Changed later'; original.dom.value.roots[0]!.text = 'Changed later';
  expect(snapshot.props).toMatchObject({label: 'Save', onClick: {$type: 'function', value: 'onSave'}, inaccessible: {$type: 'unreadable'}});
  expect(snapshot.rendered?.roots[0]?.text).toBe('Save');
});

it.each(['props', 'dom'] as const)('keeps the other detail lane and original Hook failure when %s is unavailable', async lane => {
  const value = {...detail(), [lane]: {status: 'unavailable', reason: `${lane}-not-supported`}};
  const snapshot = await captureRuntimeContext(fixture(value).scope, document, component.id);
  expect(snapshot.state).toEqual(failure);
  expect(snapshot.props).toEqual(lane === 'props' ? undefined : detail().props.value);
  expect(snapshot.rendered).toEqual(lane === 'dom' ? undefined : detail().dom.value);
  expect(snapshot.gaps).toContain(`${lane === 'props' ? 'Runtime props' : 'Runtime rendered content'} unavailable: ${lane}-not-supported`);
});

it('retains found null props and preserves state timestamp instead of relabeling its envelope', async () => {
  const value = {...detail(), props: {status: 'found', value: null}}, f = fixture(value), base = f.request.getMockImplementation()!;
  const state = {status: 'found', componentId: component.id, snapshot: {componentId: component.id, capturedAt: 123, hooks: []}, cacheStatus: 'hit', adapterErrors: []};
  f.request.mockImplementation(input => input.method === 'get_component_state' ? Promise.resolve(state) : base(input));
  const snapshot = await captureRuntimeContext(f.scope, document, component.id);
  expect(snapshot.props).toBeNull(); expect(snapshot.state).toEqual(state);
  expect(snapshot.capturedAt).toBe(new Date(value.capturedAt).toISOString());
});

it('does not publish facts from a mismatched detail target and keeps the existing state lane', async () => {
  const snapshot = await captureRuntimeContext(fixture({...detail(), componentId: 'replacement'}).scope, document, component.id);
  expect(snapshot.props).toBeUndefined(); expect(snapshot.rendered).toBeUndefined(); expect(snapshot.state).toEqual(failure);
  expect(snapshot.gaps).toContain('Runtime props unavailable: Invalid Runtime component detail.');
});

it.each(['scope', 'abort', 'navigation'])('rejects late detail after original %s ends', async reason => {
  const f = fixture(), base = f.request.getMockImplementation()!, abort = new AbortController();
  let finish!: (value: unknown) => void;
  f.request.mockImplementation(input => input.method === 'get_component_exploration' ? new Promise(resolve => {finish = resolve;}) : base(input));
  const pending = captureRuntimeContext(f.scope, document, component.id, abort.signal);
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
  if (reason === 'scope') f.revoke(); else if (reason === 'abort') abort.abort(); else history.pushState(null, '', '/replacement');
  finish(detail()); await expect(pending).rejects.toThrow('原页面范围已结束');
});
