import {CONTEXT_MAX_NODES, type ContextStructure} from './contracts.js';

/** Two semantic ancestors and two semantic descendant layers; original wrapper chains and IDs survive. */
export function focusContextStructure(structure: ContextStructure, selectedId: string): ContextStructure {
  const byId = new Map(structure.nodes.map(node => [node.id, node]));
  const selected = byId.get(selectedId);
  const {selectedId: _selection, ...facts} = structure;
  if (!selected) return {...facts, nodes: [], gaps: [...structure.gaps, 'Selected object is absent from the bounded structure inventory.']};
  const keep = new Set<string>([selectedId]);
  const children = new Map<string, ContextStructure['nodes'][number][]>();
  for (const node of structure.nodes) if (node.parentId) {
    const nested = children.get(node.parentId) ?? []; nested.push(node); children.set(node.parentId, nested);
  }
  let cyclic = false;
  const ancestors = new Set<string>([selectedId]);
  let cursor = selected, levels = 0;
  while (cursor.parentId && levels < 2 && keep.size < CONTEXT_MAX_NODES) {
    const parent = byId.get(cursor.parentId);
    if (!parent) break;
    if (ancestors.has(parent.id)) {cyclic = true; break;}
    ancestors.add(parent.id); keep.add(parent.id);
    if (parent.semantic !== false) levels++;
    cursor = parent;
  }
  const queue = [{node: selected, depth: 0}], visited = new Set<string>();
  for (let index = 0; index < queue.length; index++) {
    const {node, depth} = queue[index]!;
    if (visited.has(node.id)) {cyclic = true; continue;}
    visited.add(node.id);
    if (node.semantic !== false || node.id === selectedId) {
      const path = new Set<string>(); let current: typeof node | undefined = node;
      while (current && !path.has(current.id) && keep.size < CONTEXT_MAX_NODES) {
        keep.add(current.id); path.add(current.id);
        if (current.id === selectedId) break;
        current = current.parentId ? byId.get(current.parentId) : undefined;
      }
    }
    for (const child of children.get(node.id) ?? []) {
      const nextDepth = depth + (child.semantic === false ? 0 : 1);
      if (nextDepth <= 2 && queue.length < CONTEXT_MAX_NODES) queue.push({node: child, depth: nextDepth});
    }
  }
  const nodes = structure.nodes.filter(node => keep.has(node.id)).map(node => ({...node, ...(node.source ? {source: {...node.source}} : {})}));
  const omitted = structure.nodes.length - nodes.length;
  return {...facts, selectedId, nodes, gaps: [...structure.gaps,
    ...(omitted ? [`${omitted} observed nodes omitted outside the selected object's two semantic ancestor and descendant layers or the node budget.`] : []),
    ...(cyclic ? ['Cyclic component ancestry is incomplete.'] : [])]};
}
