/** Bind public HTML observations and the Page screenshot host to one Document lifetime. */
import {withFrameContext} from '../../frames/context.js';
import {createBrowserId} from '@dancingai/ui/dom';
import {createHtmlInspectionProvider, readElementContext, type HtmlInspectionProvider} from '@icomment/sources/browser/context';
import {captureStructure, CONTEXT_CAPTURE_DEPTH, type ContextCapture, type ContextVisual, type ContextVisualRole} from '@dancingai/inspection-contracts/context';
import {htmlTools, isHtmlTool} from './targets.js';
export {htmlTools, isHtmlTool} from './targets.js';

export function createPageHtmlProvider(document: Document, ownSurface?: HTMLElement): HtmlInspectionProvider {
  let provider: HtmlInspectionProvider;
  provider = createHtmlInspectionProvider({document, scopeId: `page-html:${createBrowserId()}`,
    isPagePermitted: () => document.defaultView?.document === document,
    // A development subject is ordinary page content for the outer observer,
    // while its own explorer must never recursively inventory its rendered tree.
    isToolUiTarget: element => isHtmlTool(element) || !!ownSurface?.contains(element),
    captureVisual: input => captureHtmlVisuals(document, provider.isCurrent, input),
  });
  const source = provider;
  return {...source, async capture(...args) {return withFrameContext(document, await source.capture(...args));}};
}

export async function captureHtmlVisuals(document: Document, isCurrent: () => boolean, input: {element: Element; parent?: Element; signal?: AbortSignal}, pageOnly = false, requestedRoles?: readonly ContextVisualRole[]) {
  if (requestedRoles && (!requestedRoles.length || new Set(requestedRoles).size !== requestedRoles.length || requestedRoles.some(role => !['selected', 'parent', 'page'].includes(role)))) throw new TypeError('Invalid screenshot scope.');
  const {captureDocumentScreenshot} = await import('../../screenshot-provider.js');
  const view = document.defaultView!;
  const signal = input.signal ?? new AbortController().signal;
  const assertCurrent = () => {signal.throwIfAborted(); if (!isCurrent()) throw new Error('原 HTML 页面范围已结束。');};
  const visual: ContextVisual[] = [], gaps: string[] = [];
  let pageImageFailure = '页面截图失败，未生成图片。请重试。';
  const viewport = {width: view.innerWidth, height: view.innerHeight, deviceScaleFactor: view.devicePixelRatio};
  const roles: readonly ContextVisualRole[] = requestedRoles ?? (pageOnly ? ['page'] : ['selected', 'parent', 'page']);
  const hidden = [...document.querySelectorAll<HTMLElement>(htmlTools)].map(element => ({element, value: element.style.getPropertyValue('visibility'), priority: element.style.getPropertyPriority('visibility')}));
  for (const {element} of hidden) element.style.setProperty('visibility', 'hidden', 'important');
  try {
    await new Promise<void>(resolve => view.requestAnimationFrame(() => resolve()));
    for (const role of roles) {
    assertCurrent();
    const element = role === 'selected' ? input.element : input.parent;
    if (role !== 'page' && (!element || !element.isConnected)) {gaps.push(`${role} image unavailable: target-unavailable`); continue;}
    const box = role === 'page' ? {x: 0, y: 0, width: viewport.width, height: viewport.height} : element!.getBoundingClientRect();
    const x = Math.max(0, box.x), y = Math.max(0, box.y);
    const rect = {x, y, width: Math.min(viewport.width, box.x + box.width) - x, height: Math.min(viewport.height, box.y + box.height) - y};
    if (rect.width <= 0 || rect.height <= 0 || (view.visualViewport && (view.visualViewport.scale !== 1 || view.visualViewport.offsetLeft !== 0 || view.visualViewport.offsetTop !== 0))) {
      gaps.push(`${role} image unavailable: target-unavailable`); continue;
    }
    const capturedAt = Date.now();
    const result = await captureDocumentScreenshot(document, {anchor: {target: {type: 'region', rect}, rect, viewport, visualRevision: 0, capturedAt, scope: {kind: 'explicit-region'}}, signal, deadlineAt: capturedAt + 5000});
    assertCurrent();
    if (result.status === 'captured') visual.push({role, basis: 'dom-derived', capturedAt: new Date(capturedAt).toISOString(), mediaType: result.artifact.mimeType, base64: result.artifact.base64});
      else {
        gaps.push(`${role} image unavailable: ${result.code}${result.status === "error" ? ` · ${result.message}` : ""}`);
        if (role === 'page') pageImageFailure = pageScreenshotFailure(result.code);
      }
    }
    return {visual, gaps, pageImageFailure};
  } finally {
    for (const {element, value, priority} of hidden) {if (value) element.style.setProperty('visibility', value, priority); else element.style.removeProperty('visibility');}
  }
}

function pageScreenshotFailure(code: string): string {
  switch (code) {
    case 'capture-unsupported': return '页面截图失败：当前页面包含无法读取的内容。';
    case 'target-unavailable': return '页面截图失败：页面位置或大小已变化，请保持页面不动后重试。';
    case 'screenshot-timeout': return '页面截图超时，请重试。';
    case 'capture-busy': return '正在生成另一张截图，请稍后重试。';
    case 'dom-limit': case 'payload-limit-exceeded': return '页面内容过多，无法生成截图。请尝试选择较小的区域。';
    default: return '页面截图失败，未生成图片。请重试。';
  }
}

/** Selection-free HTML material uses the same public semantic projection as selected contexts. */
export async function captureHtmlPageContext(provider: HtmlInspectionProvider, document: Document, kind: 'structure' | 'screenshot', signal: AbortSignal): Promise<ContextCapture> {
  const current = () => {signal.throwIfAborted(); if (!provider.isCurrent()) throw new Error('原 HTML 页面范围已结束。');};
  current();
  const root = document.documentElement;
  const observed = readElementContext(root, {document, omitFeedbackAnchor: true, isPagePermitted: provider.isCurrent, isToolUiTarget: isHtmlTool});
  const snapshot = {...observed, element: {tag: root.localName, text: ''}, children: [], locators: [], gaps: ['Page context acquired without selecting an element.']};
  if (kind === 'structure') {
    const structure = captureStructure(await provider.readStructure({depth: CONTEXT_CAPTURE_DEPTH}));
    current(); return withFrameContext(document, {snapshot, structure});
  }
  const {visual, gaps, pageImageFailure} = await captureHtmlVisuals(document, provider.isCurrent, {element: root, signal}, true);
  current();
  if (!visual.some(image => image.role === 'page')) throw new Error(pageImageFailure);
  return withFrameContext(document, {snapshot: {...snapshot, gaps: [...snapshot.gaps, ...gaps]}, visual});
}
