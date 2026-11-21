// @vitest-environment jsdom
/** @aiPurpose Verify stale reads, explicit operation policy and original audit promotion recovery. */
import {act, StrictMode, type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {PageInspectionRequest, PageInspectionTransport} from '@dancingai/inspection-page/inspection-ui/control';
import type {AuditFinding, IssueRecord, PromoteIssueParams} from '@dancingai/inspection-contracts/protocol';
import type {PageV2TaskProps} from '../src/v2/contracts.js';
import {ObjectDetails} from '../src/v2/investigation/index.js';
import {NativeProperties} from '../src/v2/investigation/presentation/values.js';
import {RuntimeWorkspace} from '../src/v2/investigation/presentation/workspace.js';
import {RuntimeDetails} from '../src/v2/investigation/presentation/runtime-details.js';
import {StateDetails} from '../src/v2/investigation/state.js';
import {createChecksController} from '../src/v2/investigation/checks-controller.js';

Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});
const session = {id: 'session_one', projectId: 'project_one', appName: 'Test', connectedAt: 1};
const evidenceScope = {projectId: session.projectId, sessionId: session.id};
const component = {id: 'root', displayName: 'Observed', useSiteId: 'site:1', childCount: 0, flags: {}, lastSeenAt: 1};
const resources: Array<() => void> = [];
beforeEach(()=>{Object.defineProperty(HTMLDialogElement.prototype,'showModal',{configurable:true,value:function(){this.open=true;}});Object.defineProperty(HTMLDialogElement.prototype,'close',{configurable:true,value:function(){this.open=false;}});});
afterEach(async () => { await act(async () => {for (const close of resources.splice(0)) close();}); });
function deferred() {
  let resolve!: (value: unknown) => void;
  return {promise: new Promise<unknown>(done => {resolve = done;}), resolve: (value: unknown) => resolve(value)};
}
function fixture(respond: (request: PageInspectionRequest) => Promise<unknown>, capabilities: string[] = []) {
  let current = true;
  const requests: PageInspectionRequest[] = [];
  const transport: PageInspectionTransport = {
    request: async request => {requests.push(request); return respond(request);},
    connect: vi.fn(async () => {}), disconnect: vi.fn(async () => {}),
    getConnectionSnapshot: () => ({status: 'connected', failure: null}),
    subscribeConnection: () => () => {}, subscribeEvents: () => () => {},
  };
  const props: PageV2TaskProps = {
    scope: {key: 'scope_one', session, capabilities, transport, isCurrent: () => current},
    component, target: {type: 'component', componentId: component.id},
    onSelectComponent: vi.fn(async () => {}), onOpenIssue: vi.fn(),
  };
  return {props, requests, transport, revoke: () => {current = false;}};
}
async function render(props: PageV2TaskProps) {
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  resources.push(() => {root.unmount(); container.remove();});
  await act(async () => {root.render(<StrictMode><ObjectDetails {...props}/></StrictMode>);});
  return {container, update: async (next: PageV2TaskProps) => {await act(async () => {root.render(<StrictMode><ObjectDetails {...next}/></StrictMode>);});}};
}
async function click(container: HTMLElement, label: string) {
  const button = [...container.querySelectorAll('button')].find(item => item.textContent === label);
  expect(button, label).toBeTruthy();
  await act(async () => {button!.click();});
}
const stateReply = (id: string, value: string) => ({status: 'found', componentId: id, snapshot: {componentId: id, capturedAt: 1, hooks: [{index: 0, value}]}, cacheStatus: 'miss', adapterErrors: []});

