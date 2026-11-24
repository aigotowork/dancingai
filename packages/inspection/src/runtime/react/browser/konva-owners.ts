import {canvasScenes, type CanvasScene} from '../../canvas/index.js';
import {linkedReactKonvaStage} from '../../canvas/konva.js';
import type {InspectedObject, ObjectSummary} from '../../objects/contracts.js';
import type {ReactCommitRootSignal, ReactRendererEvidence} from '../compatibility/react-19-1-1/bridge.js';
import {MAX_FIBER_NODES, isCredibleFiberLike, isObjectLike, probeFiberRoot, validFiberLinks, type FiberLike} from '../compatibility/react-19-1-1/FiberLayout.js';
import {serializeComponentProps} from '../component/component-props.js';
import {componentName, componentSource} from './observer.js';

type Owner = {summary: ObjectSummary; fiber: FiberLike};
const maxComponents = 1000;
const maxScenes = 64;

/** Read-only opt-in adapter. This renderer is not admitted to DOM exploration or operations. */
export function createReactKonvaOwners(document: Document) {
  const commits = new WeakMap<object, readonly WeakRef<object>[] | null>();
  const identities = new WeakMap<CanvasScene, WeakMap<FiberLike, string>>();
  let sequence = 0;

  function observe({root}: ReactCommitRootSignal, renderer: ReactRendererEvidence) {
    if (renderer.rendererPackageName !== 'react-konva' || renderer.version !== '19.3.2' || renderer.reconcilerVersion !== '19.3.0') return;
    try {
      const candidate = probeFiberRoot(root);
      if ('detail' in candidate || !isObjectLike(candidate.container)) return;
      const stage = candidate.container, prior = commits.get(stage);
      if (prior === null || prior?.some(ref => ref.deref() === root)) return;
      const live = prior?.filter(ref => ref.deref()) ?? [];
      commits.set(stage, live.length >= 4 ? null : [...live, new WeakRef(root)]);
    } catch { /* An unreadable renderer must not break an application commit. */ }
  }

  function liveScenes() {return canvasScenes(document).filter(scene => linkedReactKonvaStage(scene) && scene.isCurrent());}
  function makeOwner(scene: CanvasScene, fiber: FiberLike, label: string): Owner {
    let ids = identities.get(scene);
    if (!ids) {ids = new WeakMap(); identities.set(scene, ids);}
    const alternate = isCredibleFiberLike(fiber.alternate) && fiber.alternate.alternate === fiber ? fiber.alternate : undefined;
    const id = ids.get(fiber) ?? (alternate && ids.get(alternate)) ?? `react-konva:${scene.id}:${++sequence}`;
    ids.set(fiber, id);
    if (alternate) ids.set(alternate, id);
    const source = componentSource(fiber);
    return {fiber, summary: {id, label: source?.name ?? label, type: 'ReactKonvaComponent', ...(source ? {sources: [source]} : {})}};
  }

  function scan(scene: CanvasScene, budget: {remaining: number}, node?: object) {
    const stage = linkedReactKonvaStage(scene);
    if (!stage || scene.adapter.element.ownerDocument !== document || !scene.isCurrent()) return;
    try {
      const roots = [];
      for (const ref of commits.get(stage) ?? []) {
        const root = ref.deref(); if (!root) continue;
        const candidate = probeFiberRoot(root);
        if ('detail' in candidate || candidate.container !== stage) return;
        if (candidate.current.child) roots.push(candidate);
      }
      if (roots.length !== 1) return;
      const root = roots[0]!, owners: Owner[] = [], seen = new Set<FiberLike>();
      const stack: {fiber: FiberLike; parent: FiberLike; owner?: Owner}[] = [{fiber: root.current.child!, parent: root.current}];
      let match: Owner | undefined, matched = false;
      while (stack.length) {
        const {fiber, parent, owner} = stack.pop()!;
        if (--budget.remaining < 0 || seen.has(fiber) || !isCredibleFiberLike(fiber) || !validFiberLinks(fiber)) return;
        const actualParent = fiber.return;
        if (actualParent !== parent && (actualParent !== parent.alternate || actualParent?.alternate !== parent)) return;
        seen.add(fiber);
        if (fiber.sibling) stack.push({fiber: fiber.sibling, parent, ...(owner ? {owner} : {})});
        // Separate portals are not evidence about the registered Stage.
        if (fiber.tag === 4) continue;
        const name = componentName(fiber);
        const current = name ? makeOwner(scene, fiber, name) : owner;
        if (name && current) {
          if (owners.length >= maxComponents) {budget.remaining = -1; return;}
          owners.push(current);
        }
        if (node && fiber.tag === 5 && fiber.stateNode === node) {
          if (matched) return;
          matched = true;
          match = owner;
        }
        if (fiber.child) stack.push({fiber: fiber.child, parent: fiber, ...(current ? {owner: current} : {})});
      }
      if (root.root.current !== root.current || !scene.isCurrent()) return;
      return {owners, match};
    } catch {return;}
  }

  return {
    observe,
    ownerOf(scene: CanvasScene, node: object) {
      return scan(scene, {remaining: MAX_FIBER_NODES}, node)?.match?.summary;
    },
    list(limit: number) {
      const scenes = liveScenes(), items: ObjectSummary[] = [], budget = {remaining: MAX_FIBER_NODES};
      for (const scene of scenes.slice(0, maxScenes)) {
        const observed = scan(scene, budget);
        if (budget.remaining < 0) return {items, truncated: true};
        for (const owner of observed?.owners ?? []) {
          if (items.length === limit) return {items, truncated: true};
          items.push(owner.summary);
        }
      }
      return {items, truncated: scenes.length > maxScenes};
    },
    read(id: string): InspectedObject | undefined {
      if (!id.startsWith('react-konva:')) return;
      const scene = liveScenes().find(candidate => id.startsWith(`react-konva:${candidate.id}:`));
      const owner = scene && scan(scene, {remaining: MAX_FIBER_NODES})?.owners.find(item => item.summary.id === id);
      if (!owner) return;
      return {...owner.summary, data: {props: serializeComponentProps(owner.fiber.memoizedProps)}, relations: [],
        gaps: ['只读的 React Konva 组件属性；不提供原生组件实例、Hook 状态、画面或远程操作。']};
    },
  };
}
