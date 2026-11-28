/** Stable names for Page automation. Document-mode instances add a namespace to DOM IDs. */
import {createContext, useContext} from 'react';
import {createBrowserId} from '@dancingai/ui/dom';

export function pageIds(namespace?: string) {
  return (name: string, existingId?: string) => {
    const semantic = `dancingai-${name}`;
    const id = existingId ?? semantic;
    return {id: namespace ? `${id}--${namespace}` : id, 'data-dancingai-id': semantic};
  };
}

export const PageIds = createContext(pageIds());
export const usePageIds = () => useContext(PageIds);

/** A separate imperative editor may share the parent’s ordinary DOM tree. */
export function nestedPageIds(parent?: HTMLElement) {
  return pageIds(parent?.closest('[data-dai-dom-surface]') ? createBrowserId() : undefined);
}

export function identifyAll(ids: ReturnType<typeof pageIds>, elements: Record<string, Element | undefined>) {
  for (const [name, element] of Object.entries(elements)) if (element) identify(element, ids(name));
}

export function identify(element: Element, attributes: ReturnType<ReturnType<typeof pageIds>>) {
  element.id = attributes.id;
  element.setAttribute('data-dancingai-id', attributes['data-dancingai-id']);
}

/** Reversible encoding for opaque keys; safe in a CSS ID selector. */
export function selectorKey(value: string) {
  return value.replace(/[^a-zA-Z0-9-]/g, character => `_${character.charCodeAt(0).toString(16)}_`);
}

export function identifyPageHost(host: HTMLElement, name: string) {
  const ids = pageIds(), root = host.getRootNode() as Document | ShadowRoot;
  let index = 1, attributes = ids(name);
  while (root.getElementById(attributes.id)) attributes = pageIds(String(++index))(name);
  identify(host, attributes);
}
