/** Frozen Studio material uses exactly the scope already displayed by the panel. */
import {type HtmlInspectionProvider} from '@icomment/sources/browser/context';
import {readFeedbackElementContext} from '../service-feedback/source-positions.js';
import {captureStructure, type ContextCapture, type ContextSnapshot, type ContextVisualRole, type InspectionProvider, type InspectionStructure} from '@dancingai/inspection-contracts/context';
import type {PageV2Scope} from '../v2/contracts.js';
import {withFrameContext} from '../frames/context.js';
import {captureRuntimeContext, captureRuntimeVisuals, captureRuntimePageContext} from './capture.js';
import {captureHtmlVisuals} from './html/provider.js';
import {isFrameHtml} from '../frames/html-provider.js';
import {isHtmlTool} from './html/targets.js';

export async function captureStudioStructure(input: {
  provider: Pick<InspectionProvider, 'isCurrent'>;
  snapshot: ContextSnapshot;
  structure: InspectionStructure;
  selectedId?: string;
  signal?: AbortSignal;
}): Promise<ContextCapture> {
  input.signal?.throwIfAborted();
  if (!input.provider.isCurrent()) throw new Error('原结构范围已结束。');
  return structuredClone({snapshot: input.snapshot, structure: captureStructure(input.structure, input.selectedId, {preserveScope: true})});
}

/** The snapshot identifies the confirmed component; parent/page images keep their actual role. */
export async function captureStudioRuntimeScreenshot(scope: PageV2Scope, document: Document, target: {type: 'component'; componentId: string} | {type: 'page'; anchor: string}, role: ContextVisualRole, signal?: AbortSignal): Promise<ContextCapture> {
  if (target.type === 'page' && role !== 'page') throw new Error('页面目标只支持页面截图。');
  signal?.throwIfAborted();
  if (!scope.isCurrent()) throw new Error('原页面范围已结束。');
  const url = document.location.href;
  if (target.type === 'page') {
    const capture = await captureRuntimePageContext(scope, document, 'screenshot', signal);
    signal?.throwIfAborted();
    if (!scope.isCurrent() || document.location.href !== url) throw new Error('原页面范围已结束。');
    if (!capture.visual?.some(image => image.role === 'page')) throw new Error('页面截图失败，请重试。');
    return capture;
  }
  const snapshot = await captureRuntimeContext(scope, document, target.componentId, signal);
  const result = await captureRuntimeVisuals(scope, document, target, signal, [role === 'selected' ? 'component' : role]);
  signal?.throwIfAborted();
  if (!scope.isCurrent() || document.location.href !== url) throw new Error('原页面范围已结束。');
  if (!result.visual.some(image => image.role === role)) throw new Error(result.gaps.join('\n') || '截图失败，请重试。');
  return {snapshot: {...snapshot, gaps: [...snapshot.gaps, ...result.gaps]}, visual: result.visual};
}

export async function captureStudioHtmlScreenshot(provider: HtmlInspectionProvider, document: Document, nodeId: string, role: ContextVisualRole, signal?: AbortSignal): Promise<ContextCapture> {
  signal?.throwIfAborted();
  if (!provider.isCurrent()) throw new Error('原 HTML 范围已结束。');
  if (isFrameHtml(provider)) return provider.captureScreenshot(nodeId, role, signal);
  const element = provider.resolveElement(nodeId);
  if (!element || element.ownerDocument !== document) throw new Error('原 HTML 对象已结束。');
  const id = nodeId;
  const parent = element.parentElement;
  if (role === 'parent' && parent) provider.registerElement(parent);
  const snapshot = readFeedbackElementContext(element, {document, isPagePermitted: provider.isCurrent, isToolUiTarget: isHtmlTool});
  const result = await captureHtmlVisuals(document, provider.isCurrent, {element, ...(parent ? {parent} : {}), ...(signal ? {signal} : {})}, false, [role]);
  signal?.throwIfAborted();
  if (!provider.isCurrent() || provider.resolveElement(id) !== element) throw new Error('原 HTML 对象已结束。');
  if (!result.visual.some(image => image.role === role)) throw new Error(result.gaps.join('\n') || '截图失败，请重试。');
  return withFrameContext(document, {snapshot: {...snapshot, gaps: [...snapshot.gaps, ...result.gaps]}, visual: result.visual});
}
