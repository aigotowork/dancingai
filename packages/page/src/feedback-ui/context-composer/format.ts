/** @aiPurpose Format concise AI context while retaining target identity and useful diagnostics. */
import type {ElementContext, ContextSnapshot, PageContextReference, RetainedContextReference, PromptResource, PromptContent} from './contracts.js';
import {contextReadUrl, contextImageUrl} from '@dancingai/api/context/links';
import {elementContextProperties} from '@dancingai/inspection-contracts/context';
import {isRasterResource, getPromptResources, promptComments} from './model.js';
import {promptPages} from './prompt-pages.js';
import {summarizePromptResource} from './resource-summary.js';
import {componentPropsSummary, componentStateSummary} from './component-summary.js';

const SUMMARY_LIMIT = 16_000, REFERENCE_LIMIT = 4_000, TAG_LIMIT = 60;
/** Keep independent comment/material associations in copied handoffs as well as service submissions. */
export function formatPromptConversation(content: PromptContent, source?: {url: string; title: string}, resourcesLinked = false): string {
  if (!content.comments?.length) return formatPageContextPrompt(content.references, content.body, getPromptResources(content), content.title, source, resourcesLinked);
  const comments = promptComments(content);
  return [content.title?.trim(), ...comments.map((comment, index) => `评论 ${index + 1}\n${formatPageContextPrompt(comment.references, comment.body, getPromptResources(comment), undefined, source, resourcesLinked)}`)].filter(Boolean).join('\n\n');
}
const omission = '…[已省略]';
function bounded(text: string, limit: number): string {
  return text.length > limit ? text.slice(0, Math.max(0, limit - omission.length)) + omission : text;
}
const excerpt = (text: string, limit: number) => bounded(text.replace(/\s+/g, ' ').trim(), limit);
const imageRole = (role?: string) => role === 'selected' ? '所选对象' : role === 'parent' ? '父级' : role === 'page' ? '可见页面' : '未标注视角';

/** Only the original canonical API read URL can supply additional HTTP resource links. */
function retainedLinks(reference: RetainedContextReference, visual: PageContextReference['visual']): string[] {
  const lines = [`读取：${formatRetainedContextLocation(reference)}`];
  if (!reference.readUrl) return lines;
  try {
    const labels = {snapshot: '详情', source: '源码详情', state: '状态详情', structure: '结构详情'} as const;
    for (const lane of ['snapshot', 'source', 'state', 'structure'] as const) if (reference.summary.lanes?.includes(lane)) lines.push(`${labels[lane]}：${contextReadUrl(reference.readUrl, lane)}`);
    if (reference.summary.lanes?.includes('visual')) {
      if (visual === undefined) lines.push(`截图清单：${contextReadUrl(reference.readUrl, 'visual')}`);
      else for (const [index, image] of visual.entries()) lines.push(`${imageRole(image.role)}图片：${contextImageUrl(reference.readUrl, index)}`);
    }
  } catch {
    // Older retained reader URLs remain useful as supplied; they do not authorize guessed API routes.
  }
  return lines;
}

function locationLines(context: ContextSnapshot, wholePage = false, structure?: PageContextReference['structure']): string[] {
  if (context.kind === 'component') {
    const {component} = context, source = component.source ?? structure?.nodes.find(node => node.id === component.id)?.source;
    return [`组件：${component.displayName}`,
      source ? `源码：${source.file}:${source.line}${source.column === undefined ? '' : `:${source.column}`}` : '源码：未提供'];
  }
  if (wholePage) return [];
  const {element} = context, label = excerpt(element.name || element.text, 80);
  const lines = [`目标：${element.role || element.tag}${label ? `「${label}」` : ''}`];
  const locator = context.locators.find(item => item.matches === 1 && item.value.length <= 240);
  if (locator) lines.push(`定位：${locator.value}`);
  else if (context.rect) lines.push(`位置：原视口 x=${Math.round(context.rect.x)}, y=${Math.round(context.rect.y)}, ${Math.round(context.rect.width)}×${Math.round(context.rect.height)}`);
  return lines;
}

