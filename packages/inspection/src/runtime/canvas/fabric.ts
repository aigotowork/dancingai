import {createObjectAdapter, viewportBox} from './objects.js';
import {registerCanvasScene} from './registry.js';

interface FabricObject {
  type: string; getObjects?(): FabricObject[];
  getBoundingRect(): {left: number; top: number; width: number; height: number};
  toObject(): object;
  toDataURL(options: {format: 'png'; multiplier: number}): string;
}
/** Fabric 7 public Canvas API. StaticCanvas has no native target finder. */
export interface InspectableFabricCanvas {
  lowerCanvasEl: HTMLCanvasElement; upperCanvasEl: HTMLCanvasElement;
  destroyed?: boolean; disposed?: boolean;
  getWidth(): number; getHeight(): number; getObjects(): FabricObject[];
  viewportTransform: number[];
  findTarget(event: MouseEvent): {target?: FabricObject; subTargets: FabricObject[]};
  toDataURL(options: {format: 'png'; multiplier: number}): string;
}
export function inspectFabric(canvas: InspectableFabricCanvas, options: {label?: string} = {}) {
  const element = canvas.upperCanvasEl;
  const adapter = createObjectAdapter<FabricObject>({kind: 'fabric', element,
    current: () => !canvas.destroyed && !canvas.disposed && element.isConnected && canvas.upperCanvasEl === element,
    roots: () => canvas.getObjects(), children: node => node.getObjects?.() ?? [],
    describe(node) {
      const rect = node.getBoundingRect(), [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = canvas.viewportTransform;
      const points = [[rect.left, rect.top], [rect.left + rect.width, rect.top], [rect.left, rect.top + rect.height], [rect.left + rect.width, rect.top + rect.height]].map(([x = 0, y = 0]) => ({x: a*x+c*y+e, y: b*x+d*y+f}));
      const x = Math.min(...points.map(p => p.x)), y = Math.min(...points.map(p => p.y));
      const box = viewportBox(element, canvas.getWidth(), canvas.getHeight(), {x, y, width: Math.max(...points.map(p => p.x))-x, height: Math.max(...points.map(p => p.y))-y});
      const id = Reflect.get(node, 'id'), name = Reflect.get(node, 'name');
      return {type: node.type, label: typeof name === 'string' ? name : typeof id === 'string' ? id : node.type,
        ...(typeof id === 'string' ? {businessId: id} : {}), ...(box ? {box} : {})};
    }, properties: node => node.toObject(),
    hit(point) {
      const view = element.ownerDocument.defaultView!;
      const result = canvas.findTarget(new view.MouseEvent('mousemove', {clientX: point.x, clientY: point.y}));
      return result.subTargets[0] ?? result.target;
    }, exportObject(node) {
      const box = node.getBoundingRect();
      if (![box.width,box.height].every(Number.isFinite) || box.width <= 0 || box.height <= 0 || box.width * box.height > 16_000_000) throw Error('对象导出范围无效或超过像素预算。');
      return node.toDataURL({format: 'png', multiplier: 1});
    }, screenshot() {
      if (canvas.getWidth() * canvas.getHeight() > 16_000_000) throw Error('Canvas image exceeds pixel budget');
      return canvas.toDataURL({format: 'png', multiplier: 1});
    }});
  return registerCanvasScene(adapter, options);
}
