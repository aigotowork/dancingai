// @vitest-environment jsdom
/** Real HTML providers feed the Studio navigator and bounded reader; selection remains host-owned. */
import {act, createRef} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import type {InspectionPickHandle} from '../../src/context-workspace/interaction.js';
import {HtmlInspectionPanel, type HtmlInspectionSelectionPort} from '../../src/context-workspace/html/panel.js';
import {createPageHtmlProvider} from '../../src/context-workspace/html/provider.js';
Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});
const cleanup: Array<() => void> = [];
const click = async (button: HTMLButtonElement) => act(async () => button.click());
function button(container: ParentNode, label: string) {
  const found = container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  expect(found, label).toBeTruthy(); return found!;
}
function tab(container: ParentNode, label: string) {
  const found = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(node => node.textContent === label);
  expect(found, label).toBeTruthy(); return found!;
}
function fixture(markup: string) {
  const content = document.createElement('main'), host = document.createElement('div');
  content.innerHTML = markup; host.setAttribute('data-dancingai-page-tools', 'test'); document.body.append(content, host);
  const provider = createPageHtmlProvider(document), root = createRoot(host);
  cleanup.push(() => {root.unmount(); provider.dispose(); content.remove(); host.remove();});
  return {content, host, provider, root};
}
async function openNavigation(host: HTMLElement) {
  await click(button(host, '浏览页面结构'));
  const navigation = host.querySelector<HTMLElement>('[aria-label="页面结构导航"]')!;
  expect(navigation).toBeTruthy();
  await vi.waitFor(() => expect(navigation.querySelectorAll('.dv-studio-tree button').length).toBeGreaterThan(0));
  return navigation;
}
function navigationNode(navigation: HTMLElement, label: string) {
  const found = [...navigation.querySelectorAll<HTMLButtonElement>('.dv-studio-tree button')].find(node => node.textContent?.includes(label));
  expect(found, label).toBeTruthy(); return found!;
}
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {observe() {} unobserve() {} disconnect() {}});
  // jsdom lacks Chromium's native popover pseudo-class; browser fixtures cover that path.
  const query = Element.prototype.querySelector;
  vi.spyOn(Element.prototype, 'querySelector').mockImplementation(function (selector: string) {
    return selector === ':popover-open' ? null : query.call(this, selector);
  });
});
afterEach(async () => {
  await act(async () => cleanup.splice(0).forEach(close => close()));
  vi.unstubAllGlobals(); vi.restoreAllMocks();
});

it('opens real page navigation explicitly, hovers and selects HTML, then reads the selected structure at the chosen depth', async () => {
  const {content, host, provider, root} = fixture('<section aria-label="Selected section"><button>Real HTML element</button></section>');
  const selected = vi.fn(), add = vi.fn(() => true), subject = content.querySelector('section')!;
  vi.spyOn(subject, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 30, 200, 100));
  await act(async () => root.render(<HtmlInspectionPanel provider={provider} document={document} open onPicking={() => {}} onSelection={selected} onAddLocal={add} onAddRetained={() => {}}/>));
  const studio = host.querySelector('.dv-studio-panel')!;
  expect(host.querySelector('[aria-label="页面结构导航"]')).toBeNull();
  expect(host.textContent).toContain('从页面选择，或打开结构导航');
  const navigation = await openNavigation(host), node = navigationNode(navigation, 'Selected section');
  await act(async () => node.dispatchEvent(new MouseEvent('pointerover', {bubbles: true})));
  const highlight = document.querySelector<HTMLElement>('[data-dancingai-overlay-root="html-selection"]')!;
  expect(highlight.style.display).toBe('block'); expect(highlight.style.left).toBe('20px'); expect(highlight.style.width).toBe('200px');
  expect(selected).not.toHaveBeenCalled();
  await act(async () => navigation.querySelector('.dv-studio-tree')!.dispatchEvent(new MouseEvent('pointerout', {bubbles: true, relatedTarget: host})));
  expect(highlight.style.display).toBe('none');
  await click(node);
  await vi.waitFor(() => expect(host.textContent).toContain('对象概况'));
  expect(selected).toHaveBeenCalledWith(provider.registerElement(subject));
  expect(host.querySelector('[aria-label="页面结构导航"]')).toBeNull(); expect(host.querySelector('.dv-studio-panel')).toBe(studio);
  await click(tab(host, '结构')); await click(button(host, '聚焦所选组件'));
  const depth = host.querySelector<HTMLInputElement>('[aria-label="向下展示层数"]')!;
  await click(button(host, '减少一层')); await click(button(host, '减少一层'));
  expect(depth.value).toBe('0'); expect(button(host, '减少一层').disabled).toBe(true);
  expect(host.querySelectorAll('.dv-studio-reader .dv-studio-tree button')).toHaveLength(1);
  await click(button(host, '增加一层')); expect(depth.value).toBe('1');
  expect(host.querySelectorAll('.dv-studio-reader .dv-studio-tree button')).toHaveLength(2);
  expect(host.querySelector('.dv-studio-reader')!.textContent).toContain('Real HTML element');
  await openNavigation(host); await click(button(host, '关闭结构导航'));
  expect(button(host, '浏览页面结构').getAttribute('aria-expanded')).toBe('false');
  expect(selected).toHaveBeenCalledOnce(); expect(add).not.toHaveBeenCalled();
});

