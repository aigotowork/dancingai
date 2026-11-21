/** @aiPurpose Capture local React descendant bounds as an original image resource. */
import type {createBrowserReactObserver} from '@dancingai/inspection/react';
import type {PromptResourceInput} from '../feedback-ui/context-composer/contracts.js';
import {captureDocumentScreenshot} from '../screenshot-provider.js';
import {readFrameContext} from '../frames/context.js';
import {htmlTools} from '../context-workspace/html/targets.js';

/** @aiPurpose Capture viewport pixels for current descendant DOM. @aiUsage Keep the observer alive until collection completes; unmounted or moved targets reject. */
export async function captureLocalReactImage(document: Document, observer: ReturnType<typeof createBrowserReactObserver>, id: string, signal?: AbortSignal): Promise<PromptResourceInput> {
  signal?.throwIfAborted();
  const url = document.location.href, view = document.defaultView!, detail = observer.read(id);
  if (!detail) throw Error('原组件已卸载，请重新选择。');
  const box = observer.explore().boxes.find(item => item.componentId === id)?.box;
  if (!box) throw Error('该组件没有可测量的页面范围，无法截图。');
  const x = Math.max(0, box.x), y = Math.max(0, box.y), rect = {x, y, width: Math.min(view.innerWidth, box.x+box.width)-x, height: Math.min(view.innerHeight, box.y+box.height)-y};
  if (rect.width <= 0 || rect.height <= 0) throw Error('组件不在当前视口，请滚动到组件后重试。');
  const hidden = [...document.querySelectorAll<HTMLElement>(htmlTools)].map(element => ({element, value: element.style.getPropertyValue('visibility'), priority: element.style.getPropertyPriority('visibility')}));
  const capturedAt = Date.now();
  try {
    for (const {element} of hidden) element.style.setProperty('visibility', 'hidden', 'important');
    await new Promise<void>(resolve => view.requestAnimationFrame(() => resolve()));
    signal?.throwIfAborted();
    const result = await captureDocumentScreenshot(document, {anchor: {target: {type: 'region', rect}, rect, viewport: {width: view.innerWidth, height: view.innerHeight, deviceScaleFactor: view.devicePixelRatio}, visualRevision: 0, capturedAt, scope: {kind: 'explicit-region'}}, signal: signal ?? new AbortController().signal, deadlineAt: capturedAt+5000});
    signal?.throwIfAborted();
    if (document.location.href !== url || !observer.read(id)) throw Error('截图期间原组件或页面已结束。');
    const currentBox = observer.explore().boxes.find(item => item.componentId === id)?.box;
    if (!currentBox || ['x', 'y', 'width', 'height'].some(key => Math.abs(currentBox[key as keyof typeof box] - box[key as keyof typeof box]) > 1)) throw Error('截图期间组件范围已变化，请重新读取。');
    if (result.status !== 'captured') throw Error(`组件截图失败：${result.code}。可点击重试，未添加图片。`);
    return {source: 'file', name: `react-${detail.component.displayName.slice(0,100)}.${result.artifact.mimeType === 'image/webp' ? 'webp' : 'png'}`, mediaType: result.artifact.mimeType, base64: result.artifact.base64,
      ...(detail.feedbackAnchor ? {feedbackAnchor: detail.feedbackAnchor} : {}), page: {url, title: document.title, frame: readFrameContext(document)}, capturedAt: new Date(capturedAt).toISOString(), gaps: ['范围来自组件后代DOM，图片仅覆盖当前视口可见区域。']};
  } finally {
    for (const {element, value, priority} of hidden) {if (value) element.style.setProperty('visibility', value, priority); else element.style.removeProperty('visibility');}
  }
}
