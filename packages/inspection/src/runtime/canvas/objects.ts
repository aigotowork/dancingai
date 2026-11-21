import type {CanvasDetail, CanvasInspectionAdapter, CanvasJson, CanvasNode} from './contracts.js';
import type {Rect} from '@dancingai/inspection-contracts/values';

/** Bounded primitive observation; never invoke application getters or serialize library graphs. */
export function properties(value: unknown): CanvasJson {
  let remaining = 1000;
  const seen = new Set<object>();
  function visit(item: unknown, depth: number): CanvasJson {
    if (--remaining < 0 || depth > 5) return '[truncated]';
    if (item === null || typeof item === 'boolean') return item;
    if (typeof item === 'string') return item.slice(0, 2000);
    if (typeof item === 'number') return Number.isFinite(item) ? item : String(item);
    if (typeof item !== 'object') return `[${typeof item}]`;
    if (seen.has(item)) return '[circular]';
    seen.add(item);
    if (Array.isArray(item)) return item.slice(0, 100).map(child => visit(child, depth + 1));
    const output: {[key: string]: CanvasJson} = {};
    for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(item)).slice(0, 100)) {
      if (key === '__proto__' || !descriptor.enumerable) continue;
      output[key] = 'value' in descriptor ? visit(descriptor.value, depth + 1) : '[accessor]';
    }
    return output;
  }
  return visit(value, 0);
}
export function viewportBox(element: HTMLElement, width: number, height: number, box: Rect): Rect | undefined {
  const rect = element.getBoundingClientRect();
  if (width <= 0 || height <= 0 || rect.width <= 0 || rect.height <= 0) return;
  const result = {x: rect.x + box.x * rect.width / width, y: rect.y + box.y * rect.height / height,
    width: box.width * rect.width / width, height: box.height * rect.height / height};
  return Object.values(result).every(Number.isFinite) ? result : undefined;
}
export function createObjectAdapter<T extends object>(options: {
  kind: CanvasInspectionAdapter['kind']; element: HTMLElement; current(): boolean;
  roots(): readonly T[]; children(node: T): readonly T[];
  describe(node: T): Omit<CanvasNode, 'id' | 'parentId'>;
  properties(node: T): unknown; hit(point: {x: number; y: number}): T | undefined; screenshot(): string | Promise<string>;
  exportObject?(node: T): string | Promise<string>;
  gaps?: readonly string[];
}): CanvasInspectionAdapter {
  const identities = new WeakMap<T, string>(); let next = 0;
  let mounted = new Map<string, T>();
  function inventory() {
    mounted = new Map(); const nodes: CanvasNode[] = [], seen = new Set<T>();
    const pending = options.roots().map(node => ({node, parentId: undefined as string | undefined})).reverse();
    while (pending.length && nodes.length < 2000) {
      const {node, parentId} = pending.pop()!;
      if (seen.has(node)) continue; seen.add(node);
      let id = identities.get(node); if (!id) {id = `object-${++next}`; identities.set(node, id);}
      mounted.set(id, node); nodes.push({...options.describe(node), id, ...(parentId ? {parentId} : {})});
      for (const child of [...options.children(node)].reverse()) pending.push({node: child, parentId: id});
    }
    return {nodes, truncated: pending.length > 0};
  }
  return {kind: options.kind, element: options.element, isCurrent: options.current,
    inventory: () => options.current() ? inventory() : {nodes: [], truncated: false},
    getObject(id) {
      if (!options.current()) return;
      inventory(); return mounted.get(id);
    },
    read(id): CanvasDetail | undefined {
      if (!options.current()) return;
      const value = inventory(), node = value.nodes.find(item => item.id === id), object = mounted.get(id);
      if (!node || !object) return;
      return {node, properties: properties(options.properties(object)), gaps: ['对象标识仅保证本次注册会话内有效；React关联需应用显式提供。', '属性为有界只读快照；图片为整张画布。', ...(options.gaps ?? [])]};
    },
    hitTest(point) {
      if (!options.current()) return;
      inventory(); const object = options.hit(point);
      const id = object && identities.get(object); return id && mounted.has(id) ? id : undefined;
    },
    screenshot: options.screenshot,
    ...(options.exportObject ? {exportObject(id: string) {
      if (!options.current()) throw Error('原画布已结束。');
      inventory(); const node = mounted.get(id);
      if (!node) throw Error('原画布对象已删除。');
      return options.exportObject!(node);
    }} : {})};
}
