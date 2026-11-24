import {canvasScenes, subscribeCanvasScenes, type CanvasScene} from '../canvas/index.js';
import {linkedReactKonvaStage} from '../canvas/konva.js';
import {ObjectInspectionError, type ObjectInspectionProvider, type ObjectLease, type ObjectRelation, type ObjectSummary} from './contracts.js';
import type {ObjectInspection} from './registry.js';
import {cropCanvasObject} from './canvas-images.js';

/** Reuse native framework inventory, identity, geometry and image extraction without reimplementing engines. */
type CanvasReactOwner = (scene: CanvasScene, object: object) => ObjectSummary | undefined;
export function createCanvasObjectProvider(scene: CanvasScene): ObjectInspectionProvider {
  return createSceneProvider(scene);
}

function createSceneProvider(scene: CanvasScene, reactOwner?: CanvasReactOwner): ObjectInspectionProvider {
  const adapter = scene.adapter;
  function detail(id: string) {
    if (!scene.isCurrent()) throw new ObjectInspectionError('STALE', 'Canvas scene has ended');
    const value = adapter.read(id);
    if (!value) throw new ObjectInspectionError('NOT_FOUND', 'Canvas object has been removed');
    return value;
  }
  function revision(id: string) {const value = detail(id); return JSON.stringify([value.properties, value.node.box, adapter.element.getBoundingClientRect().toJSON()]);}
  async function image(id: string, action: () => string | Promise<string>) {
    const before = revision(id), capturedAt = new Date().toISOString(), dataUrl = await action();
    if (before !== revision(id)) throw new ObjectInspectionError('STALE', 'Canvas object moved or changed during image capture');
    return {dataUrl, capturedAt};
  }
  return {
    id: scene.id, label: scene.label, isCurrent: () => scene.isCurrent(),
    list(limit) {const result = adapter.inventory(); return {items: result.nodes.slice(0, limit), truncated: result.truncated || result.nodes.length > limit};},
    getObject: id => adapter.getObject?.(id), hitTest: point => adapter.hitTest(point),
    inspect(id) {
      const detail = adapter.read(id); if (!detail) return;
      const inventory = adapter.inventory();
      const relations: ObjectRelation[] = inventory.nodes.filter(node => node.parentId === id).map(node => ({type: 'contains', target: {source: scene.id, id: node.id}}));
      const native = reactOwner && adapter.getObject?.(id);
      const owner = native && reactOwner?.(scene, native);
      if (owner) relations.push({type: 'rendered-by', target: {source: 'react', id: owner.id}});
      const gaps = detail.gaps.map(gap => gap.replace('图片为整张画布', '图像范围由采集操作决定')
        .replace('React关联需应用显式提供。', owner ? '' : reactOwner ? '未证明已提交的 React Konva 组件关联。' : 'React关联需应用显式提供。'));
      return {...detail.node, data: detail.properties, revision: revision(id), gaps,
        relations,
        capabilities: {
          bounds: () => adapter.read(id)?.node.box,
          ...(detail.node.box ? {
            highlight() {
              const document = adapter.element.ownerDocument, view = document.defaultView!, marker = document.createElement('div');
              marker.setAttribute('data-dancingai-overlay-root', 'canvas-object'); marker.setAttribute('aria-hidden', 'true');
              marker.style.cssText = 'position:fixed;pointer-events:none;z-index:2147482999;border:2px solid #1677ff;background:rgba(22,119,255,.1);box-sizing:border-box';
              let disposed = false;
              function paint() {
                const box = scene.isCurrent() && adapter.read(id)?.node.box;
                Object.assign(marker.style, box ? {display: 'block', left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px`} : {display: 'none'});
              }
              document.documentElement.append(marker); paint(); const timer = view.setInterval(paint, 100);
              view.addEventListener('scroll', paint, true); view.addEventListener('resize', paint);
              return {dispose() {if (disposed) return; disposed = true; view.clearInterval(timer); view.removeEventListener('scroll', paint, true); view.removeEventListener('resize', paint); marker.remove();}};
            },
            async capture() {
              const box = adapter.read(id)?.node.box;
              if (!box) throw new ObjectInspectionError('UNAVAILABLE', 'Object has no measurable bounds');
              return {...await image(id, async () => cropCanvasObject(adapter.element, await adapter.screenshot(), box)), scope: 'object' as const,
                gaps: ['Scene pixels within the object bounds, clipped to the canvas; includes background and overlapping objects.']};
            },
          } : {}),
          async captureScene() {return {...await image(id, () => adapter.screenshot()), scope: 'scene' as const, gaps: ['Whole scene; includes other objects.']};},
          ...(adapter.exportObject ? {async exportObject() {return {...await image(id, () => adapter.exportObject!(id)), scope: 'object' as const,
            gaps: ['Isolated engine render of this object and its children. Empty pixels are transparent; its own fills remain.']};}} : {}),
        },
      };
    },
  };
}
/** Registration subscription, not a second editable scene registry. */
export function connectCanvasObjects(inspection: ObjectInspection, document: Document): ObjectLease {
  return connectDocumentCanvasObjects(inspection, document);
}

export function connectDocumentCanvasObjects(inspection: ObjectInspection, document: Document, reactOwner?: CanvasReactOwner): ObjectLease {
  const leases = new Map<CanvasScene, ObjectLease>();
  function refresh() {
    const scenes = new Set(canvasScenes(document));
    for (const [scene, lease] of leases) if (!scenes.has(scene)) {lease.dispose(); leases.delete(scene);}
    for (const scene of scenes) if (!leases.has(scene)) leases.set(scene, inspection.register(createSceneProvider(scene, linkedReactKonvaStage(scene) ? reactOwner : undefined)));
  }
  refresh(); const unsubscribe = subscribeCanvasScenes(document, refresh);
  return {dispose() {unsubscribe(); for (const lease of leases.values()) lease.dispose(); leases.clear();}};
}
