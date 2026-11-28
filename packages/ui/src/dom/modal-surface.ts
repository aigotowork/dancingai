const managerKey = Symbol.for('@dancingai/ui/modal-surface-manager');
type Placement = {parent: HTMLElement | ShadowRoot; next: ChildNode | null};
type Manager = ReturnType<typeof createManager>;

function isModal(dialog: HTMLDialogElement) {
  if (!dialog.open) return false;
  try {return dialog.matches(':modal');}
  catch {return true;}
}

function inside(container: Element, node: Node | null): boolean {
  while (node) {
    if (container.contains(node)) return true;
    node = (node.getRootNode() as ShadowRoot).host ?? null;
  }
  return false;
}

function move(node: HTMLElement, parent: Placement['parent'], next: ChildNode | null = null) {
  if (node.parentNode === parent) return;
  const before = next?.parentNode === parent ? next : null;
  const movable = parent as Placement['parent'] & {moveBefore?: (node: Node, before: Node | null) => void};
  if (node.isConnected && parent.isConnected && typeof movable.moveBefore === 'function') {
    movable.moveBefore(node, before);
  } else {
    parent.insertBefore(node, before);
  }
}

function createManager(document: Document) {
  const view = document.defaultView!;
  const dialogs = new Set<HTMLDialogElement>();
  const surfaces = new Map<HTMLElement, Placement>();
  const layer = document.createElement('div');
  layer.setAttribute('popover', 'manual');
  layer.setAttribute('data-hui-modal-tools', '');
  layer.style.cssText = 'all:initial;position:fixed;inset:0;margin:0;padding:0;border:0;background:none;overflow:visible;pointer-events:none';
  let active: HTMLDialogElement | undefined;

  function note(dialog: HTMLDialogElement) {
    dialogs.delete(dialog);
    if (dialog.isConnected && isModal(dialog)) dialogs.add(dialog);
  }
  function topModal() {
    const active = document.activeElement;
    const focused = [...dialogs].reverse().find(dialog => dialog.isConnected && isModal(dialog) && inside(dialog, active));
    return focused ?? [...dialogs].reverse().find(dialog => dialog.isConnected && isModal(dialog));
  }
  function sync() {
    for (const dialog of dialogs) if (!dialog.isConnected || !isModal(dialog)) dialogs.delete(dialog);
    for (const [surface] of surfaces) {
      // A removed dialog can temporarily disconnect a surface in the shared layer.
      if (!layer.contains(surface) && !surface.isConnected) surfaces.delete(surface);
    }
    const next = topModal();
    const canShow = !!next && typeof layer.showPopover === 'function';
    if (active !== next || !canShow) {
      if (typeof layer.hidePopover === 'function' && layer.matches(':popover-open')) layer.hidePopover();
      active = next;
    }
    for (const [surface, origin] of surfaces) {
      if (next && inside(surface, next)) continue;
      // A modal inside this tool already carries its own native top layer.
      if (next && canShow && !inside(layer, next)) {
        if (layer.parentNode !== next) move(layer, next);
        move(surface, layer);
      } else if (origin.parent.isConnected) {
        move(surface, origin.parent, origin.next);
      }
    }
    if (layer.childElementCount && next && canShow) {
      if (!layer.matches(':popover-open')) layer.showPopover();
    } else {
      if (typeof layer.hidePopover === 'function' && layer.matches(':popover-open')) layer.hidePopover();
      layer.remove();
    }
  }
  const observer = new view.MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes' && record.target instanceof view.HTMLDialogElement) note(record.target);
      if (record.type === 'childList') {
        for (const node of record.addedNodes) {
          if (node instanceof view.HTMLDialogElement) note(node);
          if (node instanceof view.Element) {
            for (const dialog of node.querySelectorAll<HTMLDialogElement>('dialog[open]')) note(dialog);
          }
        }
        for (const node of record.removedNodes) {
          if (node instanceof view.HTMLDialogElement) dialogs.delete(node);
          if (node instanceof view.Element) {
            for (const dialog of node.querySelectorAll('dialog')) dialogs.delete(dialog);
          }
        }
      }
    }
    sync();
  });
  observer.observe(document, {subtree: true, childList: true, attributes: true, attributeFilter: ['open']});
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) note(dialog);

  return {
    bind(surface: HTMLElement) {
      const parent = surface.parentNode;
      if (!(parent instanceof view.HTMLElement || parent instanceof view.ShadowRoot)) throw new Error('Expected a mounted tool surface.');
      surface.setAttribute('data-hui-modal-surface', '');
      surfaces.set(surface, {parent, next: surface.nextSibling});
      sync();
      return () => {
        const origin = surfaces.get(surface);
        surfaces.delete(surface);
        surface.removeAttribute('data-hui-modal-surface');
        if (origin?.parent.isConnected && layer.contains(surface)) move(surface, origin.parent, origin.next);
        sync();
      };
    },
    register(dialog: HTMLDialogElement) {
      note(dialog);
      sync();
      return () => {
        dialogs.delete(dialog);
        sync();
      };
    },
  };
}

function managerFor(document: Document) {
  const carrier = document as Document & {[managerKey]?: Manager};
  return carrier[managerKey] ??= createManager(document);
}

/** Keep a floating tool surface operable inside the active native dialog. */
export function bindModalSurface(surface: HTMLElement) {
  return managerFor(surface.ownerDocument).bind(surface);
}

/** Track the lifetime of a native modal, including dialogs in a closed tool surface. */
export function registerModalDialog(dialog: HTMLDialogElement) {
  return managerFor(dialog.ownerDocument).register(dialog);
}