describe('v2 investigation authority and effect policy', () => {
  it('reads state on entry and rejects a late response for another component', async () => {
    const pending = deferred(); const f = fixture(async () => pending.promise);
    const ui = await render(f.props); expect(f.requests.length).toBeGreaterThan(0);
    expect(f.requests.every(request => request.method === 'get_component_state' && request.params.componentId === 'root')).toBe(true);
    await ui.update({...f.props, component: {...component, id: 'other', displayName: 'Other'}});
    await act(async () => {pending.resolve(stateReply('root', 'old-secret'));});
    expect(ui.container.textContent).not.toContain('old-secret');
    expect(f.requests.some(request => request.method === 'get_component_state' && request.params.componentId === 'other')).toBe(true); expect(f.transport.disconnect).not.toHaveBeenCalled();
  });
  it('scope revocation fences both late state replies and further reads', async () => {
    const pending = deferred(); const f = fixture(async () => pending.promise); const ui = await render(f.props);
    const reads = f.requests.length; f.revoke();
    await act(async () => {pending.resolve(stateReply('root', 'withdrawn-value'));});
    expect(ui.container.textContent).not.toContain('withdrawn-value');
    expect(f.requests).toHaveLength(reads);
  });
  it('valid parameters and confirmation precede one mutation; lost reply blocks replay', async () => {
    const f = fixture(async request => {
      if (request.method === 'get_component_operations') return {status: 'found', componentId: 'root', revision: 'revision:1', operations: [{id: 'op:set', componentId: 'root', name: 'setValue', source: 'ref', safety: 'mutation', parameters: [{name: 'value', type: 'number', required: true}]}], cacheStatus: 'miss', providerErrors: [], truncated: false};
      if (request.method === 'invoke_component_operation') throw new Error('lost reply after effect');
      throw new Error('unexpected method');
    }, ['component-operations']);
    const ui = await render(f.props);
    await click(ui.container, '操作'); await click(ui.container, '发现操作');
    const invokeButton = () => [...ui.container.querySelectorAll('button')].find(item => item.textContent === '确认影响…')!;
    expect(invokeButton().disabled).toBe(true);
    const input = ui.container.querySelector('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '3');
      input.dispatchEvent(new Event('input', {bubbles: true}));
    });
    expect(invokeButton().disabled).toBe(false);
    await click(ui.container, '确认影响…');
    expect(f.requests.some(request => request.method === 'invoke_component_operation')).toBe(false);
    await click(ui.container, '取消');
    expect(f.requests.some(request => request.method === 'invoke_component_operation')).toBe(false);
    await click(ui.container, '确认影响…'); await click(ui.container, '确认执行一次');
    expect(f.requests.filter(request => request.method === 'invoke_component_operation')).toMatchObject([{params: {confirmed: true, args: [3], discoveryRevision: 'revision:1'}}]);
    expect(ui.container.textContent).toContain('操作结果：未知'); expect(invokeButton().disabled).toBe(true);
    await click(ui.container, '确认影响…');
    expect(f.requests.filter(request => request.method === 'invoke_component_operation')).toHaveLength(1);
    await ui.update({...f.props, component: {...component, id: 'other'}});
    await ui.update(f.props);
    expect(ui.container.textContent).toContain('结果仍未知');
    await click(ui.container, '操作'); await click(ui.container, '发现操作');
    expect(f.requests.filter(request => request.method === 'get_component_operations')).toHaveLength(1);
  });
});

const finding: AuditFinding = {id: 'finding_one', runId: 'run_one', scope: evidenceScope, category: 'accessibility', ruleId: 'image-alt', severity: 'serious', title: 'Missing alt', description: 'Image lacks alternative text', status: 'unreviewed', target: {type: 'component', componentId: 'root'}, observedAt: 1};
const run = {id: 'run_one', scope: evidenceScope, status: 'completed', startedAt: 1, finishedAt: 2, findingCount: 1, truncated: false, limitations: []};
const lookup = {status: 'found', ...evidenceScope, run, findings: [finding], limit: 50, truncated: false, limitations: []};
const promotion = {origin: 'audit', findingId: finding.id, issueType: 'manual_review', domain: 'general'} as const;
const capabilities = ['run_component_audit', 'run_page_audit', 'get_audit_run', 'promote_issue'];
const absent = {status: 'not-requested'} as const;
const issue: IssueRecord = {id: 'actual_issue', revision: 1, scope: evidenceScope, type: 'manual_review', target: {type: 'component', componentId: 'root'}, component: {id: 'root', displayName: 'Observed'}, annotation: {content: 'Missing alt', severity: 'bug'}, evidence: {state: absent, visual: absent, timeline: absent, screenshot: absent, operation: absent, browser: absent, anomaly: absent, diff: absent, limitations: []}, resolution: {status: 'open'}, createdAt: 1};
function own(props: PageV2TaskProps) {const controller = createChecksController(props); resources.push(() => controller.dispose()); return controller;}

