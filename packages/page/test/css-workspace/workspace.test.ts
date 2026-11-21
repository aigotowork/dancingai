/** @aiPurpose Verify CSS presentation auto-read, stale fencing, exact-copy receipts and real local preview cleanup. */
// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest';
import {createBrowserCssWorkspace, type CssWorkspaceObservation, type CssWorkspaceTarget} from '@dancingai/inspection/overlay';
import {createCssOverrideLease, createCssThemeLease} from '@icomment/sources/browser';
import {createTransientNotice} from '@dancingai/ui/dom';

const observation = (label: string): CssWorkspaceObservation => ({label, groups: [{id: 'colors', label: '颜色', rows: [{name: 'color', value: label, details: ['stylesheet · .original']}]}], gaps: [], text: `Exact displayed CSS: ${label}`});
const pending = <T,>() => {let resolve!: (value: T) => void; const promise = new Promise<T>(done => {resolve = done;}); return {promise, resolve};};
const flush = async () => {for (let index = 0; index < 8; index++) await Promise.resolve();};
const button = (container: HTMLElement, label: string) => [...container.querySelectorAll<HTMLButtonElement>('button')].find(node => (node.getAttribute('aria-label') ?? node.textContent) === label)!;
afterEach(() => {vi.useRealTimers(); vi.restoreAllMocks(); document.body.replaceChildren(); document.documentElement.style.cssText = '';});

it('toggles compact/all rows and exact copy without rereading, and edits the original variable in its local editor before explicit apply', async () => {
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([new DOMRect(0, 0, 400, 400)] as unknown as DOMRectList);
  const container = document.createElement('div'); document.body.append(container);
  const readPage = vi.fn(() => observation('page')), copyText = vi.fn(async (_text: string) => {});
  const read = vi.fn(() => ({label: 'selected', groups: [{id: 'colors', label: '颜色', rows: [{name: 'opacity', value: '1', summaryHidden: true}, {name: '--Accent', value: 'coral'}]}], gaps: [], text: '--Accent: coral;', allText: 'opacity: 1;\n--Accent: coral;'}));
  const block = createBrowserCssWorkspace({container, isCurrent: () => true, readPage, copyText});
  block.setTarget({key: 'selected', label: 'selected', isCurrent: () => true, read, createPreview: () => createCssOverrideLease(document.documentElement, {document, isPagePermitted: () => true})});
  button(container, '选中样式').click(); await flush();
  expect(button(container, '复制 opacity')).toBeUndefined();
  button(container, '复制当前 CSS').click(); await flush(); expect(copyText).toHaveBeenLastCalledWith('selected\n[颜色]\n--Accent: coral;');
  button(container, '显示默认值').click(); expect(button(container, '复制 opacity')).toBeDefined();
  button(container, '复制当前 CSS').click(); await flush(); expect(copyText).toHaveBeenLastCalledWith('selected\n[颜色]\nopacity: 1;\n--Accent: coral;'); expect(read).toHaveBeenCalledTimes(1);
  button(container, '隐藏默认值').click(); button(container, '编辑 --Accent').click();
  const editor = container.querySelector<HTMLElement>('section[aria-label="编辑 --Accent"]')!;
  const original = editor.querySelector<HTMLTextAreaElement>('[aria-label="--Accent 原值"]')!;
  expect(original.value).toBe('coral'); expect(document.documentElement.style.getPropertyValue('--Accent')).toBe('');
  original.value = 'salmon'; original.dispatchEvent(new Event('input', {bubbles: true}));
  expect(document.documentElement.style.getPropertyValue('--Accent')).toBe('');
  button(editor, '应用').click(); await flush(); expect(document.documentElement.style.getPropertyValue('--Accent')).toBe('salmon');
  button(container, '页面变量').click(); await flush();
  expect(container.querySelector('[data-css-editor]')).toBeNull();
  expect(document.documentElement.style.getPropertyValue('--Accent')).toBe('');
  block.dispose();
});

