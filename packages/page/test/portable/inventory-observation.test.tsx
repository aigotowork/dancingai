/** @aiPurpose Protect explicit admission, complete envelope correlation and withdrawal at the Page boundary. */
// @vitest-environment jsdom
import {act} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {COMPONENT_INVENTORY_OBSERVATION_CAPABILITY, type InventoryGeometryObservationV1} from '@dancingai/inspection-contracts/protocol';
import {readRuntimeInventoryObservation} from '../../src/context-workspace/inventory-observation/reader.js';
import {InspectionPanel} from '../../src/context-workspace/inspection-panel.js';
import type {PageV2Scope} from '../../src/v2/contracts.js';
import type {PageInspectionController} from '@dancingai/inspection-page/inspection-ui/control';
import type {PageControlSnapshotAdapter} from '@dancingai/inspection-page/inspection-ui/presentation';

function observation(observationId: string): InventoryGeometryObservationV1 {
  return {
    semantics: 'association-before-geometry/v1', observationId,
    inventory: {kind: 'inventory', components: [], boxes: [], truncated: false},
    observation: {startedAt: 1_700_000_000_000, durationMs: 4, groups: []},
    geometry: {outcomes: []},
    coverage: {initialComponentCount: 0, graphTruncated: false, targetLimitReached: false, unobservedComponents: 0, incompleteGroups: 0},
  };
}
function partialObservation(observationId: string): InventoryGeometryObservationV1 {
  const components = ['measured', 'unsupported', 'pending', 'new-final'].map((id, index) => ({
    id: `component_${id}`, useSiteId: `dus_${'a'.repeat(32)}`, displayName: `Panel${index}`, childCount: 0, flags: {}, lastSeenAt: 1,
  }));
  const box = {x: 10, y: 20, width: 30, height: 40};
  return {
    ...observation(observationId),
    inventory: {kind: 'inventory', components, boxes: [{componentId: components[0]!.id, box, basis: 'component-dom'}], truncated: true},
    observation: {startedAt: 1_700_000_000_000, durationMs: 7, groups: [
      {unitIndex: 0, rootGroups: 1, association: {startMs: 0, endMs: 3}, geometry: {startMs: 4, endMs: 6}},
    ]},
    geometry: {outcomes: [
      {componentId: components[0]!.id, useSiteId: components[0]!.useSiteId, groupIndex: 0, status: 'mounted-candidate', reason: null, roots: {sampled: 16, measured: 1, truncated: true}, rect: box},
      {componentId: components[1]!.id, useSiteId: components[1]!.useSiteId, groupIndex: 0, status: 'unsupported', reason: 'association-unsupported', roots: {sampled: 0, measured: 0, truncated: false}, rect: null},
      {componentId: components[2]!.id, useSiteId: components[2]!.useSiteId, groupIndex: null, status: 'not-observed', reason: 'index-not-ready', roots: {sampled: 0, measured: 0, truncated: false}, rect: null},
    ]},
    coverage: {initialComponentCount: 3, graphTruncated: false, targetLimitReached: false, unobservedComponents: 1, incompleteGroups: 0},
  };
}
function mixedUnitObservation(observationId: string): InventoryGeometryObservationV1 {
  const result = partialObservation(observationId);
  result.observation.durationMs = 9;
  result.observation.groups[0]!.rootGroups = 2;
  result.observation.groups.push({unitIndex: 1, rootGroups: 0, association: {startMs: 6, endMs: 7}, geometry: null});
  const stale = result.geometry.outcomes[1]!;
  stale.status = 'stale'; stale.reason = 'association-invalidated';
  stale.roots = {sampled: 1, measured: 1, truncated: false};
  result.geometry.outcomes[2]!.groupIndex = 1;
  result.coverage.incompleteGroups = 1;
  return result;
}
function fixture(capabilities = [COMPONENT_INVENTORY_OBSERVATION_CAPABILITY] as string[]) {
  let current = true;
  const request = vi.fn(async ({params}: {params?: {observationId: string}}): Promise<unknown> => observation(params!.observationId));
  const highlight = vi.fn(async (_id: string) => {});
  const scope = {acquireComponentPresentation: () => ({highlightComponent: highlight, dispose() {}}), key: 'original', session: {id: 'session'}, capabilities,
    isCurrent: () => current, transport: {request}} as unknown as PageV2Scope;
  return {scope, request, capabilities, revoke() {current = false;}};
}
const cleanup: Array<() => void> = [];
beforeEach(() => {
  Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});
  vi.stubGlobal('ResizeObserver', class {observe() {} unobserve() {} disconnect() {}});
  const query = Element.prototype.querySelector;
  vi.spyOn(Element.prototype, 'querySelector').mockImplementation(function(selector: string) {
    return selector === ':popover-open' ? null : query.call(this, selector);
  });
});
afterEach(async () => {
  await act(async () => cleanup.splice(0).forEach(close => close()));
  history.replaceState(null, '', '/'); vi.unstubAllGlobals(); vi.restoreAllMocks();
});

