import type {ContextCapture, ContextStructure, InspectionStructure} from './contracts.js';
import type {ComponentContext, ElementContext} from './snapshot.js';
import {validElementAccessibilityAttribute} from './snapshot.js';
import {CONTEXT_CAPTURE_DEPTH, CONTEXT_MAX_NODES} from './contracts.js';
import {formatContextState} from './state-format.js';

/** Preserve a provider's explicit root/depth projection instead of applying the legacy depth-three overview. */
export interface CaptureStructureOptions {readonly preserveScope?: boolean;}
/** Freeze semantic page3 plus selected subtree3 by default; explicit scopes retain their supplied depth. */
export function captureStructure(input: InspectionStructure, selectedId?: string, options: CaptureStructureOptions = {}): ContextStructure {
  const byId = new Map(input.nodes.map(node => [node.id, node]));
  const selected = selectedId ? byId.get(selectedId) : undefined;
  const visible = (node: InspectionStructure['nodes'][number]) => node.semantic !== false || node.id === selectedId;
  let cycle = false;
  const path = (node: InspectionStructure['nodes'][number]) => {
    const result = [], seen = new Set<string>();
    let cursor: typeof node | undefined = node;
    while (cursor) {
      if (seen.has(cursor.id)) {cycle = true; break;}
      seen.add(cursor.id); result.push(cursor); cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
    }
    return result;
  };
  // Selected evidence takes priority over the overview if a supplied inventory exceeds the node budget.
  const retained = new Set<string>();
  const retain = (chain: readonly InspectionStructure['nodes'][number][]) => {for (const node of chain) if (retained.size < CONTEXT_MAX_NODES) retained.add(node.id);};
  if (selected) retain(path(selected));
  const overview: InspectionStructure['nodes'][number][][] = [];
  for (const node of input.nodes) {
    if (!options.preserveScope && !visible(node)) continue;
    const chain = path(node), selectedIndex = selected ? chain.findIndex(item => item.id === selectedId) : -1;
    if (options.preserveScope) {retain([node]); continue;}
    if (selectedIndex >= 0 && chain.slice(0, selectedIndex + 1).filter(visible).length <= CONTEXT_CAPTURE_DEPTH) retain(chain);
    if (chain.filter(visible).length <= CONTEXT_CAPTURE_DEPTH) overview.push(chain);
  }
  for (const chain of overview) retain(chain);
  const nodes = input.nodes.filter(node => retained.has(node.id)).map(({id, parentId, label, tag, semantic, childCount, source}) => ({id, label,
    ...(tag === undefined ? {} : {tag}),
    ...(parentId ? {parentId} : {}), ...(semantic === undefined ? {} : {semantic}), ...(childCount === undefined ? {} : {childCount}), ...(source ? {source: {...source}} : {})}));
  const omitted = input.nodes.length - nodes.length;
  return {basis: input.basis, capturedAt: input.capturedAt, ...(selected && retained.has(selected.id) ? {selectedId: selected.id} : {}), nodes, gaps: [...input.gaps,
    ...(!options.preserveScope && input.nodes.some(node => node.parentId && !byId.has(node.parentId)) ? ['Some original parent IDs are outside the bounded page inventory.'] : []),
    ...(omitted ? [options.preserveScope ? `${omitted} observed nodes omitted by the node budget.` : `${omitted} observed nodes omitted outside semantic page depth 3${selected ? ' and selected subtree depth 3' : ''} or the node budget; original ancestor paths are retained.`] : []),
    ...(selectedId && !selected ? ['Selected object is absent from the bounded structure inventory.'] : []),
    ...(cycle ? ['Cyclic component ancestry is incomplete.'] : []),
    ...(input.truncated || input.nodes.length > CONTEXT_MAX_NODES ? ['Page inventory is truncated.'] : [])]};
}
const escape = (value: string) => value.replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'}[char]!));
/** Copyable nested tags. No source/name is invented for DOM observations or invalid XML names. */
export function formatContextStructure(structure: ContextStructure, options: {includeIds?: boolean; includeSource?: boolean; technical?: boolean} = {}): string {
  const byId = new Map(structure.nodes.map(node => [node.id, node]));
  const projected = structure.nodes.filter(node => options.technical || node.semantic !== false || node.id === structure.selectedId);
  const ids = new Set(projected.map(node => node.id)), children = new Map<string | undefined, ContextStructure['nodes'][number][]>();
  const rawChildren = new Map<string, number>();
  for (const node of structure.nodes) if (node.parentId) rawChildren.set(node.parentId, (rawChildren.get(node.parentId) ?? 0) + 1);
  const omissions = new Map<string, number>();
  for (const node of structure.nodes) {
    const missing = (node.childCount ?? 0) - (rawChildren.get(node.id) ?? 0);
    if (missing <= 0) continue;
    const visited = new Set<string>(); let cursor: typeof node | undefined = node;
    while (cursor && !ids.has(cursor.id) && !visited.has(cursor.id)) {visited.add(cursor.id); cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;}
    if (cursor && ids.has(cursor.id)) omissions.set(cursor.id, (omissions.get(cursor.id) ?? 0) + missing);
  }
  for (const node of projected) {
    const visited = new Set([node.id]); let parent = node.parentId;
    while (parent && !ids.has(parent) && !visited.has(parent)) {visited.add(parent); parent = byId.get(parent)?.parentId;}
    if (!parent || !ids.has(parent) || visited.has(parent)) parent = undefined;
    const siblings = children.get(parent) ?? []; siblings.push(node); children.set(parent, siblings);
  }
  const lines: string[] = [], seen = new Set<string>();
  const stack: {node: ContextStructure['nodes'][number]; depth: number; closing?: string}[] = [];
  const push = (nodes: readonly ContextStructure['nodes'][number][], depth: number) => {for (let i = nodes.length - 1; i >= 0; i--) stack.push({node: nodes[i]!, depth});};
  push(children.get(undefined) ?? [], 0);
  while (stack.length) {
    const {node, depth, closing} = stack.pop()!;
    const indent = '  '.repeat(Math.min(depth, 64));
    if (closing) {lines.push(`${indent}</${closing}>`); continue;}
    if (seen.has(node.id)) continue; seen.add(node.id);
    const raw = structure.basis === 'dom-derived' ? node.tag ?? node.label.replace(/^<([^<>]+)>$/, '$1') : node.label;
    const tag = /^[A-Za-z_][\w.:-]*$/.test(raw) ? raw : structure.basis === 'runtime' ? 'Component' : 'Element';
    const source = node.source;
    const prefix = node.tag ? `<${node.tag}>` : '';
    const label = structure.basis === 'dom-derived' && prefix && node.label.startsWith(prefix) ? node.label.slice(prefix.length).trim() : node.label;
    const attrs = `${options.includeIds ? ` id="${escape(node.id)}"` : ''}${raw === tag && (!node.tag || label === `<${tag}>` || !label) ? '' : ` label="${escape(label)}"`}${node.id === structure.selectedId ? ' selected="true"' : ''}${options.includeSource && source ? ` source="${escape(source.file)}:${source.line}${source.column === undefined ? '' : ':' + source.column}"` : ''}`;
    const nested = children.get(node.id) ?? [];
    const missing = omissions.get(node.id) ?? 0;
    if (!nested.length && !missing) lines.push(`${indent}<${tag}${attrs} />`);
    else {
      lines.push(`${indent}<${tag}${attrs}>`);
      if (missing) lines.push(`${indent}  <!-- +${missing} -->`);
      stack.push({node, depth, closing: tag}); push(nested, depth + 1);
    }
  }
  for (const node of projected) if (!seen.has(node.id)) lines.push(`<Unresolved${options.includeIds ? ` id="${escape(node.id)}"` : ''} label="${escape(node.label)}" />`);
  return lines.join('\n');
}
/** One supplied-property projection for both details and copy; raw omissions stay in snapshot data. */
export function elementContextProperties(context: ElementContext): readonly {key: string; value: string}[] {
  const properties: {key: string; value: string}[] = [];
  const add = (key: string, value: string | undefined) => {
    const text = value?.replace(/\s+/g, ' ').trim();
    if (text) properties.push({key, value: text.slice(0, 512)});
  };
  add('role', context.element.role); add('name', context.element.name);
  const value = context.accessibility;
  if (value) {
    if (value.description?.replace(/\s+/g, ' ').trim() !== properties.find(property => property.key === 'name')?.value) add('description', value.description);
    if (value.hidden) add('hidden', 'true');
    if (value.focusable) add('focusable', 'true');
    for (const [key, item] of Object.entries(value.attributes)) {
      if (!validElementAccessibilityAttribute(key, item)) continue;
      if (properties.some(property => property.key === key)) continue;
      const text = item.replace(/\s+/g, ' ').trim();
      const alias = key === 'role' ? 'role' : ['aria-label', 'alt'].includes(key) ? 'name' : ['aria-description', 'title'].includes(key) ? 'description' : undefined;
      if (alias && properties.some(property => property.key === alias && property.value === text)) continue;
      if (key === 'title' && properties.some(property => property.key === 'name' && property.value === text)) continue;
      add(key, item);
    }
  }
  return properties;
}
/** Copy the same supplied-property values used by the detail presentation. */
export function formatElementAccessibility(context: ElementContext): string {
  return elementContextProperties(context).map(({key, value}) => `${key}=${['role', 'hidden', 'focusable'].includes(key) ? value : JSON.stringify(value)}`).join('; ');
}

