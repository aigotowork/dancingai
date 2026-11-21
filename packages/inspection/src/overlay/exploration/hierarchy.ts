import type { ExplorationComponent } from "./contracts.js";

/** @aiPurpose Project observed source boundaries and branching layout without guessing from names. @aiUsage Use technical=true to retain all supplied nodes; incomplete graphs remain incomplete. */
export function projectExplorationComponents(
  components: readonly ExplorationComponent[],
  technical = false,
): ExplorationComponent[] {
  const byId = new Map(components.map((component) => [component.id, component]));
  const children = new Map<string, ExplorationComponent[]>();
  for (const component of components)
    if (component.parentId) {
      const list = children.get(component.parentId) ?? [];
      list.push(component);
      children.set(component.parentId, list);
    }
  const depth = (component: ExplorationComponent) => {
    let value = 0,
      current = component;
    const seen = new Set<string>();
    while (current.parentId && !seen.has(current.id) && value < 100) {
      seen.add(current.id);
      const parent = byId.get(current.parentId);
      if (!parent) break;
      current = parent;
      value++;
    }
    return value;
  };
  return components
    .filter((component) => {
      if (
        technical ||
        !component.parentId ||
        !byId.has(component.parentId) ||
        component.meta?.role ||
        component.meta?.domain
      )
        return true;
      const parent = byId.get(component.parentId);
      // Source records describe JSX use-sites. A transition in either direction exposes
      // an implementation boundary; same-source primitive composition stays technical.
      return (
        component.source &&
        (children
          .get(component.id)
          ?.some((child) => child.source?.file !== component.source?.file) ||
          parent?.source?.file !== component.source.file)
      );
    })
    .sort((a, b) => depth(a) - depth(b) || (a.source?.line ?? 0) - (b.source?.line ?? 0));
}

/** Pure supplied-graph projection; no geometry, DOM, capture or navigation mutation. */
export function projectExplorationHierarchy(
  components: readonly ExplorationComponent[],
  technical: boolean,
  focusId?: string,
) {
  const projected = projectExplorationComponents(components, technical);
  const focused = components.find((node) => node.id === focusId);
  if (focused && !projected.some((node) => node.id === focusId)) projected.push(focused);
  return projectNodeHierarchy(components, projected, focusId);
}

export function projectNodeHierarchy<T extends { id: string; parentId?: string }>(
  nodes: readonly T[],
  projected: T[],
  focusId?: string,
) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const focused = focusId ? byId.get(focusId) : undefined;
  const ids = new Set(projected.map((item) => item.id));
  const parents = new Map<string, string | undefined>();
  for (const component of projected) {
    const seen = new Set([component.id]);
    let parent = component.parentId;
    while (parent && !seen.has(parent)) {
      seen.add(parent);
      if (ids.has(parent)) break;
      parent = byId.get(parent)?.parentId;
    }
    parents.set(
      component.id,
      parent && parent !== component.id && ids.has(parent) ? parent : undefined,
    );
  }
  for (const component of projected) {
    const seen = new Set([component.id]);
    let parent = parents.get(component.id);
    while (parent && !seen.has(parent)) {
      seen.add(parent);
      parent = parents.get(parent);
    }
    if (parent) parents.set(component.id, undefined);
  }
  const relativeDepth = (id: string) => {
    let current: string | undefined = id,
      value = 1;
    const seen = new Set<string>();
    while (current && !seen.has(current)) {
      if (current === focusId) return value;
      seen.add(current);
      current = parents.get(current);
      if (current) value++;
    }
    return focusId ? Infinity : value;
  };
  const ancestors: T[] = [];
  const seen = new Set<string>();
  let ancestor = focusId;
  while (ancestor && !seen.has(ancestor)) {
    seen.add(ancestor);
    const component = byId.get(ancestor);
    if (!component) break;
    ancestors.unshift(component);
    ancestor = component.parentId;
  }
  const children = new Map<string | undefined, T[]>();
  for (const component of projected) {
    const parent = parents.get(component.id);
    const siblings = children.get(parent) ?? [];
    siblings.push(component);
    children.set(parent, siblings);
  }
  return { projected, focused, children, ancestors, relativeDepth };
}
