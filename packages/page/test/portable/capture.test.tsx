// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest';
import {captureRuntimeVisuals, captureRuntimePageContext} from '../../src/context-workspace/capture.js';
import type {PageV2Scope} from '../../src/v2/contracts.js';
import {createRuntimeInspectionProvider} from '../../src/context-workspace/provider.js';
import {formatContextStructure} from '@dancingai/inspection-contracts/context';
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
function fixture() {
  let current = true;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {callback(0); return 1;});
  const request = vi.fn(async ({params}: {params: {selection: {selectedAt: number; target: {type: string}}}}) => {
    const now = Date.now();
    const missing = {status: 'unavailable', reason: 'not-requested'};
    return {status: 'captured', preview: {id: 'preview', scope: {projectId: 'project', sessionId: 'session'}, selection: params.selection, capturedAt: now, expiresAt: now + 300_000,
      facts: {state: missing, visual: missing, timeline: missing}, screenshots: (params.selection.target.type === 'page' ? ['page'] : ['component', 'parent', 'page']).map(role => ({role, status: 'captured', mimeType: 'image/png', width: 1, height: 1, base64: png, capturedAt: now}))}};
  });
  const scope = {key: 'scope', session: {id: 'session', projectId: 'project'}, isCurrent: () => current, transport: {request}} as unknown as PageV2Scope;
  return {scope, request, revoke: () => {current = false;}};
}
afterEach(() => {vi.restoreAllMocks(); document.body.replaceChildren();});
it('preserves provider-selected/parent/page bytes and restores hidden owned UI', async () => {
  const f = fixture();
  document.body.innerHTML = '<div data-dai-react-page-control-host style="visibility:visible!important"></div><main data-harness-context-composer><section data-harness-page-context>Inspected Composer</section></main>';
  const original = f.request.getMockImplementation()!;
  f.request.mockImplementation(async input => {
    expect(document.querySelector<HTMLElement>('[data-dai-react-page-control-host]')!.style.visibility).toBe('hidden');
    expect(document.querySelector<HTMLElement>('[data-harness-context-composer]')!.style.visibility).toBe('');
    expect(document.querySelector<HTMLElement>('[data-harness-page-context]')!.style.visibility).toBe('');
    return original(input);
  });
  const result = await captureRuntimeVisuals(f.scope, document, {type: 'component', componentId: 'component'});
  expect(result.visual.map(image => image.role)).toEqual(['selected', 'parent', 'page']);
  expect(result.visual.every(image => image.base64 === png && image.basis === 'runtime')).toBe(true);
  expect(document.querySelector<HTMLElement>('div')!.style.cssText).toBe('visibility: visible !important;');
  expect(result.gaps).toEqual([]);
});
it('acquires a page screenshot with no selected component and refuses late original-scope results', async () => {
  const f = fixture();
  const capture = await captureRuntimePageContext(f.scope, document, 'screenshot');
  expect(capture.snapshot.kind).toBe('element'); expect(capture.visual?.map(image=>image.role)).toEqual(['page']);
  const original = f.request.getMockImplementation()!;
  f.request.mockImplementation(async input => {const result = await original(input); f.revoke(); return result;});
  await expect(captureRuntimeVisuals(f.scope, document, {type: 'page', anchor: 'http://localhost/'})).rejects.toThrow('原页面');
});
it('uses actual semantic projection for page3 and retains a deep selected branch plus original state failure', async () => {
  const f = fixture();
  const specs = [['surface','Surface',undefined], ['technical','Technical','surface'], ['workspace','Workspace','technical'], ['layout','TwoPanelLayout','workspace'], ['selected','ToolPanel','layout'], ['controls','Controls','selected'], ['buttons','Buttons','controls'], ['too-deep','TooDeep','buttons']];
  const components = specs.map(([id, displayName, parentId]) => ({id, displayName, ...(parentId ? {parentId} : {}), childCount: specs.filter(item=>item[2]===id).length,
    useSiteId: `dus_${'a'.repeat(32)}`, flags: {}, lastSeenAt: 1, ...(id==='technical' ? {} : {source: {file:`src/${displayName}.tsx`,line:7}})}));
  const failure = {status: 'error', componentId: 'selected', error: {code: 'collector-failed', message: 'State unavailable', providerStatus: 'unsupported', providerReason: 'source-map-incomplete', providerDetail: 'map-marked-incomplete'}};
  f.request.mockImplementation(async input => {
    const {method} = input as unknown as {method: string};
    if (method==='get_component_exploration') return {kind:'inventory',components,boxes:[],truncated:false};
    if (method==='get_component_summary') return {component:components.find(item=>item.id==='selected')};
    if (method==='get_component_state') return failure;
    return {status:'unavailable',reason:'capture-failed',projectId:'project',sessionId:'session'};
  });
  const page = await captureRuntimePageContext(f.scope, document, 'structure');
  const compact = formatContextStructure(page.structure!);
  expect(compact).toContain('<Surface>'); expect(compact).toContain('<Workspace>'); expect(compact).toContain('<TwoPanelLayout>');
  expect(compact).not.toContain('<Technical'); expect(compact).not.toContain('<ToolPanel');
  const provider = createRuntimeInspectionProvider(f.scope,document);
  const semantic = await provider.readStructure({depth:3});
  expect(semantic.nodes.find(node=>node.id==='workspace')?.parentId).toBe('surface');
  const selected = await provider.capture('selected');
  expect(selected.structure?.nodes.map(node=>node.id)).toEqual(['surface','technical','workspace','layout','selected','controls','buttons']);
  expect(selected.structure?.nodes.find(node=>node.id==='workspace')?.parentId).toBe('technical');
  expect(selected.structure?.nodes.find(node=>node.id==='selected')?.source).toEqual({file:'src/ToolPanel.tsx',line:7});
  expect(formatContextStructure(selected.structure!)).toContain('<ToolPanel selected="true">');
  expect(selected.snapshot.kind==='component' && selected.snapshot.state).toEqual(failure);
  expect(selected.snapshot.gaps.join(' ')).toContain('source-map-incomplete');
});
