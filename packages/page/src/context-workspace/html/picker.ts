/** Page-owned input/paint adapter. Public Capture owns the selected Element's facts. */
import {isHtmlTool} from './targets.js';
import {bindModalSurface, bindSelectionGesture} from '@dancingai/ui/dom';

export function createHtmlHighlight(document: Document) {
  const overlay = document.createElement('div');
  overlay.setAttribute('data-dancingai-overlay-root', 'html-selection');
  overlay.setAttribute('aria-hidden', 'true');
  overlay.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483000;border:2px solid #3b82f6;background:rgb(59 130 246 / 10%);box-sizing:border-box;display:none';
  document.documentElement.append(overlay);
  const releaseModalSurface = bindModalSurface(overlay);
  let selected: Element | undefined;
  function paint() {
    if (!selected?.isConnected) {overlay.style.display = 'none'; return;}
    const rect = selected.getBoundingClientRect();
    Object.assign(overlay.style, {display: rect.width > 0 && rect.height > 0 ? 'block' : 'none', left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.width}px`, height: `${rect.height}px`});
  }
  const view = document.defaultView!;
  view.addEventListener('scroll', paint, true); view.addEventListener('resize', paint);
  return {show(element?: Element) {selected = element; paint();}, dispose() {view.removeEventListener('scroll', paint, true); view.removeEventListener('resize', paint); releaseModalSurface(); overlay.remove();}};
}

export function pickHtmlElement(document: Document, options: {kind?:string;announce?:boolean;onHover(element?: Element): void; onSelect(element: Element, event: MouseEvent): void; onCancel(): void}) {
  const view = document.defaultView!;
  let active = true;
  if(options.announce!==false)document.dispatchEvent(new view.CustomEvent('dancingai:pick-state', {detail: {active:true,kind:options.kind??'html'}}));
  const target = (event: MouseEvent) => {
    const element = event.composedPath().find(node => node instanceof view.Element) as Element | undefined;
    if (!element || element.getRootNode() !== document || isHtmlTool(element)) return;
    if (!isEmptyPointerShield(element)) return element;
    const beneath = document.elementsFromPoint(event.clientX, event.clientY).find(node => !isEmptyPointerShield(node));
    return beneath && !isHtmlTool(beneath) ? beneath : undefined;
  };
  // Some browser add-ons insert an empty, anonymous tag over the viewport to
  // receive pointer input. Select the painted page beneath transparent shields,
  // while keeping real custom elements and visible overlays selectable.
  function isEmptyPointerShield(element: Element) {
    if (!(element instanceof view.HTMLUnknownElement) || element.parentElement !== document.body &&
      element.parentElement !== document.documentElement || element.firstChild ||
      element.hasAttribute('role') || element.hasAttribute('aria-label') || element.hasAttribute('tabindex')) return false;
    const style = view.getComputedStyle(element);
    if (style.position !== 'fixed' || style.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
      style.backgroundImage !== 'none' || style.boxShadow !== 'none' || style.backdropFilter !== 'none' ||
      [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth].some(width => parseFloat(width) > 0)) return false;
    const {left, top, right, bottom} = element.getBoundingClientRect();
    return left <= 1 && top <= 1 && right >= document.documentElement.clientWidth - 1 && bottom >= view.innerHeight - 1;
  }
  function stop() {
    if (!active) return; active = false;
    if(options.announce!==false)document.dispatchEvent(new view.CustomEvent('dancingai:pick-state', {detail: {active:false,kind:options.kind??'html'}}));
    input.dispose();
    view.removeEventListener('pointerout', leave, true); view.removeEventListener('blur', clearHover);
  }
  function clearHover() {options.onHover(undefined);}
  function leave(event: PointerEvent) {
    if (event.relatedTarget === null || event.relatedTarget instanceof view.Element && event.relatedTarget.localName === 'iframe') clearHover();
  }
  const input = bindSelectionGesture(document, {
    isToolTarget: event => event.composedPath().some(node => node instanceof view.Element && isHtmlTool(node)),
    hit: event => {const element = target(event); return element ? {value: element, target: element} : undefined;},
    onMove(event) {
      const element = target(event);
      options.onHover(element?.localName === 'iframe' ? undefined : element);
    },
    select(element, event) {
      stop();
      options.onSelect(element, event);
    },
    cancel() {
      stop();
      options.onCancel();
    },
  });
  view.addEventListener('pointerout', leave, true); view.addEventListener('blur', clearHover);
  return {dispose: stop};
}