it('preserves Studio scope and depth across compact picking without reading hidden details or taking a selection', async () => {
  const {content, host, provider, root} = fixture('<section aria-label="Selected section"><button>Choose here</button></section>');
  const read = vi.spyOn(provider, 'readStructure'), picker = createRef<InspectionPickHandle>(), add = vi.fn(() => true), selection = vi.fn();
  const render = async (compact: boolean, open = true) => act(async () => root.render(<HtmlInspectionPanel ref={picker} provider={provider} document={document} open={open} compact={compact} onPicking={() => {}} onSelection={selection} onAddLocal={add} onAddRetained={() => {}}/>));
  await render(false);
  await click(navigationNode(await openNavigation(host), 'Selected section'));
  await vi.waitFor(() => expect(host.textContent).toContain('对象概况'));
  await click(tab(host, '结构')); await click(button(host, '增加一层')); await click(button(host, '返回全局'));
  const studio = host.querySelector<HTMLElement>('.dv-studio-panel')!, reads = read.mock.calls.length;
  expect(host.querySelector<HTMLInputElement>('[aria-label="向下展示层数"]')!.value).toBe('3');
  await render(true);
  expect(studio.parentElement!.hidden).toBe(true); expect(read).toHaveBeenCalledTimes(reads); expect(selection).toHaveBeenCalledOnce();
  await act(async () => picker.current!.startPick());
  await click(content.querySelector('button')!);
  expect(selection).toHaveBeenCalledTimes(2); expect(selection).toHaveBeenLastCalledWith(provider.registerElement(content.querySelector('button')!));
  expect(read).toHaveBeenCalledTimes(reads); expect(add).not.toHaveBeenCalled();
  await render(false);
  await vi.waitFor(() => expect(read.mock.calls.length).toBeGreaterThan(reads));
  expect(host.querySelector('.dv-studio-panel')).toBe(studio); expect(tab(host, '结构').getAttribute('aria-selected')).toBe('true');
  expect(host.querySelector<HTMLInputElement>('[aria-label="向下展示层数"]')!.value).toBe('3');
  expect(button(host, '返回全局').disabled).toBe(true);
  expect(read.mock.calls.every(([input]) => !input.rootId)).toBe(true);
  await render(true, false);
  const selected = vi.fn(), finished = vi.fn(), closedReads = read.mock.calls.length;
  await act(async () => picker.current!.startPick({onSelect: selected, onFinish: finished}));
  await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'})));
  expect(selected).not.toHaveBeenCalled(); expect(finished).toHaveBeenCalledOnce();
  expect(selection).toHaveBeenCalledTimes(2); expect(read).toHaveBeenCalledTimes(closedReads);
});

it('borrows a local selection port without installing a competing picker or highlight owner', async () => {
  const {content, host, provider, root} = fixture('<button>Original business action</button>');
  const business = vi.fn(); content.querySelector('button')!.addEventListener('click', business);
  const port: HtmlInspectionSelectionPort = {selectedId: undefined, picking: false, startPick: vi.fn(), cancelPick: vi.fn(), select: vi.fn(), locate: vi.fn()};
  const render = async (active = true) => act(async () => root.render(<HtmlInspectionPanel provider={provider} document={document} open active={active} selectionPort={port} onPicking={() => {}} onAddLocal={() => true} onAddRetained={() => {}}/>));
  await render();
  const navigation = await openNavigation(host);
  await click(button(host, '选择 HTML 元素')); expect(port.startPick).toHaveBeenCalledOnce();
  await click(navigationNode(navigation, 'Original business action')); expect(port.select).toHaveBeenCalledOnce();
  const selectedId = provider.registerElement(content.querySelector('button')!);
  expect(port.select).toHaveBeenCalledWith(selectedId);
  Object.assign(port, {selectedId, picking: true}); await render();
  expect(document.querySelector('[data-dancingai-overlay-root="html-selection"]')).toBeNull();
  // Only the supplied owner's real picker may intercept business input.
  await click(content.querySelector('button')!); expect(business).toHaveBeenCalledOnce();
  await render(false); expect(port.cancelPick).not.toHaveBeenCalled(); await render(true);
  await click(button(host, '取消 HTML 选择')); expect(port.cancelPick).toHaveBeenCalledOnce();
});