describe('v2 explicit checks', () => {
  it('loads retained findings without collecting and promotes their canonical source once', async () => {
    const f = fixture(async request => {
      if (request.method === 'get_audit_run') return lookup;
      if (request.method === 'promote_issue') return {status: 'created', issue, promotion: {...request.params as PromoteIssueParams, scope: evidenceScope}};
      throw new Error('unexpected request');
    }, capabilities);
    const controller = own(f.props); expect(f.requests).toHaveLength(0);
    await controller.promote(run.id, promotion); expect(f.requests).toHaveLength(0);
    await controller.load(run.id); await controller.promote(run.id, promotion); await controller.promote(run.id, promotion);
    expect(f.requests.map(request => request.method)).toEqual(['get_audit_run', 'promote_issue']);
    expect(f.requests[1]?.params).toMatchObject({origin: 'audit', findingId: finding.id, runId: run.id, explicit: true, taxonomy: {source: 'audit_promotion', category: finding.category}});
    expect(f.props.onOpenIssue).toHaveBeenCalledExactlyOnceWith(issue); expect(controller.receipt(run.id, finding.id)?.status).toBe('created');
  });
  it('lost promotion receipt survives remount and never authorizes replay', async () => {
    const f = fixture(async request => {if (request.method === 'get_audit_run') return lookup; throw new Error('lost mutation reply');}, capabilities);
    const controller = own(f.props); await controller.load(run.id); await controller.promote(run.id, promotion);
    expect(controller.receipt(run.id, finding.id)?.status).toBe('unknown'); controller.dispose();
    const next = own(f.props); await next.load(run.id); await next.promote(run.id, promotion);
    expect(f.requests.filter(request => request.method === 'promote_issue')).toHaveLength(1);
    expect(f.props.onOpenIssue).not.toHaveBeenCalled(); expect(f.transport.disconnect).not.toHaveBeenCalled();
  });
  it('navigation that immediately unmounts cannot erase a known promotion receipt', async () => {
    const f = fixture(async request => request.method === 'get_audit_run' ? lookup : {status: 'created', issue, promotion: {...request.params as PromoteIssueParams, scope: evidenceScope}}, capabilities);
    const controller = own({...f.props, onOpenIssue: () => controller.dispose()});
    await controller.load(run.id); await controller.promote(run.id, promotion);
    expect(controller.receipt(run.id, finding.id)).toEqual({status: 'created', issue});
  });
  it('cancelled page audit waiting neither loads late findings nor repeats collection', async () => {
    const pending = deferred(); const f = fixture(async () => pending.promise, capabilities);
    const controller = own({...f.props, component: null, target: null}); const work = controller.run('page'); controller.cancelWait();
    const params = f.requests[0]!.params as {requestId: string; maxFindings: number};
    pending.resolve({status: 'completed', ...evidenceScope, requestId: params.requestId, maxFindings: params.maxFindings, run: {...run, page: {rulesetId: 'rules', documentId: 'doc', url: 'https://fixture.test', registryGeneration: 1, definitionGeneration: 1, viewportWidth: 800, viewportHeight: 600, maxFindings: 50}}, truncated: false, limitations: []});
    await work; expect(controller.getState().execution.status).toBe('unknown');
    expect(f.requests.map(request => request.method)).toEqual(['run_page_audit']);
  });
  it('scope withdrawal during promotion suppresses navigation and retains unknown effect', async () => {
    const pending = deferred(); const f = fixture(async request => request.method === 'get_audit_run' ? lookup : pending.promise, capabilities);
    const controller = own(f.props); await controller.load(run.id); const work = controller.promote(run.id, promotion); f.revoke();
    pending.resolve({status: 'created', issue, promotion: {...f.requests[1]!.params as PromoteIssueParams, scope: evidenceScope}});
    await work; expect(f.props.onOpenIssue).not.toHaveBeenCalled(); expect(controller.receipt(run.id, finding.id)?.status).toBe('unknown');
  });
});


async function renderReading(element: ReactNode) {
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  resources.push(() => {root.unmount(); container.remove();});
  await act(async () => {root.render(<StrictMode>{element}</StrictMode>);});
  return container;
}
const detailReply = (id = 'root') => ({kind: 'detail', componentId: id, capturedAt: 10,
  props: {status: 'found', value: {disabled: false, count: 0, label: '', pending: {$type: 'undefined'}}},
  dom: {status: 'found', value: {roots: [{tag: 'button', role: 'button', name: 'Continue', text: 'Continue to checkout'}], truncated: true, gaps: ['DOM is an observation, not authored design.']}}});

