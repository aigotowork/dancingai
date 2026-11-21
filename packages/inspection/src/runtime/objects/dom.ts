import {inspectionElementFromPoint, inspectionParent, inspectionRoots, isInspectionToolNode} from '../react/dom/InspectionRoots.js';
import type {ObjectInspectionProvider} from './contracts.js';

/** Use the existing business-root and tool exclusions, including enrolled shadow roots. */
export function createDomObjectProvider(document: Document, isCurrent: () => boolean): ObjectInspectionProvider {
  const ids = new WeakMap<Element, string>(); let serial = 0;
  function inventory() {
    const elements = new Map<string, Element>(); let truncated = false;
    for (const root of inspectionRoots(document).refresh()) for (const element of root.querySelectorAll('*')) {
      if (isInspectionToolNode(element)) continue;
      if (elements.size >= 2000) {truncated = true; break;}
      let id = ids.get(element); if (!id) {id = `element-${++serial}`; ids.set(element, id);} elements.set(id, element);
    }
    return {elements, truncated};
  }
  function summary(id: string, element: Element) {return {id, label: element.id ? `${element.localName}#${element.id}` : element.localName, type: 'Element'};}
  return {
    id: 'dom', label: 'DOM', isCurrent,
    list(limit) {const result = inventory(); return {items: [...result.elements].slice(0, limit).map(([id, element]) => summary(id, element)), truncated: result.truncated || result.elements.size > limit};},
    getObject: id => inventory().elements.get(id),
    hitTest(point) {const element = inspectionElementFromPoint(document, point.x, point.y); inventory(); return element ? ids.get(element) : undefined;},
    inspect(id) {
      const result = inventory(), element = result.elements.get(id); if (!element) return;
      return {...summary(id, element), data: {tagName: element.localName, attributes: Object.fromEntries([...element.attributes].map(attribute => [attribute.name, attribute.value]))},
        relations: [...result.elements].filter(([, child]) => inspectionParent(child) === element).map(([id]) => ({type: 'contains', target: {source: 'dom', id}})),
        gaps: result.truncated ? ['DOM inventory is truncated at 2000 elements.'] : [],
        capabilities: {bounds() {const box = element.getBoundingClientRect(); return {x: box.x, y: box.y, width: box.width, height: box.height};}},
      };
    },
  };
}
