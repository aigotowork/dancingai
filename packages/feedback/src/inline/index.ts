/** @aiPurpose Plan compact file-contained discussion edits and bounded target reading without owning editor or filesystem effects. */
import {InlineError, inlineRoots} from '../model/inline/index.js';
import type {InlineDocument, InlineEdit, InlineLocation, InlinePlan, InlineRange, InlineRecord, InlineSelector} from '../model/inline/index.js';
import {parseInline, encodeInline, inlineAttribute, inlineText} from '../storage/inline/index.js';
export {parseInline, InlineError, inlineRoots};
export type {InlineDocument, InlineEdit, InlineLocation, InlinePlan, InlineRange, InlineRecord, InlineSelector};
/** @aiPurpose Bound persisted reference size. @aiUsage Long text preserves only edges and does not claim a complete historical quote. */
export function inlineSelector(text: string): InlineSelector {
  const chars = Array.from(text);
  if (!chars.length) return {kind: 'file'};
  return chars.length <= 80 ? {kind: 'exact', exact: text} : {kind: 'edges', head: chars.slice(0, 24).join(''), tail: chars.slice(-24).join('')};
}
function material(document: InlineDocument): InlineRange[] {
  const spans: InlineRange[] = []; let at = 0;
  for (const range of document.excluded) { if (at < range.start) spans.push({start: at, end: range.start}); at = range.end; }
  if (at < document.text.length) spans.push({start: at, end: document.text.length});
  return spans;
}
/** @aiPurpose Locate an exact quote or a unique ordered pair of edges. @aiUsage Never picks nearest/first among ambiguous pairs; excludes all feedback data. */
export function locateInline(document: InlineDocument, selector: InlineSelector): InlineLocation {
  if (!document.complete) return {kind: 'limited'};
  if (selector.kind === 'file') return {kind: 'file'};
  const candidates: {start: number; end: number}[] = []; let steps = 0;
  const first = selector.kind === 'exact' ? selector.exact : selector.head;
  if (!first || selector.kind === 'edges' && !selector.tail) return {kind: 'missing'};
  for (const span of material(document)) {
    for (let start = document.text.indexOf(first, span.start); start >= span.start && start + first.length <= span.end; start = document.text.indexOf(first, start + 1)) {
      if (++steps > 10_000) return {kind: 'limited'};
      if (selector.prefix !== undefined && (start - selector.prefix.length < span.start || document.text.slice(start - selector.prefix.length, start) !== selector.prefix)) continue;
      let end = selector.kind === 'exact' ? start + first.length : document.text.indexOf(selector.tail, start + first.length);
      while (end >= 0 && (selector.kind === 'exact' ? end : end + selector.tail.length) <= span.end) {
        if (++steps > 10_000) return {kind: 'limited'};
        const finish = selector.kind === 'exact' ? end : end + selector.tail.length;
        if (selector.suffix === undefined || finish + selector.suffix.length <= span.end && document.text.slice(finish, finish + selector.suffix.length) === selector.suffix) {
          candidates.push({start, end: finish}); if (candidates.length > 1) return {kind: 'ambiguous'};
        }
        if (selector.kind === 'exact') break;
        end = document.text.indexOf(selector.tail, end + 1);
      }
    }
  }
  return candidates[0] ? {kind: 'located', ...candidates[0], fragment: selector.kind === 'edges'} : {kind: 'missing'};
}
/** @aiPurpose Create a bounded selector from an actual source range. @aiUsage Selection must be contiguous material; adds context only to disambiguate. */
export function captureInline(document: InlineDocument, range: InlineRange): InlineSelector {
  if (range.start < 0 || range.end > document.text.length || range.end <= range.start) throw new InlineError('请选择有效原文。');
  const span = material(document).find(span => span.start <= range.start && span.end >= range.end);
  if (!span) throw new InlineError('选区不能包含评论数据；请缩小选区。');
  let selector = inlineSelector(document.text.slice(range.start, range.end));
  if (selector.kind !== 'file' && locateInline(document, selector).kind !== 'located') {
    const containing = document.blocks.find(block => block.start <= range.start && block.end >= range.end);
    const before = document.text.slice(Math.max(span.start, containing?.start ?? span.start), range.start);
    const after = document.text.slice(range.end, Math.min(span.end, containing?.end ?? span.end));
    selector = {...selector, prefix: Array.from(before).slice(-24).join(''), suffix: Array.from(after).slice(0, 24).join('')};
  }
  const location = locateInline(document, selector);
  if (location.kind !== 'located' || location.start !== range.start || location.end !== range.end) throw new InlineError('选区引用有歧义，请缩小选区或评论整个文件。');
  return selector;
}
function attributes(selector: InlineSelector): Record<string, string> {
  if (selector.kind === 'file') return {};
  return {...(selector.kind === 'exact' ? {quote: selector.exact} : {head: selector.head, tail: selector.tail}), ...(selector.prefix !== undefined ? {prefix: selector.prefix} : {}), ...(selector.suffix !== undefined ? {suffix: selector.suffix} : {})};
}
function writable(document: InlineDocument): void {
  if (!document.complete || document.diagnostics.length) throw new InlineError(document.diagnostics[0]?.message ?? '原文尚未完整读取。');
}
function requireRecord(document: InlineDocument, id: string): InlineRecord {
  const matches = document.records.filter(record => record.id === id);
  if (matches.length !== 1) throw new InlineError('原评论已删除或 id 有歧义，请刷新后查看原文。');
  return matches[0]!;
}
function newId(document: InlineDocument, id: string): void {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id) || document.records.some(record => record.id === id)) throw new InlineError('新评论 id 无效或已存在。');
}
function normalized(body: string, document: InlineDocument): string { return body.replace(/\r\n|\r|\n/g, document.newline); }
function validBody(body: string): void { if (!body.trim() || body.length > 64_000) throw new InlineError('正文不能为空，且不能超过 64000 字符；原草稿仍保留。'); }
function insertion(document: InlineDocument, after: number, content: string): InlineEdit {
  const before = document.text.slice(0, after), rest = document.text.slice(after), nl = document.newline;
  const left = !before || before.endsWith(nl + nl) ? '' : before.endsWith(nl) ? nl : nl + nl;
  const right = !rest ? nl : rest.startsWith(nl + nl) ? '' : rest.startsWith(nl) ? nl : nl + nl;
  return {start: after, end: after, text: left + content + right};
}
/** @aiPurpose Apply one original-text plan as a pure operation. @aiUsage A different current text is refused before any replacement. */
export function applyInlinePlan(text: string, plan: InlinePlan): string {
  if (text !== plan.original) throw new InlineError('原文已变化，请重新提交；旧修改未应用。');
  let result = text, last = text.length;
  for (const edit of [...plan.edits].sort((a, b) => b.start - a.start)) {
    if (edit.start < 0 || edit.end > last || edit.end < edit.start) throw new InlineError('修改范围无效或重叠。');
    result = result.slice(0, edit.start) + edit.text + result.slice(edit.end); last = edit.start;
  }
  return result;
}
/** @aiPurpose Plan a new annotation and the first compact empty reply. @aiUsage The caller supplies unique ids and an original selector; no save occurs here. */
export function createInline(document: InlineDocument, input: {id: string; templateId: string; body: string; selector: InlineSelector; author?: string; role?: string}): InlinePlan {
  writable(document); input = {...input, body: normalized(input.body, document)}; validBody(input.body); newId(document, input.id); newId(document, input.templateId);
  if (input.id === input.templateId) throw new InlineError('意见和模板不能共用 id。');
  const location = locateInline(document, input.selector);
  if (!['file', 'located'].includes(location.kind)) throw new InlineError('原引用已变化或有歧义，请重新选择；正文仍保留。');
  const block = location.kind === 'located' ? document.blocks.find(block => block.start < location.end && block.end >= location.end) : document.blocks.at(-1);
  if (block && !block.safeAfter) throw new InlineError('该位置位于未闭合的 Markdown 块，请先修复原文。');
  let content = encodeInline({id: input.id, ...(input.author ? {by: input.author} : {}), ...(input.role ? {role: input.role} : {}), ...attributes(input.selector)}, input.body, document.newline);
  if (!document.records.length && !/[\r\n]/.test(input.body)) content += document.newline + encodeInline({id: input.templateId, reply: input.id, by: ''}, '', document.newline);
  const edit = insertion(document, block?.end ?? document.text.length, content);
  const plan = {original: document.text, edits: [edit], id: input.id, root: input.id};
  const next = parseInline(applyInlinePlan(document.text, plan));
  if (!next.complete || next.diagnostics.length || !next.records.some(record => record.id === input.id)) throw new InlineError('无法安全插入评论，请选择其他位置。');
  if (location.kind === 'located') {
    const placed = locateInline(next, input.selector);
    if (placed.kind !== 'located' || placed.start !== location.start || placed.end !== location.end) throw new InlineError('插入会改变引用定位，请缩小选区。');
  }
  return plan;
}
/** @aiPurpose Plan a reply, filling one existing empty template first. @aiUsage Multiple placeholders require explicit repair; does not alter parent status. */
export function replyInline(document: InlineDocument, input: {id: string; reply: string; body: string; author?: string; role?: string}): InlinePlan {
  writable(document); input = {...input, body: normalized(input.body, document)}; validBody(input.body);
  const parent = requireRecord(document, input.reply);
  if (parent.placeholder) throw new InlineError('空回复模板尚不是一条消息。');
  const roots = inlineRoots(document.records), root = roots.get(parent.id)!;
  const replies = document.records.filter(record => record.reply === parent.id), empty = replies.filter(record => record.placeholder);
  if (empty.length > 1) throw new InlineError('此讨论有多个空回复，请在源码中明确填写一个。');
  if (empty[0]) {
    const record = empty[0], boundary = /[\r\n]/.test(input.body) ? document.newline : ' ';
    const last = document.records.filter(item => roots.get(item.id) === root && !item.placeholder).at(-1)!;
    if (last.end > record.end) return {original: document.text, id: record.id, root, edits: [
      {start: record.start, end: record.end, text: ''},
      {start: last.end, end: last.end, text: document.newline + encodeInline({...record.attributes, ...(input.author ? {by: input.author} : {}), ...(input.role ? {role: input.role} : {})}, input.body, document.newline)},
    ]};
    return {original: document.text, id: record.id, root, edits: [{...record.bodyRange, text: boundary + inlineText(input.body) + boundary}, ...(input.author ? [record.fields.by ? {...record.fields.by, text: inlineAttribute(input.author)} : {start: record.headerEnd, end: record.headerEnd, text: ` by=${inlineAttribute(input.author)}`}] : []), ...(input.role ? [record.fields.role ? {...record.fields.role, text: inlineAttribute(input.role)} : {start: record.headerEnd, end: record.headerEnd, text: ` role=${inlineAttribute(input.role)}`}] : [])]};
  }
  newId(document, input.id);
  const last = document.records.filter(record => roots.get(record.id) === root).at(-1)!;
  return {original: document.text, id: input.id, root, edits: [{start: last.end, end: last.end, text: document.newline + encodeInline({id: input.id, reply: parent.id, ...(input.author ? {by: input.author} : {}), ...(input.role ? {role: input.role} : {})}, input.body, document.newline)}]};
}
/** @aiPurpose Plan an explicit annotation state change. @aiUsage Only its attribute changes; replies and unknown attributes remain untouched. */
export function statusInline(document: InlineDocument, id: string, status: string, templateId?: string): InlinePlan {
  writable(document); if (!status.trim() || /[\r\n]/.test(status)) throw new InlineError('请选择有效状态。');
  const record = requireRecord(document, id); if (record.reply) throw new InlineError('请更新原意见的状态。');
  const field = record.fields.status;
  const edits: InlineEdit[] = [field ? {...field, text: inlineAttribute(status)} : {start: record.headerEnd, end: record.headerEnd, text: ` status=${inlineAttribute(status)}`}];
  if (templateId && document.records.length === 1 && !/[\r\n]/.test(record.body)) { newId(document, templateId); edits.push({start: record.end, end: record.end, text: document.newline + encodeInline({id: templateId, reply: record.id, by: ''}, '', document.newline)}); }
  return {original: document.text, id, root: id, edits};
}
