/** @aiPurpose Freeze Canvas facts and optional pixels once for both the original UI and object client. */
import type {CanvasScene} from '@dancingai/inspection/browser';
import {canvasDetailSchema} from '@dancingai/inspection-contracts/context';
import type {PromptResourceInput} from '../feedback-ui/context-composer/contracts.js';
import {readFrameContext} from '../frames/context.js';

/** Public raster material, not a data URL hidden in a JSON observation. */
export async function captureCanvasImage(scene: CanvasScene, id: string): Promise<PromptResourceInput> {
  if (!scene.isCurrent()) throw Error('原画布已结束。');
  if (!scene.adapter.read(id)) throw Error('原对象已删除，请重新选择。');
  const screenshot = await scene.adapter.screenshot();
  if (!scene.isCurrent() || !scene.adapter.read(id)) throw Error('截图期间原对象或画布已结束。');
  if (!screenshot.startsWith('data:image/png;base64,') || screenshot.length > 6_000_000) throw Error('画布截图格式不支持或超过图片大小限制。');
  const document = scene.adapter.element.ownerDocument;
  return {source: 'file', name: `${scene.adapter.kind}-${id}.png`, mediaType: 'image/png', base64: screenshot.slice('data:image/png;base64,'.length),
    page: {url: document.location.href, title: document.title, frame: readFrameContext(document)}, capturedAt: new Date().toISOString(),
    gaps: ['图片为整张画布，选中对象的身份和外框可通过对象材料另外保留。']};
}

/** @aiPurpose Capture a borrowed scene object as original Notes material. @aiUsage Capture never writes Notes; recheck scope after asynchronous screenshot acquisition. */
export async function captureCanvasResource(scene: CanvasScene, id: string, options: {screenshot?: boolean} = {}): Promise<PromptResourceInput> {
  if (!scene.isCurrent()) throw Object.assign(Error('原画布已结束。'), {code: 'STALE_SCOPE'});
  const original = scene.adapter.read(id);
  if (!original) throw Object.assign(Error('原对象已删除，请重新选择。'), {code: 'NOT_FOUND'});
  const detail = canvasDetailSchema.parse(original);
  const document = scene.adapter.element.ownerDocument, capturedAt = new Date().toISOString();
  const page = {url: document.location.href, title: document.title, frame: readFrameContext(document)};
  const gaps = [...detail.gaps]; let screenshot: string | undefined;
  if (options.screenshot !== false) {
    try {
      screenshot = await scene.adapter.screenshot();
      if (!screenshot.startsWith('data:image/png;base64,') || screenshot.length > 6_000_000) {screenshot = undefined; gaps.push('画布图片格式不支持或超过材料预算。');}
    } catch {gaps.push('画布图片无法读取；可能包含跨域资源。对象属性仍保留。');}
  } else gaps.push('本次未请求画布图片。');
  const snapshot = {kind: 'canvas-object', basis: 'scene-object', page, capturedAt,
    scene: {id: scene.id, label: scene.label, library: scene.adapter.kind}, ...detail, gaps, ...(screenshot ? {screenshot} : {})};
  const bytes = new TextEncoder().encode(JSON.stringify(snapshot, null, 2));
  let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
  if (!scene.isCurrent() || !scene.adapter.read(id)) throw Object.assign(Error('采集期间原对象或画布已结束。'), {code: 'STALE_SCOPE'});
  return {source: 'file', name: `${scene.adapter.kind}-${id}.json`, mediaType: 'application/json', base64: btoa(binary), page, capturedAt, gaps};
}
