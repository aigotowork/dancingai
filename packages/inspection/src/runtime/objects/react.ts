import {createBrowserReactObserver} from '../react/browser/observer.js';
import {createReactKonvaOwners} from '../react/browser/konva-owners.js';
import type {ObjectInspectionProvider, ObjectLease, ObjectSummary} from './contracts.js';
import type {CanvasScene} from '../canvas/index.js';

/** Reuse committed-tree observation. Fibers and private Hook objects are never native business handles. */
export function createReactObjectProvider(document: Document, isCurrent: () => boolean): ObjectInspectionProvider & ObjectLease {
  return createDocumentReactObjects(document, isCurrent).provider;
}

export function createDocumentReactObjects(document: Document, isCurrent: () => boolean) {
  let active = true;
  const current = () => active && isCurrent();
  const konva = createReactKonvaOwners(document);
  const observer = createBrowserReactObserver(document, {onRendererCommit: konva.observe});
  const provider: ObjectInspectionProvider & ObjectLease = {
    id: 'react', label: 'React', isCurrent: current,
    list(limit) {
      if (!current()) return {items: [], truncated: false};
      const snapshot = observer.refresh();
      const items: ObjectSummary[] = snapshot.components.slice(0, limit).map(component => ({id: component.id, label: component.displayName, type: 'ReactComponent'}));
      const custom = konva.list(limit - items.length);
      return {items: [...items, ...custom.items], truncated: snapshot.components.length > limit || custom.truncated};
    },
    getObject: id => id.startsWith('react-konva:') ? undefined : observer.getObject(id),
    hitTest(point) {const element = document.elementFromPoint(point.x, point.y); return element ? observer.resolveElement(element) : undefined;},
    inspect(id) {
      if (!current()) return;
      if (id.startsWith('react-konva:')) return konva.read(id);
      const detail = observer.read(id); if (!detail) return;
      const snapshot = observer.explore();
      return {id, label: detail.component.displayName, type: 'ReactComponent', ...(detail.component.source ? {sources:[detail.component.source]} : {}), data: {props: detail.props, state: detail.state ?? null, slots: detail.slots.map(slot => ({index: slot.index, preview: slot.preview}))},
        relations: snapshot.components.filter(component => component.parentId === id).map(component => ({type: 'contains', target: {source: 'react', id: component.id}})),
        gaps: [...detail.gaps, 'Function components require an explicit public object ref; private Fiber and Hook values are not native instances.'],
        capabilities: {bounds: () => observer.explore().boxes.find(entry => entry.componentId === id)?.box},
      };
    },
    dispose() {active = false; observer.dispose();},
  };
  const canvasOwner = (scene: CanvasScene, object: object) => current() ? konva.ownerOf(scene, object) : undefined;
  return {provider, canvasOwner};
}
