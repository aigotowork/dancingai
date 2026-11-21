import type {CanvasInspectionAdapter, CanvasScene} from './contracts.js';

const slot = Symbol.for('@dancingai/canvas-scenes/v1');
interface Registry {scenes: readonly CanvasScene[]; listeners: Set<() => void>; next: number}
function registry(document: Document): Registry {
  let value = Reflect.get(document, slot) as Registry | undefined;
  if (!value) {value = {scenes: [], listeners: new Set(), next: 0}; Reflect.set(document, slot, value);}
  return value;
}
export function canvasScenes(document: Document) {return registry(document).scenes;}
export function subscribeCanvasScenes(document: Document, listener: () => void) {
  const value = registry(document); value.listeners.add(listener);
  return () => {value.listeners.delete(listener);};
}
export function registerCanvasScene(adapter: CanvasInspectionAdapter, options: {label?: string} = {}) {
  const document = adapter.element.ownerDocument, value = registry(document), url = document.location.href;
  if (value.scenes.some(scene => scene.adapter.element === adapter.element)) throw Error('此画布已注册，请先注销原接入。');
  let active = true;
  const scene: CanvasScene = {id: `canvas-${++value.next}`, label: options.label ?? adapter.kind, adapter,
    isCurrent: () => active && document.location.href === url && adapter.element.isConnected && adapter.isCurrent()};
  value.scenes = [...value.scenes, scene];
  const publish = () => {for (const listener of value.listeners) listener();};
  publish();
  function dispose() {
    if (!active) return; active = false;
    value.scenes = value.scenes.filter(item => item !== scene); publish();
    document.defaultView?.removeEventListener('pagehide', dispose);
  }
  document.defaultView?.addEventListener('pagehide', dispose, {once: true});
  return {scene, dispose};
}
