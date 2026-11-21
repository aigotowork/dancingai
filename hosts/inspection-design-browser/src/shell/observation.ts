import type { DesignBrowserController, DesignDomObservation } from '../contracts.js';
import { createDesignReader, readDesignMarkers } from '@dancingai/inspection-contracts/design-context';

export function observeElement(element: Element | null): DesignDomObservation | null {
  if (!element?.isConnected || !element.ownerDocument.defaultView) return null;
  const window = element.ownerDocument.defaultView;
  const rect = element.getBoundingClientRect();
  const css = window.getComputedStyle(element);
  const node = element as Element & { value?: unknown; type?: string; checked?: boolean; disabled?: boolean };
  const attributes = Object.fromEntries([...element.attributes].filter(attribute => /^(data-design-|aria-)/.test(attribute.name) || ['id', 'class', 'role', 'type', 'disabled', 'checked'].includes(attribute.name)).map(attribute => [attribute.name, attribute.value]));
  return {
    capturedAt: new Date().toISOString(), documentUrl: element.ownerDocument.URL, tagName: element.localName,
    id: element.id, text: (element.textContent ?? '').trim().slice(0, 1000), attributes,
    rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    computedStyle: { display: css.display, color: css.color, fontSize: css.fontSize, backgroundColor: css.backgroundColor },
    viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio },
    ...(typeof node.value === 'string' && !['password', 'hidden'].includes(node.type ?? '') ? { value: node.value } : {}),
    ...(typeof node.checked === 'boolean' ? { checked: node.checked } : {}),
    ...(typeof node.disabled === 'boolean' ? { disabled: node.disabled } : {}),
  };
}

/** Bounded derived occurrence discovery; every candidate goes through the canonical resolver. */
export function findOccurrences(controller: DesignBrowserController, subjectIds: readonly string[]): Element[] {
  const state = controller.getState();
  if (!state.publication || !state.context || !subjectIds.length) return [];
  const reader = createDesignReader(state.publication);
  return [...controller.document.querySelectorAll('[data-design-id],[data-design-binding],[data-design-page],[data-design-region],[data-design-definition],[data-design-use-site],[data-design-instance]')]
    .slice(0, 1000).filter(element => {
      if (element.closest('[data-inspection-design-tool]')) return false;
      const result = reader.read({ context: state.context!, ...readDesignMarkers(element) });
      return ['ready', 'partial'].includes(result.status) && result.subjects.some(subject => subjectIds.includes(subject.id));
    });
}

export function createTargetHighlight(document: Document) {
  const host = document.createElement('div'); host.setAttribute('data-inspection-design-tool', 'highlight');
  const root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = ':host{--selection-accent:#244ae0;--selection-border:2px;--selection-layer:2147483499;position:fixed;inset:0;pointer-events:none;z-index:var(--selection-layer)}.selection-box{position:absolute;box-sizing:border-box;border:var(--selection-border) solid var(--selection-accent);transform:translate(var(--selection-x),var(--selection-y));width:var(--selection-width);height:var(--selection-height);pointer-events:none}';
  const box = document.createElement('div'); box.className = 'selection-box'; root.append(style, box);
  return {
    show(element: Element | null) {
      if (!element?.isConnected || element.ownerDocument !== document) { host.remove(); return; }
      if (!host.isConnected) document.documentElement.append(host);
      const rect = element.getBoundingClientRect();
      // Measured geometry is observation data, supplied through named CSS variables.
      box.style.setProperty('--selection-x', `${rect.x}px`); box.style.setProperty('--selection-y', `${rect.y}px`);
      box.style.setProperty('--selection-width', `${rect.width}px`); box.style.setProperty('--selection-height', `${rect.height}px`);
    },
    dispose() { host.remove(); },
  };
}
