/** @aiPurpose Verify the Page CSS owner keeps preview and tab through compact/picker availability changes. */
// @vitest-environment jsdom
import {act} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach, expect, it, vi} from 'vitest';
import {CssPanel} from '../../src/context-workspace/css/panel.js';
import {createCssOverrideLease} from '@icomment/sources/browser';
import type {HtmlInspectionProvider} from '@icomment/sources/browser/context';
import type {CssWorkspaceTarget} from '@dancingai/inspection/overlay';
Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
const cleanup: Array<() => void> = [];
afterEach(async () => {await act(async () => cleanup.splice(0).forEach(dispose => dispose())); vi.restoreAllMocks();});
it('retains original preview/root/tab when compact and Runtime picker availability change; explicit same-target pick reads once', async () => {
  const host = document.createElement('div'), subject = document.createElement('div'); document.body.append(host,subject);
  const root = createRoot(host), provider = {isCurrent: () => true} as HtmlInspectionProvider;
  const read = vi.fn(() => ({label:'Original target',groups:[],gaps:[],text:'Original CSS'}));
  const target: CssWorkspaceTarget = {key:'original',label:'Original target',isCurrent:()=>true,read,createPreview:()=>createCssOverrideLease(subject,{document,isPagePermitted:()=>true})};
  cleanup.push(()=>{root.unmount();host.remove();subject.remove();});
  const pickHtml = vi.fn(), pickRuntime = vi.fn();
  const render = async (compact=false, runtime=false, activation=1, open=true) => act(async () => root.render(<CssPanel document={document} provider={provider} open={open} compact={compact} target={target} activation={activation} pickHtml={pickHtml} {...(runtime?{pickRuntime}:{})}/>));
  const button = (label: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find(node => (node.getAttribute('aria-label') ?? node.textContent)===label)!;
  await render();
  await act(async () => button('选中样式').click());
  const workspace = host.querySelector('.css-workspace');
  const property = host.querySelector<HTMLInputElement>('[aria-label="预览属性"]')!, value = host.querySelector<HTMLInputElement>('[aria-label="预览值"]')!;
  property.value='color'; value.value='rgb(1, 2, 3)';
  await act(async () => button('应用').click()); expect(subject.style.color).toBe('rgb(1, 2, 3)');
  const reads = read.mock.calls.length;
  await render(true,true); expect(subject.style.color).toBe('rgb(1, 2, 3)'); expect(host.querySelector('.css-workspace')).toBe(workspace);
  expect(button('选择 Runtime 组件')).toBeTruthy(); expect(read).toHaveBeenCalledTimes(reads);
  await render(false,false); expect(subject.style.color).toBe('rgb(1, 2, 3)'); expect(button('选中样式').getAttribute('aria-selected')).toBe('true');
  expect(button('选择 Runtime 组件').hidden).toBe(true);
  await render(false,false,2); expect(read).toHaveBeenCalledTimes(reads+1);
  await render(false,false,2,false); expect(subject.style.color).toBe('');
});
