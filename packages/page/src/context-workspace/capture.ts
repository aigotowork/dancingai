/** Bind explicit frozen references to the original admitted Runtime, never controller selection. */
import {readInspectionPage} from '@icomment/sources/browser/context';
import {readFrameContext} from '../frames/context.js';
import {createBrowserId} from '@dancingai/ui/dom';
import {isCaptureReviewPreviewParams, isCaptureReviewPreviewResult, isComponentExplorationResult, isGetComponentSummaryResult, isGetComponentStateResult, type ReviewSelectionEventPayload} from '@dancingai/inspection-contracts/protocol';
import {captureStructure, focusContextStructure, CONTEXT_MAX_NODES, type ComponentContext, type ContextCapture, type ContextVisual} from '@dancingai/inspection-contracts/context';
import type {PageV2Scope} from '../v2/contracts.js';
import {screenshotObserverRoots} from '../screenshot/scene.js';

export async function captureRuntimeContext(scope: PageV2Scope, document: Document, componentId: string, signal?: AbortSignal): Promise<ComponentContext> {
  if(scope.frameTarget)return scope.frameTarget.call('capture-runtime',{kind:'snapshot',id:componentId});
  const originalUrl = document.location.href;
  const assertCurrent = () => {if (signal?.aborted || !scope.isCurrent() || document.location.href !== originalUrl) throw new Error('原页面范围已结束，未添加引用。');};
  assertCurrent();
  const page = {...readInspectionPage(document), ...(/^https?:$/.test(document.location.protocol) ? {url: document.location.href} : {}), frame: readFrameContext(document)};
  const params = {componentId};
  const summary = await scope.transport.request({method: 'get_component_summary', sessionId: scope.session.id, params});
  assertCurrent();
  if (!isGetComponentSummaryResult(summary, params)) throw new Error('组件摘要无法验证，未添加引用。');
  let capturedAt = new Date().toISOString();
  const component = structuredClone(summary.component);
  const gaps: string[] = ['组件摘要、props、渲染内容、状态与结构分别采样，不是原子快照。'];
  let state: ComponentContext['state'];
  let props: ComponentContext['props'], rendered: ComponentContext['rendered'], feedbackAnchor: ComponentContext['feedbackAnchor'];
  if (!component.source) gaps.push('Runtime 未提供源码位置。');
  try {
    assertCurrent();
    const result = await scope.transport.request({method: 'get_component_state', sessionId: scope.session.id, params});
    assertCurrent();
    if (!isGetComponentStateResult(result, params)) throw new Error('状态响应无法验证。');
    // Validated absence/error is original state evidence too; retain its complete bounded envelope.
    const json = JSON.stringify(result);
    if (json.length <= 48_000) state = JSON.parse(json) as ComponentContext['state'];
    else gaps.push('状态超过 48,000 字符，未收入引用。');
    if (result.status === 'found') {
      for (const error of result.adapterErrors) gaps.push(`${error.adapterId}: ${error.message}`);
    } else {
      gaps.push(`组件状态不可用：${result.status}`);
      if (result.status === 'error') gaps.push([result.error.code, result.error.message, result.error.providerStatus, result.error.providerReason, result.error.providerDetail].filter(Boolean).join(' · '));
      if (result.status === 'unavailable') gaps.push(result.reason);
    }
  } catch (error) {
    assertCurrent();
    gaps.push(error instanceof Error ? error.message : '状态读取失败。');
  }
  try {
    assertCurrent();
    const detailParams = {kind: 'detail' as const, componentId};
    const detail = await scope.transport.request({method: 'get_component_exploration', sessionId: scope.session.id, params: detailParams});
    assertCurrent();
    if (!isComponentExplorationResult(detail, detailParams) || detail.kind !== 'detail') throw new Error('Invalid Runtime component detail.');
    capturedAt = new Date(detail.capturedAt).toISOString();
    if (detail.props.status === 'found') props = structuredClone(detail.props.value);
    else gaps.push(`Runtime props unavailable: ${detail.props.reason}`);
    if (detail.dom.status === 'found') {const {feedbackAnchor: anchor, ...dom} = detail.dom.value; rendered = structuredClone(dom); feedbackAnchor = anchor;}
    else gaps.push(`Runtime rendered content unavailable: ${detail.dom.reason}`);
  } catch (error) {
    assertCurrent();
    const reason = error instanceof Error ? error.message : 'read failed';
    gaps.push(`Runtime props unavailable: ${reason}`, `Runtime rendered content unavailable: ${reason}`);
  }
  assertCurrent();
  return {kind: 'component', basis: 'runtime', page, capturedAt, ...(feedbackAnchor ? {feedbackAnchor} : {}),
    component: {id: component.id, displayName: component.displayName,
      ...(component.parentId ? {parentId: component.parentId} : {}),
      ...(component.source ? {source: {...component.source}} : {})},
    scope: {sessionId: scope.session.id}, ...(state === undefined ? {} : {state}),
    ...(props === undefined ? {} : {props}), ...(rendered === undefined ? {} : {rendered}), gaps};
}

