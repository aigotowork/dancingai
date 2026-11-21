/** @aiPurpose Mount the same presentation in a shadow surface or a scoped ordinary DOM surface. */
import {createBrowserId} from '@dancingai/ui/dom';
import {installStyles} from '@dancingai/ui/styles';

/** @aiPurpose Select presentation placement independently of its tool/subject role. @aiUsage Embedded surfaces inherit an enclosing ordinary DOM surface; standalone surfaces retain shadow isolation. */
export type PresentationDOM = 'shadow' | 'document';

/** @aiPurpose Own one presentation root and its style lease. @aiUsage Unmount children before release; CSS scope stops at nested surfaces. Native @scope is required only in explicit document mode. */
export function createPresentationRoot(host: HTMLElement, dom?: PresentationDOM, shadowMode: ShadowRootMode = 'open') {
  const ordinary = dom === 'document' || (dom === undefined && !!host.parentElement?.closest('[data-dai-dom-surface]'));
  const root = ordinary ? host : host.attachShadow({mode: shadowMode});
  if (ordinary) host.setAttribute('data-dai-dom-surface', createBrowserId());
  const selector = `[data-dai-dom-surface="${host.getAttribute('data-dai-dom-surface')}"]`;
  const lease = installStyles(ordinary ? host.ownerDocument : root as ShadowRoot);
  return {
    root,
    hostSelector(condition = '') {return ordinary ? `:scope${condition}` : condition ? `:host(${condition})` : ':host';},
    css(text: string) {return ordinary ? `@scope (${selector}) to ([data-dai-dom-surface]) {${text}}` : text;},
    activeElement() {return ordinary ? host.ownerDocument.activeElement : (root as ShadowRoot).activeElement;},
    release() {lease.release();},
  };
}