const injectedProps = new Set(['data-dancingai-use-site-id', '__dancingaiUseSiteId']);
// Exact producer notes describe the algorithm, not a failure in this observation.
// Keep unfamiliar gaps, including notes with appended failure details.
const routineDomGaps = new Set([
  'DOM-derived semantics; not the native browser accessibility tree.',
  'Text excludes indexed child components, form/editor values and executable content; it does not prove visibility.',
  'DOM accessibility: computed from bounded DOM facts, not the native browser accessibility tree; CSS generated content and control/editor values are omitted.',
  'Indexed child-component content excluded',
]);

/** Compact frozen task facts; injected metadata and routine notes stay in original snapshot data. */
export function formatComponentContextDetails(context: ComponentContext): string {
  const bounded = (text: string, limit: number) => text.length <= limit ? text : text.slice(0, limit - 10) + '…[omitted]';
  const oneLine = (text: string, limit: number) => bounded(text.replace(/\s+/g, ' ').trim(), limit);
  const parts: string[] = [];
  const unavailable = (prefix: string) => context.gaps.filter(gap => gap.startsWith(prefix)).map(gap => gap.slice(prefix.length).trim()).join('; ');
  const propsReason = unavailable('Runtime props unavailable:');
  let props = context.props;
  if (props && typeof props === 'object' && !Array.isArray(props)) {
    const entries = Object.entries(props).filter(([key]) => !injectedProps.has(key));
    if (entries.length !== Object.keys(props).length) props = entries.length ? Object.fromEntries(entries) : undefined;
  }
  if (props !== undefined) parts.push(`Props: ${bounded(JSON.stringify(props), 800)}`);
  else if (context.props === undefined && propsReason) parts.push(`Props: unavailable (${oneLine(propsReason, 256)})`);
  if (context.rendered) {
    const rendered = context.rendered;
    const lines = [`Rendered DOM: ${rendered.roots.length} component-owned roots${rendered.truncated ? ' · truncated' : ''}${rendered.roots.length > 4 ? ' · first 4 shown' : ''}`];
    for (const root of rendered.roots.slice(0, 4)) {
      const facts = [`<${oneLine(root.tag, 128)}>`];
      if (root.role) facts.push(`role=${oneLine(root.role, 64)}`);
      if (root.name) facts.push(`name=${JSON.stringify(oneLine(root.name, 96))}`);
      if (root.description) facts.push(`description=${JSON.stringify(oneLine(root.description, 120))}`);
      if (root.text) facts.push(`text=${JSON.stringify(oneLine(root.text, 240))}`);
      lines.push(facts.join(' '));
    }
    const gaps = [...new Set(rendered.gaps.filter(gap => !routineDomGaps.has(gap)))];
    for (const gap of gaps.slice(0, 3)) lines.push(`DOM gap: ${oneLine(gap, 160)}`);
    if (gaps.length > 3) lines.push('Further DOM gaps omitted from summary.');
    parts.push(bounded(lines.join('\n'), 1600));
  } else {
    const renderedReason = unavailable('Runtime rendered content unavailable:');
    if (renderedReason) parts.push(`Rendered DOM: unavailable (${oneLine(renderedReason, 256)})`);
  }
  return parts.join('\n');
}

