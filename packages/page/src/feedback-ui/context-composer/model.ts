/** @aiPurpose Validate and project original Feedback drafts and their material markers. */
import {validateContextCapture} from '@dancingai/inspection-contracts/context';
import {sourceEvidenceSchema} from '@dancingai/api/feedback';
import {feedbackPageAnchorSchema} from '@dancingai/inspection-contracts/context';
import type {PromptContent, PromptComment, PromptDraft, PageContextReference, ContextRetainResult, PromptImageInput, PromptResource, PromptResourceInput} from './contracts.js';
import type {CopyMaterial} from './handoff.js';
export const PROMPT_MAX_BYTES = 32 * 1024 * 1024;
export const PROMPT_MAX_IMAGES = 16;
export const PROMPT_MAX_RESOURCES = 16;
export const PROMPT_MAX_COMMENTS = 100;
/** JSON roundtrip detaches references from live host objects; no DOM/Runtime handles survive. */
export function cloneJson<T>(value: T): T {return JSON.parse(JSON.stringify(value)) as T;}

/** Validate the original DOM draft format and portable Runtime references without migrating data. */
export function validatePromptContent(content: PromptContent): void {
  if (content?.commentId !== undefined && (typeof content.commentId !== 'string' || !content.commentId.trim() || content.commentId.length > 160 || content.comments?.some(comment => comment.id === content.commentId))) throw new Error('当前评论身份无效或重复。');
  if (content?.comments !== undefined) {
    if (!Array.isArray(content.comments) || content.comments.length > PROMPT_MAX_COMMENTS) throw new Error('一次会话最多保留 100 条评论。');
    const commentIds = new Set<string>();
    for (const comment of content.comments) {
      if (!comment || typeof comment.id !== 'string' || !comment.id.trim() || comment.id.length > 160 || commentIds.has(comment.id) || Object.hasOwn(comment, 'comments')) throw new Error('评论身份无效或重复。');
      commentIds.add(comment.id); validatePromptContent(comment);
    }
  }
  if (content?.title !== undefined && (typeof content.title !== 'string' || content.title.length > 200)) throw new Error('反馈标题不能超过 200 字符。');
  if (!content || typeof content.body !== 'string' || !Array.isArray(content.references) || !Number.isSafeInteger(content.nextId) || content.nextId < 1 || content.references.length > 100 || (content.images !== undefined && !Array.isArray(content.images)) || (content.resources !== undefined && !Array.isArray(content.resources)) || (content.images?.length ?? 0) + (content.resources?.length ?? 0) > PROMPT_MAX_RESOURCES || new TextEncoder().encode(JSON.stringify(content)).length > PROMPT_MAX_BYTES) throw new Error('草稿格式无效或超过容量，请先复制当前内容。');
  const ids = new Set<number>();
  for (const item of content.references) {
    const c = item?.context;
    if (!Number.isSafeInteger(item?.id) || item.id < 1 || item.id >= content.nextId || ids.has(item.id) || !c || typeof c.page?.url !== 'string' || !/^https?:\/\//.test(c.page.url) || typeof c.page.title !== 'string') throw new Error('位置引用格式无效，当前内容未覆盖已保存草稿。');
    if (!new URL(c.page.url).hostname) throw new Error('保存的位置地址无效。');
    if (c.kind === 'element' && c.basis === 'dom-derived') {
      if (typeof c.element?.tag !== 'string' || typeof c.element.text !== 'string' || !Array.isArray(c.locators) || (c.element.name !== undefined && typeof c.element.name !== 'string') || (c.element.role !== undefined && typeof c.element.role !== 'string') || c.locators.some(locator => !locator || locator.kind !== 'css' || typeof locator.value !== 'string' || !Number.isSafeInteger(locator.matches) || locator.matches < 0) || (c.rect !== undefined && (!c.rect || [c.rect.x, c.rect.y, c.rect.width, c.rect.height].some(value => typeof value !== 'number' || !Number.isFinite(value))))) throw new Error('保存的位置资料损坏，已保留原草稿。');
    } else if (c.kind === 'component' && c.basis === 'runtime') {
      const component = c.component, source = component?.source;
      if (typeof component?.id !== 'string' || !component.id || typeof component.displayName !== 'string' || (component.parentId !== undefined && typeof component.parentId !== 'string') || typeof c.scope?.sessionId !== 'string' || !c.scope.sessionId || typeof c.capturedAt !== 'string' || !Array.isArray(c.gaps) || c.gaps.some(gap => typeof gap !== 'string') || (source !== undefined && (typeof source?.file !== 'string' || !Number.isSafeInteger(source.line) || source.line < 0 || (source.column !== undefined && (!Number.isSafeInteger(source.column) || source.column < 0)))) || (c.state !== undefined && !isJson(c.state))) throw new Error('组件引用格式无效，已保留原草稿。');
    } else throw new Error('不支持的位置引用格式。');
    if (item.structure !== undefined || item.visual !== undefined) validateContextCapture({snapshot: c, ...(item.structure ? {structure: item.structure} : {}), ...(item.visual ? {visual: item.visual} : {})});
    if (item.retention !== undefined) validateRetention(item.retention);
    ids.add(item.id);
  }
  for (const image of content.images ?? []) {
    if (!Number.isSafeInteger(image?.id) || image.id < 1 || image.id >= content.nextId || ids.has(image.id)) throw new Error('图片编号无效或与引用重复。');
    validatePromptImage(image); ids.add(image.id);
  }
  for (const resource of content.resources ?? []) {
    if (!Number.isSafeInteger(resource?.id) || resource.id < 1 || resource.id >= content.nextId || ids.has(resource.id)) throw new Error('资源编号无效或与已有引用重复。');
    validatePromptResource(resource); ids.add(resource.id);
  }
}
/** Content presence is independent of the optional conversation title. */
export function promptHasComment(content: Pick<PromptContent, 'body' | 'references' | 'images' | 'resources'>): boolean {
  return !!(content.body.trim() || content.references.length || content.images?.length || content.resources?.length);
}
/** Preserve authored comment order; the working editor is appended only when it has content. */
export function promptComments(content: PromptContent): (Omit<PromptComment, 'id'> & {id?: string})[] {
  const {title: _title, commentId, comments, ...current} = content;
  return [...cloneJson(comments ?? []), ...(promptHasComment(current) ? [{...cloneJson(current), ...(commentId ? {id: commentId} : {})}] : [])];
}
export function validatePromptResource(resource: PromptResourceInput): void {
  if (!resource || !['clipboard', 'file', 'console'].includes(resource.source) || typeof resource.name !== 'string' || !resource.name.trim() || resource.name.length > 255 || typeof resource.mediaType !== 'string' || !resource.mediaType.trim() || resource.mediaType.length > 255 || typeof resource.base64 !== 'string' || resource.base64.length > 11184812 || resource.base64.length % 4 || /[^A-Za-z0-9+/=]/.test(resource.base64)) throw new Error('资源格式无效或超过 8 MiB，请保留原文件。');
  const bytes = atob(resource.base64);
  if (btoa(bytes) !== resource.base64 || bytes.length > 8 * 1024 * 1024) throw new Error('资源字节格式无效或超过 8 MiB。');
  if (!bytes.length) throw new Error('资源文件为空，请保留原文件。');
  if (resource.source === 'console' && !['text/plain', 'text/markdown', 'application/json'].includes(resource.mediaType.split(';')[0]!.trim().toLowerCase())) throw new Error('控制台材料必须提供文字资源。');
  if (resource.page !== undefined && (!resource.page || typeof resource.page.url !== 'string' || !/^https?:\/\//.test(resource.page.url) || typeof resource.page.title !== 'string' || !new URL(resource.page.url).hostname)) throw new Error('资源页面来源无效。');
  if (resource.feedbackAnchor !== undefined) feedbackPageAnchorSchema.parse(resource.feedbackAnchor);
  if (resource.sourceEvidence !== undefined) sourceEvidenceSchema.parse(resource.sourceEvidence);
  if (resource.capturedAt !== undefined && (typeof resource.capturedAt !== 'string' || !Number.isFinite(Date.parse(resource.capturedAt)))) throw new Error('资源采集时间无效。');
  if (resource.gaps !== undefined && (!Array.isArray(resource.gaps) || resource.gaps.length > 32 || resource.gaps.some(gap => typeof gap !== 'string' || gap.length > 512))) throw new Error('资源缺口说明无效。');
}
/** One detached view of original images and new resources, without rewriting the stored draft. */
export function getPromptResources(content: PromptContent): PromptResource[] {
  return cloneJson([...(content.images ?? []), ...(content.resources ?? [])].sort((left, right) => left.id - right.id));
}
export function isRasterResource(resource: Pick<PromptResource, 'mediaType'>): boolean {
  return ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(resource.mediaType);
}
/** Text is only a bounded view; original bytes remain the sole retained material. */
export function resourceText(resource: PromptResource, limit = 2_000): string | undefined {
  if (!/^(text\/|application\/(json|xml|yaml)(;|$))/i.test(resource.mediaType) && !/\.(md|txt|json|ya?ml|csv|log)$/i.test(resource.name)) return undefined;
  const bytes = atob(resource.base64);
  try {
    const text = new TextDecoder('utf-8', {fatal: true}).decode(Uint8Array.from(bytes.slice(0, limit * 4 + 4), character => character.charCodeAt(0)), {stream: bytes.length > limit * 4 + 4});
    return text.length > limit || bytes.length > limit * 4 + 4 ? text.slice(0, limit - '…[omitted]'.length) + '…[omitted]' : text;
  } catch {return undefined;}
}
export function validatePromptImage(image: PromptImageInput): void {
  if (!image || image.source !== 'clipboard' || typeof image.name !== 'string' || !image.name.trim() || image.name.length > 255 || !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(image.mediaType) || typeof image.base64 !== 'string' || image.base64.length === 0 || image.base64.length > 11184812 || image.base64.length % 4 || /[^A-Za-z0-9+/=]/.test(image.base64)) throw new Error('图片格式无效或超过 8 MiB，请保留原图片。');
  const bytes = atob(image.base64);
  if (btoa(bytes) !== image.base64 || bytes.length > 8 * 1024 * 1024) throw new Error('图片字节格式无效或超过 8 MiB。');
}
function isJson(value: unknown, depth = 0): boolean {
  if (depth > 64) return false;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(item => isJson(item, depth + 1));
  return typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype && Object.values(value).every(item => isJson(item, depth + 1));
}
export function validatePromptDraft(draft: PromptDraft): void {
  validatePromptContent(draft);
  if (!Number.isSafeInteger(draft.revision) || draft.revision < 0) throw new Error('保存的草稿版本无效。');
}
export function referenceLabel({context, structure, visual}: PageContextReference): string {
  if (context.kind === 'element' && context.element.tag.toLowerCase() === 'html')
    return structure ? '页面结构' : visual?.some(image => image.role === 'page') ? '页面截图' : '页面上下文';
  return context.kind === 'component' ? context.component.displayName : context.element.name || context.element.text.slice(0, 80) || context.element.tag;
}
/** Download contains actual frozen bytes. Numeric markers are local bundle IDs, not remote reader IDs. */
export function serializeContextBundle(content: PromptContent): string {
  return JSON.stringify({format: 'harness.context-bundle', version: 1, ...content}, null, 2);
}

/** Canonical attachment values; no upload, retention or operation dispatch. Marker names preserve association. */
export function getPromptImageAttachments(content: PromptContent): CopyMaterial[] {
  return getPromptResources(content).filter(resource => resource.source === 'clipboard' && isRasterResource(resource)).map(image => {
    validatePromptResource(image);
    return {name: `[#${image.id}] ${image.name}`, mediaType: image.mediaType, bytesBase64: image.base64};
  });
}
/** Map original local captures and resources to ordered attachment values without performing I/O. */
export function getPromptAttachments(content: PromptContent): CopyMaterial[] {
  validatePromptContent(content);
  const attachments: CopyMaterial[] = [];
  for (const item of content.references) {
    if (item.retention?.state === 'saved') continue;
    const visuals = (item.visual ?? []).map((image, index) => {
      const role = 'role' in image && typeof image.role === 'string' ? image.role : `image-${index + 1}`;
      const name = `context-${item.id}-${role}.${image.mediaType === 'image/jpeg' ? 'jpg' : image.mediaType.slice(6)}`;
      attachments.push({name, mediaType: image.mediaType, bytesBase64: image.base64});
      const {base64: _bytes, ...metadata} = image;
      return {...metadata, name};
    });
    const material = JSON.stringify({format: 'harness.local-context', version: 1, markerId: item.id, snapshot: item.context,
      ...(item.structure ? {structure: item.structure} : {}), ...(item.visual ? {visual: visuals} : {}), ...(item.retention ? {retention: item.retention} : {})});
    const bytes = new TextEncoder().encode(material);
    let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
    attachments.push({name: `context-${item.id}.json`, mediaType: 'application/json', bytesBase64: btoa(binary)});
  }
  return [...attachments, ...getPromptResources(content).map(resource => ({name: `[#${resource.id}] ${resource.name}`, mediaType: resource.mediaType, bytesBase64: resource.base64}))];
}

/** Reject malformed host results before advertising a reader address. */
export function validateRetention(value: ContextRetainResult): void {
  if (!value || !Array.isArray(value.steps) || value.steps.some(step => !step || !['bytes', 'resource'].includes(step.kind) || typeof step.address !== 'string' || !['not_attempted', 'none', 'saved', 'unknown'].includes(step.effect))) throw new Error('Invalid retention steps.');
  if (value.state === 'saved') {
    const reference = value.reference;
    if (!reference || typeof reference.resourceAddress !== 'string' || !reference.resourceAddress || !reference.summary || typeof reference.summary.label !== 'string' || typeof reference.summary.page?.url !== 'string') throw new Error('Invalid retained context reference.');
    if (reference.service !== undefined) {
      if (!reference.service || [reference.service.serverId, reference.service.spaceId].some(value => typeof value !== 'string' || !value.trim())) throw new Error('Invalid context service scope.');
    }
    if (reference.readUrl !== undefined) {
      const url = new URL(reference.readUrl);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash) throw new Error('Invalid context reader URL.');
    } else if (!reference.service) throw new Error('Missing context reader.');
  } else if (value.state !== 'failed' || !['none', 'partial', 'unknown'].includes(value.effect) || typeof value.message !== 'string') throw new Error('Invalid retention outcome.');
}

/** Compare detached JSON values without depending on object key order. */
export function sameJson(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object' || Array.isArray(left) !== Array.isArray(right)) return false;
  const a = Object.keys(left), b = Object.keys(right);
  return a.length === b.length && a.every(key => Object.hasOwn(right, key) && sameJson((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]));
}