describe('compact Runtime native reading', () => {
  it('keeps falsy values and encoded record keys readable without expanding scalar rows', async () => {
    const value = {$type: 'record', entries: [
      {key: 'enabled', value: false}, {key: 'count', value: 0}, {key: 'label', value: ''},
      {key: 'missing', value: {$type: 'undefined'}}, {key: 'empty', value: null},
      {key: '$type', value: 'literal property'}, {key: '__proto__', value: {$type: 'redacted'}},
      {key: 'settings', value: {mode: 'safe'}},
    ], truncated: {$type: 'max-total'}};
    const ui = await renderReading(<NativeProperties value={value}/>);
    const rows = ui.querySelector('[aria-label="Props 键值"]')!;
    const row = (name: string) => [...rows.children].find(child => child.querySelector('dt')?.textContent === name)!;
    for (const [name, text] of [['enabled', 'false'], ['count', '0'], ['label', '""'], ['missing', 'undefined'], ['empty', 'null']]) {
      expect(row(name!).querySelector('dd')?.textContent).toBe(text);
      expect(row(name!).querySelector('details')).toBeNull();
    }
    expect(row('$type').textContent).toContain('literal property');
    expect(row('__proto__').querySelector('[data-value-kind="redacted"]')).not.toBeNull();
    expect(row('settings').querySelector('dialog')).toBeNull();expect(row('settings').querySelector('[aria-haspopup=dialog]')).not.toBeNull();
    expect(ui.textContent).toContain('Props 记录已截断');
    await click(ui,'原始 Props');expect(ui.querySelector('.dv-runtime-raw pre')?.textContent).toBe(JSON.stringify(value, null, 2));
  });
  it('shows native rendered content and freshness while keeping gaps locally available', async () => {
    const f = fixture(async () => detailReply());
    const ui = await renderReading(<RuntimeDetails scope={f.props.scope} componentId="root"/>);
    expect(ui.querySelector('[aria-label="Props 键值"]')?.textContent).toContain('disabledfalse');
    const content = ui.querySelector('.dv-runtime-rendered-text')!;
    expect(content.textContent).toBe('Continue to checkout'); expect(content.closest('details')).toBeNull();
    expect(ui.querySelector('time')?.getAttribute('datetime')).toBe(new Date(10).toISOString());
    expect(ui.textContent).toContain('渲染内容已截断');
    const limitations = ui.querySelector('.dv-runtime-limitations') as HTMLDetailsElement;
    expect(limitations.querySelector('dialog')).toBeNull();await click(ui,'DOM 观察限制 · 1'); expect(limitations.textContent).toContain('DOM is an observation');
    const foreign = fixture(async () => detailReply('other'));
    const rejected = await renderReading(<RuntimeDetails scope={foreign.props.scope} componentId="root"/>);
    expect(rejected.textContent).not.toContain('Continue to checkout');
  });
  it('exposes Hook cache freshness and partial adapter failures beside scalar values', async () => {
    const result = {status: 'found', componentId: 'root', snapshot: {componentId: 'root', capturedAt: 100, hooks: [{index: 0, name: 'isOpen', kind: 'useState', value: false}], relatedGlobalState: [{adapter: 'store', value: 0, capturedAt: 90}]}, cacheStatus: 'hit', adapterErrors: [{adapterId: 'partial', code: 'collector-failed', message: 'adapter unavailable'}]};
    const f = fixture(async () => result);
    const ui = await renderReading(<StateDetails {...f.props}/>);
    expect(ui.querySelector('[aria-label="Hook 状态"]')?.textContent).toContain('isOpenfalse');
    expect(ui.querySelector('[aria-label="外部状态值"]')?.textContent).toContain('store0');
    expect(ui.querySelector('.dv-runtime-freshness')?.textContent).toContain('缓存观察');
    expect(ui.textContent).toContain('partial：adapter unavailable');
    await click(ui,'原始状态快照');expect(ui.querySelector('.dv-runtime-raw pre')?.textContent).toBe(JSON.stringify(result, null, 2));
  });
  it('preserves a pending audit and cancelled uncertainty across task switches without implicit effects', async () => {
    const pending = deferred();
    const f = fixture(async request => {
      if (request.method === 'get_component_state') return stateReply('root', 'current');
      if (request.method === 'get_component_exploration') return detailReply();
      if (request.method === 'run_component_audit') return pending.promise;
      throw new Error('unexpected effect');
    }, [...capabilities, 'component-operations']);
    const ui = await renderReading(<RuntimeWorkspace {...f.props}/>);
    await click(ui, '检查'); await click(ui, '操作');
    expect(f.requests.every(request => ['get_component_state', 'get_component_exploration'].includes(request.method))).toBe(true);
    await click(ui, '检查'); await click(ui, '检查此组件');
    await click(ui, '资料'); await click(ui, '操作'); await click(ui, '检查');
    expect(ui.querySelector('[aria-label="检查"]')?.textContent).toContain('正在检查');
    await click(ui, '取消等待'); await click(ui, '资料'); await click(ui, '检查');
    expect(ui.querySelector('[aria-label="检查"]')?.textContent).toContain('原请求');
    expect(f.requests.filter(request => request.method === 'run_component_audit')).toHaveLength(1);
    expect(f.requests.some(request => ['get_component_operations', 'invoke_component_operation', 'promote_issue'].includes(request.method))).toBe(false);
  });
  it('presents retained findings and requires confirmation before any canonical promotion', async () => {
    const f = fixture(async request => {
      if (request.method === 'get_component_state') return stateReply('root', 'current');
      if (request.method === 'get_component_exploration') return detailReply();
      if (request.method === 'get_audit_run') return {...lookup, status: 'truncated', run: {...run, truncated: true, limitations: ['partial document']}, truncated: true, limitations: ['partial document']};
      throw new Error('unexpected effect');
    }, capabilities);
    const ui = await renderReading(<RuntimeWorkspace {...f.props}/>); await click(ui, '检查');await click(ui,'读取已有检查');
    const input = ui.querySelector('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, run.id);
      input.dispatchEvent(new Event('input', {bubbles: true}));
    });
    await click(ui, '读取已有结果');
    expect(ui.querySelector('[aria-label="检查发现"]')?.textContent).toContain('Missing alt');
    expect(ui.querySelector('.dv-runtime-severity-summary')?.textContent).toContain('较严重 1');
    await click(ui,'关闭');expect(ui.textContent).toContain('结果已截断');await click(ui,'检查限制 · 1');expect(ui.textContent).toContain('partial document');await click(ui,'关闭');
    await click(ui, '转为反馈单…');
    expect(ui.querySelector('[role="alertdialog"]')?.textContent).toContain('确认转为反馈单');
    expect(f.requests.some(request => request.method === 'promote_issue')).toBe(false);
    await click(ui, '取消'); expect(ui.querySelector('[role="alertdialog"]')).toBeNull();
    await click(ui, '资料'); await click(ui, '检查');
    expect(ui.querySelector('[aria-label="检查发现"]')?.textContent).toContain('Missing alt');
    expect(f.requests.filter(request => request.method === 'get_audit_run')).toHaveLength(1);
  });
});