/** Pure local handoff: source/state/tags and image roles; original bytes remain separate material. */
export function formatContextCapture(capture: ContextCapture, options: {includeIds?: boolean} = {}): string {
  const {snapshot} = capture;
  const lines = [`${snapshot.kind === 'component' ? 'Runtime component' : 'HTML element'} context`, `Page: ${snapshot.page.title ? snapshot.page.title + ' · ' : ''}${snapshot.page.url}`, `Captured: ${snapshot.capturedAt}`];
  if (snapshot.kind === 'component') {
    lines.push(`Component: ${snapshot.component.displayName}${options.includeIds ? ` (${snapshot.component.id})` : ''}`);
    const source = snapshot.component.source;
    lines.push(source ? `Source: ${source.file}:${source.line}${source.column === undefined ? '' : ':' + source.column}` : 'Source: unavailable');
    lines.push(`State: ${formatContextState(snapshot)}`);
    const details = formatComponentContextDetails(snapshot);
    if (details) lines.push(details);
  } else {
    lines.push(`Element: <${snapshot.element.tag}>`);
    if (!capture.structure && snapshot.element.text) lines.push(`Text: ${snapshot.element.text}`);
    const semantics = formatElementAccessibility(snapshot);
    if (semantics) lines.push(`Properties: ${semantics}`);
  }
  const frame = snapshot.page.frame as {path?: {url?: string; title?: string}[]; complete?: boolean} | undefined;
  if (Array.isArray(frame?.path)) {
    lines.push(`Frame path${frame.complete ? '' : ' (partial)'}: ${frame.path.map(page => page.url ?? '').join(' → ')}`);
  }
  if (typeof snapshot.page.documentUrl === 'string') lines.push(`Document: ${snapshot.page.documentUrl}`);
  const structureText = capture.structure ? formatContextStructure(capture.structure, options) : '';
  if (structureText) lines.push('Page structure (nested tags):', structureText);
  if (capture.visual?.length) lines.push('Images (attach original material separately):', ...capture.visual.map((image, index) => `${index + 1}. ${image.role ?? 'unlabelled'} · ${image.mediaType} · ${image.capturedAt}`));
  const gaps = snapshot.gaps.filter(gap => /unavailable|not.found|missing|offscreen|failed|exceeds|不可用|无法|失败|未收入|超过/i.test(gap));
  if (gaps.length) lines.push('Gaps:', ...[...new Set(gaps)].map(gap => '- ' + gap));
  return lines.join('\n');
}