type Structure = NonNullable<PageContextReference['structure']>;
type StructureNode = Structure['nodes'][number];
const escape = (value: string) => value.replace(/[&<>"']/g, character => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'}[character]!));
function tag(node: StructureNode, basis: Structure['basis']): string {
  const prefix = basis === 'dom-derived' && node.tag ? `<${node.tag}>` : '';
  const label = prefix && node.label.startsWith(prefix) ? node.label.slice(prefix.length).trim() : node.label;
  const raw = basis === 'dom-derived' && node.tag ? node.tag : label.replace(/^<([^<>]+)>$/, '$1');
  const name = /^[A-Za-z_][\w.:-]*$/.test(raw) ? raw : basis === 'runtime' ? 'Component' : 'Element';
  return name + (!label || label === name || label === `<${name}>` ? '' : ` label="${escape(excerpt(label, 120))}"`);
}

/** Selected ancestry and subtree come from original graph IDs; copied tags omit those IDs. */
function structureLines(structure: Structure, selectedId?: string): string[] {
  const byId = new Map(structure.nodes.map(node => [node.id, node]));
  const rawChildren = new Map<string, number>(), incomplete = new Set<string>();
  for (const node of structure.nodes) if (node.parentId) rawChildren.set(node.parentId, (rawChildren.get(node.parentId) ?? 0) + 1);
  for (const node of structure.nodes) {
    if ((node.childCount ?? 0) <= (rawChildren.get(node.id) ?? 0)) continue;
    let owner: StructureNode | undefined = node;
    const seen = new Set<string>();
    while (owner && owner.semantic === false && owner.id !== selectedId && !seen.has(owner.id)) {
      seen.add(owner.id); owner = owner.parentId ? byId.get(owner.parentId) : undefined;
    }
    if (owner && (owner.semantic !== false || owner.id === selectedId)) incomplete.add(owner.id);
  }
  const children = new Map<string | undefined, StructureNode[]>();
  for (const node of structure.nodes) {
    if (node.semantic === false && node.id !== selectedId) continue;
    let parent = node.parentId;
    const seen = new Set([node.id]);
    while (parent && byId.get(parent)?.semantic === false && parent !== selectedId && !seen.has(parent)) {seen.add(parent); parent = byId.get(parent)?.parentId;}
    if (!parent || !byId.has(parent) || seen.has(parent)) parent = undefined;
    const siblings = children.get(parent) ?? []; siblings.push(node); children.set(parent, siblings);
  }
  const lines: string[] = [], selected = selectedId ? byId.get(selectedId) : undefined;
  if (selectedId) {
    if (!selected) return ['组件路径：所选组件不在已采集结构中', '所选子树：未采集'];
    const path: string[] = [], seen = new Set<string>();
    let current: StructureNode | undefined = selected, incomplete = false;
    while (current) {
      if (seen.has(current.id) || path.length >= 30) {incomplete = true; break;}
      seen.add(current.id); if (current.semantic !== false || current.id === selectedId) path.unshift(excerpt(current.label, 80));
      if (current.parentId && !byId.has(current.parentId)) incomplete = true;
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    if (incomplete) path.unshift('[上级路径未完整采集]');
    lines.push(`组件路径：${bounded(path.join(' > '), 600)}`, '所选子树（3层）：');
  } else lines.push(`页面结构（${structure.basis === 'runtime' ? 'Runtime 组件' : 'HTML'}，3层）：`);
  let count = 0, omitted = false;
  const visited = new Set<string>();
  function visit(node: StructureNode, depth: number): void {
    if (visited.has(node.id) || count >= TAG_LIMIT) {omitted = true; return;}
    visited.add(node.id); count++;
    const nested = children.get(node.id) ?? [], name = tag(node, structure.basis), indent = '  '.repeat(depth - 1);
    const missing = incomplete.has(node.id);
    const unexpanded = depth === 3 && nested.length > 0 || !nested.length && missing;
    if (unexpanded) {
      lines.push(`${indent}<${name}>…[下级未展开]</${name.split(' ')[0]}>`); omitted = true;
    } else if (!nested.length) {
      lines.push(`${indent}<${name} />`);
    } else {
      lines.push(`${indent}<${name}>`);
      if (missing) {lines.push(`${indent}  …[下级未展开]`); omitted = true;}
      for (const child of nested) visit(child, depth + 1);
      lines.push(`${indent}</${name.split(' ')[0]}>`);
    }
  }
  for (const root of selected ? [selected] : children.get(undefined) ?? []) visit(root, 1);
  if (!selected && visited.size < structure.nodes.filter(node => node.semantic !== false).length) omitted = true;
  if (omitted) lines.push('…[已省略更深、更多或无法关联的结构]');
  else if (!count) lines.push('未采集到结构');
  return lines;
}

function pageEnvelope(context: ContextSnapshot): boolean {
  return context.kind === 'element' && context.element.tag.toLowerCase() === 'html';
}

/** A whole-page envelope has no selected target or generic locator. */
export function formatElementContext(context: ElementContext): string {
  return [`页面：${context.page.url}`, ...locationLines(context, pageEnvelope(context))].join('\n');
}

/** Self-contained text only. User prose and every reference identity remain complete. */
export function formatPageContextPrompt(references: readonly PageContextReference[], body: string, resources: readonly PromptResource[] = [], title?: string, source?: ContextSnapshot['page'], resourcesLinked = false): string {
  return formatPrompt(references, body, resources, resourcesLinked ? 'linked' : 'clipboard', title, source);
}

/** Format the feedback body independently of its separately uploaded attachments. */
export function formatFeedbackBody(references: readonly PageContextReference[], body: string, resources: readonly PromptResource[]): string {
  return formatPrompt(references, body, resources, 'feedback');
}

function formatPrompt(references: readonly PageContextReference[], body: string, resources: readonly PromptResource[], delivery: 'clipboard' | 'feedback' | 'linked', title?: string, source?: ContextSnapshot['page']): string {
  const sections = title ? [`标题：${title}`] : [];
  if (body.replace(/\[#\d+\]/g, '').trim()) sections.push(body);
  const pages = promptPages([...references.map(item => item.context.page), ...resources.map(item => item.page)], source);
  if (pages.heading) sections.push(pages.heading);
  let imageNotice = false, fileNotice = false;
  let remaining = SUMMARY_LIMIT;
  for (const {id, context, retention, structure, visual} of references) {
    const wholePage = pageEnvelope(context);
    const kind = wholePage ? structure ? '页面结构' : visual?.length ? '页面截图' : '页面上下文' : context.kind === 'component' ? '组件上下文' : 'HTML 元素';
    const identity = [`[#${id}] ${kind}${pages.suffix(context.page)}`, ...locationLines(context, wholePage, structure)];
    if (retention?.state === 'saved') identity.push(...retainedLinks(retention.reference, visual));
    const summary: string[] = [];
    if (context.kind === 'component') {
      summary.push(componentPropsSummary(context.props));
      summary.push(componentStateSummary(context));
      if (!structure) summary.push('组件结构：未提供');
    }
    if (!wholePage && context.kind === 'element') {
      const properties = elementContextProperties(context).filter(({key, value}) => !['role', 'name', 'focusable'].includes(key) && !(key === 'id' && context.locators.some(item => item.matches === 1 && (item.value === `#${value}` || item.value === `[id="${value}"]`))));
      if (properties.length) summary.push(`属性：${properties.map(({key, value}) => `${key}=${JSON.stringify(value)}`).join('; ')}`);
    }
    if (structure) summary.push(...structureLines(structure, context.kind === 'component' ? context.component.id : structure.selectedId));
    if (!wholePage && context.kind === 'element' && context.element.text.length > 80) summary.push(`内容：${excerpt(context.element.text, 280)}`);
    const roles = (visual ?? []).map(image => imageRole(image.role));
    if (roles.length) {identity.push(`图片：${roles.join('、')}`); imageNotice = true;}
    const details = summary.join('\n');
    if (details) {
      const budget = Math.min(REFERENCE_LIMIT, remaining);
      if (budget >= 80) {const value = bounded(details, budget); identity.push(value); remaining -= value.length;}
      else identity.push('[已省略状态和结构详情，保留引用身份]');
    }
    sections.push(identity.join('\n'));
  }
  for (const resource of resources) {
    const raster = isRasterResource(resource);
    const kind = raster ? resource.source === 'clipboard' ? '粘贴图片' : '图片文件' : resource.source === 'console' ? '控制台错误' : '文件资源';
    const resourceLimit = resource.name.startsWith('inspection-') ? REFERENCE_LIMIT : 2_000;
    const summary = summarizePromptResource(resource, Math.min(resourceLimit, remaining));
    const lines = [`[#${resource.id}] ${summary.label ?? `${kind}：${resource.name}`}${pages.suffix(resource.page)}`];
    const content = summary.content;
    if (!raster && content === undefined) fileNotice = true;
    if (raster || summary.image) {imageNotice = true;if (summary.image) lines.push('图片：画布截图');}
    if (content !== undefined) {
      if (remaining >= 80) {const text = bounded(content, Math.min(resourceLimit, remaining));lines.push(text); remaining -= text.length;}
      else lines.push('[已省略资源文字摘要，保留引用身份]');
    }
    if (summary.gaps.length) lines.push(`缺口：${excerpt(summary.gaps.join('；'), 240)}`);
    sections.push(lines.join('\n'));
  }
  if (delivery === 'clipboard' && (imageNotice || fileNotice)) sections.push(`${imageNotice ? fileNotice ? '图片和文件' : '图片' : '文件'}未随文字复制，请另附或导出材料。`);
  return sections.join('\n\n');
}

/** An admitted service locator is not a public reader URL. */
export function formatRetainedContextLocation(reference: RetainedContextReference): string {
  if (reference.readUrl) return reference.readUrl;
  return reference.service ? `${reference.service.serverId} / ${reference.service.spaceId} / ${reference.resourceAddress}` : '';
}
