/** @aiPurpose Verify the Studio shell against persistent native panel roots and current-panel capture ports. */
// @vitest-environment jsdom
import {act, useEffect, useImperativeHandle, type ComponentProps} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {InspectionPanel} from '../../src/context-workspace/inspection-panel.js';
import {Workspace} from '../../src/v2/workspace.js';
import {frameTargetStore} from '../../src/frames/target.js';
import type {PageV2Scope} from '../../src/v2/contracts.js';
import type {InspectionActionPorts} from '../../src/context-workspace/copy-actions.js';
import type {ContextComposerOptions} from '@dancingai/inspection-page/feedback-ui/context-composer';
import {bindPanelShortcut, createPanelPreferences} from '@dancingai/ui/dom';

const ports = vi.hoisted(() => ({capture: vi.fn(), page: vi.fn(), htmlPick: vi.fn(), htmlSelect: vi.fn(), runtimePick: vi.fn(), htmlStructure: vi.fn(), htmlScreenshot: vi.fn(), runtimeStructure: vi.fn(), runtimeScreenshot: vi.fn(), quick: undefined as ContextComposerOptions['quickActions']}));
vi.mock('../../src/context-workspace/provider.js', () => ({createRuntimeInspectionProvider: () => ({capture: ports.capture, isCurrent: () => true})}));
vi.mock('../../src/context-workspace/capture.js', () => ({captureRuntimePageContext: (...args: unknown[]) => ports.page(...args)}));
vi.mock('@dancingai/inspection/client', () => ({createConsoleContextReader: () => ({read: () => undefined, dispose() {}})}));
vi.mock('../../src/context-workspace/html/panel.js', () => ({HtmlInspectionPanel: ({ref, onStudioActions, onPicking}: {ref: never; onPicking?(active: boolean): void; onStudioActions?: InspectionActionPorts['onStudioActions']}) => {
  useImperativeHandle(ref, () => ({startPick: (options?: {onFinish?(): void}) => {onPicking?.(true); ports.htmlPick({...options, onFinish: () => {onPicking?.(false); options?.onFinish?.();}});}, cancelPick: () => onPicking?.(false), select: ports.htmlSelect}));
  useEffect(() => {onStudioActions?.({structure: ports.htmlStructure, screenshot: ports.htmlScreenshot}); return () => onStudioActions?.(undefined);}, [onStudioActions]);
  return <input aria-label="HTML selection" defaultValue="HTML original"/>;
}}));
vi.mock('../../src/context-workspace/inspection-panel.js', () => ({InspectionPanel: ({onAddLocal, onStudioActions, ref}: {onAddLocal(capture: unknown): void; onStudioActions?: InspectionActionPorts['onStudioActions']; ref: never}) => {
  useImperativeHandle(ref, () => ({startPick: ports.runtimePick, cancelPick: vi.fn()}));
  useEffect(() => {onStudioActions?.({structure: ports.runtimeStructure, screenshot: ports.runtimeScreenshot}); return () => onStudioActions?.(undefined);}, [onStudioActions]);
  return <><input aria-label="Runtime selection" defaultValue="Runtime original"/><button onClick={() => onAddLocal({snapshot: {kind: 'component', component: {id: 'original'}}})}>Local context</button></>;
}}));
vi.mock('../../src/context-workspace/feedback-panel.js', () => ({FeedbackPanel: ({quickActions}: {quickActions: ContextComposerOptions['quickActions']}) => {ports.quick = quickActions; return <textarea aria-label="Feedback draft" defaultValue="Original draft"/>;}}));
vi.mock('../../src/context-workspace/css/panel.js', () => ({CssPanel: ({target, pickHtml, pickRuntime}: {target?: {label: string}; pickHtml?(): void; pickRuntime?(): void}) => <><div data-testid="css-target">{target?.label}</div><input aria-label="CSS draft" defaultValue="CSS original"/><button onClick={pickHtml}>CSS HTML picker</button>{pickRuntime && <button onClick={pickRuntime}>CSS Runtime picker</button>}</>}));
vi.mock('../../src/context-workspace/objects/panel.js', () => ({ObjectInspectionPanel: () => <input aria-label="Object selection" defaultValue="Object original"/>}));
Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});
const cleanup: Array<() => void> = [];
beforeEach(() => {
  localStorage.clear(); ports.quick = undefined;
  for (const [name, id] of [['htmlStructure', 'html-panel-depth-2'], ['htmlScreenshot', 'html-selected-image'], ['runtimeStructure', 'runtime-panel-depth-4'], ['runtimeScreenshot', 'runtime-selected-image']] as const) {
    ports[name].mockImplementation(async (signal: AbortSignal) => {signal.throwIfAborted(); return {snapshot: {kind: 'component', component: {id}}};});
  }
});
afterEach(async () => {await act(async () => cleanup.splice(0).forEach(fn => fn())); vi.clearAllMocks();});
async function mount(connected = true, role: 'subject' | 'tool' = 'subject', withRuntime = true) {
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host);
  cleanup.push(() => {root.unmount(); host.remove();});
  const scope = {key: 'original', isCurrent: () => true} as PageV2Scope;
  let snapshot: {task: string; canStartInspect: boolean; componentId?: string; component?: {id: string; displayName: string}} = {task: 'idle', canStartInspect: true};
  const connection = {scope: connected ? scope : null};
  const retain = vi.fn(), addLocal = vi.fn(async () => true);
  let open = () => {};
  const feedbackSession = {mount: {setOpen: (callback: () => void) => {open = callback;}, attach() {}}, show: async () => {open(); return {state: 'accepted', requestId: 'show'};}, addLocal, acknowledge: vi.fn(async () => true)};
  ports.capture.mockResolvedValue({snapshot: {kind: 'component', component: {id: 'original'}}});
  const props = {renderRuntimePanel: ({picker, actions}: Parameters<NonNullable<ComponentProps<typeof Workspace>['renderRuntimePanel']>>[0]) => <InspectionPanel {...({...actions, ref: picker} as ComponentProps<typeof InspectionPanel>)}/>, host, ...(withRuntime ? {session: {subscribe: () => () => {}, getSnapshot: () => connection}, controller: {cancelRead: vi.fn()}, adapter: {subscribe: () => () => {}, getSnapshot: () => snapshot}} : {}), options: {document, role, onRemove: vi.fn(), restoreFocus: null, contextRetention: retain}, fileFeedback: undefined, openRequest: 0, saved: null, feedbackSession};
  await act(async () => root.render(<Workspace {...props as never}/>));
  const click = async (label: string) => act(async () => {const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find(button => (button.getAttribute('aria-label') || button.textContent) === label); expect(button, `button ${label}`).toBeTruthy(); button!.click();});
  const panel = (name: string) => host.querySelector<HTMLElement>(`[data-surface="${name}"]`)!;
  const visibleInspectors = () => [...host.querySelectorAll<HTMLElement>('.dv-tool-inspection')].filter(panel => !panel.hidden && panel.dataset.active === 'true').map(panel => panel.dataset.surface);
  return {host, scope, retain, addLocal, click, panel, visibleInspectors, async updateSnapshot(patch: Partial<typeof snapshot>) {snapshot = {...snapshot, ...patch}; await act(async () => root.render(<Workspace {...props as never}/>));}};
}
it('restores requested panels in one Inspector, ignores historic compact presentation and remembers close', async () => {
  const preferences = createPanelPreferences(document, 'page');
  preferences.save('html', {open: true, compact: true}); preferences.save('runtime', {open: true, compact: true}); preferences.save('css', {open: true, compact: true});
  const f = await mount(false, 'tool');
  expect(f.panel('html').hidden).toBe(false); expect(f.panel('runtime').hidden).toBe(false);
  for (const name of ['html', 'runtime', 'css']) expect(f.panel(name).dataset.compact).toBe('false');
  expect(f.visibleInspectors()).toEqual(['css']);
  await f.click('展开 Inspection'); await f.click('HTML Inspection'); expect(f.visibleInspectors()).toEqual(['html']); await f.click('CSS'); expect(f.visibleInspectors()).toEqual(['css']); await f.click('HTML Inspection');
  expect(f.host.querySelector('[aria-label="收起HTML Inspection"],[aria-label="展开HTML Inspection"]')).toBeNull();
  await f.click('HTML Inspection'); expect(preferences.read('html').open).toBe(false);
  const next = await mount(false, 'tool');
  expect(next.panel('html').hidden).toBe(true); expect(next.panel('css').hidden).toBe(false);
});
it('keeps the Studio closed on an HTML-only page with a saved Runtime preference', async () => {
  const preferences = createPanelPreferences(document, 'page');
  preferences.save('runtime', {open: true});
  localStorage.setItem('dancingai.page-tools.v2.preferences', JSON.stringify({mode: 'standard'}));
  const f = await mount(false, 'tool', false);
  const studio = f.host.querySelector<HTMLElement>('.dv-tool-panels')!;
  expect(studio.hidden).toBe(true);
  await f.click('HTML Inspection');
  expect(studio.hidden).toBe(false);
  expect(f.visibleInspectors()).toEqual(['html']);
  await f.click('关闭HTML Inspection');
  expect(studio.hidden).toBe(true);
});
it('adds a panel capture through the original local feedback owner without invoking remote retention', async () => {
  const f = await mount(); await f.click('React / Runtime Inspection'); await f.click('Local context');
  expect(ports.capture).not.toHaveBeenCalled();
  expect(f.addLocal).toHaveBeenCalledWith({snapshot: {kind: 'component', component: {id: 'original'}}});
  expect(f.retain).not.toHaveBeenCalled();
});
it('opens iframe HTML inspection from lightweight mode while preserving the feedback draft root', async () => {
  const f = await mount(false, 'tool'); await f.click('展开 Inspection'); await f.click('反馈');
  const editor = f.host.querySelector<HTMLTextAreaElement>('[aria-label="Feedback draft"]')!; editor.value = 'unsaved local draft';
  expect(f.host.querySelector('.dv-tools')!.getAttribute('data-mode')).toBe('lightweight');
  await act(async () => frameTargetStore(document).update({selection: {kind: 'html', id: 'original-iframe', open: true}}));
  expect(f.host.querySelector('.dv-tools')!.getAttribute('data-mode')).toBe('standard');
  expect(f.visibleInspectors()).toEqual(['html']); expect(ports.htmlSelect).toHaveBeenCalledWith('original-iframe');
  expect(editor.isConnected).toBe(true); expect(editor.value).toBe('unsaved local draft');
  expect(f.addLocal).not.toHaveBeenCalled(); expect(frameTargetStore(document).read().selection).toBeUndefined();
});
it('forwards Runtime CSS metadata arriving after the same component identity', async () => {
  const f = await mount(); await f.updateSnapshot({componentId: 'original'});
  expect(f.host.querySelector('[data-testid="css-target"]')?.textContent).toBe('');
  await f.updateSnapshot({component: {id: 'original', displayName: 'ExampleOrder'}});
  expect(f.host.querySelector('[data-testid="css-target"]')?.textContent).toBe('Runtime · ExampleOrder');
});
it('routes current structure and component image to bound panel ports while page captures remain explicit', async () => {
  const f = await mount(); await f.click('HTML Inspection'); await f.click('反馈');
  const signal = new AbortController().signal;
  expect(await ports.quick!.componentStructure!(signal)).toEqual(await ports.htmlStructure.mock.results[0]!.value);
  expect(await ports.quick!.componentScreenshot!(signal)).toEqual(await ports.htmlScreenshot.mock.results[0]!.value);
  expect(ports.htmlStructure).toHaveBeenCalledWith(signal); expect(ports.htmlScreenshot).toHaveBeenCalledWith(signal);
  await f.click('React / Runtime Inspection');
  expect(await ports.quick!.componentStructure!(signal)).toEqual(await ports.runtimeStructure.mock.results[0]!.value);
  expect(await ports.quick!.componentScreenshot!(signal)).toEqual(await ports.runtimeScreenshot.mock.results[0]!.value);
  expect(ports.runtimeStructure).toHaveBeenCalledWith(signal); expect(ports.runtimeScreenshot).toHaveBeenCalledWith(signal);
  expect(ports.page).not.toHaveBeenCalled(); expect(ports.capture).not.toHaveBeenCalled();
  const page = await ports.quick!.pageStructure!(signal); expect(page?.structure?.basis).toBe('dom-derived');
  const cancelled = new AbortController(); cancelled.abort();
  await expect(ports.quick!.componentScreenshot!(cancelled.signal)).rejects.toThrow();
  await expect(ports.quick!.pageScreenshot!(cancelled.signal)).rejects.toThrow();
});
it('keeps disconnected Runtime recovery and all launcher entrances available without replacing feedback', async () => {
  const f = await mount(false);
  const runtime = f.host.querySelector<HTMLButtonElement>('nav button[aria-label="React / Runtime Inspection"]')!;
  expect(runtime.getAttribute('title')).toBe('');
  await act(async () => runtime.focus());
  expect(f.host.querySelector('.hui-tooltip')?.textContent).toContain('未连接');
  expect(runtime.getAttribute('aria-describedby')).toBeTruthy();
  for (const label of ['选择 HTML 元素', 'HTML Inspection', '反馈', '对象与数据', '收起 Inspection']) expect(f.host.querySelector(`nav [aria-label="${label}"]`)).not.toBeNull();
  expect(f.host.querySelector('nav [aria-label="Open Sidebar"],nav [aria-label="关闭页面工具"]')).toBeNull();
  await f.click('反馈'); const editor = f.host.querySelector('[aria-label="Feedback draft"]');
  await f.click('HTML Inspection'); expect(f.host.querySelector('[aria-label="Feedback draft"]')).toBe(editor);
  const capture = await ports.quick!.pageStructure!(new AbortController().signal);
  expect(capture?.snapshot.kind).toBe('element'); expect(ports.page).not.toHaveBeenCalled();
});
it('switches a single Inspector across HTML, Runtime, CSS and objects while retaining child roots and feedback', async () => {
  const f = await mount(); await f.click('反馈');
  const editor = f.host.querySelector<HTMLTextAreaElement>('[aria-label="Feedback draft"]')!; editor.value = 'feedback stays independent';
  const roots = Object.fromEntries(['html', 'runtime', 'css', 'objects'].map(name => [name, f.panel(name).querySelector('input')!]));
  for (const [name, label] of [['html', 'HTML Inspection'], ['runtime', 'React / Runtime Inspection'], ['css', 'CSS'], ['objects', '对象与数据']] as const) {
    await f.click(label); expect(f.visibleInspectors()).toEqual([name]); roots[name]!.value = `${name} frozen`;
    expect(f.host.querySelector('[aria-label="Feedback draft"]')).toBe(editor); expect(editor.value).toBe('feedback stays independent'); expect(f.panel('feedback').hidden).toBe(false);
  }
  await f.click('HTML Inspection'); expect(f.visibleInspectors()).toEqual(['html']);
  for (const name of Object.keys(roots)) {expect(f.panel(name).querySelector('input')).toBe(roots[name]); expect(roots[name]!.value).toBe(`${name} frozen`);}
  await act(async () => f.panel('html').querySelector<HTMLButtonElement>('[aria-label="关闭HTML Inspection"]')!.click()); await f.click('HTML Inspection'); expect(f.panel('html').querySelector('input')).toBe(roots.html);
  const shortcut = vi.mocked(bindPanelShortcut).mock.calls.at(-1)![1]; expect(shortcut.isActive()).toBe(true);
  expect(vi.mocked(bindPanelShortcut)).toHaveBeenCalledTimes(1);
});
it('borrows HTML and Runtime pickers from CSS without opening those inspectors or adding feedback', async () => {
  const f = await mount(); await f.click('CSS'); await f.click('CSS HTML picker');
  expect(f.panel('html').hidden).toBe(true); expect(f.visibleInspectors()).toEqual(['css']); expect(ports.htmlPick).toHaveBeenCalledOnce();
  await act(async () => ports.htmlPick.mock.calls[0]![0].onFinish()); expect(f.panel('html').hidden).toBe(true);
  await f.click('CSS Runtime picker'); expect(ports.runtimePick).toHaveBeenCalledOnce(); expect(f.panel('runtime').hidden).toBe(true);
  await act(async () => ports.runtimePick.mock.calls[0]![0].onFinish()); expect(f.visibleInspectors()).toEqual(['css']);
  expect(f.addLocal).not.toHaveBeenCalled(); expect(ports.capture).not.toHaveBeenCalled();
});
it('resizes bounded split and corner by keyboard and retains roots when focusing the feedback region', async () => {
  const f = await mount(true, 'tool'); await f.click('展开 Inspection'); await f.click('HTML Inspection'); await f.click('反馈');
  const editor = f.host.querySelector('[aria-label="Feedback draft"]'), html = f.panel('html').querySelector('input');
  const split = () => f.host.querySelector<HTMLButtonElement>('[aria-label="调整检查与反馈分区"]')!;
  const key = async (node: HTMLElement, key: string, count = 1) => act(async () => {for (let i = 0; i < count; i++) node.dispatchEvent(new KeyboardEvent('keydown', {key, bubbles: true}));});
  expect(split().getAttribute('aria-valuenow')).toBe('59'); await key(split(), 'ArrowDown'); expect(split().getAttribute('aria-valuenow')).toBe('62');
  await key(split(), 'ArrowDown', 30); expect(split().getAttribute('aria-valuenow')).toBe('70'); await key(split(), 'ArrowUp', 30); expect(split().getAttribute('aria-valuenow')).toBe('35');
  const corner = f.host.querySelector<HTMLButtonElement>('[aria-label="调整工作区大小"]')!;
  const shell = f.host.querySelector<HTMLElement>('.dv-tool-panels')!;
  shell.getBoundingClientRect = () => ({left:20,top:20,width:380,height:400,right:400,bottom:420,x:20,y:20,toJSON(){}});
  expect(f.host.querySelector('[aria-label="调整工作区宽度"]')).toBeNull();
  await key(corner, 'ArrowRight'); expect(shell.style.width).toBe('390px');
  await key(corner, 'ArrowDown'); expect(shell.style.height).toBe('410px');
  await f.click('专注写反馈'); expect(f.host.querySelector<HTMLElement>('.dv-studio-inspect')!.hidden).toBe(true); expect(split()).toBeNull();
  expect(f.host.querySelector('[aria-label="Feedback draft"]')).toBe(editor); await f.click('恢复检查与反馈分区'); expect(f.panel('html').querySelector('input')).toBe(html); expect(split()).not.toBeNull();
});

