import {createObjectAdapter, viewportBox} from './objects.js';
import {registerCanvasScene} from './registry.js';

interface PixiNode {
  label: string; children: PixiNode[]; destroyed: boolean;
  visible: boolean; renderable: boolean; alpha: number; eventMode?: string | undefined;
  x: number; y: number; rotation: number; scale: {x: number; y: number};
  hitArea?: unknown;
  getBounds(): {x: number; y: number; width: number; height: number};
}
/** Pixi 8 Application's public renderer, event boundary and extract facilities. */
export interface InspectablePixiApplication<Node extends PixiNode = PixiNode, Frame extends {x: number; y: number; width: number; height: number} = {x: number; y: number; width: number; height: number}> {
  canvas: HTMLCanvasElement;
  stage: Node;
  screen: Frame;
  renderer: {
    events: {rootBoundary: {rootTarget: PixiNode | null; hitTest(x: number, y: number): PixiNode | null}};
    extract: {base64(options: {target: NoInfer<Node>; frame: NoInfer<Frame>; resolution: number; format: 'png'}): Promise<string>};
  };
}
export function inspectPixi<Node extends PixiNode, Frame extends {x: number; y: number; width: number; height: number}>(application: InspectablePixiApplication<Node, Frame>, options: {label?: string} = {}) {
  const element = application.canvas, stage = application.stage;
  return registerCanvasScene(createObjectAdapter<PixiNode>({kind: 'pixi', element,
    current: () => element.isConnected && !stage.destroyed && application.stage === stage,
    roots: () => [stage], children: node => node.children,
    describe(node) {
      const box = viewportBox(element, application.screen.width, application.screen.height, node.getBounds());
      return {type: node.constructor.name, label: node.label || node.constructor.name, ...(box ? {box} : {})};
    },
    properties(node) {
      return {label: node.label, type: node.constructor.name, x: node.x, y: node.y, rotation: node.rotation,
        scale: {x: node.scale.x, y: node.scale.y}, visible: node.visible, renderable: node.renderable, alpha: node.alpha,
        eventMode: node.eventMode, hitArea: node.hitArea,
        ...('text' in node ? {text: node.text} : {}), ...('tint' in node ? {tint: node.tint} : {})};
    },
    hit(point) {
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const boundary = application.renderer.events.rootBoundary, previous = boundary.rootTarget;
      // EventSystem normally supplies this only after a native pointer event.
      // Inspection must also work before the first event, without dispatching one.
      try {
        boundary.rootTarget = stage;
        return boundary.hitTest((point.x - rect.x) * application.screen.width / rect.width,
          (point.y - rect.y) * application.screen.height / rect.height) ?? undefined;
      } finally {boundary.rootTarget = previous;}
    },
    screenshot() {
      const frame = application.screen;
      if (frame.width * frame.height > 16_000_000) throw Error('Canvas image exceeds pixel budget');
      return application.renderer.extract.base64({target: stage, frame, resolution: 1, format: 'png'});
    },
    gaps: ['页面选取遵循 Pixi 交互命中与 hitArea；eventMode=none 的对象可在树中检查，但不会强行变为可交互对象。'],
  }), options);
}