/** Use the existing bounded preview provider, preserving actual role/bytes and original scope. */
export async function captureRuntimeVisuals(scope: PageV2Scope, document: Document, target: ReviewSelectionEventPayload['target'], signal?: AbortSignal, roles?: readonly ('component'|'parent'|'page')[]): Promise<{visual: ContextVisual[]; gaps: string[]}> {
  const params = {selection: {selectionId: createBrowserId(), selectedAt: Date.now(), target}, includeScreenshot: true, ...(roles ? {screenshotRoles: [...roles]} : {})};
  if (!isCaptureReviewPreviewParams(params)) throw new TypeError('Invalid screenshot scope.');
  signal?.throwIfAborted();
  if (!scope.isCurrent()) throw new Error('原页面范围已结束。');
  if(scope.frameTarget) {
    const result = await scope.frameTarget.call<{visual: ContextVisual[]; gaps: string[]}>('capture-runtime',{kind:'visual',target,...(roles ? {roles: [...roles]} : {})});
    signal?.throwIfAborted();
    if (!scope.isCurrent()) throw new Error('原页面范围已结束。');
    return result;
  }
  const url = document.location.href;
  const current = () => {if (signal?.aborted || !scope.isCurrent() || document.location.href !== url) throw new Error('原页面范围已结束。');};
  current();
  const hidden = [...document.querySelectorAll<HTMLElement>(screenshotObserverRoots)].map(element => ({element, value: element.style.getPropertyValue('visibility'), priority: element.style.getPropertyPriority('visibility')}));
  for (const {element} of hidden) element.style.setProperty('visibility', 'hidden', 'important');
  try {
    await new Promise<void>(resolve => document.defaultView!.requestAnimationFrame(() => resolve())); current();
    const result = await scope.transport.request({method: 'capture_review_preview', sessionId: scope.session.id, params});
    current();
    if (!isCaptureReviewPreviewResult(result, params, {projectId: scope.session.projectId, sessionId: scope.session.id})) throw new Error('Screenshot preview did not match the original Runtime selection.');
    if (result.status !== 'captured') return {visual: [], gaps: [`Images unavailable: ${result.reason}`]};
    const visual: ContextVisual[] = [], gaps: string[] = [];
    for (const image of result.preview.screenshots) {
      const role = image.role === 'component' ? 'selected' : image.role;
      if (image.status === 'captured') visual.push({role, basis: 'runtime', capturedAt: new Date(image.capturedAt).toISOString(), mediaType: image.mimeType, base64: image.base64});
      else gaps.push(`${role} image unavailable: ${image.reason}`);
    }
    return {visual, gaps};
  } finally {
    for (const {element, value, priority} of hidden) {if (value) element.style.setProperty('visibility', value, priority); else element.style.removeProperty('visibility');}
  }
}

/** A compact Runtime structure centered on one selected component: two parents and two child levels. */
export async function captureRuntimeComponentStructureContext(scope: PageV2Scope, document: Document, componentId: string, signal?: AbortSignal): Promise<ContextCapture> {
  if(scope.frameTarget)return scope.frameTarget.call('capture-runtime',{kind:'component-structure',id:componentId});
  const snapshot = await captureRuntimeContext(scope, document, componentId, signal);
  const provider = (await import('./provider.js')).createRuntimeInspectionProvider(scope, document);
  const observed = await provider.readStructure({depth: CONTEXT_MAX_NODES, technical: true});
  const structure = focusContextStructure(observed, componentId);
  if (signal?.aborted || !scope.isCurrent() || document.location.href !== snapshot.page.url) throw new Error('原页面范围已结束。');
  return {snapshot, structure};
}

/** Selection-free page material; the page envelope contains actual DOM facts, never a fabricated component. */
export async function captureRuntimePageContext(scope: PageV2Scope, document: Document, kind: 'structure' | 'screenshot', signal?: AbortSignal): Promise<ContextCapture> {
  if(scope.frameTarget)return scope.frameTarget.call('capture-runtime',{kind});
  if (signal?.aborted || !scope.isCurrent()) throw new Error('原页面范围已结束。');
  const win = document.defaultView!;
  const snapshot = {kind: 'element' as const, basis: 'dom-derived' as const, page: {url: document.location.href, title: document.title}, capturedAt: new Date().toISOString(),
    element: {tag: document.documentElement.localName, text: ''}, children: [], viewport: {width: win.innerWidth, height: win.innerHeight, scrollX: win.scrollX, scrollY: win.scrollY}, locators: [], gaps: ['Page context acquired without selecting a component.']};
  if (kind === 'structure') {
    const {createRuntimeInspectionProvider} = await import('./provider.js');
    const {captureStructure, CONTEXT_MAX_NODES} = await import('@dancingai/inspection-contracts/context');
    const structure = captureStructure(await createRuntimeInspectionProvider(scope, document).readStructure({depth: CONTEXT_MAX_NODES, technical: true}));
    if (signal?.aborted || !scope.isCurrent() || document.location.href !== snapshot.page.url) throw new Error('原页面范围已结束。');
    return {snapshot, structure};
  }
  const result = await captureRuntimeVisuals(scope, document, {type: 'page', anchor: snapshot.page.url}, signal);
  return {snapshot: {...snapshot, gaps: [...snapshot.gaps, ...result.gaps]}, ...(result.visual.length ? {visual: result.visual} : {})};
}
