/** @aiPurpose Parse and minimally serialize the compact attribute/body syntax without YAML or DOM normalization. */
import {InlineError} from '../../model/inline/index.js';
import type {InlineRange, InlineRecord, InlineSelector} from '../../model/inline/index.js';
const entities: Record<string, string> = {'&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#45;': '-', '&#10;': '\n', '&#13;': '\r', '&#9;': '\t'};
const decode = (value: string): string => value.replace(/&(?:amp|lt|gt|quot|#45|#10|#13|#9);/g, token => entities[token]!);
/** @aiPurpose Escape only syntax-sensitive text. @aiUsage Encoding ampersands first makes one-pass decoding lossless. */
export function inlineText(value: string): string { return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('--', '&#45;&#45;'); }
/** @aiPurpose Encode one attribute on a single physical line. @aiUsage Caller supplies string values, never expressions. */
export function inlineAttribute(value: string): string {
  return /^[A-Za-z0-9_.:-]+$/.test(value) && !value.includes('--') ? value : `"${inlineText(value).replaceAll('"', '&quot;').replaceAll('\n', '&#10;').replaceAll('\r', '&#13;').replaceAll('\t', '&#9;')}"`;
}
/** @aiPurpose Emit one compact record. @aiUsage Multiline bodies retain content while header stays one line. */
export function encodeInline(attributes: Record<string, string>, body: string, newline = '\n'): string {
  const header = Object.entries(attributes).map(([key, value]) => `${key}=${inlineAttribute(value)}`).join(' ');
  const boundary = /[\r\n]/.test(body) ? newline : ' ';
  return `<!-- icomment:v1 ${header} |${boundary}${inlineText(body)}${boundary}-->`;
}
/** @aiPurpose Read a single exact comment and retain edit offsets. @aiUsage The Markdown adapter first verifies actual comment context. */
export function decodeInline(source: string, start: number): InlineRecord {
  const marker = /^<!-- icomment:v1(?=[ \t])/.exec(source);
  if (!marker || !source.endsWith('-->')) throw new InlineError('不支持的版本或未闭合的文件内评论。');
  const inner = source.slice(marker[0].length, -3);
  if (inner.includes('--') || inner.includes('<!--')) throw new InlineError('评论含未转义的 HTML 分隔符，请先修复原文。');
  let rest = inner, offset = start + marker[0].length;
  const attributes: Record<string, string> = Object.create(null), fields: Record<string, InlineRange> = Object.create(null);
  while (!/^[ \t]*\|/.test(rest)) {
    const match = /^[ \t]+([a-z][a-z0-9_-]*)=("[^"\r\n]*"|[A-Za-z0-9_.:-]+)(?=[ \t]|\|)/.exec(rest);
    if (!match) throw new InlineError('评论属性不完整；请使用 name=value 和 | 分隔正文。');
    const key = match[1]!, raw = match[2]!;
    if (Object.hasOwn(attributes, key)) throw new InlineError(`重复属性：${key}`);
    attributes[key] = decode(raw.startsWith('"') ? raw.slice(1, -1) : raw);
    fields[key] = {start: offset + match[0].indexOf('=') + 1, end: offset + match[0].length};
    rest = rest.slice(match[0].length); offset += match[0].length;
  }
  const separator = /^[ \t]*\|/.exec(rest)![0];
  const headerEnd = offset; offset += separator.length; rest = rest.slice(separator.length);
  const boundary = rest.startsWith('\r\n') ? '\r\n' : rest.startsWith('\n') ? '\n' : ' ';
  if (!rest.startsWith(boundary) || !rest.endsWith(boundary) || rest.length < 2 * boundary.length) throw new InlineError('正文与 |、--> 之间需各留一个空格或换行。');
  const bodyRange = {start: offset, end: start + source.length - 3};
  const body = decode(rest.slice(boundary.length, -boundary.length));
  const id = attributes.id, reply = attributes.reply;
  if (!id || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new InlineError('id 必须是 1–64 位字母、数字、下划线或连字符。');
  if (reply !== undefined && !/^[A-Za-z0-9_-]{1,64}$/.test(reply)) throw new InlineError('reply 需要有效的原意见 id。');
  if (attributes.status !== undefined && !attributes.status.trim()) throw new InlineError('status 不能为空。');
  if (reply && ['status', 'quote', 'head', 'tail', 'prefix', 'suffix'].some(key => Object.hasOwn(attributes, key))) throw new InlineError('回复不保存状态或引用；请在原意见中修改。');
  if (!reply && !body.trim()) throw new InlineError('评论正文不能为空；只有预留回复可以为空。');
  if ((attributes.head === undefined) !== (attributes.tail === undefined) || attributes.quote !== undefined && attributes.head !== undefined) throw new InlineError('引用只能使用 quote 或成对的 head/tail。');
  if (['quote', 'head', 'tail'].some(key => attributes[key] !== undefined && !attributes[key])) throw new InlineError('引用片段不能为空。');
  if ((attributes.prefix !== undefined || attributes.suffix !== undefined) && attributes.quote === undefined && attributes.head === undefined) throw new InlineError('上下文必须与引用一起保存。');
  const context = {...(attributes.prefix !== undefined ? {prefix: attributes.prefix} : {}), ...(attributes.suffix !== undefined ? {suffix: attributes.suffix} : {})};
  const selector: InlineSelector = attributes.quote !== undefined ? {kind: 'exact', exact: attributes.quote, ...context} : attributes.head !== undefined ? {kind: 'edges', head: attributes.head, tail: attributes.tail!, ...context} : {kind: 'file'};
  return {start, end: start + source.length, id, attributes, fields, headerEnd, bodyRange, body, reply, author: attributes.by || undefined, status: attributes.status ?? 'open', selector, placeholder: reply !== undefined && !body.trim()};
}
