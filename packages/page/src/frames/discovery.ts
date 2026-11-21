import {isHtmlTool} from '../context-workspace/html/targets.js';

/** Discover readable embedding roots without entering tool UI or closed shadows. */
export function discoverFrames(document: Document) {
  const roots: (Document | ShadowRoot)[] = [document], frames: HTMLIFrameElement[] = [];
  let visited = 0;
  for (let index = 0; index < roots.length; index++) {
    const root = roots[index]!;
    const walker = document.createTreeWalker(root, 1, {acceptNode: node => isHtmlTool(node as Element) ? 2 : 1});
    let element: Element | null;
    while ((element = walker.nextNode() as Element | null) && ++visited <= 10000) {
      if (element.localName === 'iframe' && frames.length < 64) frames.push(element as HTMLIFrameElement);
      if (element.shadowRoot && roots.length < 64) roots.push(element.shadowRoot);
    }
    if (visited > 10000) break;
  }
  return {roots, frames};
}
