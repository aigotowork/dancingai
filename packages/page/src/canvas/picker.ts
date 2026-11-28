import type {CanvasScene} from '@dancingai/inspection/browser';
import {bindModalSurface, bindSelectionGesture} from '@dancingai/ui/dom';
import {isHtmlTool} from '../context-workspace/html/targets.js';

type Box = {x: number; y: number; width: number; height: number};

function pickScene(
  document: Document,
  kind: string,
  readTarget: (event: MouseEvent) => {id: string; box?: Box | undefined; target?: Element | undefined} | undefined,
  selected: (id: string) => void,
  cancelled: () => void,
) {
  const view = document.defaultView!;
  const navigation = new view.AbortController();
  const overlay = document.createElement('div');
  overlay.setAttribute('data-dancingai-overlay-root', kind);
  overlay.setAttribute('aria-hidden', 'true');
  overlay.style.cssText = 'position:fixed;pointer-events:none;border:2px solid #3b82f6;background:rgb(59 130 246 / 10%);z-index:2147483000;display:none;box-sizing:border-box';
  document.documentElement.append(overlay);
  const release = bindModalSurface(overlay);
  let active = true;

  const isToolTarget = (event: Event) => event.composedPath().some(node => node instanceof view.Element && isHtmlTool(node));
  function hit(event: MouseEvent) {
    if (isToolTarget(event)) return undefined;
    const target = event.composedPath().find(node => node instanceof view.Element);
    if (!(target instanceof view.Element) || target.getRootNode() !== document) return undefined;
    try {
      const value = readTarget(event);
      return value ? {value, target: value.target ?? target} : undefined;
    }
    catch {cancel(); return undefined;}
  }
  const input = bindSelectionGesture(document, {
    isToolTarget,
    hit,
    onMove(event) {
      const box = hit(event)?.value.box;
      Object.assign(overlay.style, box ? {display: 'block', left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px`} : {display: 'none'});
    },
    select({id}) {
      dispose();
      selected(id);
    },
    cancel,
  });
  for (const type of ['popstate', 'hashchange']) view.addEventListener(type, cancel, {signal: navigation.signal});
  function cancel() {
    if (!active) return;
    dispose();
    cancelled();
  }
  function dispose() {
    if (!active) return;
    active = false;
    input.dispose();
    navigation.abort();
    release();
    overlay.remove();
  }
  return {dispose, cancel};
}

/** Resolve a canvas node using its scene's hit test and isolate the selection gesture. */
export function pickCanvas(scene: CanvasScene, selected: (id: string) => void, cancelled: () => void) {
  const element = scene.adapter.element;
  return pickScene(element.ownerDocument, 'canvas-selection', event => {
    if (!scene.isCurrent()) throw Error('原画布已结束。');
    if (!event.composedPath().includes(element)) return undefined;
    const id = scene.adapter.hitTest({x: event.clientX, y: event.clientY});
    return id ? {id, box: scene.adapter.read(id)?.node.box, target: element} : undefined;
  }, selected, cancelled);
}

/** Resolve an object through its registered source and retire the picker with the source. */
export function pickObjectSource(document: Document, source: string, selected: (id: string) => void, cancelled: () => void) {
  const view = document.defaultView!;
  const core = view.dancingai?.inspection;
  if (!core) throw Error('页面尚未发布对象来源。');
  const generation = core.sources().find(item => item.id === source && item.canPick)?.generation;
  if (generation === undefined) throw Error('原对象来源已结束或不支持点选。');

  const current = () => view.dancingai?.inspection === core && core.sources().some(item => item.id === source && item.generation === generation);
  const picker = pickScene(document, 'object-selection', event => {
    if (!current()) throw Error('原对象来源已结束。');
    const ref = core.hitTest(source, {x: event.clientX, y: event.clientY});
    return ref ? {id: ref.id, box: core.bounds(ref) ?? undefined, target: event.composedPath().find(node => node instanceof view.Element) as Element|undefined} : undefined;
  }, id => {stop(); selected(id);}, () => {stop(); cancelled();});
  const stop = core.subscribe(() => {
    try {if (!current()) picker.cancel();}
    catch {picker.cancel();}
  });
  return {dispose() {stop(); picker.dispose();}};
}
