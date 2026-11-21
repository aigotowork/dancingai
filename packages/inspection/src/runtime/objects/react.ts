import {createBrowserReactObserver} from '../react/browser/observer.js';
import type {ObjectInspectionProvider, ObjectLease} from './contracts.js';

/** Reuse committed-tree observation. Fibers and private Hook objects are never native business handles. */
export function createReactObjectProvider(document: Document, isCurrent: () => boolean): ObjectInspectionProvider & ObjectLease {
  const observer = createBrowserReactObserver(document);
  return {
    id: 'react', label: 'React', isCurrent,
    list(limit) {const snapshot = observer.refresh(); return {items: snapshot.components.slice(0, limit).map(component => ({id: component.id, label: component.displayName, type: 'ReactComponent'})), truncated: snapshot.components.length > limit};},
    getObject: id => observer.getObject(id),
    hitTest(point) {const element = document.elementFromPoint(point.x, point.y); return element ? observer.resolveElement(element) : undefined;},
    inspect(id) {
      const detail = observer.read(id); if (!detail) return;
      const snapshot = observer.explore();
      return {id, label: detail.component.displayName, type: 'ReactComponent', ...(detail.component.source ? {sources:[detail.component.source]} : {}), data: {props: detail.props, state: detail.state ?? null, slots: detail.slots.map(slot => ({index: slot.index, preview: slot.preview}))},
        relations: snapshot.components.filter(component => component.parentId === id).map(component => ({type: 'contains', target: {source: 'react', id: component.id}})),
        gaps: [...detail.gaps, 'Function components require an explicit public object ref; private Fiber and Hook values are not native instances.'],
        capabilities: {bounds: () => observer.explore().boxes.find(entry => entry.componentId === id)?.box},
      };
    },
    dispose: () => observer.dispose(),
  };
}
