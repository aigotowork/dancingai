/** @aiPurpose Verify original HTML selection, scoped Studio lifetimes, picking and lazy capture preservation. */
// @vitest-environment jsdom
import {act, createRef} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {HtmlInspectionPanel} from '../../src/context-workspace/html/panel.js';
import {createPageHtmlProvider, isHtmlTool} from '../../src/context-workspace/html/provider.js';
import type {InspectionPickHandle} from '../../src/context-workspace/interaction.js';
import {formatContextStructure, type ContextCapture} from '@dancingai/inspection-contracts/context';
const ports = vi.hoisted(() => ({screenshot: vi.fn()}));
// Page captures its original Document through this named port, not the default runtime provider.
vi.mock('../../src/screenshot-provider.js', () => ({captureDocumentScreenshot: (...args: unknown[]) => ports.screenshot(...args)}));
Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});
const cleanup: Array<() => void> = [];
// Native modal geometry/focus is covered by Chrome; jsdom only models open/close.
Object.assign(HTMLDialogElement.prototype, {showModal() {this.setAttribute('open', '');}, close() {this.removeAttribute('open');}});
beforeEach(() => {
  const query = Element.prototype.querySelector;
  vi.spyOn(Element.prototype, 'querySelector').mockImplementation(function (selector: string) {return selector === ':popover-open' ? null : query.call(this, selector);});
});
afterEach(async () => {await act(async () => cleanup.splice(0).forEach(fn => fn())); vi.restoreAllMocks(); vi.clearAllMocks();});
function findButton(container: ParentNode, label: string) {
  const result = [...container.querySelectorAll<HTMLButtonElement>('button')].find(button => (button.getAttribute('aria-label') || button.textContent) === label);
  expect(result, label).toBeTruthy(); return result!;
}
async function fixture() {
  const subject = document.createElement('main'); subject.innerHTML = '<section aria-label="Actual section"><button aria-label="Actual HTML target">Hello</button></section><aside>Outside subtree</aside>';
  const host = document.createElement('div'); host.setAttribute('data-dancingai-page-tools', 'test'); document.body.append(subject, host);
  const target = subject.querySelector('button')!;
  vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 30, 80, 40));
  vi.spyOn(subject.querySelector('section')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, 100, 80));
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {callback(0); return 1;});
  ports.screenshot.mockResolvedValue({status: 'captured', artifact: {mimeType: 'image/png', width: 1, height: 1, base64: 'png-original'}});
  const provider = createPageHtmlProvider(document), root = createRoot(host), add = vi.fn(async (_capture: ContextCapture) => true), picking = vi.fn(), picker = createRef<InspectionPickHandle>();
  cleanup.push(() => {root.unmount(); provider.dispose(); subject.remove(); host.remove();});
  const render = async (open: boolean) => act(async () => root.render(<HtmlInspectionPanel ref={picker} provider={provider} document={document} open={open} onAddLocal={add} onAddRetained={() => {}} onPicking={picking}/>));
  await render(true);
  const click = async (label: string, container: ParentNode = host) => act(async () => findButton(container, label).click());
  const select = async (element: Element) => {
    await click('浏览页面结构');
    const navigation = host.querySelector('[aria-label="页面结构导航"]')!;
    const label = element.getAttribute('aria-label')!;
    await vi.waitFor(() => expect([...navigation.querySelectorAll<HTMLButtonElement>('.dv-studio-tree button')].some(button => button.textContent?.includes(label))).toBe(true));
    const choice = [...navigation.querySelectorAll<HTMLButtonElement>('.dv-studio-tree button')].find(button => button.textContent?.includes(label))!;
    await act(async () => choice.click());
    await vi.waitFor(() => expect(findButton(host, '加入当前面板上下文').disabled).toBe(false));
  };
  const image = () => document.querySelector<HTMLImageElement>('img[alt="当前对象截图"]');
  const screenshot = async () => {await click('截图并预览'); await vi.waitFor(() => expect(image()).toBeTruthy());};
  return {host, subject, target, provider, add, picking, picker, render, click, select, image, screenshot};
}
it('selects the original HTML tree target and offers actual DOM details with local add', async () => {
  const f = await fixture(), read = vi.spyOn(f.provider, 'readStructure');
  await f.select(f.target);
  expect(f.host.textContent).toContain('Actual HTML target');
  expect([...f.host.querySelectorAll('[role="tab"]')].map(node => node.textContent)).toEqual(['概览', '属性', '结构']);
  const overlay = document.querySelector<HTMLElement>('[data-dancingai-overlay-root="html-selection"]')!;
  expect(overlay.style.left).toBe('20px'); expect(overlay.style.width).toBe('80px');
  await f.click('加入当前面板上下文');
  const value = f.add.mock.calls[0]![0];
  expect(value.snapshot).toEqual(expect.objectContaining({kind: 'element', element: expect.objectContaining({name: 'Actual HTML target'}), accessibility: expect.objectContaining({focusable: true})}));
  expect(read).not.toHaveBeenCalled();
  expect(ports.screenshot).not.toHaveBeenCalled();
  await f.select(f.subject.querySelector('section')!); await f.click('加入当前面板上下文');
  expect(f.add.mock.calls[1]![0].snapshot.children.some(child => child.name === 'Actual HTML target' && child.text === 'Hello')).toBe(true);
  expect(f.host.querySelector('[aria-label="HTML DOM 语义"]')).toBeNull();
  expect(f.host.textContent).not.toContain('语义隐藏：'); expect(f.host.textContent).not.toContain('观察缺口');
});
it('keeps the Studio reader stable and fences selected-subtree observations while copying the exact displayed scope', async () => {
  const f = await fixture(), section = f.subject.querySelector('section')!, read = vi.spyOn(f.provider, 'readStructure');
  await f.select(section);
  const studio = f.host.querySelector('.dv-studio-panel')!;
  await f.click('结构'); await f.click('聚焦所选组件'); await f.click('增加一层'); await f.click('增加一层');
  expect(f.host.querySelector<HTMLInputElement>('[aria-label="向下展示层数"]')!.value).toBe('4');
  const shown = [...f.host.querySelectorAll('.dv-studio-reader .dv-studio-tree button')].map(node => node.textContent);
  expect(shown).toHaveLength(2); expect(shown.join(' ')).not.toContain('Outside subtree');
  await f.click('加入当前面板上下文'); const capture = f.add.mock.calls[0]![0];
  expect(capture.structure!.nodes.map(node => node.id)).toEqual([f.provider.registerElement(section), f.provider.registerElement(f.target)]);
  const copy = vi.fn(async (_text: string) => {}); Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {writeText: copy}});
  const reads = read.mock.calls.length;
  await f.click('复制当前面板内容'); expect(copy).toHaveBeenCalledWith(expect.stringContaining(formatContextStructure(capture.structure!))); expect(copy.mock.calls[0]![0]).toContain('元素结构：'); expect(read).toHaveBeenCalledTimes(reads);
  await f.screenshot(); expect(f.host.querySelector('.dv-studio-panel')).toBe(studio); expect(read).toHaveBeenCalledTimes(reads);
  // A late inventory from the previous selected object cannot replace a newly confirmed target.
  let finish!: (value: Awaited<ReturnType<typeof f.provider.readStructure>>) => void;
  const original = await f.provider.readStructure({selectedId: f.provider.registerElement(section), depth: 4});
  read.mockImplementationOnce(() => new Promise(resolve => {finish = resolve;}));
  await f.click('刷新当前检查');
  await act(async () => f.picker.current!.select!(f.provider.registerElement(f.target)));
  await vi.waitFor(() => expect(findButton(f.host, '加入当前面板上下文').disabled).toBe(false));
  await act(async () => finish(original));
  expect(f.host.querySelector('.dv-studio-panel')).toBe(studio);
  expect(f.host.querySelectorAll('.dv-studio-reader .dv-studio-tree button')).toHaveLength(2);
  await f.click('复制当前面板内容');
  expect(copy.mock.calls[1]![0]).toContain('Actual HTML target'); expect(copy.mock.calls[1]![0]).toContain('Actual section');
});
it('picker excludes tool clicks, consumes page selection and removes input hooks on close', async () => {
  const f = await fixture(), business = vi.fn(); f.target.addEventListener('click', business);
  await f.click('选择 HTML 元素');
  await act(async () => f.host.click()); expect(f.picking).toHaveBeenLastCalledWith(true);
  await act(async () => {f.target.dispatchEvent(new Event('pointermove', {bubbles: true})); f.target.click();});
  expect(business).not.toHaveBeenCalled(); expect(f.picking).toHaveBeenLastCalledWith(false);
  expect(f.host.textContent).toContain('Actual HTML target');
  await f.click('选择 HTML 元素'); await f.render(false);
  f.target.click(); expect(business).toHaveBeenCalledOnce();
  expect(document.querySelector('[data-dancingai-overlay-root="html-selection"]')).toBeNull();
});
it('Escape cancels HTML selection without changing the selected object', async () => {
  const f = await fixture(); await f.click('选择 HTML 元素');
  await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})));
  expect(f.picking).toHaveBeenLastCalledWith(false); expect(f.host.textContent).toContain('从页面选择，或打开结构导航');
  expect(findButton(f.host, '加入当前面板上下文').disabled).toBe(true);
  await f.select(f.target); await f.click('选择 HTML 元素');
  await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})));
  await vi.waitFor(() => expect(findButton(f.host, '加入当前面板上下文').disabled).toBe(false));
  expect(f.host.querySelector('.dv-studio-subject')!.textContent).toContain('Actual HTML target');
});
it('retains added screenshot bytes through close/reopen and cancelled picking, and captures only explicit image scopes', async () => {
  const f = await fixture(); await f.select(f.target);
  expect(ports.screenshot).not.toHaveBeenCalled(); await f.screenshot();
  expect(ports.screenshot).toHaveBeenCalledOnce();
  expect(ports.screenshot.mock.calls[0]![1].anchor.rect).toEqual(expect.objectContaining({x: 20, y: 30, width: 80, height: 40}));
  await f.click('加入反馈', document);
  const original = f.add.mock.calls[0]![0], images = structuredClone(original.visual);
  expect(images).toEqual([expect.objectContaining({role: 'selected', base64: 'png-original', basis: 'dom-derived'})]);
  await f.render(false); await f.render(true);
  await f.click('选择 HTML 元素'); await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})));
  await vi.waitFor(() => expect(findButton(f.host, '截图并预览').disabled).toBe(false));
  expect(ports.screenshot).toHaveBeenCalledOnce(); expect(f.add).toHaveBeenCalledOnce();
  expect(original.visual).toEqual(images); expect(f.host.querySelector('.dv-studio-subject')!.textContent).toContain('Actual HTML target');
  // Reopening the camera is an explicit new capture; the already-added material stays frozen.
  ports.screenshot.mockResolvedValue({status: 'captured', artifact: {mimeType: 'image/png', width: 1, height: 1, base64: 'png-refreshed'}});
  await f.screenshot(); expect(ports.screenshot).toHaveBeenCalledTimes(2);
  expect(f.image()!.src).toContain('png-refreshed'); expect(original.visual).toEqual(images);
  await f.click('父级', document);
  await vi.waitFor(() => expect(document.querySelector('img[alt="父级截图"]')).toBeTruthy());
  expect(ports.screenshot).toHaveBeenCalledTimes(3);
  expect(ports.screenshot.mock.calls[2]![1].anchor.rect).toEqual(expect.objectContaining({x: 10, y: 20, width: 100, height: 80}));
  await f.click('加入反馈', document);
  expect(f.add.mock.calls[1]![0].visual).toEqual([expect.objectContaining({role: 'parent', base64: 'png-refreshed'})]);
  expect(original.visual).toEqual(images);
});
it('HTML capture carries three labelled original images and restores hidden tool visibility', async () => {
  const f = await fixture(), id = f.provider.registerElement(f.target);
  f.host.style.setProperty('visibility', 'visible', 'important');
  f.subject.setAttribute('data-harness-context-composer', '');
  expect(isHtmlTool(f.target)).toBe(false);
  ports.screenshot.mockImplementation(async (original: Document) => {
    expect(original).toBe(document); expect(f.host.style.visibility).toBe('hidden'); expect(f.subject.style.visibility).toBe('');
    return {status: 'captured', artifact: {mimeType: 'image/png', width: 1, height: 1, base64: 'png-original'}};
  });
  const value = await f.provider.capture(id);
  expect(value.snapshot.kind).toBe('element'); expect(value.visual?.map(image => image.role)).toEqual(['selected', 'parent', 'page']);
  expect(value.visual?.every(image => image.base64 === 'png-original' && image.basis === 'dom-derived')).toBe(true);
  expect(value.structure?.nodes.some(node => node.id === id)).toBe(true);
  expect(f.host.style.getPropertyValue('visibility')).toBe('visible'); expect(f.host.style.getPropertyPriority('visibility')).toBe('important');
  expect(ports.screenshot.mock.calls[0]![1].anchor.target.type).toBe('region');
  const abort = new AbortController(); abort.abort();
  await expect(f.provider.capture(id, abort.signal)).rejects.toThrow();
});
