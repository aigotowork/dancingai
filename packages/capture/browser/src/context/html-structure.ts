/** @aiPurpose Observe bounded DOM structure with labels scoped to the consumer's published text boundaries. */
import type {InspectionStructure} from '@dancingai/inspection-contracts/context';
import {projectAccessibility} from './accessibility.js';

const actions = new Set(['button', 'link', 'checkbox', 'radio', 'switch', 'textbox', 'searchbox', 'combobox', 'listbox', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'slider', 'spinbutton', 'tab', 'treeitem']);
const containers = new Set(['main', 'navigation', 'complementary', 'banner', 'contentinfo', 'region', 'form', 'dialog', 'alertdialog', 'group', 'list', 'table', 'row', 'cell', 'columnheader', 'rowheader', 'article', 'status', 'alert']);
const textContainers = 'p,pre,blockquote,code,address';
const handlers = ['onclick', 'onkeydown', 'onkeyup', 'oninput', 'onchange', 'onsubmit', 'onpointerdown', 'onmousedown'] as const;
const metadata = ['aria-label', 'aria-labelledby', 'itemprop', 'itemtype', 'data-component', 'data-section'] as const;
const compact = (value: string, size = 256) => value.replace(/\s+/g, ' ').trim().slice(0, size);

/** @aiPurpose Group admitted DOM facts without repeating text across published descendants. @aiUsage A capture may supply its final visible node IDs before labels are projected; ordinary reads use their actual included rows. */
export function observeHtmlStructure(input: {
  root: Element; selected?: Element; depth: number; technical: boolean; maxNodes: number; capturedAt: string;
  isExcluded(element: Element): boolean; register(element: Element): string;
  labelBoundary?(inventory: InspectionStructure): ReadonlySet<string>;
}): InspectionStructure {
  const {root, selected} = input;
  const gaps = new Set<string>([
    'DOM content grouping is heuristic, not Runtime components or the native browser accessibility tree.',
    'Frame/shadow interiors, tool UI, executable content and form/editor values are omitted.',
    'Interaction hints use native controls, supplied roles/focus/attributes and observable DOM handlers; ordinary DOM cannot enumerate every addEventListener listener.',
  ]);
  const projection = projectAccessibility(root, gaps, input.isExcluded, {maxNodes: input.maxNodes, ...(selected ? {priority: selected} : {})});
  const elements = projection.elements.filter(element => root.contains(element) && !input.isExcluded(element));
  elements.sort((a, b) => a === b ? 0 : a.compareDocumentPosition(b) & 4 ? -1 : 1);
  if (selected && !elements.includes(selected)) throw new Error('Selected HTML path exceeds the bounded DOM/ancestor proof.');
  type Row = {
    element: Element; id: string; parent?: Row; children: Row[]; name?: string; role?: string; text: string;
    action: boolean; headings: number; actionCount: number; headedGroup: boolean; plainGroup: boolean; semantic: boolean; folded: boolean;
    level: number; rawLevel: number;
  };
  const rows: Row[] = [], byElement = new Map<Element, Row>();
  for (const element of elements) {
    const summary = projection.summary(element);
    const row: Row = {element, id: input.register(element), children: [], ...(summary.name ? {name: summary.name} : {}), ...(summary.role ? {role: summary.role} : {}), text: projection.content(element), action: false, headings: 0, actionCount: 0, headedGroup: false, plainGroup: false, semantic: false, folded: false, level: 0, rawLevel: 0};
    const parent = element.parentElement && byElement.get(element.parentElement);
    if (parent) {row.parent = parent; parent.children.push(row);}
    byElement.set(element, row); rows.push(row);
  }
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i]!, {element, children, role, text} = row;
    const observedHandler = handlers.some(key => element.hasAttribute(key) || typeof (element as unknown as Record<string, unknown>)[key] === 'function');
    row.action = actions.has(role ?? '') || element.matches('button,a[href],area[href],input:not([type="hidden"]),select,textarea,summary,audio[controls],video[controls],[tabindex],[contenteditable]:not([contenteditable="false"])') || observedHandler;
    row.headings = Math.min(2, (role === 'heading' ? 1 : 0) + children.reduce((sum, child) => sum + child.headings, 0));
    row.actionCount = Math.min(2, Number(row.action) + children.reduce((sum, child) => sum + child.actionCount, 0));
    const headed = !row.action && children.length > 1 && row.headings > 0 && row.actionCount > 0 && !children.some(child => child.headedGroup);
    const plain = !row.action && children.length > 1 && row.actionCount > 0 && children.filter(child => child.text && !child.actionCount).length >= 2 && !children.some(child => child.plainGroup);
    row.headedGroup = headed || children.some(child => child.headedGroup);
    row.plainGroup = plain || children.some(child => child.plainGroup);
    const meaningfulMetadata = metadata.some(key => element.hasAttribute(key)); // Presence only; arbitrary data-* values are never copied.
    const textBlock = element.matches(textContainers) && !!text;
    const textLeaf = !!projection.ownContent(element) && !children.length && !row.parent?.element.matches(textContainers);
    row.semantic = row.action || role === 'heading' || role === 'img' || containers.has(role ?? '') || meaningfulMetadata || textBlock || textLeaf || headed || plain;
    if (element.matches('html,body')) row.semantic = false; // Document scaffolding does not consume meaningful depth.
    if (!row.action && !meaningfulMetadata && (!role || ['generic', 'none', 'presentation'].includes(role)) && !textBlock && children.length === 1 && !projection.ownContent(element)) row.semantic = false;
  }
  // Plain list content belongs to its list label, including inline markup; interactive items stay navigable.
  for (const row of rows) {
    if (row.parent?.folded || row.role === 'listitem' && !row.actionCount && !row.headings) row.folded = true;
    if (row.folded) row.semantic = false;
  }
  const selectedPath = new Set<Row>();
  for (let row = selected ? byElement.get(selected) : undefined; row; row = row.parent) selectedPath.add(row);
  const included = new Set<Row>();
  for (const row of rows) {
    row.level = (row.parent?.level ?? 0) + Number(row.semantic || row.element === selected);
    row.rawLevel = (row.parent?.rawLevel ?? 0) + 1;
    const inDepth = (input.technical ? row.rawLevel : row.level) <= input.depth;
    if (selectedPath.has(row) || inDepth && (input.technical || row.semantic || row.element === root)) included.add(row);
    else if ((input.technical || row.semantic) && !inDepth) gaps.add('Descendants omitted by the requested meaningful/DOM depth.');
  }
  // Capture depth is chosen by its owner before labels are compacted. Excluding
  // every inventory row would lose text when that owner later omits deeper rows.
  const inventory: InspectionStructure = {basis: 'dom-derived', capturedAt: input.capturedAt, truncated: projection.truncated, gaps: [],
    nodes: rows.filter(row => included.has(row)).map(row => ({id: row.id, ...(row.parent ? {parentId: row.parent.id} : {}),
      tag: row.element.localName, label: '', semantic: row.semantic, childCount: row.element.childElementCount, provenance: 'dom-derived'}))};
  const boundaries = input.labelBoundary?.(inventory);
  const published = new Set([...included].filter(row => !boundaries || boundaries.has(row.id)).map(row => row.element));
  const nodes: InspectionStructure['nodes'][number][] = [];
  for (const row of rows) {
    if (!included.has(row)) continue;
    const {element, children, role} = row;
    let content = projection.content(element, published);
    if (role === 'list') {
      const items = children.filter(child => child.role === 'listitem' && child.folded && !published.has(child.element));
      if (items.length) {
        const rest = projection.content(element, new Set([...published, ...items.map(item => item.element)]));
        content = [rest, `${element.childElementCount} items: ${items.slice(0, 6).map(item => compact(item.text, 48)).join('; ')}${items.length > 6 ? '; …' : ''}`].filter(Boolean).join(' ');
      }
    }
    const explicitName = ['aria-label', 'aria-labelledby', 'alt', 'title'].some(attribute => element.hasAttribute(attribute)) || !!(element as HTMLInputElement).labels?.length;
    const name = !explicitName && row.name === row.text && content !== row.text ? undefined : row.name;
    const details = [role && role !== element.localName ? role : '', name ? JSON.stringify(name) : '', content && content !== name ? content : ''].filter(Boolean).join(' · ');
    const label = compact(`<${element.localName}>${details ? ' ' + details : ''}`);
    if ((details.length + element.localName.length + 3) > 256) gaps.add('Structure labels/content truncated at 256 characters.');
    let parent = row.parent;
    while (parent && !included.has(parent)) parent = parent.parent;
    const rect = element.getBoundingClientRect(), viewport = element.ownerDocument.defaultView?.visualViewport;
    const box = {x: rect.x, y: rect.y, width: rect.width, height: rect.height};
    const validBox = Object.values(box).every(Number.isFinite) && box.width > 0 && box.height > 0 && (!viewport || viewport.scale === 1 && viewport.offsetLeft === 0 && viewport.offsetTop === 0);
    if (!validBox) gaps.add('Some elements have unavailable or unsupported geometry.');
    nodes.push({id: row.id, ...(parent ? {parentId: parent.id} : {}), label, ...(element.localName.length <= 128 ? {tag: element.localName} : {}), semantic: row.semantic, childCount: element.childElementCount, provenance: 'dom-derived', ...(validBox ? {box} : {})});
  }
  if (projection.truncated) gaps.add(`DOM traversal truncated at budget ${input.maxNodes} or the bounded ancestor depth.`);
  return {basis: 'dom-derived', capturedAt: input.capturedAt, nodes, truncated: projection.truncated, gaps: [...gaps]};
}
