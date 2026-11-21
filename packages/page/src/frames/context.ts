/** Frame ancestry is capture provenance, never a live locator or transferred admission. */
import type {ContextCapture} from '../feedback-ui/context-composer/index.js';
import {discoverFrames} from './discovery.js';
const slot = Symbol.for('@dancingai/frame-parent-context/1');
interface Embedding {index: number; id?: string; name?: string; title?: string;}
interface Page {url: string; title: string; frameElement?: Embedding;}
interface FrameContext {path: Page[]; complete: boolean; child?: Embedding;}
function page(document: Document): Page {
  const url = new URL(document.location.href); url.username = ''; url.password = ''; url.search = ''; url.hash = '';
  return {url: url.href.slice(0, 4096), title: document.title.slice(0, 512)};
}
export function setFrameParentContext(document: Document, value: unknown) {
  if (!value || typeof value !== 'object') return;
  const input = value as FrameContext;
  if (!Array.isArray(input.path) || input.path.length > 32 || typeof input.complete !== 'boolean' || !input.path.every(item => item && typeof item.url === 'string' && item.url.length <= 4096 && typeof item.title === 'string' && item.title.length <= 512)) return;
  const child = input.child;
  if (child && (!Number.isSafeInteger(child.index) || child.index < 0 || ['id','name','title'].some(key => Reflect.get(child,key) !== undefined && (typeof Reflect.get(child,key) !== 'string' || Reflect.get(child,key).length > 512)))) return;
  Reflect.set(document, slot, structuredClone(input));
}
export function readFrameContext(document: Document): FrameContext {
  const view = document.defaultView!;
  if (view.parent === view) return {path: [page(document)], complete: true};
  try {const parent = readFrameContext(view.parent.document), frame = view.frameElement; return {path: [...parent.path, {...page(document), ...(frame ? {frameElement: describeFrameElement(frame as HTMLIFrameElement)} : {})}].slice(-32), complete: parent.complete && parent.path.length < 32};}
  catch {
    const parent = Reflect.get(document, slot) as FrameContext | undefined;
    return {path: [...(parent?.path ?? []), {...page(document), ...(parent?.child ? {frameElement: parent.child} : {})}].slice(-32), complete: !!parent?.complete && parent.path.length < 32};
  }
}
export function withFrameContext(document: Document, capture: ContextCapture): ContextCapture {
  if (document.defaultView?.parent === document.defaultView) return capture;
  return {...capture, snapshot: {...capture.snapshot, page: {...capture.snapshot.page, frame: readFrameContext(document)}}};
}

export function describeFrameElement(frame: HTMLIFrameElement): Embedding {
  return {index: discoverFrames(frame.ownerDocument).frames.indexOf(frame), ...(frame.id ? {id: frame.id.slice(0,512)} : {}), ...(frame.name ? {name: frame.name.slice(0,512)} : {}), ...(frame.title ? {title: frame.title.slice(0,512)} : {})};
}
export function frameParentContext(frame: HTMLIFrameElement) {return {...readFrameContext(frame.ownerDocument), child: describeFrameElement(frame)};}
