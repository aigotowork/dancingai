/** @aiPurpose Discover compact comments only in valid Markdown context and expose syntax-preserving encoding. */
import {fromMarkdown} from 'mdast-util-from-markdown';
import {frontmatter} from 'micromark-extension-frontmatter';
import {frontmatterFromMarkdown} from 'mdast-util-frontmatter';
import {gfmTable} from 'micromark-extension-gfm-table';
import {gfmTableFromMarkdown} from 'mdast-util-gfm-table';
import type {InlineDocument, InlineRange} from '../../model/inline/index.js';
import {inlineRoots} from '../../model/inline/index.js';
import {decodeInline} from './codec.js';
export {encodeInline, inlineAttribute, inlineText} from './codec.js';
const MAX_TEXT = 2_000_000, MAX_RECORDS = 500;
/** @aiPurpose Parse a bounded snapshot using CommonMark, front matter and GFM tables. @aiUsage No files, caches or writes are accessed; incomplete/malformed input remains diagnostic. */
export function parseInline(text: string): InlineDocument {
  const result: InlineDocument = {text, records: [], diagnostics: [], excluded: [], blocks: [], complete: true, newline: text.includes('\r\n') ? '\r\n' : '\n'};
  const problem = (range: InlineRange, message: string): void => { result.diagnostics.push({...range, message}); };
  if (text.length > MAX_TEXT) { result.complete = false; problem({start: 0, end: 0}, '文件超过 200 万字符读取上限，尚未完整解析。'); return result; }
  const bom = text.startsWith('\uFEFF') ? 1 : 0;
  const tree = fromMarkdown(text.slice(bom), {extensions: [frontmatter(['yaml']), gfmTable()], mdastExtensions: [frontmatterFromMarkdown(['yaml']), gfmTableFromMarkdown()]});
  if (/^---\r?\n/.test(text.slice(bom)) && !/^---[ \t]*\r?$/m.test(text.slice(bom).replace(/^---\r?\n/, ''))) problem({start: bom, end: text.length}, 'front matter 未闭合，请先修复原文。');
  if (/^(?:<{7}|={7}|>{7})(?:[ \t].*)?\r?$/m.test(text)) problem({start: 0, end: 0}, '文件包含 Git 冲突标记，请先处理冲突。');
  for (const node of tree.children) {
    const rawStart = node.position?.start.offset, rawEnd = node.position?.end.offset;
    if (rawStart === undefined || rawEnd === undefined) continue;
    const start = rawStart + bom, end = rawEnd + bom;
    const raw = text.slice(start, end);
    let safeAfter = true;
    if (node.type === 'code') {
      const fence = /^ {0,3}(`{3,}|~{3,})/.exec(raw);
      if (fence) { const last = raw.split(/\r?\n/).at(-1)!; safeAfter = raw.includes('\n') && new RegExp(`^ {0,3}${fence[1]![0]}{${fence[1]!.length},}[ \\t]*$`).test(last); }
    }
    if (node.type === 'html' && (!raw.startsWith('<!--') || !raw.includes('-->'))) safeAfter = false;
    result.blocks.push({start, end, safeAfter});
    if (node.type !== 'html') continue;
    // Only top-level, standalone comment nodes are admitted. Raw HTML content is not executable feedback.
    if (!raw.startsWith('<!--')) { if (raw.includes('icomment:')) { result.excluded.push({start, end}); problem({start, end}, '原生 HTML 区域内的标记暂不作为文件内评论。'); } continue; }
    if (raw.replace(/<!--[\s\S]*?-->/g, '').trim() && raw.includes('-->')) { if (raw.includes('icomment:')) { result.excluded.push({start, end}); problem({start, end}, '混合 HTML 区域中的评论需先移到独立顶层位置。'); } continue; }
    const pattern = /<!--[\s\S]*?(?:-->|$)/g;
    for (const match of raw.matchAll(pattern)) {
      const block = match[0];
      if (!/^<!--[ \t]*icomment:/.test(block)) continue;
      const range = {start: start + match.index!, end: start + match.index! + block.length};
      result.excluded.push(range);
      if (result.excluded.length > MAX_RECORDS) { result.complete = false; problem(range, '评论超过 500 条读取上限，尚未完整解析。'); return result; }
      const lineStart = text.lastIndexOf('\n', range.start - 1) + 1;
      const nextNewline = text.indexOf('\n', range.end), lineEnd = nextNewline < 0 ? text.length : nextNewline;
      if (!/^[ \t]*$/.test(text.slice(lineStart, range.start)) || !/^[ \t\r]*$/.test(text.slice(range.end, lineEnd))) { problem(range, '文件内评论必须独占源码行；不能与原文或另一个标记共用一行。'); continue; }
      try { result.records.push(decodeInline(block, range.start)); } catch (error) { problem(range, error instanceof Error ? error.message : String(error)); }
    }
  }
  const ids = new Set<string>();
  for (const record of result.records) { if (ids.has(record.id)) problem(record, `重复 id：${record.id}，请先修复。`); ids.add(record.id); }
  try {inlineRoots(result.records);} catch (error) {problem({start: 0, end: 0}, error instanceof Error ? error.message : String(error));}
  return result;
}