it('explains native component projection unavailability without inventing findings or retrying', async () => {
  let receipt: unknown;
  const f = fixture(async request => {
    if (request.method === 'get_component_state') return stateReply('root', 'current');
    if (request.method === 'get_component_exploration') return detailReply();
    if (request.method === 'run_component_audit') return receipt = {...evidenceScope, componentId: 'root', requestId: request.params.requestId, maxFindings: 50, status: 'unavailable', reason: 'projection-unavailable'};
    throw new Error('unexpected effect');
  }, capabilities);
  const ui = await renderReading(<RuntimeWorkspace {...f.props}/>); await click(ui, '检查'); await click(ui, '检查此组件');
  expect(ui.querySelector('.dv-runtime-unavailable')?.textContent).toContain('无法把检查结果可靠地归属到此组件');
  await click(ui,'原生检查回执');expect(ui.querySelector('.dv-runtime-unavailable pre')?.textContent).toBe(JSON.stringify(receipt, null, 2));await click(ui,'关闭');
  expect(ui.querySelector('[aria-label="检查发现"]')).toBeNull();
  const pageAction = [...ui.querySelectorAll('button')].find(button => button.textContent === '检查整个页面')!;
  expect(pageAction.disabled).toBe(false);
  await click(ui, '资料'); await click(ui, '检查');
  expect(ui.querySelector('.dv-runtime-unavailable')?.textContent).toContain('组件范围不可用');
  expect(f.requests.filter(request => request.method === 'run_component_audit')).toHaveLength(1);
  expect(f.requests.some(request => ['get_audit_run', 'run_page_audit', 'promote_issue'].includes(request.method))).toBe(false);
});
