import {createObjectAdapter} from './objects.js';
import {registerCanvasScene} from './registry.js';
import type {Rect} from '@dancingai/inspection-contracts/values';

interface Vector3 {
  x: number; y: number; z: number;
  clone(): Vector3; set(x: number, y: number, z: number): Vector3;
  applyMatrix4(matrix: Matrix4): Vector3; project(camera: ThreeCamera): Vector3;
}
interface Matrix4 {elements: number[]}
interface Box3 {min: Vector3; max: Vector3; isEmpty(): boolean}
interface Layers {mask: number; test(layers: Layers): boolean}
interface ThreeMaterial {type: string; name: string; visible: boolean; opacity: number; transparent: boolean; color?: {getHexString(): string}}
interface ThreeGeometry {type: string; boundingBox: Box3 | null; computeBoundingBox(): void; parameters?: object}
interface ThreeNode {
  uuid: string; name: string; type: string; children: ThreeNode[]; visible: boolean; layers: Layers;
  matrixWorld: Matrix4; position: Vector3; rotation: {x: number; y: number; z: number}; scale: Vector3;
  userData: Record<string, unknown>; geometry?: ThreeGeometry; material?: ThreeMaterial | ThreeMaterial[];
  isInstancedMesh?: boolean; isSkinnedMesh?: boolean; count?: number;
  boundingBox?: Box3 | null; computeBoundingBox?(): void;
  updateWorldMatrix(updateParents: boolean, updateChildren: boolean): void;
}
interface ThreeCamera extends ThreeNode {near?: number; far?: number}
export interface InspectionRaycaster {
  layers: Layers;
  setFromCamera(point: {x: number; y: number}, camera: ThreeCamera): void;
  intersectObjects(objects: ThreeNode[], recursive: boolean): {object: ThreeNode; point: Vector3; instanceId?: number; face?: {materialIndex: number} | null}[];
}
/** Use a dedicated native Raycaster; no Three dependency is added to Runtime. */
export interface ThreeInspectionSource {
  scene: ThreeNode;
  /** Getter supports applications replacing the active camera. */
  camera: ThreeCamera | (() => ThreeCamera);
  renderer: {domElement: HTMLCanvasElement; render(scene: ThreeNode, camera: ThreeCamera): void; getContext(): {isContextLost(): boolean}};
  raycaster: InspectionRaycaster;
}
function materials(node: ThreeNode) {return node.material ? Array.isArray(node.material) ? node.material : [node.material] : [];}
function vector(value: {x: number; y: number; z: number}) {return {x: value.x, y: value.y, z: value.z};}

/** Conservative projected object bounds. Near/far-plane crossings have no trusted box. */
function projectedBox(node: ThreeNode, camera: ThreeCamera, element: HTMLCanvasElement): Rect | undefined {
  if (!node.geometry) return;
  let bounds: Box3 | null | undefined;
  if (node.isInstancedMesh || node.isSkinnedMesh) {node.computeBoundingBox?.(); bounds = node.boundingBox;}
  else {if (!node.geometry.boundingBox) node.geometry.computeBoundingBox(); bounds = node.geometry.boundingBox;}
  if (!bounds || bounds.isEmpty()) return;
  const points: Vector3[] = [];
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
    const point = bounds.min.clone().set(x, y, z).applyMatrix4(node.matrixWorld).project(camera);
    if (![point.x, point.y, point.z].every(Number.isFinite) || point.z < -1 || point.z > 1) return;
    points.push(point);
  }
  const minX = Math.max(-1, Math.min(...points.map(p => p.x))), maxX = Math.min(1, Math.max(...points.map(p => p.x)));
  const minY = Math.max(-1, Math.min(...points.map(p => p.y))), maxY = Math.min(1, Math.max(...points.map(p => p.y)));
  if (minX >= maxX || minY >= maxY) return;
  const rect = element.getBoundingClientRect();
  return {x: rect.x + (minX+1)*rect.width/2, y: rect.y + (1-maxY)*rect.height/2,
    width: (maxX-minX)*rect.width/2, height: (maxY-minY)*rect.height/2};
}
export function inspectThree(source: ThreeInspectionSource, options: {label?: string} = {}) {
  const {scene, renderer, raycaster} = source, element = renderer.domElement;
  const camera = () => typeof source.camera === 'function' ? source.camera() : source.camera;
  let visible = new Set<ThreeNode>();
  function prepare() {scene.updateWorldMatrix(true, true); camera().updateWorldMatrix(true, false);}
  function visibleNodes() {
    const result: ThreeNode[] = [], pending = [scene];
    while (pending.length && result.length < 2000) {
      const node = pending.pop()!;
      if (!node.visible) continue;
      result.push(node); pending.push(...node.children);
    }
    return result.filter(node => node.layers.test(camera().layers) && (!node.material || materials(node).some(material => material.visible)));
  }
  return registerCanvasScene(createObjectAdapter<ThreeNode>({kind: 'three', element,
    current: () => element.isConnected && !renderer.getContext().isContextLost(),
    roots() {prepare(); visible = new Set(visibleNodes()); return [scene];}, children: node => node.children,
    describe(node) {const box = visible.has(node) && projectedBox(node, camera(), element); return {type: node.type, label: node.name || node.type, businessId: node.uuid, ...(box ? {box} : {})};},
    properties(node) {return {name: node.name, type: node.type, uuid: node.uuid, position: vector(node.position), rotation: vector(node.rotation), scale: vector(node.scale),
      visible: node.visible, layers: node.layers.mask, userData: node.userData,
      ...(node.geometry ? {geometry: {type: node.geometry.type, parameters: node.geometry.parameters}} : {}),
      ...(node.material ? {materials: materials(node).map(material => ({type: material.type, name: material.name, visible: material.visible, opacity: material.opacity, transparent: material.transparent,
        ...(material.color ? {color: `#${material.color.getHexString()}`} : {})}))} : {}),
      ...(node.isInstancedMesh ? {instanceCount: node.count} : {})};},
    hit(point) {
      const rect = element.getBoundingClientRect(); if (!rect.width || !rect.height) return;
      prepare(); const activeCamera = camera(), previousMask = raycaster.layers.mask;
      try {
        raycaster.layers.mask = activeCamera.layers.mask;
        raycaster.setFromCamera({x: (point.x-rect.x)/rect.width*2-1, y: 1-(point.y-rect.y)/rect.height*2}, activeCamera);
        return raycaster.intersectObjects(visibleNodes(), false).find(hit => {
          const position = hit.point.clone().project(activeCamera), material = materials(hit.object)[hit.face?.materialIndex ?? 0];
          return material?.visible !== false && position.z >= -1 && position.z <= 1;
        })?.object;
      } finally {raycaster.layers.mask = previousMask;}
    },
    screenshot() {
      if (element.width * element.height > 16_000_000) throw Error('Canvas image exceeds pixel budget');
      renderer.render(scene, camera()); return element.toDataURL('image/png');
    },
    gaps: ['采用当前相机的完整画布投影；不支持自定义 viewport/scissor 或后处理合成。',
      '射线命中依照几何与材质面；不推断纹理透明像素或 shader 可见性。实例化模型按整个 InstancedMesh 检查。',
      '投影外框为几何包围盒；跨近/远裁剪面时不提供外框，不影响对象树浏览。'],
  }), options);
}