it.each([['html', 'HTML Inspection'], ['runtime', 'React / Runtime Inspection'], ['css', 'CSS'], ['objects', '对象与数据'], ['feedback', '反馈']] as const)('closes from the %s heading and preserves the expanded toolbar and drafts', async (surface, label) => {
  const f = await mount(true, 'tool'); await f.click('展开 Inspection'); await f.click('HTML Inspection'); await f.click('反馈');
  if (surface !== 'html' && surface !== 'feedback') await f.click(label);
  const editor = f.host.querySelector<HTMLTextAreaElement>('[aria-label="Feedback draft"]')!; editor.value = 'keep this draft';
  const panel = f.panel(surface), close = panel.querySelector<HTMLButtonElement>('.panel-tools button:last-child')!;
  expect(close.getAttribute('aria-label')).toBe(`关闭${panel.getAttribute('aria-label')}`);
  await act(async () => close.click());
  expect(f.panel(surface).hidden).toBe(true);
  expect(f.host.querySelector('.dv-tools')!.getAttribute('data-mode')).toBe('standard');
  expect(f.host.querySelector('.dv-tools')!.getAttribute('data-light-expanded')).toBe('true');
  if (surface === 'feedback') {
    expect(f.panel('html').hidden).toBe(false);
  } else {
    expect(f.host.querySelector<HTMLElement>('.dv-tool-panels')!.hidden).toBe(true);
    expect(f.panel('feedback').hidden).toBe(true);
  }
  expect(editor.isConnected).toBe(true);
  await f.click(label);
  if (surface !== 'feedback') await f.click('反馈');
  expect(f.host.querySelector('[aria-label="Feedback draft"]')).toBe(editor); expect(editor.value).toBe('keep this draft');
  expect(f.host.querySelector<HTMLElement>('.dv-tool-panels')!.hidden).toBe(false);
  await f.click('收起 Inspection');
  expect(f.host.querySelector('.dv-tools')!.getAttribute('data-light-expanded')).toBe('false');
});
it('temporarily hides the whole Studio during HTML and Runtime selection, then restores its original roots', async () => {
  const f = await mount(false); await f.click('HTML Inspection'); await f.click('反馈');
  const shell = f.host.querySelector<HTMLElement>('.dv-tool-panels')!, editor = f.host.querySelector<HTMLTextAreaElement>('[aria-label="Feedback draft"]')!;
  editor.value = 'draft while picking';
  await f.click('选择 HTML 元素');
  await act(async () => new Promise(resolve => requestAnimationFrame(resolve)));
  expect(shell.hidden).toBe(true);
  await act(async () => ports.htmlPick.mock.calls.at(-1)![0].onFinish());
  expect(shell.hidden).toBe(false);
  await f.updateSnapshot({task: 'inspect-selecting'});
  expect(shell.hidden).toBe(true); expect(editor.isConnected).toBe(true);
  await f.updateSnapshot({task: 'idle'}); expect(shell.hidden).toBe(false);
  expect(f.host.querySelector('[aria-label="Feedback draft"]')).toBe(editor); expect(editor.value).toBe('draft while picking');
});
it('hides the Studio for CSS and text selection and restores it on finish or Escape', async () => {
  const f = await mount(); await f.click('反馈'); await f.click('CSS');
  const shell = f.host.querySelector<HTMLElement>('.dv-tool-panels')!;
  await f.click('CSS HTML picker'); expect(shell.hidden).toBe(true);
  await act(async () => ports.htmlPick.mock.calls.at(-1)![0].onFinish());
  expect(shell.hidden).toBe(false);
  await f.click('选择页面文字'); expect(shell.hidden).toBe(true);
  await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})));
  expect(shell.hidden).toBe(false); expect(f.panel('feedback').hidden).toBe(false);
});
