/** Verify the original persistence boundary used by Studio's 保存与引用 dialog. */
// @vitest-environment jsdom
import {act} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach, expect, it, vi} from 'vitest';
import {ProviderCopyActions} from '../src/context-workspace/copy-actions.js';
import {createRuntimeInspectionProvider} from '../src/context-workspace/provider.js';
import type {PageV2Scope} from '../src/v2/contracts.js';
import type {ContextComposerOptions} from '@dancingai/inspection-page/feedback-ui/context-composer';
Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});
const cleanup: Array<() => void> = [];
afterEach(async () => {await act(async () => cleanup.splice(0).forEach(fn => fn())); vi.restoreAllMocks();});
async function mount(retain: NonNullable<ContextComposerOptions['retain']>) {
  const component = {id: 'a', displayName: 'Original A', useSiteId: `dus_${'a'.repeat(32)}`, childCount: 0, flags: {}, lastSeenAt: 1};
  const scope = {key: 'original', session: {id: 'session', projectId: 'project', appName: 'fixture', connectedAt: 1}, capabilities: ['component-exploration'], isCurrent: () => true, transport: {request: vi.fn(async ({method, params}) => {
    if (method === 'get_component_summary') return {component: {...component, id: params.componentId, displayName: params.componentId === 'a' ? 'Original A' : 'Later B'}};
    if (method === 'get_component_exploration') return {kind: 'inventory', components: [component], boxes: [], truncated: false};
    return {status: 'unavailable', componentId: params?.componentId, reason: 'collector-not-registered'};
  })}} as unknown as PageV2Scope;
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host), add = vi.fn<(...values: unknown[]) => Promise<boolean>>(async () => true);
  cleanup.push(() => {root.unmount(); host.remove();});
  const provider = createRuntimeInspectionProvider(scope, document);
  const capture = vi.spyOn(provider, 'capture');
  let nodeId = 'a', enabled = true;
  const render = async () => act(async () => root.render(<ProviderCopyActions provider={provider} document={document} nodeId={nodeId} enabled={enabled} retentionOnly retain={retain} onAddLocal={add} onAddRetained={async (capture, result) => {await add(capture, result);}}/>));
  await render();
  let saves = 0;
  const button = (label: string) => [...host.querySelectorAll('button')].find(button => (button.getAttribute('aria-label') || button.textContent) === label);
  const click = async (text: string) => {await act(async () => {
    expect(button(text), `button ${text}`).toBeTruthy(); button(text)!.click();
    if (text === '保存上下文') {saves++; await vi.waitFor(() => expect(retain).toHaveBeenCalledTimes(saves));}
  });};
  return {host, add, capture, button, click, select: async (id: string) => {nodeId = id; await render();}, enable: async (value: boolean) => {enabled = value; await render();}};
}
it.each(['partial', 'unknown'] as const)('keeps %s effects in the retention-only owner without opening Feedback or retrying', async effect => {
  const retain = vi.fn(async () => ({state: 'failed' as const, effect, message: `${effect} save`, steps: [{kind: 'bytes' as const, address: 'old', effect: 'saved' as const}]}));
  const f = await mount(retain); await f.click('保存上下文');
  expect(f.host.textContent).toContain(`${effect} save`); expect(f.host.textContent).toContain('"address": "old"');
  expect(f.add).not.toHaveBeenCalled(); expect(retain).toHaveBeenCalledTimes(1);
  expect(f.host.querySelector('[data-harness-page-context]')).toBeNull();
  const save = f.button('保存上下文')!;
  expect(save.disabled).toBe(true);
  for (const label of ['读取截图', '复制现场', '添加到反馈', '截图到反馈']) expect(f.button(label)).toBeUndefined();
  await f.enable(false); await f.enable(true);
  await act(async () => save.click()); expect(retain).toHaveBeenCalledTimes(1); expect(f.capture).toHaveBeenCalledTimes(1); expect(save.disabled).toBe(true);
});
it('treats a lost save reply as unknown and never repeats that frozen write', async () => {
  const retain = vi.fn().mockRejectedValue(new Error('offline'));
  const f = await mount(retain); await f.click('保存上下文');
  expect(f.host.textContent).toContain('offline'); expect(f.add).not.toHaveBeenCalled();
  const save = [...f.host.querySelectorAll('button')].find(button => button.textContent === '保存上下文')!;
  await act(async () => save.click()); expect(retain).toHaveBeenCalledOnce(); expect(save.disabled).toBe(true);
});
it('allows an explicit retry of a definitely effect-free failure using the same frozen capture', async () => {
  const retain = vi.fn().mockResolvedValueOnce({state: 'failed', effect: 'none', message: 'not attempted', steps: []}).mockResolvedValue({state: 'saved', reference: {resourceAddress: 'contexts/a.yaml', readUrl: 'http://localhost/context/a'}, steps: []});
  const f = await mount(retain); await f.click('保存上下文'); await f.click('保存上下文');
  expect(retain.mock.calls[0]![0]).toBe(retain.mock.calls[1]![0]); expect(f.capture).toHaveBeenCalledTimes(1);
});
it('keeps a saved URL selectable after clipboard denial and withdraws it when selection changes', async () => {
  const retain = vi.fn().mockResolvedValue({state: 'saved', reference: {resourceAddress: 'contexts/a.yaml', readUrl: 'http://localhost/context/a', summary: {label: 'A'}}, steps: []});
  const f = await mount(retain); await f.click('保存上下文');
  Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {writeText: vi.fn(async () => {throw new Error('denied');})}});
  await f.click('复制引用'); await f.click('复制引用');
  const result = f.host.querySelector('[aria-label="Inspection保存结果"]')!;
  expect(result.textContent).toContain('Original A');
  expect(result.querySelector('input')!.value).toBe('http://localhost/context/a');
  expect(f.host.textContent).toContain('手动复制'); expect(retain).toHaveBeenCalledTimes(1); expect(f.add).not.toHaveBeenCalled();
  await f.select('b'); expect(f.host.querySelector('[aria-label="Inspection保存结果"]')).toBeNull();
  expect(f.host.querySelector('[aria-label="手动复制检查上下文"]')).toBeNull(); expect(retain).toHaveBeenCalledTimes(1);
  await f.click('保存上下文'); expect(f.host.querySelector('[aria-label="Inspection保存结果"]')!.textContent).toContain('Later B');
  expect(retain.mock.calls[1]![0].snapshot.component.id).toBe('b');
});
it('copies and exposes service-scoped retained references without inventing a URL', async () => {
  const retain = vi.fn(async () => ({state: 'saved' as const, reference: {resourceAddress: 'contexts/a.yaml', service: {serverId: 'server', spaceId: 'space'}, summary: {label: 'A'}}, steps: []}));
  const f = await mount(retain);
  const copy = vi.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {writeText: copy}});
  await f.click('保存上下文'); await f.click('复制引用');
  expect(copy).toHaveBeenCalledWith('server / space / contexts/a.yaml');
  expect(f.host.querySelector<HTMLInputElement>('input[aria-label="上下文读取地址"]')!.value).toBe('server / space / contexts/a.yaml');
  expect(f.add).not.toHaveBeenCalled(); await f.click('添加已保存引用到反馈');
  expect(f.add).toHaveBeenCalledWith(await f.capture.mock.results[0]!.value, await retain.mock.results[0]!.value); expect(retain).toHaveBeenCalledTimes(1);
});
