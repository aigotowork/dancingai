import {contextSnapshotSchema, contextCaptureSchema, contextLaneSchemas} from './contract/schema.js';
import type {ContextSnapshot} from './snapshot.js';
import {validElementAccessibilityAttribute} from './snapshot.js';
import type {ContextCapture, ContextSummary, ContextLane} from './contracts.js';
import {CONTEXT_MAX_BYTES, CONTEXT_MAX_NODES, CONTEXT_MAX_IMAGES} from './contracts.js';

/** Validate a complete portable snapshot at a service boundary; never normalize or recapture it. */
export function assertContextSnapshotConstraints(value: unknown): asserts value is ContextSnapshot {
  const object = (candidate: unknown): candidate is Record<string, unknown> => candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate);
  const string = (candidate: unknown): candidate is string => typeof candidate === 'string';
  const finite = (candidate: unknown): candidate is number => typeof candidate === 'number' && Number.isFinite(candidate);
  const integer = (candidate: unknown): candidate is number => finite(candidate) && Number.isSafeInteger(candidate) && candidate >= 0;
  const strings = (candidate: unknown): boolean => Array.isArray(candidate) && candidate.every(string);
  const json = (candidate: unknown, depth = 0): boolean => {
    if (depth > 64) return false;
    if (candidate === null || string(candidate) || typeof candidate === 'boolean') return true;
    if (typeof candidate === 'number') return finite(candidate);
    if (Array.isArray(candidate)) return candidate.every(item => json(item, depth + 1));
    if (!object(candidate)) return false;
    const prototype = Object.getPrototypeOf(candidate);
    return (prototype === Object.prototype || prototype === null) && Object.values(candidate).every(item => json(item, depth + 1));
  };
  const summary = (candidate: unknown): boolean => object(candidate) && string(candidate.tag) && (candidate.role === undefined || string(candidate.role)) && (candidate.name === undefined || string(candidate.name));
  const bounds = (candidate: unknown): boolean => object(candidate) && ['x', 'y', 'width', 'height'].every(key => finite(candidate[key]));
  const invalid = () => {throw new Error('Invalid context snapshot.');};
  if (!json(value) || !object(value)) return invalid();
  if (new TextEncoder().encode(JSON.stringify(value)).length > 1_000_000) throw new Error('Context snapshot exceeds 1000000 bytes.');
  const page = value.page;
  if (!object(page) || !string(page.url) || !string(page.title) || !string(value.capturedAt) || !Number.isFinite(Date.parse(value.capturedAt)) || !strings(value.gaps)) return invalid();
  try {const url = new URL(page.url); if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) return invalid();} catch {return invalid();}
  if (value.kind === 'element' && value.basis === 'dom-derived') {
    if (!summary(value.element) || !object(value.element) || !string(value.element.text) || value.element.text.length > 4000 || !Array.isArray(value.children) || !value.children.every(item => summary(item) && object(item) && (item.text === undefined || string(item.text) && item.text.length <= 256))) return invalid();
    const accessibility = value.accessibility;
    if (accessibility !== undefined) {
      if (!object(accessibility) || Object.keys(accessibility).some(key => !['description', 'attributes', 'hidden', 'focusable'].includes(key)) || typeof accessibility.hidden !== 'boolean' || typeof accessibility.focusable !== 'boolean' || accessibility.description !== undefined && (!string(accessibility.description) || accessibility.description.length > 512) || !object(accessibility.attributes) || Object.keys(accessibility.attributes).length > 32) return invalid();
      if (Object.entries(accessibility.attributes).some(([key, item]) => !validElementAccessibilityAttribute(key, item))) return invalid();
    }
    if (value.rect !== undefined && !bounds(value.rect)) return invalid();
    const viewport = value.viewport;
    if (!object(viewport) || !['width', 'height', 'scrollX', 'scrollY'].every(key => finite(viewport[key]))) return invalid();
    if (!Array.isArray(value.locators) || !value.locators.every(item => object(item) && item.kind === 'css' && string(item.value) && integer(item.matches))) return invalid();
    return;
  }
  if (value.kind === 'component' && value.basis === 'runtime') {
    const component = value.component;
    if (!object(component) || !string(component.id) || !component.id || !string(component.displayName) || (component.parentId !== undefined && !string(component.parentId))) return invalid();
    if (!object(value.scope) || !string(value.scope.sessionId) || !value.scope.sessionId) return invalid();
    const source = component.source;
    if (source !== undefined && (!object(source) || !string(source.file) || !integer(source.line) || (source.column !== undefined && !integer(source.column)))) return invalid();
    if (value.props !== undefined) {
      if (JSON.stringify(value.props).length > 32768) return invalid();
      const stack: {value: unknown; depth: number}[] = [{value: value.props, depth: 0}];
      let count = 0;
      while (stack.length) {
        const item = stack.pop()!;
        if (++count > 600 || item.depth > 8 || string(item.value) && item.value.length > 2020) return invalid();
        if (Array.isArray(item.value) || object(item.value)) {
          const entries = Object.entries(item.value);
          if (entries.length > 51 || entries.some(([key]) => key.length > 2000)) return invalid();
          for (const [, child] of entries) stack.push({value: child, depth: item.depth + 1});
        }
      }
    }
    const rendered = value.rendered;
    if (rendered !== undefined) {
      if (!object(rendered) || Object.keys(rendered).some(key => !['roots', 'truncated', 'gaps'].includes(key)) || typeof rendered.truncated !== 'boolean' || !Array.isArray(rendered.roots) || rendered.roots.length > 16 || !Array.isArray(rendered.gaps) || rendered.gaps.length > 32 || !rendered.gaps.every(gap => string(gap) && gap.length <= 512)) return invalid();
      let textLength = 0;
      for (const root of rendered.roots) {
        if (!object(root) || Object.keys(root).some(key => !['tag', 'role', 'name', 'description', 'text'].includes(key)) || !string(root.tag) || !root.tag || root.tag.length > 128 || !string(root.text) || root.text.length > 4000 || ['role', 'name', 'description'].some(key => root[key] !== undefined && (!string(root[key]) || root[key].length > 512))) return invalid();
        textLength += root.text.length;
      }
      if (textLength > 4000) return invalid();
    }
    return;
  }
  return invalid();
}
export const contextLanes: readonly ContextLane[] = ['summary', 'snapshot', 'structure', 'source', 'state', 'visual'];
export const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
export function validResourceAddress(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 1024 && !/[\\%:#?\x00-\x1f]/.test(value) && !value.startsWith('/') && value.split('/').every(part => !!part && part !== '.' && part !== '..');
}
const runtimeSnapshot = (value: unknown) => object(value) && value.kind === 'component' && value.basis === 'runtime' ? value : undefined;
const provenance = (item: Record<string, unknown>) => ['dom-derived', 'runtime'].includes(String(item.basis)) && typeof item.capturedAt === 'string' && Number.isFinite(Date.parse(item.capturedAt));
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function canonicalContextBase64(value: string): boolean {
  if (!value.length || value.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value) ||
      !(value.endsWith('=') || alphabet.includes(value.at(-1)!))) return false;
  if (value.endsWith('==')) return (alphabet.indexOf(value[value.length - 3]!) & 15) === 0;
  if (value.endsWith('=')) return (alphabet.indexOf(value[value.length - 2]!) & 3) === 0;
  return true;
}
function json(value: unknown, propsOwner?: Record<string, unknown>): void {
  const budget = {left: 100000};
  function visit(value: unknown, depth: number, keyLimit: number): void {
    if (--budget.left < 0 || depth > 64) throw new TypeError('Context JSON complexity exceeds budget');
    if (value === null || typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value)) return;
    if (typeof value === 'string' && value.length <= CONTEXT_MAX_BYTES) return;
    if (Array.isArray(value)) {for (const item of value) visit(item, depth + 1, keyLimit); return;}
    if (object(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
      for (const [key, item] of Object.entries(value)) {
        if (key.length > keyLimit) throw new TypeError('JSON key exceeds budget');
        // Only this admitted snapshot's props inherit the native serialized-key bound.
        visit(item, depth + 1, value === propsOwner && key === 'props' ? 2000 : keyLimit);
      }
      return;
    }
    throw new TypeError('Context requires finite JSON values');
  }
  visit(value, 0, 1024);
}
export function assertContextCaptureConstraints(value: unknown): asserts value is ContextCapture {
  json(value, object(value) ? runtimeSnapshot(value.snapshot) : undefined);
  if (!object(value) || Object.keys(value).some(key => !['snapshot', 'structure', 'visual'].includes(key))) throw new TypeError('Invalid context capture');
  assertContextSnapshotConstraints(value.snapshot);
  if (new TextEncoder().encode(JSON.stringify(value)).length > CONTEXT_MAX_BYTES) throw new TypeError('Context exceeds 8 MiB');
  const structure = value.structure;
  if (structure !== undefined) {
    if (!object(structure) || !provenance(structure) || !Array.isArray(structure.nodes) || structure.nodes.length > CONTEXT_MAX_NODES || !Array.isArray(structure.gaps) || !structure.gaps.every(item => typeof item === 'string')) throw new TypeError('Invalid bounded structure');
    const ids = new Set<string>();
    for (const node of structure.nodes) {
      if (!object(node) || typeof node.id !== 'string' || !node.id || node.id.length > 512 || ids.has(node.id) || typeof node.label !== 'string' || node.label.length > 4096 || node.parentId !== undefined && (typeof node.parentId !== 'string' || node.parentId.length > 512)) throw new TypeError('Invalid structure node');
      ids.add(node.id);
      if (node.tag !== undefined && (typeof node.tag !== 'string' || !node.tag || node.tag.length > 128 || /[\s<>\x00-\x1f]/.test(node.tag))) throw new TypeError('Invalid structure tag');
      if (node.semantic !== undefined && typeof node.semantic !== 'boolean' || node.childCount !== undefined && (!Number.isSafeInteger(node.childCount) || (node.childCount as number) < 0)) throw new TypeError('Invalid structure metadata');
      const source = node.source;
      if (source !== undefined && (!object(source) || typeof source.file !== 'string' || source.file.length > 4096 || !Number.isSafeInteger(source.line) || (source.line as number) < 0 || source.column !== undefined && (!Number.isSafeInteger(source.column) || (source.column as number) < 0))) throw new TypeError('Invalid structure source');
    }
    if (structure.selectedId !== undefined && (typeof structure.selectedId !== 'string' || !ids.has(structure.selectedId))) throw new TypeError('Invalid structure selection');
  }
  if (value.visual !== undefined) assertVisuals(value.visual);
}
function assertVisuals(value: unknown): void {
  if (!Array.isArray(value) || value.length > CONTEXT_MAX_IMAGES) throw new TypeError('At most four original images');
  let total = 0;
  for (const visual of value) {
    if (object(visual) && visual.role !== undefined && (typeof visual.role !== 'string' || !['selected', 'parent', 'page'].includes(visual.role))) throw new TypeError('Invalid visual role');
    if (!object(visual) || !provenance(visual) || !['image/png', 'image/jpeg', 'image/webp'].includes(String(visual.mediaType)) || typeof visual.base64 !== 'string' || !canonicalContextBase64(visual.base64)) throw new TypeError('Invalid original visual bytes');
    total += visual.base64.length / 4 * 3 - (visual.base64.endsWith('==') ? 2 : visual.base64.endsWith('=') ? 1 : 0);
    if (total > CONTEXT_MAX_BYTES) throw new TypeError('Visual lane exceeds byte budget');
  }
}
export function summarizeContext(capture: Pick<ContextCapture, 'snapshot' | 'structure'> & {visual?: readonly unknown[] | undefined}): ContextSummary {
  const snapshot = capture.snapshot, lanes: ContextLane[] = ['summary', 'snapshot'];
  if (capture.structure) lanes.push('structure');
  if (snapshot.kind === 'component' && snapshot.component.source) lanes.push('source');
  if (snapshot.kind === 'component' && snapshot.state !== undefined) lanes.push('state');
  if (capture.visual?.length) lanes.push('visual');
  return {kind: snapshot.kind, basis: snapshot.basis, page: structuredClone(snapshot.page), capturedAt: snapshot.capturedAt, label: (snapshot.kind === 'component' ? snapshot.component.displayName : snapshot.element.name || snapshot.element.tag).slice(0, 256), lanes};
}
/** Validate lane values independently of the HTTP envelope. */
export function assertContextLaneConstraints(lane: ContextLane, value: unknown): void {
  if (lane === 'visual') {assertVisuals(value); return;}
  json(value, lane === 'snapshot' ? runtimeSnapshot(value) : undefined);
  if (new TextEncoder().encode(JSON.stringify(value)).length > CONTEXT_MAX_BYTES * 1.4) throw new TypeError('Lane exceeds byte budget');
  const placeholder = {kind: 'component', basis: 'runtime', page: {url: 'http://localhost/', title: ''}, capturedAt: '2000-01-01T00:00:00.000Z', component: {id: 'validation', displayName: ''}, scope: {sessionId: 'validation'}, gaps: []};
  switch (lane) {
    case 'snapshot': assertContextSnapshotConstraints(value); return;
    case 'structure': assertContextCaptureConstraints({snapshot: placeholder, structure: value}); return;
    case 'state': return;
    case 'source': if (object(value) && typeof value.file === 'string' && Number.isSafeInteger(value.line) && (value.line as number) >= 0 && (value.column === undefined || Number.isSafeInteger(value.column) && (value.column as number) >= 0)) return; break;
    case 'summary':
      if (object(value) && (value.kind === 'element' && value.basis === 'dom-derived' || value.kind === 'component' && value.basis === 'runtime') && typeof value.label === 'string' && value.label.length <= 256 && Array.isArray(value.lanes) && value.lanes.every(item => contextLanes.includes(item))) {
        assertContextSnapshotConstraints({...placeholder, page: value.page, capturedAt: value.capturedAt}); return;
      }
  }
  throw new TypeError('Invalid context lane');
}

/** Public boundary assertions consume the native contract; refinements retain original facts. */
export function validateContextSnapshot(value: unknown): asserts value is ContextSnapshot {
  assertContextSnapshotConstraints(value);
  contextSnapshotSchema.parse(value);
}
export function validateContextCapture(value: unknown): asserts value is ContextCapture {
  assertContextCaptureConstraints(value);
  contextCaptureSchema.parse(value);
}
export function validateContextLaneValue(lane: ContextLane, value: unknown): void {
  assertContextLaneConstraints(lane, value);
  contextLaneSchemas[lane].parse(value);
}
