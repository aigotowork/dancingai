import {createObjectAdapter, viewportBox} from './objects.js';
import {registerCanvasScene} from './registry.js';
import type {CanvasScene} from './contracts.js';
import type {Rect} from '@dancingai/inspection-contracts/values';

/** Public Konva Node/Stage methods only; no runtime dependency on Konva. */
interface KonvaNode {
  getClassName(): string; name(): string; id(): string; getAttrs(): object;
  getChildren?(): KonvaNode[]; getClientRect(): Rect;
  toDataURL(options?: {x?: number; y?: number; width?: number; height?: number; pixelRatio?: number}): string;
}
export interface InspectableKonvaStage extends KonvaNode {
  container(): HTMLDivElement; content: HTMLDivElement; width(): number; height(): number;
  getIntersection(point: {x: number; y: number}): KonvaNode | null;
}
const reactKonvaStage = Symbol.for('@dancingai/canvas/linked-react-konva-stage/v1');

/** Only the exact Stage supplied by the opted-in application can match a commit root. */
export function linkedReactKonvaStage(scene: CanvasScene): object | undefined {
  return scene.adapter.kind === 'konva' ? Reflect.get(scene.adapter, reactKonvaStage) : undefined;
}

export function inspectKonva(stage: InspectableKonvaStage, options: {label?: string; linkReactOwner?: boolean} = {}) {
  const element = stage.content;
  const adapter = createObjectAdapter<KonvaNode>({kind: 'konva', element,
    current: () => element.isConnected && stage.content === element && stage.container().contains(element),
    roots: () => [stage], children: node => node.getChildren?.() ?? [],
    describe(node) {
      const box = viewportBox(element, stage.width(), stage.height(), node.getClientRect());
      return {type: node.getClassName(), label: node.name() || node.id() || node.getClassName(),
        ...(node.id() ? {businessId: node.id()} : {}), ...(box ? {box} : {})};
    },
    properties: node => node.getAttrs(),
    hit(point) {
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      return stage.getIntersection({x: (point.x - rect.x) * stage.width() / rect.width, y: (point.y - rect.y) * stage.height() / rect.height}) ?? undefined;
    }, exportObject(node) {
      const box = node.getClientRect(), x = Math.floor(box.x), y = Math.floor(box.y);
      const width = Math.ceil(box.x + box.width) - x, height = Math.ceil(box.y + box.height) - y;
      if (![x,y,width,height].every(Number.isFinite) || width <= 0 || height <= 0) throw Error('对象没有可导出的绘制范围。');
      if (width * height > 16_000_000) throw Error('Canvas object export exceeds pixel budget');
      return node.toDataURL({x,y,width,height,pixelRatio:1});
    }, screenshot() {
      if (stage.width() * stage.height() > 16_000_000) throw Error('Canvas image exceeds pixel budget');
      return stage.toDataURL({pixelRatio: 1});
    }});
  if (options.linkReactOwner === true) Object.defineProperty(adapter, reactKonvaStage, {value: stage});
  return registerCanvasScene(adapter, options);
}