it('retains the whole versioned envelope and issues a new correlated identity for each explicit read', async () => {
  const f = fixture();
  const first = await readRuntimeInventoryObservation(f.scope, document, false);
  const second = await readRuntimeInventoryObservation(f.scope, document, true);
  expect(first).toEqual(observation(first.observationId));
  expect(second.observationId).not.toBe(first.observationId);
  expect(f.request.mock.calls.map(([request]) => request)).toEqual([
    {method: 'get_component_inventory_observation', sessionId: 'session', params: {observationId: first.observationId, technical: false}},
    {method: 'get_component_inventory_observation', sessionId: 'session', params: {observationId: second.observationId, technical: true}},
  ]);
});

it('does not request temporal inventory from legacy or differently versioned capability', async () => {
  const f = fixture(['component-exploration', 'component-inventory-observation-v2']);
  await expect(readRuntimeInventoryObservation(f.scope, document, false)).rejects.toThrow('未提供本轮位置观察');
  expect(f.request).not.toHaveBeenCalled();
});

it('preserves candidate root truncation, unsupported and unobserved outcomes with their original group times and coverage', async () => {
  const f = fixture();
  f.request.mockImplementation(async ({params}) => partialObservation(params!.observationId));
  const result = await readRuntimeInventoryObservation(f.scope, document, false);
  expect(result).toEqual(partialObservation(result.observationId));
  expect(result.geometry.outcomes.map(target => target.status)).toEqual(['mounted-candidate', 'unsupported', 'not-observed']);
  expect(result.inventory.components).toHaveLength(4);
  expect(result.inventory.boxes).toHaveLength(1);
  expect(f.request).toHaveBeenCalledTimes(1);
});

async function panel(capabilities = ['component-exploration', COMPONENT_INVENTORY_OBSERVATION_CAPABILITY]) {
  const host = document.createElement('div');
  host.setAttribute('data-dancingai-page-tools', 'test'); document.body.append(host);
  const root = createRoot(host), listeners = new Set<() => void>();
  const component = partialObservation('fixture').inventory.components[0]!;
  let snapshot = {componentId: null as string | null, component: null as typeof component | null, task: 'idle', canStartInspect: true};
  const request = vi.fn(async (input: {method: string; sessionId?: string; params?: Record<string, unknown>}): Promise<unknown> => {
    if (input.method === 'get_component_inventory_observation') return partialObservation(input.params!.observationId as string);
    if (input.method === 'overlay.highlight_component') return {componentId: input.params!.componentId};
    if (input.method === 'get_component_state') return {status: 'error', componentId: input.params!.componentId, error: {code: 'collector-failed', message: 'No Hook fixture', providerReason: 'not-supplied'}};
    if (input.method === 'get_component_exploration' && input.params!.kind === 'inventory') {
      const inventory = partialObservation('fresh').inventory;
      return {...inventory, components: inventory.components.map(node => ({...node, displayName: `Fresh ${input.sessionId} ${node.displayName}`}))};
    }
    if (input.method === 'get_component_exploration' && input.params!.kind === 'summary') return {kind: 'summary', componentId: input.params!.componentId, state: [], events: []};
    if (input.method === 'get_component_exploration' && input.params!.kind === 'detail') return {kind: 'detail', componentId: input.params!.componentId, capturedAt: 1_700_000_000_000, props: {status: 'unavailable', reason: 'not-supplied'}, dom: {status: 'unavailable', reason: 'not-supplied'}};
    if (input.method === 'get_component_summary') return {component};
    throw new Error(`Unexpected request ${input.method}`);
  });
  const highlight = vi.fn(async (_id: string) => {});
  const scope = {acquireComponentPresentation: () => ({highlightComponent: highlight, dispose() {}}), key: 'original', session: {id: 'session'}, capabilities, isCurrent: () => true, transport: {request}} as unknown as PageV2Scope;
  const select = vi.fn(async (id: string) => {
    snapshot = {...snapshot, componentId: id, component: {...component, id}, task: 'inspect-result'};
    listeners.forEach(listener => listener());
  });
  const controller = {getSnapshot: () => snapshot, selectComponent: select, cancelReview() {}, async startInspect() {
    snapshot = {...snapshot, task: 'inspect-selecting'};
    listeners.forEach(listener => listener());
  }} as unknown as PageInspectionController;
  const adapter = {getSnapshot: () => snapshot, subscribe(listener: () => void) {listeners.add(listener); return () => listeners.delete(listener);}} as unknown as PageControlSnapshotAdapter;
  const render = async (open = true, compact = false, activeScope = scope) => act(async () => root.render(
    <InspectionPanel scope={activeScope} document={document} controller={controller} adapter={adapter} open={open} compact={compact} onAddLocal={() => true} onAddRetained={() => {}}/>,
  ));
  cleanup.push(() => {root.unmount(); host.remove();});
  await render();
  const mode = () => host.querySelector<HTMLSelectElement>('[aria-label="组件位置模式"]')!;
  const choose = async (value: string) => act(async () => {mode().value = value; mode().dispatchEvent(new Event('change', {bubbles: true}));});
  const tree = () => host.querySelector<HTMLElement>('[aria-label="组件结构树"]')!;
  const openFreshNavigation = async () => {
    const button = host.querySelector<HTMLButtonElement>('[aria-label="浏览页面结构"]');
    expect(button).not.toBeNull();
    await act(async () => button!.click());
    return host.querySelector<HTMLElement>('[aria-label="页面结构导航"]')!;
  };
  const freshNavigation = () => host.querySelector<HTMLElement>('[aria-label="页面结构导航"]');
  const freshReads = () => request.mock.calls.filter(([input]) => input.method === 'get_component_exploration' && input.params?.kind === 'inventory').length;
  const observations = () => request.mock.calls.filter(([input]) => input.method === 'get_component_inventory_observation');
  return {host, scope, capabilities, request, highlight, select, render, mode, choose, tree, openFreshNavigation, freshNavigation, freshReads, observations};
}

