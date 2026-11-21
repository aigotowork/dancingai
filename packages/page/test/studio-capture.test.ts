// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest';
import {captureStructure, type InspectionStructure, type ContextSnapshot} from '@dancingai/inspection-contracts/context';
import {captureRuntimeVisuals} from '../src/context-workspace/capture.js';
import {captureStudioStructure, captureStudioHtmlScreenshot, captureStudioRuntimeScreenshot} from '../src/context-workspace/studio-capture.js';
import {createPageHtmlProvider, captureHtmlVisuals} from '../src/context-workspace/html/provider.js';
import type {PageV2Scope} from '../src/v2/contracts.js';

const screenshot = vi.hoisted(() => vi.fn(async () => ({status: 'captured', artifact: {mimeType: 'image/png', base64: 'AAAA'}})));
vi.mock('../src/screenshot-provider.js', () => ({captureDocumentScreenshot: screenshot}));
afterEach(() => {vi.restoreAllMocks(); screenshot.mockClear(); document.body.replaceChildren();});
const snapshot: ContextSnapshot = {kind: 'element', basis: 'dom-derived', capturedAt: new Date().toISOString(), page: {url: 'https://example.test/', title: ''}, element: {tag: 'section', text: ''}, children: [], locators: [], viewport: {width: 100, height: 100, scrollX: 0, scrollY: 0}, gaps: []};
function inventory(): InspectionStructure {
  return {basis: 'runtime', capturedAt: snapshot.capturedAt, nodes: Array.from({length: 7}, (_, i) => ({id: String(i), label: `Node${i}`, ...(i ? {parentId: String(i - 1)} : {})})), gaps: ['original gap'], truncated: false};
}
it('preserves an explicit deep/root projection while legacy captures retain depth three', async () => {
  const structure = inventory();
  expect(captureStructure(structure).nodes.map(node => node.id)).toEqual(['0', '1', '2']);
  const explicit = {...structure, nodes: structure.nodes.slice(2)};
  const capture = await captureStudioStructure({provider: {isCurrent: () => true}, snapshot, structure: explicit, selectedId: '4'});
  expect(capture.structure?.nodes.map(node => node.id)).toEqual(['2', '3', '4', '5', '6']);
  expect(capture.structure?.selectedId).toBe('4');
  expect(capture.structure?.gaps).toEqual(['original gap']);
  explicit.nodes[0]!.label = 'changed';
  expect(capture.structure?.nodes[0]!.label).toBe('Node2');
  const signal = AbortSignal.abort();
  await expect(captureStudioStructure({provider: {isCurrent: () => true}, snapshot, structure, signal})).rejects.toThrow();
  await expect(captureStudioStructure({provider: {isCurrent: () => false}, snapshot, structure})).rejects.toThrow();
});
it('retains technical nodes in explicit scopes and reports the existing node budget', () => {
  const structure = inventory(); structure.nodes[4]!.semantic = false;
  expect(captureStructure(structure, undefined, {preserveScope: true}).nodes).toHaveLength(7);
  structure.nodes = Array.from({length: 2001}, (_, i) => ({id: String(i), label: 'Node'}));
  const capture = captureStructure(structure, undefined, {preserveScope: true});
  expect(capture.nodes).toHaveLength(2000);
  expect(capture.gaps).toContain('1 observed nodes omitted by the node budget.');
});
it('forwards roles through frame capture and fences late/aborted scope results', async () => {
  let current = true;
  const call = vi.fn(async () => ({visual: [], gaps: []}));
  const scope = {frameTarget: {call}, isCurrent: () => current} as unknown as PageV2Scope;
  const target = {type: 'component' as const, componentId: 'component_test'};
  await captureRuntimeVisuals(scope, document, target, undefined, ['parent']);
  expect(call).toHaveBeenCalledWith('capture-runtime', {kind: 'visual', target, roles: ['parent']});
  await expect(captureRuntimeVisuals(scope, document, target, undefined, ['parent', 'parent'])).rejects.toThrow();
  await expect(captureRuntimeVisuals(scope, document, target, AbortSignal.abort(), ['page'])).rejects.toThrow();
  expect(call).toHaveBeenCalledTimes(1);
  call.mockImplementationOnce(async () => {current = false; return {visual: [], gaps: []};});
  await expect(captureRuntimeVisuals(scope, document, target, undefined, ['component'])).rejects.toThrow();
});
it.each(['selected', 'parent', 'page'] as const)('HTML %s material captures only the requested real rectangle', async role => {
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {callback(0); return 1;});
  document.body.innerHTML = '<section><button>Target</button></section>';
  const element = document.querySelector('button')!, parent = element.parentElement!;
  const box = (x: number) => ({x, y: 10, width: 30, height: 40, top: 10, left: x, right: x + 30, bottom: 50, toJSON() {}});
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(box(20));
  vi.spyOn(parent, 'getBoundingClientRect').mockReturnValue(box(5));
  const provider = createPageHtmlProvider(document);
  try {
    const capture = await captureStudioHtmlScreenshot(provider, document, provider.registerElement(element), role);
    expect(screenshot).toHaveBeenCalledTimes(1);
    expect(capture.visual?.map(image => image.role)).toEqual([role]);
    const request = screenshot.mock.calls[0] as unknown as [Document, {anchor: {rect: {x: number; width: number}}}];
    expect(request[1].anchor.rect.x).toBe(role === 'selected' ? 20 : role === 'parent' ? 5 : 0);
    expect(request[1].anchor.rect.width).toBe(role === 'page' ? window.innerWidth : 30);
  } finally {provider.dispose();}
});
it('keeps omitted HTML roles as all three and restores observer visibility', async () => {
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {callback(0); return 1;});
  document.body.innerHTML = '<section><button>Target</button></section><aside data-dancingai-page-tools style="visibility:visible!important"></aside>';
  const element = document.querySelector('button')!, parent = element.parentElement!, tools = document.querySelector<HTMLElement>('aside')!;
  for (const node of [element, parent]) vi.spyOn(node, 'getBoundingClientRect').mockReturnValue({x: 0, y: 0, width: 10, height: 10} as DOMRect);
  const result = await captureHtmlVisuals(document, () => true, {element, parent});
  expect(result.visual.map(image => image.role)).toEqual(['selected', 'parent', 'page']);
  expect(screenshot).toHaveBeenCalledTimes(3);
  expect(tools.style.visibility).toBe('visible'); expect(tools.style.getPropertyPriority('visibility')).toBe('important');
});
it('remote HTML material sends the original handle and one native screenshot role', async () => {
  const {createFrameHtmlProvider} = await import('../src/frames/html-provider.js');
  let current = true;
  const material = {snapshot, visual: [{role: 'parent', basis: 'dom-derived', capturedAt: snapshot.capturedAt, mediaType: 'image/png', base64: 'AAAA'}]};
  const invoke = vi.fn(async (method: string) => method === 'objects.listSources' ? {items: [{source: {kind: 'html', scopeId: 'child-document'}}]} : material);
  const provider = createFrameHtmlProvider({id: 'child', isCurrent: () => current, invoke, call: vi.fn()} as never);
  expect(await captureStudioHtmlScreenshot(provider, document, 'original-node', 'parent')).toEqual(material);
  expect(invoke).toHaveBeenLastCalledWith('html.capture', {target: {kind: 'html', id: 'original-node', scopeId: 'child-document'}, screenshotRole: 'parent'});
  invoke.mockImplementationOnce(async () => {current = false; return material;});
  await expect(captureStudioHtmlScreenshot(provider, document, 'original-node', 'page')).rejects.toThrow();
});
it('native HTML capture keeps the old request and admits only finite explicit image scopes', async () => {
  const {pageCapabilityContract} = await import('../src/client/contract.js');
  const input = pageCapabilityContract.html.capture['~orpc'].inputSchema!;
  const target = {kind: 'html', id: 'node', scopeId: 'original-document'};
  expect(input.safeParse({target}).success).toBe(true);
  for (const screenshotRole of ['selected', 'parent', 'page']) expect(input.safeParse({target, screenshotRole}).success).toBe(true);
  expect(input.safeParse({target, screenshotRole: 'component'}).success).toBe(false);
  expect(input.safeParse({target, screenshotRoles: ['page']}).success).toBe(false);
});

it('page Runtime screenshot material requires real page bytes and fences late aborts', async () => {
  const material = {snapshot, visual: [{role: 'page', basis: 'runtime', capturedAt: snapshot.capturedAt, mediaType: 'image/png', base64: 'AAAA'}]};
  const call = vi.fn(async () => material);
  const scope = {frameTarget: {call}, isCurrent: () => true} as unknown as PageV2Scope;
  const target = {type: 'page' as const, anchor: '/'};
  expect(await captureStudioRuntimeScreenshot(scope, document, target, 'page')).toEqual(material);
  expect(call).toHaveBeenCalledWith('capture-runtime', {kind: 'screenshot'});
  call.mockResolvedValueOnce({snapshot, visual: []});
  await expect(captureStudioRuntimeScreenshot(scope, document, target, 'page')).rejects.toThrow('截图失败');
  const abort = new AbortController();
  call.mockImplementationOnce(async () => {abort.abort(); return material;});
  await expect(captureStudioRuntimeScreenshot(scope, document, target, 'page', abort.signal)).rejects.toThrow();
  await expect(captureStudioRuntimeScreenshot(scope, document, target, 'parent')).rejects.toThrow();
  expect(call).toHaveBeenCalledTimes(3);
});
