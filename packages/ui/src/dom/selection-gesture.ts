export const selectionActivationEvents = [
  'mousedown', 'mouseup', 'auxclick', 'dblclick', 'contextmenu',
  'touchstart', 'touchmove', 'touchend', 'touchcancel',
  'dragstart', 'drag', 'dragend', 'drop', 'selectstart', 'beforeinput', 'input', 'change', 'submit',
] as const;

export function blockSelectionEvent(event: Event) {
  if (event.cancelable) event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
}

const listenerOptions = {capture: true, passive: false} as const;
const tailEvents = ['pointerdown', 'pointerup', 'pointercancel', 'click', ...selectionActivationEvents];
const tails = new WeakMap<Window, () => void>();

/** Drain the release, compatibility click and possible second tap of the same gesture. */
export function drainSelectionGesture(view: Window, source: MouseEvent, target: Element, isToolTarget: (event: Event) => boolean = () => false) {
  if (source.type === 'click' && source.detail === 0) return;
  tails.get(view)?.();
  const timer = view.setTimeout(clear, 500);
  function clear() {
    view.clearTimeout(timer);
    for (const type of tailEvents) view.removeEventListener(type, consume, true);
    view.removeEventListener('pagehide', clear);
    tails.delete(view);
  }
  function consume(event: Event) {
    if (isToolTarget(event)) return;
    const near = 'clientX' in event && 'clientY' in event &&
      Math.abs(Number(event.clientX) - source.clientX) <= 4 && Math.abs(Number(event.clientY) - source.clientY) <= 4;
    const sameTarget = event.composedPath().includes(target);
    const keyboard = event.type === 'click' && (event as MouseEvent).detail === 0;
    if (keyboard || (!near && !sameTarget)) {
      if (event.type === 'pointerdown' || keyboard) clear();
      return;
    }
    blockSelectionEvent(event);
    if (event.type === 'dblclick' || event.type === 'pointercancel') clear();
  }
  for (const type of tailEvents) view.addEventListener(type, consume, listenerOptions);
  view.addEventListener('pagehide', clear, {once: true});
  tails.set(view, clear);
}

type Interaction<T> = {
  isToolTarget(event: Event): boolean;
  onMove?(event: PointerEvent): void;
  hit(event: MouseEvent): {value: T; target?: Element} | undefined;
  select(value: T, event: MouseEvent): void;
  cancel(): void;
};

/** Own input capture for a one-shot selection in a single Document. */
export function bindSelectionGesture<T>(document: Document, interaction: Interaction<T>) {
  const view = document.defaultView!;
  tails.get(view)?.();
  const lifetime = new view.AbortController();
  const options = {...listenerOptions, signal: lifetime.signal};
  let pressed: PointerEvent | undefined;
  let toolPointer: number | undefined;
  let dragged = false;
  const moved = (event: PointerEvent) => !!pressed &&
    Math.hypot(event.clientX - pressed.clientX, event.clientY - pressed.clientY) > 6;
  const toolInput = (event: Event) => interaction.isToolTarget(event) ||
    (toolPointer !== undefined && 'pointerId' in event && event.pointerId === toolPointer);

  function confirm(event: MouseEvent) {
    const result = interaction.hit(event);
    if (result === undefined) return;
    const target = result.target ?? event.composedPath().find(node => node instanceof view.Element);
    if (target instanceof view.Element) drainSelectionGesture(view, event, target, interaction.isToolTarget);
    lifetime.abort();
    interaction.select(result.value, event);
  }

  view.addEventListener('pointerdown', event => {
    if (interaction.isToolTarget(event)) {if (pressed) dragged = true; toolPointer = event.pointerId; return;}
    blockSelectionEvent(event);
    if (pressed && pressed.pointerId !== event.pointerId) {dragged = true; return;}
    if (event.button === 0 && event.isPrimary !== false) {pressed = event; dragged = false;}
  }, options);
  view.addEventListener('pointermove', event => {
    if (pressed && pressed.pointerId === event.pointerId) {
      dragged ||= moved(event);
      blockSelectionEvent(event);
    }
    interaction.onMove?.(event);
  }, options);
  view.addEventListener('pointerup', event => {
    if (toolPointer !== undefined && toolPointer === event.pointerId) {toolPointer = undefined; return;}
    if (!pressed && interaction.isToolTarget(event)) return;
    blockSelectionEvent(event);
    if (!pressed || pressed.pointerId !== event.pointerId) return;
    const canSelect = !dragged && !moved(event) && !interaction.isToolTarget(event);
    pressed = undefined;
    if (canSelect) confirm(event);
  }, options);
  view.addEventListener('pointercancel', event => {
    if (toolPointer !== undefined && toolPointer === event.pointerId) {toolPointer = undefined; return;}
    if (interaction.isToolTarget(event) && pressed?.pointerId !== event.pointerId) return;
    blockSelectionEvent(event);
    if (pressed?.pointerId === event.pointerId) pressed = undefined;
  }, options);
  view.addEventListener('click', event => {
    if (toolInput(event)) return;
    blockSelectionEvent(event);
  }, options);
  for (const type of selectionActivationEvents) view.addEventListener(type, event => {
    if (!toolInput(event)) blockSelectionEvent(event);
  }, options);
  view.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing && event.keyCode !== 229) {
      blockSelectionEvent(event);
      dispose();
      interaction.cancel();
    } else if (!toolInput(event) && !event.metaKey && !event.ctrlKey && !event.altKey &&
      !['Tab', 'Shift', 'Alt', 'Control', 'Meta', 'Escape'].includes(event.key)) {
      blockSelectionEvent(event);
    }
  }, options);
  view.addEventListener('blur', () => {pressed = undefined; toolPointer = undefined;}, options);
  view.addEventListener('pagehide', () => {lifetime.abort(); interaction.cancel();}, options);
  function dispose() {
    if (pressed && !lifetime.signal.aborted) {
      const target = pressed.target;
      if (target instanceof view.Element) drainSelectionGesture(view, pressed, target);
    }
    lifetime.abort();
  }
  return {dispose};
}