it('previews only supplied theme choices and restores its original attribute when closing', async () => {
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([new DOMRect(0, 0, 400, 400)] as unknown as DOMRectList);
  const container = document.createElement('div'); document.body.append(container);
  const theme = {id: 'root:data-theme', target: 'root' as const, attribute: 'data-theme', values: ['', 'day', 'night'], value: ''};
  const readPage = vi.fn(() => ({...observation('page'), themes: [{...theme, label: 'html · data-theme', value: document.documentElement.getAttribute('data-theme') ?? ''}]}));
  const block = createBrowserCssWorkspace({container, isCurrent: () => true, readPage, copyText: async () => {}, createPageThemePreview: () => createCssThemeLease([theme], {document, isPagePermitted: () => true})});
  await flush();
  const select = () => container.querySelector<HTMLSelectElement>('[aria-label="主题 html · data-theme"]')!;
  select().value = 'night'; select().dispatchEvent(new Event('change')); await flush();
  expect(document.documentElement.getAttribute('data-theme')).toBe('night');
  button(container, '还原主题').click(); await flush(); expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  select().value = 'day'; select().dispatchEvent(new Event('change')); await flush(); block.dispose();
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
});

it('auto-reads on open/tab/target and copies only the displayed result after the original clipboard settles', async () => {
  const container = document.createElement('div'); document.body.append(container);
  const first = pending<CssWorkspaceObservation>(), readPage = vi.fn(() => first.promise), clipboard = pending<void>(), copyText = vi.fn(() => clipboard.promise);
  const block = createBrowserCssWorkspace({container, isCurrent: () => true, readPage, copyText});
  const old = pending<CssWorkspaceObservation>(), latest = pending<CssWorkspaceObservation>();
  const target = (key: string, read: () => Promise<CssWorkspaceObservation>): CssWorkspaceTarget => ({key, label: key, isCurrent: () => true, read});
  const readOld = vi.fn(() => old.promise), readLatest = vi.fn(() => latest.promise);
  block.setTarget(target('old', readOld)); first.resolve(observation('page')); await flush();
  expect(readPage).toHaveBeenCalledTimes(1); expect(container.textContent).toContain('page');
  const search = container.querySelector<HTMLInputElement>('input[type=search]')!; search.value = 'unmatched'; search.dispatchEvent(new Event('input'));
  expect(container.textContent).toContain('无匹配项'); expect(readPage).toHaveBeenCalledTimes(1);
  expect(button(container, '复制当前 CSS').disabled).toBe(true);
  search.value = ''; search.dispatchEvent(new Event('input'));
  button(container, '复制当前 CSS').click(); await flush();
  expect(copyText).toHaveBeenCalledWith('page\n[颜色]\ncolor: page;\nstylesheet · .original'); expect(readPage).toHaveBeenCalledTimes(1);
  const show = vi.mocked(createTransientNotice).mock.results.at(-1)!.value.show;
  expect(show).not.toHaveBeenCalled(); clipboard.resolve(); await flush(); expect(show).toHaveBeenCalledWith('已复制 CSS');
  search.value = ''; search.dispatchEvent(new Event('input'));
  button(container, '选中样式').click(); expect(readOld).toHaveBeenCalledTimes(1);
  block.setTarget(target('latest', readLatest)); expect(readLatest).toHaveBeenCalledTimes(1);
  latest.resolve(observation('latest')); old.resolve(observation('STALE')); await flush();
  expect(container.textContent).toContain('latest'); expect(container.textContent).not.toContain('STALE');
  expect(container.querySelector('[data-css-read-count]')?.getAttribute('data-css-read-count')).toBe('3');
  expect(button(container, '自定义 CSS 预览').hidden).toBe(true);
  block.dispose(); block.dispose(); expect(container.childElementCount).toBe(0);
});

