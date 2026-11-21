/** Page-owned input/paint adapter. Public Capture owns the selected Element's facts. */
import {isHtmlTool} from './targets.js';

export function createHtmlHighlight(document: Document) {
  const overlay = document.createElement('div');
  overlay.setAttribute('data-dancingai-overlay-root', 'html-selection');
  overlay.setAttribute('aria-hidden', 'true');
  overlay.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483000;border:2px solid #3b82f6;background:rgb(59 130 246 / 10%);box-sizing:border-box;display:none';
  document.documentElement.append(overlay);
  let selected: Element | undefined;
  function paint() {
    if (!selected?.isConnected) {overlay.style.display = 'none'; return;}
    const rect = selected.getBoundingClientRect();
    Object.assign(overlay.style, {display: rect.width > 0 && rect.height > 0 ? 'block' : 'none', left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.width}px`, height: `${rect.height}px`});
  }
  const view = document.defaultView!;
  view.addEventListener('scroll', paint, true); view.addEventListener('resize', paint);
  return {show(element?: Element) {selected = element; paint();}, dispose() {view.removeEventListener('scroll', paint, true); view.removeEventListener('resize', paint); overlay.remove();}};
}

export function pickHtmlElement(document: Document, options: {kind?:string;announce?:boolean;onHover(element?: Element): void; onSelect(element: Element, event: MouseEvent): void; onCancel(): void}) {
  const view = document.defaultView!;
  let active = true;
  if(options.announce!==false)document.dispatchEvent(new view.CustomEvent('dancingai:pick-state', {detail: {active:true,kind:options.kind??'html'}}));
  const target = (event: Event) => {
    const element = event.composedPath().find(node => node instanceof view.Element) as Element | undefined;
    return element?.getRootNode() === document && !isHtmlTool(element) ? element : undefined;
  };
  function stop() {
    if (!active) return; active = false;
    if(options.announce!==false)document.dispatchEvent(new view.CustomEvent('dancingai:pick-state', {detail: {active:false,kind:options.kind??'html'}}));
    view.removeEventListener('pointermove', move, true); view.removeEventListener('pointerdown', down, true);
    view.removeEventListener('pointerout', leave, true); view.removeEventListener('blur', clearHover);
    view.removeEventListener('click', click, true); view.removeEventListener('keydown', key, true); view.removeEventListener('pagehide', cancel);
  }
  function cancel() {stop(); options.onCancel();}
  function move(event: PointerEvent) {
    const element = target(event);
    options.onHover(element?.localName === 'iframe' ? undefined : element);
  }
  function clearHover() {options.onHover(undefined);}
  function leave(event: PointerEvent) {
    if (event.relatedTarget === null || event.relatedTarget instanceof view.Element && event.relatedTarget.localName === 'iframe') clearHover();
  }
  function down(event: PointerEvent) {if (target(event)) {event.preventDefault(); event.stopImmediatePropagation();}}
  function click(event: MouseEvent) {
    const element = target(event); if (!element) return;
    event.preventDefault(); event.stopImmediatePropagation(); stop(); options.onSelect(element,event);
  }
  function key(event: KeyboardEvent) {if (event.key === 'Escape' && !event.isComposing && event.keyCode !== 229) {event.preventDefault(); event.stopImmediatePropagation(); cancel();}}
  view.addEventListener('pointermove', move, true); view.addEventListener('pointerdown', down, true);
  view.addEventListener('pointerout', leave, true); view.addEventListener('blur', clearHover);
  view.addEventListener('click', click, true); view.addEventListener('keydown', key, true); view.addEventListener('pagehide', cancel, {once: true});
  return {dispose: stop};
}
