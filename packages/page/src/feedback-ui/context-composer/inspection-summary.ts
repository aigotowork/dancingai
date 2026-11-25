/** @aiPurpose Turn native inspection materials into readable debugging facts shared by copy and submission. */
import {sourceEvidenceSchema, type SourceEvidence} from '@dancingai/api/feedback';
import {elementContextProperties, formatContextStructure, validateContextCapture, type ContextStructure} from '@dancingai/inspection-contracts/context';
import {componentMaterialSummary, componentPropsSummary, sourceLocation, sourceSummary} from './component-summary.js';
import {promptGap} from './prompt-gaps.js';
import {promptFields, promptRecord, promptValue} from './prompt-values.js';

const cssHeadings = new Map([
  ['[布局]', '[Layout]'], ['[间距]', '[Spacing]'], ['[字体]', '[Typography]'], ['[颜色]', '[Colors]'],
  ['[背景图片]', '[Background images]'], ['[边框]', '[Borders]'], ['[圆角]', '[Corner radius]'], ['[阴影]', '[Shadows]'],
  ['[动画与过渡]', '[Motion and transitions]'], ['[自定义属性]', '[Custom properties]'],
  ['[元素变量 · resolved]', '[Resolved element variables]'], ['[样式类]', '[CSS classes]'], [':root · 页面变量', ':root · Page variables'],
]);
const bound = (text: string, size = 1600) => text.length > size ? text.slice(0, size - '…[omitted]'.length) + '…[omitted]' : text;
export function cssPromptText(text: string, gaps: readonly string[] = []): string {
  const lines = text.split(/\r?\n/), notes = lines.filter(line => line.startsWith('! ')).map(line => line.slice(2));
  const failures = [...new Set([...notes, ...gaps].filter(gap => /失败|不可读|无法|failed|denied|unavailable/i.test(gap)))];
  const facts = lines.filter(line => !line.startsWith('! ')).map(line => cssHeadings.get(line) ?? line.replace(/^(\s*)条件：/, '$1Condition: '));
  return [...facts, ...(failures.length ? [`Read limitations: ${[...new Set(failures.map(promptGap))].join('; ')}`] : [])].join('\n');
}
function structure(value: unknown): string | undefined {
  if (!promptRecord(value) || !Array.isArray(value.nodes) || !value.nodes.every(node => promptRecord(node) && typeof node.id === 'string' && typeof node.label === 'string')) return;
  // These are observed parent relations, never inferred from IDs or DOM order.
  return bound(formatContextStructure({basis: value.basis === 'dom-derived' ? 'dom-derived' : 'runtime', capturedAt: '', gaps: [], nodes: value.nodes,
    ...(typeof value.selectedId === 'string' ? {selectedId: value.selectedId} : {})} as ContextStructure), 1000);
}
function fields(value: unknown): string {
  if (!promptRecord(value)) return promptValue(value);
  return Object.entries(value).slice(0, 12).map(([name, item]) => `- ${name}: ${promptValue(item)}`).join('\n') + (Object.keys(value).length > 12 ? '\n…[omitted]' : '');
}
/** @aiPurpose Project recognized native material into meaningful facts. @aiUsage Unknown user files return undefined and retain their original excerpt behavior. */
export function summarizeInspectionMaterial(value: unknown, evidence?: SourceEvidence): {label: string; content: string} | undefined {
  if (!promptRecord(value)) return;
  if (value.kind === 'react-local-panel') {
    const component = promptRecord(value.component) ? value.component : undefined;
    const tree = structure(value.structure);
    const slots = Array.isArray(value.slots) ? value.slots.filter(promptRecord).slice(0, 8).map(slot => `[${slot.index}]=${promptValue(slot.preview)}`) : [];
    return {label: component ? `React component ${String(component.displayName)}` : 'React page structure', content: [
      ...(component ? [sourceSummary(sourceLocation(component.source), evidence), componentPropsSummary(value.props), value.state === undefined ? undefined : `State: ${promptFields(value.state)}`,
        slots.length ? `State slots: ${slots.join('; ')}` : 'State slots: not provided'] : []),
      tree ? `Component structure:\n${tree}` : 'Component structure: not provided',
    ].filter(Boolean).join('\n')};
  }
  if (value.kind === 'inspection-panel' && value.version === 1 && promptRecord(value.capture)) {
    validateContextCapture(value.capture);
    const {snapshot, structure: graph} = value.capture;
    const capturedSource = evidence ?? sourceEvidenceSchema.safeParse(snapshot.feedbackSource).data;
    if (snapshot.kind === 'component') return {label: `React component ${snapshot.component.displayName}`, content: componentMaterialSummary(snapshot, graph, capturedSource)};
    const locator = snapshot.locators.find(item => item.matches === 1);
    const attributes = elementContextProperties(snapshot).filter(item => item.key !== 'role' && item.key !== 'name');
    const geometry = snapshot.rect ? `Position: ${Math.round(snapshot.rect.x)}, ${Math.round(snapshot.rect.y)} · Size: ${Math.round(snapshot.rect.width)} × ${Math.round(snapshot.rect.height)}` : undefined;
    const origin = promptRecord(value.origin) ? value.origin : undefined;
    const scope = origin?.scope === 'selected' ? 'Selected element' : origin?.scope === 'page' ? 'Page' : undefined;
    const depth = typeof origin?.depth === 'number' ? `${origin.depth} descendant levels` : origin?.depth === null ? 'All descendants' : undefined;
    const range = [scope, depth].filter(Boolean).join(' · ');
    const failures = [...new Set([...snapshot.gaps, ...(promptRecord(graph) && Array.isArray(graph.gaps) ? graph.gaps : [])]
      .filter(gap => typeof gap === 'string' && /失败|不可读|无法|failed|denied|unavailable/i.test(gap)))];
    return {label: `HTML <${snapshot.element.tag}>${snapshot.element.name ? `「${snapshot.element.name}」` : ''}${snapshot.element.role ? ` · role=${snapshot.element.role}` : ''}`, content: [
      locator ? `Locator: ${locator.value}` : undefined,
      capturedSource ? sourceSummary(undefined, capturedSource) : undefined,
      [geometry, attributes.length ? `Properties and state: ${attributes.map(item => `${item.key}=${JSON.stringify(item.value)}`).join('; ')}` : undefined].filter(Boolean).join(' · '),
      snapshot.element.text ? `Content: ${bound(snapshot.element.text.replace(/\s+/g, ' ').trim(), 400)}` : undefined,
      graph ? `Element structure:${range ? ' ' + range : ''}\n${structure(graph) ?? 'not provided'}` : 'Element structure: not provided',
      failures.length ? `Read limitations: ${[...new Set(failures.map(promptGap))].join('; ')}` : undefined,
    ].filter(Boolean).join('\n')};
  }
  if (value.kind === 'object-inspection' && promptRecord(value.object)) {
    const object = value.object, source = promptRecord(value.source) ? value.source : undefined;
    const relations = Array.isArray(object.relations) ? object.relations.filter(promptRecord).slice(0, 8).map(relation => `${String(relation.type)} → ${promptRecord(relation.target) ? String(relation.target.id) : 'not provided'}`) : [];
    const tree = structure(value.structure);
    return {label: `${String(object.type ?? 'Object')} ${String(object.label ?? object.id ?? '')}`, content: [
      source ? `Source: ${String(source.label ?? source.id ?? '')}` : undefined,
      `Object: ${String(object.id ?? 'not provided')}`,
      Array.isArray(object.sources)&&object.sources.length?`Source locations:\n${object.sources.filter(promptRecord).map(source=>`- ${source.name??source.kind??'Location'} · ${source.file}:${source.line}${source.column===undefined?'':':'+source.column}`).join('\n')}`:'Source: not provided (no location linked by this adapter)',
      object.data === undefined ? 'Current data: not provided' : `Current data:\n${bound(fields(object.data), 1100)}`,
      relations.length ? `Relations:\n${relations.join('\n')}` : undefined,
      tree ? `Object structure:\n${tree}` : undefined,
      promptRecord(object.description) && typeof object.description.description === 'string' ? object.description.description : undefined,
    ].filter(Boolean).join('\n')};
  }
}

/** @aiPurpose Copy the same facts as the feedback formatter. @aiUsage Fall back to original material only when it cannot be projected. */
export function formatInspectionPanelCopy(value: unknown, pageUrl: string): string | undefined {
  const summary = summarizeInspectionMaterial(value);
  return summary ? `${summary.label}\nPage: ${pageUrl}\n${summary.content}` : undefined;
}