it('applies to the exact root/selected Element and restores only owned unchanged values on target loss and close', async () => {
  vi.useFakeTimers(); vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([new DOMRect(0, 0, 400, 400)] as unknown as DOMRectList);
  const original = document.createElement('section'), other = document.createElement('section'), container = document.createElement('div');
  original.style.color = 'red'; other.style.color = 'purple'; document.body.append(original, other, container);
  let current = true;
  const options = {document, isPagePermitted: () => current};
  const block = createBrowserCssWorkspace({container, isCurrent: () => current, readPage: () => observation('root'), copyText: async () => {}, createPagePreview: () => createCssOverrideLease(document.documentElement, options)});
  await flush();
  const field = (name: string) => container.querySelector<HTMLInputElement>(`[aria-label="${name}"]`)!;
  field('预览属性').value = '--Accent'; field('预览值').value = 'coral'; button(container, '应用').click(); await flush();
  expect(document.documentElement.style.getPropertyValue('--Accent')).toBe('coral');
  block.setTarget({key: 'original', label: 'original', isCurrent: () => current && original.isConnected, read: () => observation('selected'), createPreview: () => createCssOverrideLease(original, options)});
  button(container, '选中样式').click(); await flush(); expect(document.documentElement.style.getPropertyValue('--Accent')).toBe('');
  field('预览属性').value = 'color'; field('预览值').value = 'blue'; button(container, '应用').click(); await flush();
  expect(original.style.color).toBe('blue'); expect(other.style.color).toBe('purple');
  button(container, '还原').click(); await flush(); expect(original.style.color).toBe('red');
  field('预览值').value = 'green'; button(container, '应用').click(); await flush(); original.style.color = 'orange';
  block.setTarget({key: 'readonly-runtime', label: 'Runtime', isCurrent: () => true, read: () => observation('Runtime')}); await flush();
  expect(original.style.color).toBe('orange'); expect(button(container, '自定义 CSS 预览').hidden).toBe(true);
  block.setTarget({key: 'original-again', label: 'original', isCurrent: () => current, read: () => observation('again'), createPreview: () => createCssOverrideLease(original, options)}); await flush();
  field('预览属性').value = 'color'; field('预览值').value = 'blue'; button(container, '应用').click(); await flush(); expect(original.style.color).toBe('blue');
  current = false; await vi.advanceTimersByTimeAsync(250); expect(original.style.color).toBe('orange');
  block.dispose(); expect(other.style.color).toBe('purple');
});

it('freezes only the filtered visible CSS into the existing material callback and releases owned hover leases', async () => {
  const container = document.createElement('div'); document.body.append(container);
  const dispose = vi.fn(), impact = vi.fn(() => ({dispose}));
  const addContext = vi.fn(async (_value: CssWorkspaceObservation) => true);
  const block = createBrowserCssWorkspace({container, isCurrent: () => true, copyText: async () => {}, addContext, readPage: () => ({label: 'Original page', gaps: ['bounded'], text: 'unfiltered original', groups: [
    {id: 'tokens', label: 'Tokens', rows: [{name: '--ink', value: '#123456', impact}, {name: '--gap', value: '12px'}]},
    {id: 'classes', label: '样式类', rows: [{name: '.article', value: '匹配区域', impact, editable: false}]},
  ]})});
  await flush();
  const row = container.querySelector('.css-token-row')!;
  row.dispatchEvent(new Event('pointerenter')); expect(impact).toHaveBeenCalledTimes(1);
  row.dispatchEvent(new Event('pointerleave')); expect(dispose).toHaveBeenCalledTimes(1);
  const search = container.querySelector<HTMLInputElement>('[aria-label="搜索 CSS"]')!;
  search.value = '--ink'; search.dispatchEvent(new Event('input'));
  button(container, '将当前 CSS 加入上下文').click(); await flush();
  expect(addContext).toHaveBeenCalledTimes(1);
  const frozen = addContext.mock.calls[0]![0];
  expect(frozen.text).toContain('--ink: #123456;'); expect(frozen.text).not.toContain('--gap'); expect(frozen.text).not.toContain('.article');
  search.value = ''; search.dispatchEvent(new Event('input')); button(container, '样式类').click();
  const classRow = container.querySelector('.css-class-row')!; classRow.dispatchEvent(new Event('focusin')); expect(impact).toHaveBeenCalledTimes(2);
  block.setCompact(true); expect(dispose).toHaveBeenCalledTimes(2);
  expect(frozen.groups[0]!.rows).toHaveLength(1); block.dispose();
});