it('keeps the actual Page fresh by default and exposes a legacy Runtime without enabling the optional mode', async () => {
  const f = await panel(['component-exploration']);
  expect(f.mode().value).toBe('fresh');
  expect(f.host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('属性与状态');
  expect(f.tree()).toBeNull();
  expect(f.freshNavigation()).toBeNull();
  await f.openFreshNavigation();
  expect(f.freshNavigation()!.textContent).toContain('Fresh session Panel0');
  const selected = [...f.freshNavigation()!.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Fresh session Panel0')!;
  await act(async () => selected.click());
  expect(f.select).toHaveBeenCalledWith('component_measured', 'inspect');
  expect(f.host.querySelector('[role="tabpanel"]')?.textContent).toContain('当前 Runtime 不支持 Hook 状态读取');
  expect(f.freshNavigation()).toBeNull();
  expect(f.mode().querySelector<HTMLOptionElement>('[value="observation"]')!.disabled).toBe(true);
  expect(f.freshReads()).toBeGreaterThan(0); expect(f.observations()).toHaveLength(0);
});

it('opts into the complete observation surface while selection and locating still use the original current APIs', async () => {
  const f = await panel();
  expect(f.observations()).toHaveLength(0);
  await f.choose('observation');
  await vi.waitFor(() => expect(f.tree().querySelector('[data-tree-node-id="component_measured"]')).not.toBeNull());
  expect(f.mode().value).toBe('observation');
  expect(f.host.querySelector('.dv-inventory-mode-note')?.textContent).toContain('当前归属未知');
  expect(f.observations().length).toBeGreaterThan(0);
  await vi.waitFor(() => expect(f.host.querySelector('[aria-label="本轮位置观察详情"]')).not.toBeNull());
  await act(async () => {f.host.querySelector<HTMLElement>('[aria-label="本轮位置观察详情"]')!.click(); await new Promise(resolve => setTimeout(resolve, 0));});
  await vi.waitFor(() => expect(f.host.querySelector('[aria-label="观察单元读取区间"]')).not.toBeNull());
  expect(f.host.querySelector('[aria-label="观察单元读取区间"]')?.textContent).toContain('0 → 3');
  expect(f.host.querySelector('[aria-label="观察单元读取区间"]')?.textContent).toContain('4 → 6');
  const facts = f.host.querySelector('[aria-label="本轮位置观察"]')!;
  expect(facts.textContent).toContain('association-before-geometry/v1');
  expect(facts.textContent).toContain('最终图未被原目标覆盖');
  expect(facts.textContent).toContain('根读取已截断');
  expect(facts.querySelector('[aria-label="观察目标结果"]')?.textContent).toContain('不支持');
  expect(facts.querySelector('[aria-label="观察目标结果"]')?.textContent).toContain('未观察');
  const row = f.tree().querySelector<HTMLElement>('[data-tree-node-id="component_measured"]')!;
  await act(async () => row.querySelector<HTMLButtonElement>('.exploration-name')!.click());
  expect(f.select).toHaveBeenCalledWith('component_measured', 'inspect');
  expect(f.highlight).toHaveBeenCalledWith('component_measured');
  await act(async () => row.querySelector<HTMLButtonElement>('.exploration-actions')!.focus());
  const locate = row.querySelector<HTMLButtonElement>('[aria-label="定位 Panel0"]')!;
  expect(locate).not.toBeNull(); await act(async () => locate.click());
  expect(f.highlight.mock.calls.length).toBeGreaterThan(1);
  expect(f.request.mock.calls.some(([input]) => input.method === 'overlay.highlight_component')).toBe(false);
  expect(f.request.mock.calls.some(([input]) => /screenshot|capture|operation/.test(input.method))).toBe(false);
  await f.render(true, true); expect(f.mode().value).toBe('observation');
});

it('retains sampled-then-stale times and distinguishes a multi-root unit from a unit that never entered geometry', async () => {
  const f = await panel(), base = f.request.getMockImplementation()!;
  f.request.mockImplementation(async input => input.method === 'get_component_inventory_observation'
    ? mixedUnitObservation(input.params!.observationId as string) : base(input));
  await f.choose('observation');
  await vi.waitFor(() => expect(f.host.querySelector('[aria-label="本轮位置观察详情"]')).not.toBeNull());
  await act(async () => {f.host.querySelector<HTMLElement>('[aria-label="本轮位置观察详情"]')!.click(); await new Promise(resolve => setTimeout(resolve, 0));});
  await vi.waitFor(() => expect(f.host.querySelector('[aria-label="观察单元读取区间"]')).not.toBeNull());
  const rows = f.host.querySelectorAll('[aria-label="观察单元读取区间"] tbody tr');
  expect(Array.from(rows[0]!.children, cell => cell.textContent)).toEqual(['0', '2', '0 → 3', '4 → 6']);
  expect(Array.from(rows[1]!.children, cell => cell.textContent)).toEqual(['1', '0', '6 → 7', '未进入采样']);
  const outcomes = f.host.querySelectorAll('[aria-label="观察目标结果"] tbody tr');
  expect(outcomes[1]!.textContent).toContain('读取已失效');
  expect(outcomes[1]!.textContent).toContain('采样 1 / 有效 1');
  expect(outcomes[1]!.textContent).not.toContain('候选 x');
  const incomplete = Array.from(f.host.querySelectorAll('dt')).find(label => label.textContent === '未进入几何的单元');
  expect(incomplete?.nextElementSibling?.textContent).toBe('1');
});

it.each(['permission', 'malformed', 'unknown'])('keeps %s failures in the chosen mode until the user explicitly returns to fresh', async failure => {
  const f = await panel(), base = f.request.getMockImplementation()!;
  f.request.mockImplementation(async input => {
    if (input.method !== 'get_component_inventory_observation') return base(input);
    if (failure === 'permission') throw new Error('FORBIDDEN');
    if (failure === 'unknown') throw new Error('Original request outcome unavailable');
    return {inventory: partialObservation('invalid').inventory};
  });
  const freshBefore = f.freshReads();
  await f.choose('observation');
  await vi.waitFor(() => expect(f.tree().textContent).toContain('组件读取暂不可用'));
  expect(f.mode().value).toBe('observation'); expect(f.freshReads()).toBe(freshBefore);
  await f.choose('fresh');
  await vi.waitFor(() => expect(f.freshReads()).toBeGreaterThan(freshBefore));
  expect(f.mode().value).toBe('fresh');
});

it('withdraws accepted observation details on capability loss without silently switching to fresh', async () => {
  const f = await panel();
  await f.choose('observation');
  await vi.waitFor(() => expect(f.host.querySelector('[aria-label="本轮位置观察"]')).not.toBeNull());
  const freshBefore = f.freshReads();
  f.capabilities.splice(f.capabilities.indexOf(COMPONENT_INVENTORY_OBSERVATION_CAPABILITY), 1);
  await f.render();
  expect(f.mode().value).toBe('observation');
  expect(f.mode().querySelector<HTMLOptionElement>('[value="observation"]')!.disabled).toBe(true);
  expect(f.host.querySelector('[aria-label="本轮位置观察"]')).toBeNull();
  expect(f.freshReads()).toBe(freshBefore);
  await f.choose('fresh');
  await vi.waitFor(() => expect(f.freshReads()).toBeGreaterThan(freshBefore));
});

it.each(['mode', 'close', 'pick', 'scope'])('rejects an old observation after %s changes instead of replacing the active tree', async change => {
  const f = await panel(), base = f.request.getMockImplementation()!;
  let finish!: (value: unknown) => void;
  f.request.mockImplementation(input => input.method === 'get_component_inventory_observation' ? new Promise(resolve => {finish = resolve;}) : base(input));
  await f.choose('observation');
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
  const originalId = f.observations()[0]![0].params!.observationId as string;
  if (change === 'mode') await f.choose('fresh');
  else if (change === 'close') await f.render(false);
  else if (change === 'pick') await act(async () => f.host.querySelector<HTMLButtonElement>('[aria-label="选择 Runtime 组件"]')!.click());
  else await f.render(true, false, {...f.scope, key: 'replacement', session: {...f.scope.session, id: 'new-session'}});
  const fresh = change === 'mode' || change === 'scope';
  if (fresh) {
    expect(f.host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('属性与状态');
    expect(f.tree()).toBeNull();
    await f.openFreshNavigation();
    const session = change === 'scope' ? 'new-session' : 'session';
    expect(f.freshNavigation()!.textContent).toContain(`Fresh ${session} Panel0`);
    expect(f.request).toHaveBeenCalledWith({method: 'get_component_exploration', sessionId: session, params: {kind: 'inventory', technical: false}});
  }
  const currentSurface = fresh ? f.freshNavigation() : f.tree().querySelector('[data-dancingai-exploration-section]');
  const late = partialObservation(originalId); late.inventory.components[0]!.displayName = 'Late old observation';
  await act(async () => finish(late));
  expect(fresh ? f.freshNavigation() : f.tree().querySelector('[data-dancingai-exploration-section]')).toBe(currentSurface);
  expect(fresh ? f.freshNavigation()!.textContent : f.tree().textContent).not.toContain('Late old observation');
  expect(f.host.querySelector('[aria-label="本轮位置观察"]')).toBeNull();
  if (change === 'mode' || change === 'scope') expect(f.mode().value).toBe('fresh');
  if (change === 'pick') expect(f.mode().disabled).toBe(true);
});

it.each(['uncorrelated', 'legacy', 'malformed', 'permission', 'unknown'])('does not fall back after %s observation failure', async failure => {
  const f = fixture();
  f.request.mockImplementation(async ({params}) => {
    if (failure === 'permission') throw new Error('FORBIDDEN');
    if (failure === 'unknown') throw new Error('Original request outcome unavailable');
    if (failure === 'uncorrelated') return observation('other-request');
    if (failure === 'legacy') return observation(params!.observationId).inventory;
    return {...observation(params!.observationId), observation: {startedAt: 1, durationMs: -1, groups: []}};
  });
  await expect(readRuntimeInventoryObservation(f.scope, document, false)).rejects.toThrow();
  expect(f.request).toHaveBeenCalledTimes(1);
});

it.each(['scope', 'abort', 'navigation', 'capability'])('does not publish an observation after %s withdrawal', async withdrawal => {
  const f = fixture(), abort = new AbortController();
  let finish!: (value: unknown) => void;
  f.request.mockImplementation(() => new Promise(resolve => {finish = resolve;}));
  const pending = readRuntimeInventoryObservation(f.scope, document, false, abort.signal);
  const identity = f.request.mock.calls[0]![0].params!.observationId;
  const rejected = expect(pending).rejects.toThrow();
  if (withdrawal === 'scope') f.revoke();
  else if (withdrawal === 'abort') abort.abort();
  else if (withdrawal === 'navigation') history.pushState(null, '', '/other');
  else f.capabilities.splice(0);
  finish(observation(identity));
  await rejected;
  expect(f.request).toHaveBeenCalledTimes(1);
});
