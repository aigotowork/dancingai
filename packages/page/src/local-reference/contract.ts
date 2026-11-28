/** @aiPurpose Bound the values crossing the Page and browser extension boundary. */
export const referenceChannel = 'dancingai:local-reference/1';
export const referenceIntent = 'dancingai:local-reference-intent/1';
export const referenceSelectionLimit = 8;
export const referenceSessionMs = 120_000;
export const referenceUnavailable = '请点击浏览器工具栏上的 DancingAI 插件图标，再添加本机参考。也可以直接添加附件或粘贴图片。';

type RasterMime = 'image/png' | 'image/webp';
export interface ReferenceCapture {
  page: {url: string; title: string};
  capturedAt: string;
  element: {tag: string; id?: string; text: string};
  image: {mediaType: RasterMime; base64: string};
}
export interface LocalReference {
  id: string;
  capture: ReferenceCapture;
}

export function referencePageUrl(value: string): string {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol)) throw Error('仅支持普通 HTTP(S) 网页。');
  url.username = '';
  url.password = '';
  url.search = '';
  url.hash = '';
  if (url.href.length > 4096) throw Error('来源地址过长。');
  return url.href;
}

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw Error('参考素材格式无效。');
  return value as Record<string, unknown>;
}

function string(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length > max) throw Error('参考素材字段无效。');
  return value;
}

export function isReferenceId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
}

export function validateReferenceCapture(value: unknown): ReferenceCapture {
  const {page, capturedAt, element, image} = record(value);
  const source = record(page), dom = record(element), raster = record(image);
  const tag = string(dom.tag, 128), id = dom.id === undefined ? undefined : string(dom.id, 256);
  const time = string(capturedAt, 30);
  if (!tag || new Date(time).toISOString() !== time) throw Error('参考素材的元素或采集时间无效。');
  const mediaType = raster.mediaType;
  const base64 = string(raster.base64, 700_000);
  if (mediaType !== 'image/png' && mediaType !== 'image/webp') throw Error('参考素材需要 PNG 或 WebP 截图。');
  const bytes = atob(base64);
  if (bytes.length > 512 * 1024 || btoa(bytes) !== base64 ||
    (mediaType === 'image/png' ? !bytes.startsWith('\x89PNG\r\n\x1a\n') : !bytes.startsWith('RIFF') || bytes.slice(8, 12) !== 'WEBP')) throw Error('参考素材截图无效或超过容量。');
  return {
    page: {url: referencePageUrl(string(source.url, 4096)), title: string(source.title, 512)},
    capturedAt: time,
    element: {tag, ...(id ? {id} : {}), text: string(dom.text, 4000)},
    image: {mediaType, base64},
  };
}

export function validateLocalReference(value: unknown): LocalReference {
  const {id, capture} = record(value);
  if (!isReferenceId(id)) throw Error('参考素材编号无效。');
  return {id, capture: validateReferenceCapture(capture)};
}

/** Generate the same files for extension export and Composer submission. */
export function referenceFiles({id, capture}: LocalReference) {
  const {page, capturedAt, element, image} = capture;
  const prefix = 'local-reference-' + id;
  return {
    metadata: {name: prefix + '.json', mediaType: 'application/json', text: JSON.stringify({kind: 'local-reference', version: 1, id, page, capturedAt, element}, null, 2)},
    image: {name: prefix + (image.mediaType === 'image/png' ? '.png' : '.webp'), ...image},
  };
}