it('does not let a late preview apply reread or replace the newly selected target', async () => {
  const container = document.createElement('div'); document.body.append(container);
  const deferred = pending<{changed: string[]; preserved: string[]}>(), dispose = vi.fn(async () => ({changed: [], preserved: []}));
  const block = createBrowserCssWorkspace({container, isCurrent: () => true, copyText: async () => {}, readPage: () => observation('page')});
  block.setTarget({key: 'first', label: 'first', isCurrent: () => true, read: () => observation('first'), createPreview: () => ({apply: () => deferred.promise, reset: async () => ({changed: [], preserved: []}), dispose})}, {activate: true});
  await flush();
  container.querySelector<HTMLInputElement>('[aria-label="预览属性"]')!.value = 'color';
  container.querySelector<HTMLInputElement>('[aria-label="预览值"]')!.value = 'blue'; button(container, '应用').click();
  const second = vi.fn(() => observation('second'));
  block.setTarget({key: 'second', label: 'second', isCurrent: () => true, read: second}); await flush();
  deferred.resolve({changed: ['color'], preserved: []}); await flush();
  expect(second).toHaveBeenCalledTimes(1); expect(container.textContent).toContain('second'); expect(dispose).toHaveBeenCalledTimes(1); block.dispose();
});

it('binds prototype token headings, modified filtering, per-token rollback and pinned impact to actual supplied values', async () => {
  const container=document.createElement('div');document.body.append(container);
  const dispose=vi.fn(), impact=vi.fn(()=>({dispose}));
  const options={document,isPagePermitted:()=>true};
  document.documentElement.style.setProperty('--ink','#123456');
  const block=createBrowserCssWorkspace({container,isCurrent:()=>true,copyText:async()=>{},createPagePreview:()=>createCssOverrideLease(document.documentElement,options),readPage:()=>({label:'Native tokens',gaps:[],text:'native',groups:[{id:'tokens',label:'Tokens',rows:[{name:'--ink',label:'文字颜色',value:document.documentElement.style.getPropertyValue('--ink'),usedBy:['color'],impact},{name:'--gap',label:'间距',value:'12px',usedBy:['gap']}]}]})});
  await flush();
  expect(container.querySelector('.css-token-heading strong')!.textContent).toBe('文字颜色');
  const color=container.querySelector<HTMLInputElement>('[aria-label="选择 --ink"]')!;
  color.value='#654321';color.dispatchEvent(new Event('change'));await flush();
  expect(container.querySelector('[data-css-modified-count]')!.getAttribute('data-css-modified-count')).toBe('1');
  button(container,'只看已修改的 Tokens').click();expect(container.querySelectorAll('.css-token-row')).toHaveLength(1);
  button(container,'高亮 文字颜色 的影响范围').click();
  const before=impact.mock.calls.length;
  container.querySelector('.css-token-row')!.dispatchEvent(new Event('pointerleave'));expect(impact.mock.calls.length).toBeGreaterThan(before);
  expect(button(container,'高亮 文字颜色 的影响范围').getAttribute('aria-pressed')).toBe('true');
  button(container,'还原 文字颜色').click();await flush();expect(document.documentElement.style.getPropertyValue('--ink')).toBe('#123456');
  expect(container.querySelectorAll('.css-token-row')).toHaveLength(0);
  block.dispose();expect(dispose).toHaveBeenCalled();
});
