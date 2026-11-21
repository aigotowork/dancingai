/** Projections of the original browser observer; no admitted Runtime session is invented. */
import type {BrowserReactDetail, createBrowserReactObserver} from '@dancingai/inspection/react';
import {captureStructure, type InspectionStructure} from '@dancingai/inspection-contracts/context';
import {projectStudioStructure, type StudioRange} from '../context-workspace/studio-panel.js';

export type LocalReactInventory = ReturnType<ReturnType<typeof createBrowserReactObserver>['explore']>;
export type LocalReactView = 'overview' | 'state' | 'structure';
export function localReactStructure(inventory: LocalReactInventory): InspectionStructure {
  if (inventory.status === 'unsupported' || inventory.status === 'disposed') throw Error(inventory.reason ?? '原组件范围已结束。');
  const children = new Map<string, number>(), boxes = new Map(inventory.boxes.map(value => [value.componentId, value.box]));
  for (const component of inventory.components) if (component.parentId) children.set(component.parentId, (children.get(component.parentId) ?? 0) + 1);
  return {basis: 'runtime', capturedAt: new Date().toISOString(), truncated: false,
    gaps: ['无源码插桩的浏览器 React 观察；边界来自后代 DOM。'],
    nodes: inventory.components.map(component => ({id: component.id, label: component.displayName, provenance: 'runtime' as const,
      ...(component.parentId ? {parentId: component.parentId} : {}), semantic: true, childCount: children.get(component.id) ?? 0,
      ...(boxes.has(component.id) ? {box: {...boxes.get(component.id)!}} : {})}))};
}
/** Render/outline this same projection; copy and feedback consume this same payload. */
export function localReactPanelPayload(detail: BrowserReactDetail | undefined, structure: InspectionStructure | undefined, view: LocalReactView, range: StudioRange) {
  if (view === 'structure') {
    if (!structure) throw Error('组件结构尚未取得。');
    if (range.rootId && !detail) throw Error('当前组件尚未取得，不能扩大为整页结构。');
    const projected = projectStudioStructure(structure, range.rootId, range.depth);
    return {kind: 'react-local-panel', view, range: {...range}, structure: captureStructure(projected, detail?.component.id, {preserveScope: true}),
      ...(detail ? {component: {...detail.component}, props: detail.props, ...(detail.state !== undefined ? {state: detail.state} : {}), slots: detail.slots} : {})};
  }
  if (!detail) throw Error('原组件已卸载，请重新选择。');
  const projected = structure ? projectStudioStructure(structure, detail.component.id, range.depth) : undefined;
  return {kind: 'react-local-panel', view, component: {...detail.component}, gaps: [...detail.gaps],
    props: detail.props, ...(detail.state !== undefined ? {state: detail.state} : {}), slots: detail.slots,
    ...(projected ? {structure: captureStructure(projected, detail.component.id, {preserveScope: true})} : {})};
}
