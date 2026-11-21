/** @aiPurpose Turn native inspection materials into readable debugging facts shared by copy and submission. */
import {elementContextProperties, formatContextStructure, validateContextCapture, type ContextStructure} from '@dancingai/inspection-contracts/context';
import {componentMaterialSummary, componentPropsSummary} from './component-summary.js';
import {promptFields, promptRecord, promptValue} from './prompt-values.js';

const bound = (text: string, size = 1600) => text.length > size ? text.slice(0, size - 8) + '…[已省略]' : text;
export function cssPromptText(text: string, gaps: readonly string[] = []): string {
  const lines = text.split(/\r?\n/), notes = lines.filter(line => line.startsWith('! ')).map(line => line.slice(2));
  const failures = [...new Set([...notes, ...gaps].filter(gap => /失败|不可读|无法|failed|denied|unavailable/i.test(gap)))];
  return [...lines.filter(line => !line.startsWith('! ')), ...(failures.length ? [`读取限制：${failures.join('；')}`] : [])].join('\n');
}
function structure(value: unknown): string | undefined {
  if (!promptRecord(value) || !Array.isArray(value.nodes) || !value.nodes.every(node => promptRecord(node) && typeof node.id === 'string' && typeof node.label === 'string')) return;
  // These are observed parent relations, never inferred from IDs or DOM order.
  return bound(formatContextStructure({basis: value.basis === 'dom-derived' ? 'dom-derived' : 'runtime', capturedAt: '', gaps: [], nodes: value.nodes,
    ...(typeof value.selectedId === 'string' ? {selectedId: value.selectedId} : {})} as ContextStructure), 1000);
}
function fields(value: unknown): string {
  if (!promptRecord(value)) return promptValue(value);
  return Object.entries(value).slice(0, 12).map(([name, item]) => `- ${name}: ${promptValue(item)}`).join('\n') + (Object.keys(value).length > 12 ? '\n…[已省略]' : '');
}
/** @aiPurpose Project recognized native material into meaningful facts. @aiUsage Unknown user files return undefined and retain their original excerpt behavior. */
export function summarizeInspectionMaterial(value: unknown): {label: string; content: string} | undefined {
  if (!promptRecord(value)) return;
  if (value.kind === 'react-local-panel') {
    const component = promptRecord(value.component) ? value.component : undefined;
    const tree = structure(value.structure);
    const slots = Array.isArray(value.slots) ? value.slots.filter(promptRecord).slice(0, 8).map(slot => `[${slot.index}]=${promptValue(slot.preview)}`) : [];
    return {label: component ? `React 组件 ${String(component.displayName)}` : 'React 页面结构', content: [
      ...(component ? [promptRecord(component.source)?`源码：${component.source.file}:${component.source.line}${component.source.column===undefined?'':':'+component.source.column}`:'源码：未提供', componentPropsSummary(value.props), value.state === undefined ? undefined : `状态：${promptFields(value.state)}`,
        slots.length ? `状态槽位：${slots.join('; ')}` : '状态槽位：未提供'] : []),
      tree ? `组件结构：\n${tree}` : '组件结构：未提供',
    ].filter(Boolean).join('\n')};
  }
  if (value.kind === 'inspection-panel' && value.version === 1 && promptRecord(value.capture)) {
    validateContextCapture(value.capture);
    const {snapshot, structure: graph} = value.capture;
    if (snapshot.kind === 'component') return {label: `React 组件 ${snapshot.component.displayName}`, content: componentMaterialSummary(snapshot, graph)};
    const locator = snapshot.locators.find(item => item.matches === 1);
    const attributes = elementContextProperties(snapshot).filter(item => item.key !== 'role' && item.key !== 'name');
    const geometry = snapshot.rect ? `位置：${Math.round(snapshot.rect.x)}, ${Math.round(snapshot.rect.y)} · 尺寸：${Math.round(snapshot.rect.width)} × ${Math.round(snapshot.rect.height)}` : undefined;
    const origin = promptRecord(value.origin) ? value.origin : undefined;
    const scope = origin?.scope === 'selected' ? '当前元素' : origin?.scope === 'page' ? '页面' : undefined;
    const depth = typeof origin?.depth === 'number' ? `向下 ${origin.depth} 层` : origin?.depth === null ? '全部后代' : undefined;
    const range = [scope, depth].filter(Boolean).join(' · ');
    const failures = [...new Set([...snapshot.gaps, ...(promptRecord(graph) && Array.isArray(graph.gaps) ? graph.gaps : [])]
      .filter(gap => typeof gap === 'string' && /失败|不可读|无法|failed|denied|unavailable/i.test(gap)))];
    return {label: `HTML <${snapshot.element.tag}>${snapshot.element.name ? `「${snapshot.element.name}」` : ''}${snapshot.element.role ? ` · role=${snapshot.element.role}` : ''}`, content: [
      locator ? `定位：${locator.value}` : undefined,
      [geometry, attributes.length ? `属性与状态：${attributes.map(item => `${item.key}=${JSON.stringify(item.value)}`).join('; ')}` : undefined].filter(Boolean).join(' · '),
      snapshot.element.text ? `内容：${bound(snapshot.element.text.replace(/\s+/g, ' ').trim(), 400)}` : undefined,
      graph ? `元素结构：${range}\n${structure(graph) ?? '未提供'}` : '元素结构：未提供',
      failures.length ? `读取限制：${failures.join('；')}` : undefined,
    ].filter(Boolean).join('\n')};
  }
  if (value.kind === 'object-inspection' && promptRecord(value.object)) {
    const object = value.object, source = promptRecord(value.source) ? value.source : undefined;
    const relations = Array.isArray(object.relations) ? object.relations.filter(promptRecord).slice(0, 8).map(relation => `${String(relation.type)} → ${promptRecord(relation.target) ? String(relation.target.id) : '未提供'}`) : [];
    const tree = structure(value.structure);
    return {label: `${String(object.type ?? '对象')} ${String(object.label ?? object.id ?? '')}`, content: [
      source ? `来源：${String(source.label ?? source.id ?? '')}` : undefined,
      `对象：${String(object.id ?? '未提供')}`,
      Array.isArray(object.sources)&&object.sources.length?`源码：\n${object.sources.filter(promptRecord).map(source=>`- ${source.name??source.kind??'位置'} · ${source.file}:${source.line}${source.column===undefined?'':':'+source.column}`).join('\n')}`:'源码：未提供（当前适配器未关联）',
      object.data === undefined ? '当前数据：未提供' : `当前数据：\n${bound(fields(object.data), 1100)}`,
      relations.length ? `关系：\n${relations.join('\n')}` : undefined,
      tree ? `对象结构：\n${tree}` : undefined,
      promptRecord(object.description) && typeof object.description.description === 'string' ? object.description.description : undefined,
    ].filter(Boolean).join('\n')};
  }
}
